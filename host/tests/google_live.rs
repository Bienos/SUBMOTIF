//! Live checks against Google with the owner's own key (ADR-098). Ignored by default; nothing here runs in CI.
//!
//! Understanding (fractions of a cent):
//!   GEMINI_API_KEY=… cargo test --release --test google_live -- --ignored --nocapture understand
//!   (optional) SUBMOTIF_VOICE_WAV=/path/to/a-spoken-request.wav also sends that recording once.
//! One paid Lyria 4 take (US$0.10 if a take is returned), saved under target/:
//!   GEMINI_API_KEY=… SUBMOTIF_ALLOW_PAID=1 cargo test --release --test google_live -- --ignored --nocapture lyria
use submotif_host::google::{self, Https, ScreenContext};
use submotif_host::talk::{Command, Kind, MusicBrief, Part};

fn key() -> String { std::env::var("GEMINI_API_KEY").expect("set GEMINI_API_KEY to run live checks") }

#[test]
#[ignore]
fn understand_typed_and_spoken() {
    let ctx = ScreenContext { project_bpm: Some(140.0), transition_selected: true, sketch_open: false };
    for (text, want) in [("Zdejmij dół z pierwszego dwa takty wcześniej", Some(Command::PreviewLowExit { advance_beats: 8 })),
                         ("take the bass out one bar earlier on this one", Some(Command::PreviewLowExit { advance_beats: 4 })),
                         ("make it darker", None)] {
        let t0 = std::time::Instant::now();
        let (c, heard) = google::understand(&Https, &key(), &ctx, None, Some(text)).expect("request");
        println!("{text:?} → {c:?} (heard {heard:?}) in {:.2} s", t0.elapsed().as_secs_f64());
        match want { Some(w) => assert_eq!(c, w), None => assert!(matches!(c, Command::Clarify { .. }), "ambiguous request must ask") }
    }
    if let Ok(path) = std::env::var("SUBMOTIF_VOICE_WAV") {
        let pcm = submotif_host::engine::Pcm::decode(&path, 0.0).expect("decode");
        let (n, rate) = (pcm.frames() as usize, pcm.sample_rate());
        let st = pcm.data();
        let mono: Vec<f32> = (0..n).map(|i| 0.5 * (st[2 * i] + st[2 * i + 1])).collect();
        let u = submotif_host::voice::prepare(&mono, rate, 0).expect("speech");
        let t0 = std::time::Instant::now();
        let (c, heard) = google::understand(&Https, &key(), &ctx, Some(&u.wav), None).expect("request");
        println!("voice {:.1} s → {c:?} (heard {heard:?}) in {:.2} s", u.seconds, t0.elapsed().as_secs_f64());
    }
}

#[test]
#[ignore]
fn lyria_one_paid_take() {
    assert_eq!(std::env::var("SUBMOTIF_ALLOW_PAID").as_deref(), Ok("1"), "set SUBMOTIF_ALLOW_PAID=1 to spend US$0.10");
    let dir = std::path::PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("lyria-{}", submotif_host::util::new_id()));
    let db = std::sync::Mutex::new(submotif_host::db::Db::open(&dir).unwrap());
    let brief = MusicBrief { kind: Kind::Instrumental, bpm: 140.0, bars: 32, style: "hypnotic techno tool, dry metallic percussion answering itself every four bars".into(), exclude: vec![Part::Kick, Part::Bass] };
    let q = submotif_host::music::quote(&brief, false).unwrap();
    println!("prompt: {}", q.prompt);
    let start = submotif_host::util::now_utc();
    let job = submotif_host::music::authorise(&db.lock().unwrap(), &q, &format!("live-{}", &submotif_host::util::new_id()[..12]), None, &start, 0.10).unwrap();
    let t0 = std::time::Instant::now();
    let j = submotif_host::music::run(&db, &Https, &key(), &job.id, &dir.join("generated")).unwrap();
    println!("{} / billed {} in {:.1} s; wav {:?}; error {:?}; file {}", j.status, j.billed, t0.elapsed().as_secs_f64(), j.wav, j.error,
             submotif_host::music::take_path(&dir.join("generated"), &j.id).display());
    assert_eq!(j.status, "succeeded");
}
