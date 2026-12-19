//! Lead/vocal-like activity (analyser 0.4) on the overlap, end to end with the real analyser and the synthetic fixture
//! generator (`sm_fixture --lead`): the per-bar masks follow the voiced bars, the transition estimate reports the seconds in
//! which both tracks have a lead against the fixture's own ground truth, a chord pad and a lead-free track read as zero,
//! manual proposals warn, and the Set Maker's layering stage does not put a vocal tool over a sung passage.
//! Synthetic signals: this tests extraction and arithmetic, not how real vocals read.
mod common;
use common::fixture_tool;
use std::path::PathBuf;
use std::sync::Mutex;
use submotif_host::models::{lead_overlap, LEAD_OVERLAP_MAX_S};
use submotif_host::transitions::{estimate, propose, Junction, ProposeOptions, Recipe};
use submotif_host::{analysis, db::Db, features::TrackModel, library, planner};

fn slots(t: &TrackModel, from: usize, to: usize) -> u32 { t.bars.lead_mask[from..to].iter().map(|m| m.count_ones()).sum() }

#[test]
fn lead_activity_is_measured_vetoed_and_kept_off_layers() {
    let dir = std::env::temp_dir().join(format!("submotif-lead-{}", submotif_host::util::new_id()));
    struct Cleanup(PathBuf);
    impl Drop for Cleanup { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }
    let _c = Cleanup(dir.clone());
    let music = dir.join("music");
    std::fs::create_dir_all(&music).unwrap();
    let full = "intro:16,groove:48,outro:16";
    // VoxA sings bars 24-32 and its outro (64-80), VoxB bars 28-36 and its intro (0-16), Pad holds chords (the polyphonic negative control), Clean has no melody;
    // VoxMain sings through its whole groove; VoxLayer is a full track that sings through its groove; VoxTool is a kick-less
    // percussion tool that carries a vocal, CleanTool is not
    let specs: &[(&str, Vec<&str>)] = &[
        ("VoxA", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "1", "--layout", full, "--lead", "voice:24-32,64-80"]),
        ("VoxB", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "2", "--layout", full, "--lead", "voice:0-16,28-36"]),
        ("Pad", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "3", "--layout", full, "--lead", "chords:24-40"]),
        ("Clean", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "4", "--layout", full]),
        ("VoxMain", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "5", "--layout", "intro:16,groove:80,outro:16", "--lead", "voice:16-96"]),
        ("Tail", vec!["--bpm", "126", "--root", "4", "--minor", "1", "--seed", "6", "--layout", "intro:16,groove:80,outro:16"]),
        ("VoxTail", vec!["--bpm", "126", "--root", "4", "--minor", "1", "--seed", "8", "--layout", "intro:16,groove:80,outro:16", "--lead", "voice:16-96"]),
        ("VoxLayer", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "7", "--layout", "intro:16,groove:64,outro:16", "--lead", "voice:16-80"]),
        ("VoxTool", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "11", "--style", "perc", "--layout", "intro:8,groove:48,outro:8", "--lead", "voice:0-64"]),
        ("CleanTool", vec!["--bpm", "126", "--root", "9", "--minor", "1", "--seed", "12", "--style", "perc", "--layout", "intro:8,groove:48,outro:8"]),
    ];
    for (n, a) in specs {
        let out = music.join(format!("{n}.wav"));
        assert!(std::process::Command::new(fixture_tool()).arg(&out).args(a).stdout(std::process::Stdio::null()).status().unwrap().success());
        std::fs::remove_file(music.join(format!("{n}.wav.truth.json"))).ok();
    }
    let db = Db::open(&dir.join("data")).unwrap();
    let rep = library::import_path(&db, &music).unwrap();
    let db = Mutex::new(db);
    for id in &rep.added { analysis::analyze_asset(&db, id, None).unwrap(); }
    let models = TrackModel::load_all_ready(&db.lock().unwrap()).unwrap();
    let by = |t: &str| models.iter().find(|m| m.title == t).unwrap_or_else(|| panic!("no track titled {t}"));
    assert!(models.iter().all(|m| m.bars.lead_mask.len() == m.bars.start_frame.len() && !m.bars.lead_mask.is_empty()), "analyser 0.4 writes one mask per bar");

    // masks against the fixture truth: ten of sixteen slots per voiced bar (notes for 2.5 of 4 beats), nothing elsewhere
    let (va, vb) = (by("VoxA"), by("VoxB"));
    let n = va.bars.lead_mask.len();
    let (ia, oa) = (slots(va, 24, 32) + slots(va, 64, 80), slots(va, 0, 24) + slots(va, 32, 64) + slots(va, 80, n));
    eprintln!("VoxA: {ia} slots on in the voiced bars (240 expected), {oa} elsewhere");
    assert!((216..=264).contains(&ia) && oa == 0, "VoxA {ia} / {oa}");
    for quiet in ["Clean", "Pad", "Tail", "CleanTool"] { assert_eq!(slots(by(quiet), 0, by(quiet).bars.lead_mask.len()), 0, "{quiet}: a lead-free or polyphonic-pad track reads as no lead"); }
    let vt = by("VoxTool");
    assert!(slots(vt, 0, vt.bars.lead_mask.len()) > 400, "a vocal on a percussion tool is found: {}", slots(vt, 0, vt.bars.lead_mask.len()));

    // overlap seconds: 16 bars from bar 24 on both sides; the voices meet in bars 28-32 (4 bars × 10 slots)
    let slot_s = 60.0 / 126.0 * 4.0 / 16.0;
    let j = Junction { recipe: Recipe::BassSwap, exit_bar: 24, entry_bar: 24, overlap_bars: 16, reveal: submotif_host::transitions::Reveal::Phrase };
    let r = lead_overlap(va, vb, &j, 1.0).unwrap();
    eprintln!("VoxA/VoxB: both {:.2} s (ideal {:.2}), A {:.2} s, B {:.2} s over {:.1} s", r.seconds_both, 40.0 * slot_s, r.seconds_a, r.seconds_b, r.overlap_s);
    assert!((r.seconds_both - 40.0 * slot_s).abs() < 0.15 * 40.0 * slot_s, "both {:.2}", r.seconds_both);
    assert!(r.seconds_both > LEAD_OVERLAP_MAX_S, "a vetoable overlap");
    for q in ["Clean", "Pad"] { assert_eq!(lead_overlap(va, by(q), &j, 1.0).unwrap().seconds_both, 0.0, "{q}"); }
    // the estimate carries it and says so in words
    let e = estimate(va, vb, &j, 1.0, 1.0, 0.06);
    assert!(e.lead.as_ref().is_some_and(|l| l.seconds_both > LEAD_OVERLAP_MAX_S));
    assert!(e.notes.iter().any(|n| n.contains("lead/vocal-like") && n.contains("together")), "{:?}", e.notes);
    // a rate change shortens the same slots (no keylock): 1.04× → 1/1.04 of the seconds
    let fast = lead_overlap(va, vb, &j, 1.04).unwrap();
    assert!((fast.seconds_both - r.seconds_both / 1.04).abs() < 1e-6);
    // manual proposals keep every feasible junction but warn about the vetoable ones
    let props = propose(va, vb, &ProposeOptions { limit: 40, ..Default::default() });
    let flagged = props.iter().filter(|p| p.estimate.lead.as_ref().is_some_and(|l| l.seconds_both > LEAD_OVERLAP_MAX_S)).count();
    eprintln!("propose VoxA→VoxB: {} proposals, {flagged} with > {LEAD_OVERLAP_MAX_S} s of lead on both", props.len());
    assert!(flagged > 0, "the outro of VoxA over the intro of VoxB is among the proposals");
    assert!(props.iter().all(|p| p.issues.iter().any(|i| i.code == "lead_overlap") == p.estimate.lead.as_ref().is_some_and(|l| l.seconds_both > LEAD_OVERLAP_MAX_S)));

    // (finding: the melody on the kick-less VoxTool stops the analyser from qualifying its beat grid, so it is never layer material;
    // the layering check below uses full tracks as layer sources)
    eprintln!("grid qualified: VoxTool {}, CleanTool {}", by("VoxTool").grid_qualified(), by("CleanTool").grid_qualified());
    // layering: three decks. Layer material is any analysed track the brief does not exclude, so every other fixture is excluded here
    let id = |t: &str| by(t).id.clone();
    let brief_for = |main: &[&str], source: &str, limit: serde_json::Value| -> planner::Brief {
        let keep: Vec<String> = main.iter().map(|t| id(t)).chain([id(source)]).collect();
        let others: Vec<String> = models.iter().map(|m| m.id.clone()).filter(|i| !keep.contains(i)).collect();
        serde_json::from_value(serde_json::json!({
            "duration_s": 420.0, "tolerance_s": 120.0, "pool": main.iter().map(|t| id(t)).collect::<Vec<_>>(),
            "start": id(main[0]), "end": null, "master_bpm": null, "recipes": null, "exclude": others,
            "alternatives": 1, "seed": 3, "max_decks": 3, "max_layers": 4, "tools_in_main": false, "lead_overlap_max_s": limit })).unwrap()
    };
    let layers_of = |main: &[&str], source: &str, limit: serde_json::Value| {
        let r = planner::plan(&models, &brief_for(main, source, limit)).unwrap();
        assert_eq!(r.status, "estimated", "{:?}", r.diagnostics);
        r.candidates.into_iter().next().unwrap()
    };
    // seconds of lead on both the layer and the track it sits on, straight from the masks and the schedule (independent of the veto)
    let clash = |c: &planner::Candidate| -> Vec<f64> {
        c.layers.iter().map(|l| {
            let (base, lay) = (models.iter().find(|m| m.id == l.over_asset_id).unwrap(), models.iter().find(|m| m.id == l.asset_id).unwrap());
            let g = c.schedule.segments.iter().find(|g| g.asset_id == base.id && g.out_start <= l.out_start && l.out_start < g.out_end).unwrap();
            let src = g.source_start + (l.out_start - g.out_start) as f64 * g.rate * g.source_rate / c.schedule.rate_hz as f64;
            let kb0 = base.bars.start_frame.iter().position(|&f| f > src - base.bar_frames() / 2.0).unwrap();
            let both: u32 = (0..l.bars as usize).map(|k| (base.bars.lead_mask[kb0 + k] & lay.bars.lead_mask[l.source_bar as usize + k]).count_ones()).sum();
            both as f64 * (4.0 * base.frames_per_beat.unwrap() / base.sample_rate / g.rate / 16.0)
        }).collect()
    };
    // a singing track may sit over the instrumental Tail, never over the singing VoxMain
    let two = layers_of(&["VoxMain", "Tail"], "VoxLayer", serde_json::json!(2.0));
    let seconds = clash(&two);
    eprintln!("VoxMain → Tail with the singing VoxLayer on offer, veto on: {:?} clash seconds {seconds:?}", two.layers.iter().map(|l| (&l.title, &l.over_asset_id == &id("Tail"), l.source_bar)).collect::<Vec<_>>());
    assert!(two.layers.iter().all(|l| l.over_asset_id == id("Tail")), "no singing layer over the singing track");
    assert!(seconds.iter().all(|&x| x <= LEAD_OVERLAP_MAX_S + 1e-9), "{seconds:?}");
    // when both main tracks sing there is no free place for it: vetoed; with the veto lifted it is placed (control)
    let main2 = ["VoxMain", "VoxTail"];
    let clean_on = layers_of(&main2, "Clean", serde_json::json!(2.0));
    let vox_veto = layers_of(&main2, "VoxLayer", serde_json::json!(2.0));
    let vox_free = layers_of(&main2, "VoxLayer", serde_json::Value::Null);
    eprintln!("over two singing tracks — lead-free track: {:?}; singing track, veto on: {:?}, veto lifted: {:?} (clash seconds {:?})",
        clean_on.layers.iter().map(|l| (&l.title, l.source_bar)).collect::<Vec<_>>(), vox_veto.layers.iter().map(|l| (&l.title, l.source_bar)).collect::<Vec<_>>(),
        vox_free.layers.iter().map(|l| (&l.title, l.source_bar)).collect::<Vec<_>>(), clash(&vox_free));
    assert!(!clean_on.layers.is_empty(), "control: a lead-free track is layered over the sung one");
    assert!(vox_veto.layers.is_empty(), "a singing layer is not laid over a sung passage");
    assert!(!vox_free.layers.is_empty() && clash(&vox_free).iter().all(|&x| x > LEAD_OVERLAP_MAX_S), "control: with the veto lifted the same track is placed, and it does clash");
}
