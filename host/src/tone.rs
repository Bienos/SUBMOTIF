//! "Make it darker / brighter" as a local mix change (ADR-070): a high-shelf offset on the selected track's solo part,
//! ramped in over one bar and out over the last bar. Handovers keep their own EQ moves. The automation is owned by
//! `tone{placement}`, so other tracks' locked material is untouched and asking again replaces the earlier change.
//! Compare renders the same window before/after and measures the high-frequency change; Keep commits one revision.
use crate::db::Db;
use crate::error::{HostError, Result};
use crate::features::TrackModel;
use crate::landing::Variant;
use crate::project::{self, Snapshot};
use crate::schedule::{ramp, Automation, Control, Curve};
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;

pub const DARKER_DB: f64 = -6.0;
pub const BRIGHTER_DB: f64 = 3.0;

pub fn check_delta(d: f64) -> Result<()> {
    if d == DARKER_DB || d == BRIGHTER_DB { Ok(()) } else { Err(HostError::invalid("tone change must be darker (−6 dB) or brighter (+3 dB)")) }
}

#[derive(Debug, Clone, Serialize)]
pub struct TonePlan { pub delta_db: f64, pub deck: u16, pub from_frame: i64, pub to_frame: i64, pub replaces_earlier: bool, #[serde(skip)] pub snapshot: Snapshot }

fn value_at(auto: &[Automation], deck: u16, frame: i64, skip_owner: &str) -> f64 {
    auto.iter().filter(|a| a.control == Control::EqHi && a.target == deck && a.frame <= frame && a.owner != skip_owner)
        .max_by_key(|a| a.frame).map(|a| a.value).unwrap_or(0.0)
}

pub fn plan(snap: &Snapshot, placement_id: &str, delta_db: f64) -> Result<TonePlan> {
    check_delta(delta_db)?;
    let p = snap.placements.iter().find(|p| p.id == placement_id).ok_or_else(|| HostError::not_found("placement"))?;
    if snap.locks.iter().any(|l| l.placement_ids.contains(&p.id)) { return Err(HostError::conflict(format!("'{}' is locked; unlock it to change its tone", p.title))); }
    let main: Vec<_> = snap.schedule.segments.iter().filter(|s| s.deck < 2).collect();
    let gi = main.iter().position(|s| s.id == placement_id).ok_or_else(|| HostError::not_found("placement segment"))?;
    let g = main[gi];
    let fs = snap.schedule.rate_hz as f64;
    let bpm = snap.master_bpm.ok_or_else(|| HostError::invalid("The set has no master tempo."))?;
    let bar = (4.0 * 60.0 / bpm * fs).round() as i64;
    let solo0 = main.iter().filter(|o| o.out_start < g.out_start).map(|o| o.out_end).max().unwrap_or(g.out_start).max(g.out_start);
    let solo1 = main.get(gi + 1).map(|n| n.out_start).unwrap_or(g.out_end).min(g.out_end);
    if solo1 - solo0 < 4 * bar { return Err(HostError::invalid(format!("'{}' plays alone for less than 4 bars; there is no solo part to change.", p.title))); }
    let owner = format!("tone{placement_id}");
    let mut out = snap.clone();
    let before = out.schedule.automation.len();
    out.schedule.automation.retain(|a| a.owner != owner);
    let replaces_earlier = out.schedule.automation.len() != before;
    if out.schedule.automation.iter().any(|a| a.control == Control::EqHi && a.target == g.deck && a.frame > solo0 && a.frame < solo1) {
        return Err(HostError::invalid("This part already has high-EQ moves of its own; a tone change is not offered here."));
    }
    let v0 = value_at(&out.schedule.automation, g.deck, solo0, &owner);
    let v1 = value_at(&out.schedule.automation, g.deck, solo1 - bar, &owner);
    let (lo, hi) = Control::EqHi.range();
    let a = &mut out.schedule.automation;
    ramp(a, &owner, g.deck, Control::EqHi, solo0, solo0 + bar, v0, (v0 + delta_db).clamp(lo, hi), Curve::Linear);
    ramp(a, &owner, g.deck, Control::EqHi, solo1 - bar, solo1, (v1 + delta_db).clamp(lo, hi), v1, Curve::Linear);
    let gen = out.generator.as_object_mut().map(|o| o.entry("tone_edits").or_insert_with(|| serde_json::json!({})));
    if let Some(t) = gen.and_then(|t| t.as_object_mut()) { t.insert(placement_id.into(), delta_db.into()); }
    Ok(TonePlan { delta_db, deck: g.deck, from_frame: solo0, to_frame: solo1, replaces_earlier, snapshot: out })
}

/// RMS level (dB) of a first-difference signal: a crude high-pass that tracks the top of the spectrum.
fn high_db(lr: &[f32]) -> f64 {
    let n = lr.len() / 2;
    if n < 2 { return -200.0; }
    let mut acc = 0.0f64;
    for i in 1..n {
        let d = 0.5 * ((lr[2 * i] - lr[2 * i - 2]) as f64 + (lr[2 * i + 1] - lr[2 * i - 1]) as f64);
        acc += d * d;
    }
    10.0 * (acc / (n - 1) as f64 + 1e-20).log10()
}

#[derive(Debug, Clone, Serialize)]
pub struct ToneComparison { pub plan: TonePlan, pub window_start_frame: i64, pub rate_hz: u32, pub versions: [Variant; 2], pub measured_high_change_db: f64 }

pub fn compare(db: &Mutex<Db>, cache_dir: &Path, snap: &Snapshot, models: &[TrackModel], placement_id: &str, delta_db: f64) -> Result<ToneComparison> {
    let plan = plan(snap, placement_id, delta_db)?;
    let fs = snap.schedule.rate_hz;
    let bar = (4.0 * 60.0 / snap.master_bpm.unwrap() * fs as f64).round() as i64;
    let w0 = (plan.from_frame - 2 * bar).max(0);
    let w1 = (plan.from_frame + 16 * bar).min(plan.to_frame);
    let (a, xa) = crate::take_layer::render_window(db, cache_dir, models, "tone_before", &snap.schedule, (w0, w1), 8 * bar, (plan.from_frame, w1), bar)?;
    let (b, xb) = crate::take_layer::render_window(db, cache_dir, models, "tone_after", &plan.snapshot.schedule, (w0, w1), 8 * bar, (plan.from_frame, w1), bar)?;
    // measured on the held part (after the 1-bar ramp)
    let h0 = ((plan.from_frame + bar - w0).max(0) as usize * 2).min(xa.len());
    let measured = high_db(&xb[h0.min(xb.len())..]) - high_db(&xa[h0..]);
    Ok(ToneComparison { plan, window_start_frame: w0, rate_hz: fs, versions: [a, b], measured_high_change_db: measured })
}

pub fn keep(db: &Db, project_id: &str, base_rev: &str, placement_id: &str, delta_db: f64) -> Result<String> {
    let (head, snap) = project::head(db, project_id)?;
    if head != base_rev { return Err(HostError::conflict("The set changed since this comparison was made; compare again.")); }
    let p = plan(&snap, placement_id, delta_db)?;
    project::commit(db, project_id, Some(base_rev), &p.snapshot, "user", &format!("tone {placement_id} {delta_db:+} dB high shelf on its solo part"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn high_band_measure_tracks_brightness() {
        let tone = |hz: f64| -> Vec<f32> { (0..48_000).flat_map(|i| { let v = (0.3 * (2.0 * std::f64::consts::PI * hz * i as f64 / 48_000.0).sin()) as f32; [v, v] }).collect() };
        assert!(high_db(&tone(8000.0)) - high_db(&tone(200.0)) > 25.0);
        assert!(check_delta(-6.0).is_ok() && check_delta(3.0).is_ok() && check_delta(-20.0).is_err());
    }
}
