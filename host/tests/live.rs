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
    live.stop();
}
