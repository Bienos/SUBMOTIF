//! Key judged on the overlapping bars (models::overlap_tonal) with the real analyser's per-bar chroma:
//! same-key material reads as the most consonant alignment, a rate change transposes, intros/outros without
//! pitched material abstain, and the transition estimate reports what its "tonal" family is based on.
mod common;
use common::fixture_tool;
use std::path::PathBuf;
use std::sync::Mutex;
use submotif_host::models::{overlap_tonal, Tonal};
use submotif_host::transitions::{estimate, Junction, Recipe};
use submotif_host::{analysis, db::Db, features::TrackModel, library};

#[test]
fn key_is_judged_on_the_overlapping_bars() {
    let dir = std::env::temp_dir().join(format!("submotif-tonal-{}", submotif_host::util::new_id()));
    struct Cleanup(PathBuf);
    impl Drop for Cleanup { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }
    let _c = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    // roots: A minor (Alpha), E minor (Beta, a fifth above), G minor (Delta, a minor seventh above), C major (Epsilon,
    // the relative major), Eb minor (Tritone, the tritone from A minor), A minor again (Twin, seed differs)
    let specs: &[(&str, &[&str])] = &[
        ("Alpha", &["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "1", "--layout", "intro:16,groove:48,outro:16"]),
        ("Twin", &["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "21", "--layout", "intro:16,groove:48,outro:16"]),
        ("Beta", &["--bpm", "126", "--root", "4", "--minor", "1", "--seed", "2", "--layout", "intro:16,groove:48,outro:16"]),
        ("Delta", &["--bpm", "126", "--root", "7", "--minor", "1", "--seed", "4", "--layout", "intro:16,groove:48,outro:16"]),
        ("Epsilon", &["--bpm", "126", "--root", "0", "--minor", "0", "--seed", "5", "--layout", "intro:16,groove:48,outro:16"]),
        ("Tritone", &["--bpm", "126", "--root", "3", "--minor", "1", "--seed", "6", "--layout", "intro:16,groove:48,outro:16"]),
    ];
    for (n, a) in specs {
        let out = music.join(format!("{n}.wav"));
        assert!(std::process::Command::new(fixture_tool()).arg(&out).args(*a).stdout(std::process::Stdio::null()).status().unwrap().success());
        std::fs::remove_file(music.join(format!("{n}.wav.truth.json"))).ok();
    }
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let by = |t: &str| models.iter().find(|m| m.title.contains(t)).unwrap();
    assert!(models.iter().all(|m| !m.bars.chroma.is_empty() && m.bars.chroma.len() == m.bars.start_frame.len()), "analyser 0.3 writes per-bar chroma");
    // 16 bars of groove on both sides
    let core = Junction { recipe: Recipe::BassSwap, exit_bar: 24, entry_bar: 24, overlap_bars: 16, reveal: submotif_host::transitions::Reveal::Phrase };
    let pos = |a: &str, b: &str, rb: f64| match overlap_tonal(by(a), by(b), &core, 1.0, rb) { Tonal::Assessed(t) => t.position, o => panic!("{a} vs {b}: {o:?}") };
    let rows: Vec<(&str, f64)> = ["Twin", "Beta", "Delta", "Epsilon", "Tritone"].iter().map(|b| (*b, pos("Alpha", b, 1.0))).collect();
    for (b, p) in &rows { eprintln!("Alpha (Am) vs {b} ({}): position {p:.3}, whole-track camelot {:?} vs {:?}", by(b).key.as_deref().unwrap_or("?"), by("Alpha").camelot, by(b).camelot); }
    let p = |n: &str| rows.iter().find(|r| r.0 == n).unwrap().1;
    // the same key is the most consonant alignment of the pair; a tritone away is among the least
    assert!(p("Twin") < 0.05, "same key {:.3}", p("Twin"));
    assert!(p("Tritone") > p("Beta") && p("Tritone") > p("Twin") + 0.4, "tritone {:.3} fifth {:.3}", p("Tritone"), p("Beta"));
    assert!(p("Beta") < p("Delta") || p("Epsilon") < p("Delta"), "a fifth or the relative major is closer than a minor seventh");
    // a rate change transposes (no keylock): Twin played 7 semitones up reads like a fifth, not like the same key
    let up7 = pos("Alpha", "Twin", 2f64.powf(7.0 / 12.0));
    eprintln!("Alpha vs Twin transposed +7 semitones by rate: position {up7:.3}");
    assert!(up7 > p("Twin") + 0.05);
    // two fractions of a semitone are in between the neighbouring whole transpositions
    let half = pos("Alpha", "Twin", 2f64.powf(0.5 / 12.0));
    assert!(half > p("Twin") && half < pos("Alpha", "Twin", 2f64.powf(1.0 / 12.0)) + 1e-9);
    // an intro (kick-led, almost no pitched peaks) abstains instead of guessing
    let intro = Junction { recipe: Recipe::Blend, exit_bar: 0, entry_bar: 0, overlap_bars: 8, reveal: submotif_host::transitions::Reveal::Phrase };
    let t = overlap_tonal(by("Alpha"), by("Beta"), &intro, 1.0, 1.0);
    eprintln!("intro/intro: {t:?}");
    assert!(matches!(t, Tonal::Weak(_)), "{t:?}");
    // the transition estimate says what its tonal family rests on; abstention leaves it out of the families
    let e = estimate(by("Alpha"), by("Beta"), &core, 1.0, 1.0, 0.06);
    assert_eq!(e.tonal_basis, "overlap");
    assert!(e.families.iter().any(|f| f.0 == "tonal") && e.tonal.is_some());
    let e0 = estimate(by("Alpha"), by("Beta"), &intro, 1.0, 1.0, 0.06);
    assert_eq!(e0.tonal_basis, "abstained");
    assert!(!e0.families.iter().any(|f| f.0 == "tonal") && e0.missing.contains(&"tonal".to_string()));
    // analyses from before analyser 0.3 (no per-bar chroma) keep the whole-track label, and say so
    let mut old = by("Beta").clone();
    old.bars.chroma.clear(); old.bars.tonal_share.clear();
    let e1 = estimate(by("Alpha"), &old, &core, 1.0, 1.0, 0.06);
    assert_eq!(e1.tonal_basis, "whole_track_label");
    assert!(e1.tonal.is_none());
    // (whole-track labels of these fixtures are weak: Alpha reads as A major here and a low confidence leaves the family unassessed)
    eprintln!("legacy path: Alpha {:?} (conf {:?}) vs Beta {:?}: families {:?}, missing {:?}", by("Alpha").camelot, by("Alpha").key_confidence, old.camelot, e1.families, e1.missing);
}
