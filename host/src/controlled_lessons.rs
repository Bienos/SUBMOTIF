//! Controlled listening lessons (Set Maker research spec, package 5). Original, deterministic, synthetic 4/4 at
//! 140 BPM, eight bars. Each lesson has two versions that differ in exactly one source parameter; every other
//! voice is bit-identical. The source events are programmed, so the reveal never has to guess what changed, and
//! the tests prove the "only one thing differs" claim by muting the changed voice in both versions.
use serde::Serialize;
use std::path::Path;

use crate::error::Result;
use crate::schedule::WavWriter;

pub const BPM: f64 = 140.0;
pub const BARS: usize = 8;
pub const RATE: u32 = 44100;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Voice { Kick, Bass, Clap, Hat, Perc, Rim }
const ALL_VOICES: [Voice; 6] = [Voice::Kick, Voice::Bass, Voice::Clap, Voice::Hat, Voice::Perc, Voice::Rim];

/// Everything that can differ between two versions of a lesson.
#[derive(Debug, Clone)]
pub struct Spec {
    /// bars (0-based) without a kick
    pub kick_off: Vec<usize>,
    /// kick decay time constant in seconds
    pub kick_tau: f64,
    /// clap lateness in milliseconds
    pub clap_delay_ms: f64,
    /// Optional ghost hats. Only these quiet sixteenths move.
    pub ghost_swing: Option<f64>,
    /// per bar: which perc phrase plays (None = no perc voice at all)
    pub perc: Option<[u8; BARS]>,
    /// 16th-step positions of the rim hits in every bar (empty = no rim voice)
    pub rim_steps: Vec<usize>,
    /// listening trim applied to the whole version, dB (0 = none)
    pub trim_db: f64,
}

impl Spec {
    fn base() -> Spec { Spec { kick_off: vec![], kick_tau: 0.065, clap_delay_ms: 0.0, ghost_swing: None, perc: None, rim_steps: vec![], trim_db: 0.0 } }
}

const PHRASE_X: [usize; 4] = [2, 6, 11, 14];
const PHRASE_Y: [usize; 4] = [3, 7, 10, 15];

fn fpb() -> usize { (RATE as f64 * 60.0 / BPM).round() as usize }
fn step_frame(bar: usize, step: usize) -> usize { bar * 4 * fpb() + step * fpb() / 4 }

/// Which 16th steps carry an event, per voice, for the whole piece (bars × 16).
pub fn lane(spec: &Spec, v: Voice) -> Vec<bool> {
    let mut l = vec![false; BARS * 16];
    for bar in 0..BARS {
        let steps: Vec<usize> = match v {
            Voice::Kick => if spec.kick_off.contains(&bar) { vec![] } else { vec![0, 4, 8, 12] },
            Voice::Bass => vec![2, 6, 10, 14],
            Voice::Clap => vec![4, 12],
            Voice::Hat if spec.ghost_swing.is_some() => (0..16).collect(),
            Voice::Hat => (0..16).step_by(2).collect(),
            Voice::Perc => spec.perc.map_or(vec![], |p| if p[bar] == 0 { PHRASE_X.to_vec() } else { PHRASE_Y.to_vec() }),
            Voice::Rim => spec.rim_steps.clone(),
        };
        for s in steps { l[bar * 16 + s] = true; }
    }
    l
}

fn add(buf: &mut [f32], i: usize, v: f64) { if let Some(x) = buf.get_mut(i) { *x += v as f32; } }
fn tone(buf: &mut [f32], at: usize, hz: f64, tau: f64, len_s: f64, gain: f64) {
    for i in 0..(len_s * RATE as f64) as usize {
        let t = i as f64 / RATE as f64;
        add(buf, at + i, gain * (2.0 * std::f64::consts::PI * hz * t).sin() * (-t / tau).exp());
    }
}

/// Interleaved dual-mono float PCM. `mute` silences voices (used by the tests to prove what differs);
/// `apply_trim` is off only for those tests.
pub fn render(spec: &Spec, mute: &[Voice], apply_trim: bool) -> Vec<f32> {
    let n = fpb() * 4 * BARS;
    let sr = RATE as f64;
    let mut m = vec![0f32; n];
    let on = |v: Voice| !mute.contains(&v);
    let lanes: Vec<(Voice, Vec<bool>)> = ALL_VOICES.iter().map(|&v| (v, lane(spec, v))).collect();
    let lane_of = |v: Voice| &lanes.iter().find(|(x, _)| *x == v).unwrap().1;
    let at = |i: usize| step_frame(i / 16, i % 16);
    if on(Voice::Kick) {
        for (i, _) in lane_of(Voice::Kick).iter().enumerate().filter(|(_, b)| **b) {
            let (s, len) = (at(i), ((spec.kick_tau * 6.0).min(0.5) * sr) as usize);
            let mut ph = 0.0f64;
            for k in 0..len {
                let t = k as f64 / sr;
                ph += 2.0 * std::f64::consts::PI * (48.0 + 90.0 * (-t * 45.0).exp()) / sr;
                add(&mut m, s + k, 0.8 * ph.sin() * (-t / spec.kick_tau).exp());
            }
        }
    }
    if on(Voice::Bass) { for (i, _) in lane_of(Voice::Bass).iter().enumerate().filter(|(_, b)| **b) {
        let s = at(i); let len = fpb() / 2;
        for k in 0..len { add(&mut m, s + k, 0.22 * (2.0 * std::f64::consts::PI * 55.0 * (s + k) as f64 / sr).sin() * (1.0 - k as f64 / len as f64)); }
    } }
    // deterministic noise for clap and hats
    let mut seed: u32 = 0x1234_5678;
    let mut noise = || { seed = seed.wrapping_mul(1664525).wrapping_add(1013904223); ((seed >> 8) as f64 / 8_388_608.0) - 1.0 };
    // The noise generator advances per event, so every voice draws from its own stream to keep muting local.
    if on(Voice::Clap) {
        let delay = (spec.clap_delay_ms / 1000.0 * sr).round() as usize;
        let mut cs: u32 = 0xC1A9_0001;
        for (i, _) in lane_of(Voice::Clap).iter().enumerate().filter(|(_, b)| **b) {
            let s = at(i) + delay;
            for k in 0..(0.12 * sr) as usize { cs = cs.wrapping_mul(1664525).wrapping_add(1013904223); let nz = ((cs >> 8) as f64 / 8_388_608.0) - 1.0; add(&mut m, s + k, 0.25 * nz * (-(k as f64) / sr * 30.0).exp()); }
        }
    }
    if on(Voice::Hat) {
        let mut hs: u32 = 0x4A70_0002;
        for (i, _) in lane_of(Voice::Hat).iter().enumerate().filter(|(_, b)| **b) {
            let ghost = i % 2 == 1;
            let delay = if ghost { (spec.ghost_swing.unwrap_or(0.5) - 0.5) * fpb() as f64 / 2.0 } else { 0.0 };
            let s = at(i) + delay.round() as usize;
            let gain = if ghost { 0.044 } else { 0.07 };
            for k in 0..(0.03 * sr) as usize { hs = hs.wrapping_mul(1664525).wrapping_add(1013904223); let nz = ((hs >> 8) as f64 / 8_388_608.0) - 1.0; add(&mut m, s + k, gain * nz * (-(k as f64) / sr * 120.0).exp()); }
        }
    }
    let _ = &mut noise;
    if on(Voice::Perc) {
        if let Some(p) = spec.perc {
            for (i, _) in lane_of(Voice::Perc).iter().enumerate().filter(|(_, b)| **b) { tone(&mut m, at(i), if p[i / 16] == 0 { 1800.0 } else { 1400.0 }, 0.0125, 0.08, 0.14); }
        }
    }
    if on(Voice::Rim) { for (i, _) in lane_of(Voice::Rim).iter().enumerate().filter(|(_, b)| **b) { tone(&mut m, at(i), 2400.0, 0.008, 0.05, 0.2); } }
    // sustained A-minor chord, one slow swell per bar
    for bar in 0..BARS {
        let s = bar * 4 * fpb();
        for i in 0..4 * fpb() {
            if s + i < n {
                let t = (s + i) as f64 / sr; let g = i as f64 / (4 * fpb()) as f64;
                let env = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * g).cos();
                let v: f64 = [220.0, 261.63, 329.63].iter().map(|f| (2.0 * std::f64::consts::PI * f * t).sin()).sum::<f64>() / 3.0;
                m[s + i] += (0.10 * env * v) as f32;
            }
        }
    }
    // One fixed master gain for every lesson and version. Only an explicit, disclosed trim differs.
    let g = 0.55 * if apply_trim { 10f64.powf(spec.trim_db / 20.0) } else { 1.0 };
    m.iter().flat_map(|x| { let y = ((*x as f64) * g).clamp(-1.0, 1.0) as f32; [y, y] }).collect()
}

/// First bar index (0-based) from which two renders are bit-identical to the end.
pub fn identical_from_bar(a: &[f32], b: &[f32]) -> Option<usize> {
    if a.len() != b.len() { return None; }
    let last = (0..a.len()).rev().find(|&i| a[i].to_bits() != b[i].to_bits());
    Some(last.map_or(0, |i| (i / 2) / (4 * fpb()) + 1))
}

// ------------------------------------------------------------------ manifests

#[derive(Debug, Clone, Serialize)]
pub struct Lane { pub voice: Voice, pub steps: Vec<bool> }

#[derive(Debug, Clone, Serialize)]
pub struct VersionInfo { pub id: &'static str, pub label: &'static str, pub path: String, pub cache_key: String, pub lanes: Vec<Lane>, pub trim_db: f64 }

#[derive(Debug, Clone, Serialize)]
pub struct Manifest {
    pub lesson_id: &'static str,
    pub title: &'static str,
    pub bpm: f64,
    pub bars: usize,
    pub rate_hz: u32,
    pub frames_per_bar: usize,
    /// first bar (0-based) from which both versions are bit-identical; None when identical only outside the changed voice
    pub shared_from_bar: Option<usize>,
    pub versions: [VersionInfo; 2],
    pub changed_voice: Voice,
    pub changed: &'static str,
    pub question: &'static str,
    pub objective_question: &'static str,
    /// id of the version that answers the objective question
    pub objective_answer: &'static str,
    pub explanation: &'static str,
    pub limit: &'static str,
    pub level_policy: &'static str,
    pub transfer: &'static str,
    /// the lesson has a matching exercise on real transitions (Return only)
    pub has_transfer_step: bool,
}

struct Def {
    id: &'static str, title: &'static str,
    a: (&'static str, &'static str, Spec), b: (&'static str, &'static str, Spec),
    changed_voice: Voice, changed: &'static str, question: &'static str, objective_question: &'static str, objective_answer: &'static str,
    explanation: &'static str, limit: &'static str, level_policy: &'static str, transfer: &'static str, has_transfer_step: bool,
}

fn defs() -> Vec<Def> {
    let pat = |p: [u8; BARS]| Spec { perc: Some(p), ..Spec::base() };
    let shuffle = |swing| Spec {
        ghost_swing: Some(swing), rim_steps: vec![3, 7, 9, 15],
        perc: Some([0, 0, 0, 0, 0, 0, 0, 1]), ..Spec::base()
    };
    vec![
        Def { id: "return", title: "Return: keep the landing",
            a: ("kick_continues", "The kick keeps running", Spec::base()),
            b: ("kick_removed_bars_3_4", "The kick drops out for bars 3 and 4", Spec { kick_off: vec![2, 3], ..Spec::base() }),
            changed_voice: Voice::Kick, changed: "Eight kick events are removed across bars 3 and 4 in one version. Nothing else differs.",
            question: "Which return feels stronger?", objective_question: "Which version removes the kick for two bars?", objective_answer: "kick_removed_bars_3_4",
            explanation: "The low end thins out two bars before the new phrase. Both versions are the same waveform from bar 5 onward, so any difference in the arrival is down to what came before it.",
            limit: "A full-track low EQ cut would also remove the bass notes. Only a track with a separate kick can drop the kick alone. There is no correct preference; keeping the continuous version is a valid answer.",
            level_policy: "One fixed gain for both versions.",
            transfer: "On your own music, try a short low-EQ cut on the outgoing deck before the entry and compare it with leaving the lows alone.", has_transfer_step: true },
        Def { id: "pattern", title: "Pattern: how long before the phrase changes",
            a: ("alternating", "Upper phrase changes every bar (X Y X Y …)", pat([0, 1, 0, 1, 0, 1, 0, 1])),
            b: ("two_bar_blocks", "Upper phrase repeats for two bars (X X Y Y …)", pat([0, 0, 1, 1, 0, 0, 1, 1])),
            changed_voice: Voice::Perc, changed: "Only the order of the two upper-phrase bars differs. The lows, clap and hats are identical, and both takes use the same bars the same number of times.",
            question: "Which would you keep for a long hypnotic section?", objective_question: "In which take does the upper phrase repeat for two bars before it changes?", objective_answer: "two_bar_blocks",
            explanation: "Averaging the rhythm over the whole piece cannot tell these apart, because both takes contain the same bars. Order is what you hear: a two-bar answer feels different from a one-bar one.",
            limit: "The durations are teaching values, not an optimal number of bars for techno.",
            level_policy: "One fixed gain for both versions.",
            transfer: "Keep the low pulse steady and change how long the upper phrase runs before it answers.", has_transfer_step: false },
        Def { id: "pulse", title: "Pulse: how long the kick rings",
            a: ("short_kick", "Short kick (65 ms decay)", Spec::base()),
            b: ("long_kick", "Long kick (142 ms decay), −2.05 dB trim", Spec { kick_tau: 0.142, trim_db: -2.05, ..Spec::base() }),
            changed_voice: Voice::Kick, changed: "Only the kick's decay time differs, plus a disclosed −2.05 dB listening trim on the long-kick take because it is louder.",
            question: "Can you hear the offbeat bass between the kicks?", objective_question: "In which take does the kick ring longer?", objective_answer: "long_kick",
            explanation: "A longer kick tail runs into the offbeat bass note and can hide it, even though pitch and tempo are unchanged. Shortening an isolated kick, or handing the low end to one deck earlier, gives the bass room.",
            limit: "Whole-mix measurements cannot tell you how long a particular kick rings; this is a source parameter you only know in a generated or isolated voice.",
            level_policy: "The long-kick take is trimmed by −2.05 dB (its integrated loudness is higher). Toggle by ear; the trim is a listening aid, not a mix instruction.",
            transfer: "On a stereo file, shorten the low end by lowering the outgoing low EQ slightly earlier.", has_transfer_step: false },
        Def { id: "timing", title: "Timing: one attack or two",
            a: ("clap_on_kick", "Clap lands with the beat", Spec::base()),
            b: ("clap_late", "Clap 47 ms late", Spec { clap_delay_ms: 47.0, ..Spec::base() }),
            changed_voice: Voice::Clap, changed: "Only the clap's timing differs: 47 ms later in one take. The kick, bass and hats do not move.",
            question: "One backbeat or two attacks?", objective_question: "In which take is the clap late?", objective_answer: "clap_late",
            explanation: "A late layer on an isolated clap is heard as a separate event or a smear, depending on the sounds. A whole-mix timing statistic cannot say which layer was late.",
            limit: "47 ms is a teaching value. What counts as 'two events' varies with the sounds; there is no universal threshold.",
            level_policy: "One fixed gain for both versions.",
            transfer: "Adjust only the isolated layer, keeping the main grid fixed.", has_transfer_step: false },
        Def { id: "rhythm", title: "Rhythm: where it pushes",
            a: ("rim_with_hats", "Four rim hits share the hats' steps", Spec { rim_steps: vec![0, 4, 8, 12], ..Spec::base() }),
            b: ("rim_off_hats", "Three of those hits move off the hats", Spec { rim_steps: vec![0, 5, 9, 13], ..Spec::base() }),
            changed_voice: Voice::Rim, changed: "Three of the four rim hits move to steps the hats do not use. Level is almost unchanged.",
            question: "Where does the rhythm push?", objective_question: "In which take do all the rim hits sit on the same steps as the hats?", objective_answer: "rim_with_hats",
            explanation: "Moving rim hits off the hats' steps adds syncopation without changing level. Neither is correct: reinforcing the hats and answering them do different jobs.",
            limit: "A syncopation number does not decide which rhythm is better, and the answer can change with the other drums and your goal.",
            level_policy: "One fixed gain for both versions.",
            transfer: "Choose between reinforcing the hats and answering them for the job the transition has to do.", has_transfer_step: false },
        Def { id: "hardgroove", title: "Hardgroove · hear the hats lean back",
            a: ("straight_hats", "Straight hats · 50%", shuffle(0.50)),
            b: ("swung_hats", "Swung hats · 56%", shuffle(0.56)),
            changed_voice: Voice::Hat, changed: "Only the quiet sixteenths move, about 13 ms later at 140 BPM. The two grids show the same steps.",
            question: "Which groove would you keep under a long mix?", objective_question: "Which take delays the quiet hats?", objective_answer: "swung_hats",
            explanation: "Tap the kick. Listen between two bass notes for the soft hat leaning towards the next accent. The rim answers the percussion in both takes, and the phrase changes in bar eight.",
            limit: "56% is one example. Different patterns can feel better straight.",
            level_policy: "Both takes use identical velocities and master gain.",
            transfer: "Try Hardgroove in Set Maker. Preview a transition and listen for high accents filling gaps while the low pulse stays steady.", has_transfer_step: false },
    ]
}

/// Writes both versions of every lesson into `dir` (content-addressed names) and returns the manifests.
pub fn build_all(dir: &Path) -> Result<Vec<Manifest>> {
    std::fs::create_dir_all(dir)?;
    let mut out = Vec::new();
    for d in defs() {
        let mut vs = Vec::new();
        let mut pcms = Vec::new();
        for (id, label, spec) in [&d.a, &d.b] {
            let pcm = render(spec, &[], true);
            let bytes: Vec<u8> = pcm.iter().flat_map(|x| x.to_le_bytes()).collect();
            let key = crate::util::sha256_bytes(&bytes);
            let path = dir.join(format!("lesson-{}.wav", &key[..24]));
            if !path.exists() { let mut w = WavWriter::create(&path, RATE)?; w.write(&pcm)?; w.finish()?; }
            vs.push(VersionInfo { id, label, path: path.to_string_lossy().into_owned(), cache_key: key,
                lanes: ALL_VOICES.iter().map(|&v| Lane { voice: v, steps: lane(spec, v) }).filter(|l| l.steps.iter().any(|b| *b)).collect(), trim_db: spec.trim_db });
            pcms.push(pcm);
        }
        let shared = identical_from_bar(&pcms[0], &pcms[1]).filter(|&b| b < BARS);
        let [a, b]: [VersionInfo; 2] = vs.try_into().unwrap();
        out.push(Manifest { lesson_id: d.id, title: d.title, bpm: BPM, bars: BARS, rate_hz: RATE, frames_per_bar: fpb() * 4, shared_from_bar: shared, versions: [a, b],
            changed_voice: d.changed_voice, changed: d.changed, question: d.question, objective_question: d.objective_question, objective_answer: d.objective_answer,
            explanation: d.explanation, limit: d.limit, level_policy: d.level_policy, transfer: d.transfer, has_transfer_step: d.has_transfer_step });
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rendering_is_deterministic_and_finite() {
        for d in defs() {
            for (_, _, s) in [&d.a, &d.b] {
                let x = render(s, &[], true);
                assert_eq!(x, render(s, &[], true), "{}", d.id);
                assert!(x.iter().all(|v| v.is_finite() && v.abs() <= 1.0), "{}", d.id);
            }
        }
    }

    #[test]
    fn exactly_one_voice_differs() {
        for d in defs() {
            let (a, b) = (render(&d.a.2, &[d.changed_voice], false), render(&d.b.2, &[d.changed_voice], false));
            assert!(a == b, "{}: with the changed voice muted the takes must be bit-identical", d.id);
            let (a, b) = (render(&d.a.2, &[], false), render(&d.b.2, &[], false));
            assert!(a != b, "{}: the changed voice must audibly differ", d.id);
        }
    }

    #[test]
    fn return_is_identical_from_bar_five() {
        let d = &defs()[0];
        let (a, b) = (render(&d.a.2, &[], true), render(&d.b.2, &[], true));
        assert_eq!(identical_from_bar(&a, &b), Some(4));
        assert_eq!(lane(&d.a.2, Voice::Kick).iter().filter(|x| **x).count() - lane(&d.b.2, Voice::Kick).iter().filter(|x| **x).count(), 8, "eight kick events removed");
        assert!(lane(&d.b.2, Voice::Kick)[32..64].iter().all(|x| !x));
    }

    #[test]
    fn pattern_takes_use_the_same_bars_equally() {
        let (a, b) = (&defs()[1].a.2, &defs()[1].b.2);
        let count = |s: &Spec, k: u8| s.perc.unwrap().iter().filter(|x| **x == k).count();
        assert_eq!((count(a, 0), count(a, 1)), (count(b, 0), count(b, 1)));
        assert_ne!(a.perc, b.perc);
        // and no whole bar is shared except where the order happens to agree
        let (la, lb) = (lane(a, Voice::Perc), lane(b, Voice::Perc));
        assert_eq!(la.iter().filter(|x| **x).count(), lb.iter().filter(|x| **x).count());
    }

    #[test]
    fn level_policy_matches_the_trim() {
        for d in defs() {
            for (_, _, s) in [&d.a, &d.b] { assert!(s.trim_db == 0.0 || d.id == "pulse"); }
        }
        let p = &defs()[2];
        let (la, lb) = (render(&p.a.2, &[], true), render(&p.b.2, &[], true));
        let rms = |x: &[f32]| (x.iter().map(|v| (*v as f64).powi(2)).sum::<f64>() / x.len() as f64).sqrt();
        let diff = 20.0 * (rms(&lb) / rms(&la)).log10();
        assert!(diff.abs() < 3.0, "trim keeps the two takes within 3 dB ({diff:.2})");
    }

    #[test]
    fn rim_and_clap_changes_are_what_the_manifest_says() {
        let r = &defs()[4];
        let (la, lb) = (lane(&r.a.2, Voice::Rim), lane(&r.b.2, Voice::Rim));
        let hats = lane(&r.a.2, Voice::Hat);
        assert!(la.iter().zip(&hats).all(|(r, h)| !*r || *h), "A: every rim hit shares a hat step");
        assert_eq!((0..16).filter(|&i| lb[i] && !hats[i]).count(), 3, "B: three rim hits move off the hats");
        assert_eq!(defs()[3].b.2.clap_delay_ms, 47.0);
    }
}
