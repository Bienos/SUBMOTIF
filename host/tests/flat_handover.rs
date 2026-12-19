//! Rendered check that the summed level stays flat across a handover (ADR-075): every recipe, and a plain linear
//! fader crossfade as the reference, rendered on synthetic fixtures with the production DSP and measured per bar.
mod common;
use common::fixture_tool;
use std::path::Path;
use std::sync::Mutex;
use submotif_host::schedule::{self, ramp, Control, Curve};
use submotif_host::transitions::{self, DbLoader, Proposal, Recipe};
use submotif_host::{analysis, db::Db, features::TrackModel, library};

fn make(dir: &Path, name: &str, args: &[&str]) {
    let out = dir.join(format!("{name}.wav"));
    let st = std::process::Command::new(fixture_tool()).arg(&out).args(args).stdout(std::process::Stdio::null()).status().unwrap();
    assert!(st.success());
    std::fs::remove_file(dir.join(format!("{name}.wav.truth.json"))).ok();
}

/// `offered`: the recipe is offered at this length (the proposal must then be feasible); otherwise it is rendered anyway,
/// to see why it is not offered.
fn proposal(a: &TrackModel, b: &TrackModel, recipe: Recipe, n: u32, exit: i64, entry: i64, offered: bool) -> Proposal {
    let j = transitions::Junction { recipe, exit_bar: exit, entry_bar: entry, overlap_bars: n, reveal: transitions::Reveal::Phrase };
    let (ra, rb) = (1.0, a.bpm.unwrap() / b.bpm.unwrap());
    let issues = transitions::feasibility(a, b, &j, rb, 0.08);
    assert_eq!(offered, transitions::info(recipe).overlaps.contains(&n), "{recipe:?} {n}");
    if offered { assert!(!schedule::has_errors(&issues), "{recipe:?} {n}: {issues:?}"); }
    Proposal { junction: j, rate_out: ra, rate_in: rb, estimate: transitions::estimate(a, b, &j, ra, rb, 0.08), issues }
}

/// The same preview with the recipe's automation replaced by two linear faders (everything else neutral).
fn linear_faders(db: &Mutex<Db>, a: &TrackModel, b: &TrackModel, p: &Proposal, fs: u32) -> transitions::Metrics {
    let (mut s, (t0, t1)) = transitions::preview_schedule(a, b, p, fs, 8, 8).unwrap();
    s.automation.retain(|x| x.owner == "gain");
    schedule::set(&mut s.automation, "init", 0, Control::Fader, 0, 1.0);
    schedule::set(&mut s.automation, "init", 1, Control::Fader, 0, 0.0);
    ramp(&mut s.automation, "t", 0, Control::Fader, t0, t1, 1.0, 0.0, Curve::Linear);
    ramp(&mut s.automation, "t", 1, Control::Fader, t0, t1, 0.0, 1.0, Curve::Linear);
    let mut loader = DbLoader { db, models: [(a.id.clone(), a.clone()), (b.id.clone(), b.clone())].into() };
    let mut all: Vec<f32> = Vec::new();
    schedule::render_stream(&s, &mut loader, 0, s.total_frames, 0, &mut |x: &[f32]| { all.extend_from_slice(x); Ok(()) }, &|| false).unwrap();
    transitions::measure(&all, fs as f64, t0, t1, (t1 - t0) as f64 / p.junction.overlap_bars as f64, None)
}

#[test]
fn staggered_handover_stays_flat_when_rendered() {
    let dir = std::env::temp_dir().join(format!("submotif-flat-{}", submotif_host::util::new_id()));
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let layout = ["--layout", "intro:16,groove:80,outro:16"];
    // one pair in the same key and one a fifth apart: different bass lines and chords, the same kick pattern
    for (name, root, seed) in [("Flat - One", "9", "11"), ("Flat - Two", "9", "12"), ("Flat - Three", "2", "13")] {
        make(&music, name, &[&["--bpm", "128", "--root", root, "--minor", "1", "--seed", seed][..], &layout].concat());
    }
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    assert_eq!(rep.added.len(), 3);
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let by = |t: &str| models.iter().find(|m| m.title.contains(t)).unwrap().clone();
    let (one, two, three) = (by("One"), by("Two"), by("Three"));
    let cache = dir.join("renders");
    eprintln!("flatness of the summed level over the overlap (dB from a constant-power crossfade between its two ends; lower is flatter)");
    eprintln!("{:<22} {:>5}  {:>6}  {:>6} {:>6} {:>6}  {:>6} {:>7}  gates", "recipe", "bars", "full", "low", "mid", "high", "dip", "peak");
    let (exit, entry) = (40, 16);  // both tracks in their groove, so the mix is as full as the fixtures get
    let mut rows: Vec<(&str, String, u32, transitions::Metrics)> = Vec::new();
    for (pair, a, b) in [("same key", &one, &two), ("a fifth apart", &one, &three)] {
        for (r, n) in [(Recipe::Blend, 16), (Recipe::BassSwap, 16), (Recipe::PercussionFirst, 16), (Recipe::FilterOut, 16), (Recipe::Staggered, 16), (Recipe::Staggered, 32)] {
            let offered = transitions::info(r).overlaps.contains(&n);
            let pv = transitions::render_preview(&db, &cache, a, b, &proposal(a, b, r, n, exit, entry, offered), 48000).unwrap();
            assert_eq!(pv.metrics.nonfinite_samples, 0);
            rows.push((pair, format!("{r:?}{}", if offered { "" } else { " (not offered)" }), n, pv.metrics));
        }
        rows.push((pair, "LinearFaders".into(), 16, linear_faders(&db, a, b, &proposal(a, b, Recipe::BassSwap, 16, exit, entry, true), 48000)));
    }
    for pair in ["same key", "a fifth apart"] {
        eprintln!("-- core into core, {pair} (exit bar {exit}, entry bar {entry})");
        for (_, name, n, m) in rows.iter().filter(|r| r.0 == pair) {
            eprintln!("{:<22} {:>5}  {:>6.2}  {:>6.2} {:>6.2} {:>6.2}  {:>6.2} {:>7.2}  {}", name, n, m.flatness_db, m.band_flatness_db[0], m.band_flatness_db[1], m.band_flatness_db[2], m.dip_db, m.peak_dbfs,
                m.gates.iter().map(|g| g.code).collect::<Vec<_>>().join(","));
        }
        let flat = |name: &str, n: u32| rows.iter().find(|r| r.0 == pair && r.1.starts_with(name) && r.2 == n).unwrap().3.clone();
        // 16 bars: no flatness warning, no failed gate, and flatter than the recipes that keep two full channels in together
        let st = flat("Staggered", 16);
        assert!(st.flatness_db < transitions::FLATNESS_WARN_DB && st.status != "failed_gate" && st.gates.iter().all(|g| g.code != "flatness"), "{pair}: {:?}", st.gates);
        for other in ["Blend", "BassSwap", "FilterOut"] { assert!(st.flatness_db < flat(other, 16).flatness_db, "{pair}: staggered {:.2} vs {other} {:.2}", st.flatness_db, flat(other, 16).flatness_db); }
        // 32 bars is why the recipe is only offered at 16: the outgoing's mids sit at their floor for half the overlap and the level sags
        assert!(flat("Staggered", 32).flatness_db > transitions::FLATNESS_WARN_DB, "{pair}");
    }
    // the check can fire: some recipe in this set is flagged
    assert!(rows.iter().any(|r| r.3.gates.iter().any(|g| g.code == "flatness")));
}
