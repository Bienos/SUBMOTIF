//! Live engine on the null backend: registry validation, load, play, telemetry, preview routing.
use submotif_host::{engine::Pcm, live::{Live, Transport}};

#[test]
fn live_null_device() {
    let (mut live, warn) = Live::start(-1, 2, 256);
    eprintln!("device warning: {warn:?}");
    let rate = 44100u32;
    let tone: Vec<f32> = (0..rate as usize * 10).flat_map(|i| { let s = (i as f32 * 440.0 * std::f32::consts::TAU / rate as f32).sin() * 0.3; [s, s] }).collect();
    let pcm = Pcm::from_interleaved(&tone, rate);
    assert!(live.set_control("nope", 0, 1.0).is_err());
    assert!(live.set_control("fader", 9, 1.0).is_err());
    assert!(live.set_control("fader", 0, f64::NAN).is_err());
    assert_eq!(live.set_control("eq_lo", 0, -500.0).unwrap(), -80.0);
    live.load(0, pcm.clone(), None, "x", "Tone", 0.0).unwrap();
    live.transport(0, Transport::Play { quantize: false }).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(400));
    let t = live.telemetry().unwrap();
    eprintln!("device {:?} null={} pos {:.3}s callbacks {}", t.device.as_ref().map(|d| &d.name), t.device_is_null, t.decks[0].position_s, t.callbacks);
    assert!(t.decks[0].playing);
    assert!(t.decks[0].position_s > 0.1, "deck advances on the device clock");
    // loading over a playing deck is refused (protects live output)
    assert!(live.load(0, pcm.clone(), None, "x", "Tone", 0.0).is_err());
    // sync without a grid is rejected with a reason
    live.transport(0, Transport::Sync { on: true }).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(50));
    assert!(live.rejections().iter().any(|r| r.contains("grid")));
    // keylock toggles through the same transport path and reports its compensated latency
    live.transport(0, Transport::Keylock { on: true }).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(100));
    let t = live.telemetry().unwrap();
    assert!(t.decks[0].keylock && t.decks[0].keylock_latency_ms > 10.0 && t.decks[0].playing);
    live.preview_load(pcm, false).unwrap();
    live.preview_play(0.0).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(200));
    let t = live.telemetry().unwrap();
    assert!(t.preview_playing && t.preview_position_s > 0.05);
    // A/B swap (ADR-115): waits for the next 0.5 s boundary, then the other version continues at the same position
    let other = submotif_host::engine::Pcm::from_interleaved(&vec![0.1f32; 2 * rate as usize * 10], rate);
    let before = live.telemetry().unwrap().preview_position_s;
    live.preview_swap(other, 0.5, 20.0).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(20));
    assert!(live.telemetry().unwrap().preview_swap_pending, "pending until the boundary");
    std::thread::sleep(std::time::Duration::from_millis(700));
    let t = live.telemetry().unwrap();
    assert!(!t.preview_swap_pending && t.preview_playing && t.preview_position_s > before + 0.5, "swapped without restarting: {} s", t.preview_position_s);

    // MIDI bindings drive the same registry and transport paths as the UI
    use submotif_host::midi::{self, Binding, DeckAction, Mapper, Mode, Source, SourceKind, Target};
    let mut m = Mapper::new(vec![
        Binding { source: Source { kind: SourceKind::Cc, channel: 0, number: 7 }, target: Target::Control { id: "fader".into(), target: 1 }, mode: Mode::Absolute },
        Binding { source: Source { kind: SourceKind::Note, channel: 0, number: 11 }, target: Target::Deck { deck: 0, action: DeckAction::PlayPause }, mode: Mode::Absolute },
        Binding { source: Source { kind: SourceKind::Note, channel: 0, number: 12 }, target: Target::Deck { deck: 0, action: DeckAction::Keylock }, mode: Mode::Absolute },
    ]);
    let mut feed = |live: &mut Live, bytes: &[u8]| {
        let ev = midi::parse(bytes).unwrap();
        let acts = m.handle(&ev, |id, t| live.control_value(id, t));
        for a in &acts { midi::dispatch(live, a).unwrap(); }
        std::thread::sleep(std::time::Duration::from_millis(60));
    };
    feed(&mut live, &[0xB0, 7, 0]);
    assert_eq!(live.telemetry().unwrap().controls.get("fader:1"), Some(&0.0));
    feed(&mut live, &[0x90, 11, 100]);   // deck 0 was playing -> pause
    assert!(!live.telemetry().unwrap().decks[0].playing);
    feed(&mut live, &[0x90, 11, 100]);   // -> play again
    assert!(live.telemetry().unwrap().decks[0].playing);
    feed(&mut live, &[0x90, 12, 100]);   // keylock was on -> off
    assert!(!live.telemetry().unwrap().decks[0].keylock);
    live.stop();
}
