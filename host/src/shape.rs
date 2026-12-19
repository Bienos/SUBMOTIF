//! Drawn Anticipation shape (ADR-068 E4): the surprise (and optionally uncertainty) the user wants over a
//! set, as points along the set (0 = start, 1 = end). The planner prefers handovers whose model surprise
//! follows the line, weighted by `influence` (0 = off: plans are exactly as without a shape).
//! Presets are editable starting points, not laws. Pinned ranges keep their points when a preset is applied.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct TargetPoint {
    /// position in the set, 0..1
    pub x: f64,
    /// wanted model surprise, 0..1
    pub surprise: f64,
    /// wanted model uncertainty, 0..1 (None = no preference)
    #[serde(default)]
    pub uncertainty: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ExpectationTarget {
    pub points: Vec<TargetPoint>,
    /// ranges of x (0..1) whose points are kept when a preset is applied
    #[serde(default)]
    pub pinned: Vec<(f64, f64)>,
    /// 0 = shape shown but ignored by the planner … 1 = strongest
    #[serde(default = "d_influence")]
    pub influence: f64,
}
fn d_influence() -> f64 { 0.5 }

pub const MAX_POINTS: usize = 64;
pub const PRESETS: [&str; 4] = ["hypnotic", "journey", "exploratory", "warm_up"];

/// Preset shapes (spec §4.3). Starting points only; every point can be moved.
pub fn preset(name: &str) -> Option<Vec<TargetPoint>> {
    let p = |x: f64, s: f64, u: Option<f64>| TargetPoint { x, surprise: s, uncertainty: u };
    Some(match name {
        // low surprise throughout, with small surprises allowed
        "hypnotic" => vec![p(0.0, 0.1, Some(0.15)), p(0.5, 0.12, Some(0.15)), p(1.0, 0.1, Some(0.15))],
        // uncertainty rises into each peak, then a clear surprise lands
        "journey" => vec![p(0.0, 0.1, Some(0.2)), p(0.3, 0.2, Some(0.5)), p(0.45, 0.6, Some(0.3)), p(0.55, 0.2, Some(0.25)),
                          p(0.75, 0.25, Some(0.6)), p(0.85, 0.7, Some(0.3)), p(1.0, 0.2, Some(0.2))],
        // keeps the music open, surprises vary
        "exploratory" => vec![p(0.0, 0.3, Some(0.5)), p(0.25, 0.6, Some(0.6)), p(0.5, 0.4, Some(0.6)), p(0.75, 0.7, Some(0.6)), p(1.0, 0.4, Some(0.5))],
        // settles in, slowly opens up
        "warm_up" => vec![p(0.0, 0.08, Some(0.2)), p(0.6, 0.2, Some(0.35)), p(1.0, 0.35, Some(0.5))],
        _ => return None,
    })
}

impl ExpectationTarget {
    /// Clamps values, sorts by x, drops duplicates and limits the number of points (untrusted input).
    pub fn sanitised(mut self) -> ExpectationTarget {
        let c = |v: f64| if v.is_finite() { v.clamp(0.0, 1.0) } else { 0.0 };
        self.points.retain(|p| p.x.is_finite() && p.surprise.is_finite());
        for p in &mut self.points { p.x = c(p.x); p.surprise = c(p.surprise); p.uncertainty = p.uncertainty.filter(|u| u.is_finite()).map(c); }
        self.points.sort_by(|a, b| a.x.partial_cmp(&b.x).unwrap());
        self.points.dedup_by(|a, b| (a.x - b.x).abs() < 1e-6);
        self.points.truncate(MAX_POINTS);
        self.pinned.retain(|r| r.0.is_finite() && r.1.is_finite());
        for r in &mut self.pinned { *r = (c(r.0.min(r.1)), c(r.0.max(r.1))); }
        self.pinned.truncate(MAX_POINTS);
        self.influence = c(self.influence);
        self
    }

    /// Wanted (surprise, uncertainty) at x by linear interpolation; None without points.
    pub fn at(&self, x: f64) -> Option<(f64, Option<f64>)> {
        let ps = &self.points;
        let first = ps.first()?;
        if x <= first.x { return Some((first.surprise, first.uncertainty)); }
        let last = ps.last().unwrap();
        if x >= last.x { return Some((last.surprise, last.uncertainty)); }
        let i = ps.partition_point(|p| p.x <= x);
        let (a, b) = (ps[i - 1], ps[i]);
        let t = if b.x > a.x { (x - a.x) / (b.x - a.x) } else { 0.0 };
        let u = match (a.uncertainty, b.uncertainty) { (Some(ua), Some(ub)) => Some(ua + (ub - ua) * t), (u, None) | (None, u) => u };
        Some((a.surprise + (b.surprise - a.surprise) * t, u))
    }

    fn pinned_at(&self, x: f64) -> bool { self.pinned.iter().any(|r| x >= r.0 - 1e-9 && x <= r.1 + 1e-9) }

    /// Replaces the shape with a preset, keeping every pinned range exactly as it was (its points, plus
    /// the line's values at the range edges so the pinned part keeps its shape).
    pub fn apply_preset(&self, name: &str) -> Option<ExpectationTarget> {
        let fresh = preset(name)?;
        let mut pts: Vec<TargetPoint> = fresh.into_iter().filter(|p| !self.pinned_at(p.x)).collect();
        for r in &self.pinned {
            for x in [r.0, r.1] {
                if let Some((s, u)) = self.at(x) { pts.push(TargetPoint { x, surprise: s, uncertainty: u }); }
            }
            pts.extend(self.points.iter().filter(|p| p.x > r.0 && p.x < r.1).copied());
        }
        Some(ExpectationTarget { points: pts, pinned: self.pinned.clone(), influence: self.influence }.sanitised())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pinned_ranges_survive_a_new_preset() {
        let t = ExpectationTarget { points: preset("journey").unwrap(), pinned: vec![(0.4, 0.6)], influence: 0.5 };
        let before: Vec<(f64, Option<(f64, Option<f64>)>)> = (40..=60).map(|i| i as f64 / 100.0).map(|x| (x, t.at(x))).collect();
        let h = t.apply_preset("hypnotic").unwrap();
        for (x, v) in before {
            let (a, b) = (v.unwrap(), h.at(x).unwrap());
            assert!((a.0 - b.0).abs() < 1e-9, "pinned surprise at {x}: {a:?} vs {b:?}");
        }
        // outside the pin the preset's own points apply (the line slopes from them into the pinned part)
        assert!((h.at(0.0).unwrap().0 - 0.1).abs() < 1e-9 && (h.at(1.0).unwrap().0 - 0.1).abs() < 1e-9, "outside the pin the preset applies");
        assert!(h.points.iter().any(|p| p.x == 0.0) && h.points.iter().any(|p| p.x == 1.0));
        assert_eq!(h.pinned, t.pinned);
    }

    #[test]
    fn sanitising_untrusted_shapes() {
        let t = ExpectationTarget { points: vec![
            TargetPoint { x: 2.0, surprise: -1.0, uncertainty: Some(f64::NAN) },
            TargetPoint { x: 0.5, surprise: f64::INFINITY, uncertainty: None },
            TargetPoint { x: 0.1, surprise: 0.4, uncertainty: Some(0.3) }], pinned: vec![(0.9, 0.2)], influence: 7.0 }.sanitised();
        assert_eq!(t.points.len(), 2);
        assert_eq!((t.points[0].x, t.points[1].x, t.points[1].surprise, t.points[1].uncertainty), (0.1, 1.0, 0.0, None));
        assert_eq!((t.pinned[0], t.influence), ((0.2, 0.9), 1.0));
        assert!((t.at(0.55).unwrap().0 - 0.2).abs() < 1e-9);
    }
}
