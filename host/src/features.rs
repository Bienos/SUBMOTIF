//! In-memory musical model of one analysed asset (current head revisions only).
//! Unknown values stay `None`; nothing is imputed.
use crate::db::Db;
use crate::error::{HostError, Result};
use rusqlite::OptionalExtension;
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Serialize)]
pub struct Segment { pub start_bar: i64, pub end_bar: i64, pub label: String, pub energy_db: f64, pub kick_ratio: f64 }

#[derive(Debug, Clone, Serialize)]
pub struct CuePoint { pub bar: i64, pub frame: f64, pub role: String, pub score: f64 }

#[derive(Debug, Clone, Serialize)]
pub struct Passage {
    pub start_bar: i64, pub end_bar: i64, pub energy_db: f64, pub start_energy_db: f64, pub end_energy_db: f64,
    pub kick_ratio: f64, pub foundation: f64, pub percussion: f64, pub texture: f64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Bars {
    pub start_frame: Vec<f64>, pub rms_db: Vec<f64>, pub low_db: Vec<f64>, pub lowmid_db: Vec<f64>, pub mid_db: Vec<f64>,
    pub high_db: Vec<f64>, pub hat_activity: Vec<f64>, pub kick_on: Vec<bool>, pub centroid_hz: Vec<f64>,
    /// Analysis v2 (empty for older analyses): 16-step accents (0..1), syncopation, onsets/beat, Bark dB.
    pub accent_low: Vec<[f32; 16]>, pub accent_high: Vec<[f32; 16]>, pub syncopation: Vec<f64>, pub onsets_per_beat: Vec<f64>,
    pub bark_db: Vec<[f32; 24]>, pub novelty: Vec<f64>,
    /// Analyser 0.3 (empty for older analyses): per-bar pitch-class profile (rows sum to ≈ 1, or 0 without tonal peaks) and the
    /// share of each bar's frames that had a tonal peak. Key is judged on the overlapping bars from these (models::overlap_tonal).
    pub chroma: Vec<[f32; 12]>, pub tonal_share: Vec<f64>,
    /// Analyser 0.4 (empty for older analyses): per bar, one bit per 16th (bit 0 = first) set while a lead/vocal-like line
    /// (one dominant harmonic line above the bass range, a heuristic, not a singing-voice detector) sounds.
    pub lead_mask: Vec<u16>,
}

/// Track-level groove summary (analysis v2); activity proxies, not instrument identification.
#[derive(Debug, Clone, Default, Serialize)]
pub struct Groove {
    pub low_pattern: [f64; 16], pub high_pattern: [f64; 16], pub syncopation: f64,
    pub low_onsets_per_beat: f64, pub high_onsets_per_beat: f64,
    pub microtiming_sd_ms: Option<f64>, pub swing_ms: Option<f64>,
    /// mean bar-to-bar similarity at lags 1, 2, 4, 8, 16 bars
    pub recurrence: [f64; 5],
}

fn rows<const N: usize>(v: &Value) -> Vec<[f32; N]> {
    v.as_array().map(|a| a.iter().map(|r| {
        let mut out = [0f32; N];
        if let Some(x) = r.as_array() { for (i, e) in x.iter().take(N).enumerate() { out[i] = e.as_f64().unwrap_or(0.0) as f32; } }
        out
    }).collect()).unwrap_or_default()
}
fn fixed<const N: usize>(v: &Value) -> [f64; N] {
    let mut out = [0f64; N];
    if let Some(x) = v.as_array() { for (i, e) in x.iter().take(N).enumerate() { out[i] = e.as_f64().unwrap_or(f64::NAN); } }
    out
}

#[derive(Debug, Clone, Serialize)]
pub struct TrackModel {
    pub id: String,
    /// derived stem: the asset it was separated from (research builds only; ADR-060)
    pub stem_of: Option<String>,
    pub sha256: String,
    pub title: String,
    pub artist: Option<String>,
    pub sample_rate: f64,
    pub frames: f64,
    pub grid_id: Option<String>,
    pub analysis_id: Option<String>,
    pub grid_status: String,
    pub grid_confidence: f64,
    pub bpm: Option<f64>,
    pub frames_per_beat: Option<f64>,
    #[serde(skip)]
    pub beats: Vec<f64>,
    #[serde(skip)]
    pub beat_in_bar: Vec<i32>,
    pub key: Option<String>,
    pub camelot: Option<String>,
    pub key_confidence: Option<f64>,
    pub lufs: Option<f64>,
    pub true_peak_dbtp: Option<f64>,
    pub lra: Option<f64>,
    pub centroid_hz: Option<f64>,
    pub low_share: Option<f64>,
    pub stereo_correlation: Option<f64>,
    #[serde(skip)]
    pub bars: Bars,
    /// None for tracks analysed before analysis v2 (re-analysis fills it).
    pub groove: Option<Groove>,
    /// Track-relative tension proxy per bar (models::tension_curve), empty when unavailable.
    #[serde(skip)]
    pub tension: Vec<f64>,
    pub segments: Vec<Segment>,
    pub cues: Vec<CuePoint>,
    pub passages: Vec<Passage>,
}

fn arr_f(v: &Value) -> Vec<f64> { v.as_array().map(|a| a.iter().map(|x| x.as_f64().unwrap_or(f64::NAN)).collect()).unwrap_or_default() }

impl TrackModel {
    /// Builds a model from the analyser summary JSON plus the head grid.
    pub fn from_summary(id: &str, sha: &str, title: &str, artist: Option<String>, s: &Value, grid: Option<&crate::analysis::GridInfo>) -> TrackModel {
        let b = &s["bars"];
        let bars = Bars {
            start_frame: arr_f(&b["start_frame"]), rms_db: arr_f(&b["rms_db"]), low_db: arr_f(&b["low_db"]),
            lowmid_db: arr_f(&b["lowmid_db"]), mid_db: arr_f(&b["mid_db"]), high_db: arr_f(&b["high_db"]),
            hat_activity: arr_f(&b["hat_activity"]), centroid_hz: arr_f(&b["centroid_hz"]),
            kick_on: b["kick_on"].as_array().map(|a| a.iter().map(|x| x.as_i64() == Some(1)).collect()).unwrap_or_default(),
            accent_low: rows::<16>(&b["accent_low"]), accent_high: rows::<16>(&b["accent_high"]),
            syncopation: arr_f(&b["syncopation"]), onsets_per_beat: arr_f(&b["onsets_per_beat"]),
            bark_db: rows::<24>(&b["bark_db"]), novelty: arr_f(&b["novelty"]),
            chroma: rows::<12>(&b["chroma"]), tonal_share: arr_f(&b["tonal_share"]),
            lead_mask: b["lead_mask"].as_array().map(|a| a.iter().map(|x| x.as_u64().unwrap_or(0).min(0xFFFF) as u16).collect()).unwrap_or_default(),
        };
        let gv = &s["groove"];
        let groove = gv.is_object().then(|| Groove {
            low_pattern: fixed::<16>(&gv["low_pattern"]), high_pattern: fixed::<16>(&gv["high_pattern"]),
            syncopation: gv["syncopation"].as_f64().unwrap_or(0.0),
            low_onsets_per_beat: gv["low_onsets_per_beat"].as_f64().unwrap_or(0.0), high_onsets_per_beat: gv["high_onsets_per_beat"].as_f64().unwrap_or(0.0),
            microtiming_sd_ms: gv["microtiming_sd_ms"].as_f64(), swing_ms: gv["swing_ms"].as_f64(),
            recurrence: fixed::<5>(&gv["recurrence"]),
        });
        let segments = s["structure"]["segments"].as_array().into_iter().flatten().map(|g| Segment {
            start_bar: g["start_bar"].as_i64().unwrap_or(0), end_bar: g["end_bar"].as_i64().unwrap_or(0),
            label: g["label"].as_str().unwrap_or("").into(), energy_db: g["energy_db"].as_f64().unwrap_or(f64::NAN),
            kick_ratio: g["kick_ratio"].as_f64().unwrap_or(f64::NAN),
        }).collect();
        let cues = s["cues"].as_array().into_iter().flatten().filter_map(|c| Some(CuePoint {
            bar: c["bar"].as_i64()?, frame: c["frame"].as_f64()?, role: c["role"].as_str()?.into(), score: c["score"].as_f64().unwrap_or(0.0),
        })).collect();
        let passages = s["passages"].as_array().into_iter().flatten().filter_map(|p| Some(Passage {
            start_bar: p["start_bar"].as_i64()?, end_bar: p["end_bar"].as_i64()?, energy_db: p["energy_db"].as_f64()?,
            start_energy_db: p["start_energy_db"].as_f64().unwrap_or(f64::NAN), end_energy_db: p["end_energy_db"].as_f64().unwrap_or(f64::NAN),
            kick_ratio: p["kick_ratio"].as_f64().unwrap_or(f64::NAN), foundation: p["roles"]["foundation"].as_f64().unwrap_or(f64::NAN),
            percussion: p["roles"]["percussion"].as_f64().unwrap_or(f64::NAN), texture: p["roles"]["texture"].as_f64().unwrap_or(f64::NAN),
        })).collect();
        let mut t = TrackModel {
            id: id.into(), stem_of: None, sha256: sha.into(), title: title.into(), artist,
            sample_rate: s["decode"]["sample_rate"].as_f64().unwrap_or(0.0), frames: s["decode"]["frames"].as_f64().unwrap_or(0.0),
            grid_id: grid.map(|g| g.id.clone()), analysis_id: None,
            grid_status: grid.map(|g| g.status.clone()).unwrap_or_else(|| "unknown".into()),
            grid_confidence: grid.map(|g| g.confidence).unwrap_or(0.0),
            bpm: grid.and_then(|g| g.bpm), frames_per_beat: grid.and_then(|g| g.frames_per_beat),
            beats: grid.map(|g| g.beats.clone()).unwrap_or_default(), beat_in_bar: grid.map(|g| g.beat_in_bar.clone()).unwrap_or_default(),
            key: s["key"]["name"].as_str().map(String::from), camelot: s["key"]["camelot"].as_str().map(String::from),
            key_confidence: s["key"]["confidence"].as_f64(), lufs: s["loudness"]["integrated_lufs"].as_f64(), true_peak_dbtp: s["loudness"]["true_peak_dbtp"].as_f64(),
            lra: s["loudness"]["lra_lu"].as_f64(), centroid_hz: s["spectral"]["centroid_hz"].as_f64(),
            low_share: s["spectral"]["low_share"].as_f64(), stereo_correlation: s["stereo"]["correlation"].as_f64(),
            bars, groove, segments, cues, passages, tension: vec![],
        };
        t.tension = crate::models::tension_curve(&t).unwrap_or_default();
        t
    }

    pub fn load(db: &Db, asset_id: &str) -> Result<TrackModel> {
        let row: Option<(String, String, Option<String>, Option<String>, Option<String>)> = db.conn.query_row(
            "SELECT a.sha256, a.title, a.artist, r.summary_json, r.id FROM assets a LEFT JOIN asset_heads h ON h.asset_id=a.id
             LEFT JOIN analysis_revisions r ON r.id=h.current_analysis_id WHERE a.id=?1",
            [asset_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))).optional()?;
        let (sha, title, artist, summary, aid) = row.ok_or_else(|| HostError::not_found("track"))?;
        let summary = summary.ok_or_else(|| HostError::new("not_analyzed", format!("'{title}' has not been analysed")))?;
        let s: Value = serde_json::from_str(&summary).map_err(|e| HostError::new("corrupt", e.to_string()))?;
        let grid = crate::analysis::head_grid(db, asset_id)?;
        let mut m = TrackModel::from_summary(asset_id, &sha, &title, artist, &s, grid.as_ref());
        m.analysis_id = aid;
        m.stem_of = db.conn.query_row("SELECT source_asset_id FROM derived_assets WHERE asset_id=?1", [asset_id], |r| r.get(0)).optional()?;
        Ok(m)
    }

    pub fn load_all_ready(db: &Db) -> Result<Vec<TrackModel>> {
        // release builds never see research-derived assets (e.g. stems), even in a library that holds them
        let sql = if crate::RESEARCH_STEMS { "SELECT id FROM assets WHERE status='ready' ORDER BY id" } else {
            "SELECT id FROM assets WHERE status='ready' AND id NOT IN (SELECT asset_id FROM derived_assets WHERE research_only=1) ORDER BY id" };
        let ids: Vec<String> = db.conn.prepare(sql)?
            .query_map([], |r| r.get(0))?.collect::<std::result::Result<_, _>>()?;
        ids.iter().map(|id| TrackModel::load(db, id)).collect()
    }

    /// Beat-synchronous operations require a verified grid or a confident estimate.
    pub fn grid_qualified(&self) -> bool {
        self.bpm.is_some() && self.beats.len() >= 8 && (self.grid_status == "user_verified" || (self.grid_status == "estimated" && self.grid_confidence >= 0.5))
    }
    pub fn bar_count(&self) -> i64 { self.bars.start_frame.len() as i64 }
    pub fn bar_frames(&self) -> f64 { self.frames_per_beat.unwrap_or(0.0) * 4.0 }

    /// Source frame of a downbeat; extrapolates past the analysed bars with the grid period.
    pub fn bar_frame(&self, bar: i64) -> Option<f64> {
        let n = self.bars.start_frame.len() as i64;
        if n == 0 { return None; }
        if bar >= 0 && bar < n { return Some(self.bars.start_frame[bar as usize]); }
        let p = self.bar_frames();
        if p <= 0.0 { return None; }
        if bar < 0 { Some(self.bars.start_frame[0] + bar as f64 * p) } else { Some(self.bars.start_frame[(n - 1) as usize] + (bar - n + 1) as f64 * p) }
    }

    /// Fractional beat index at a source frame (piecewise-linear between grid beats).
    pub fn beat_at(&self, frame: f64) -> f64 {
        let b = &self.beats;
        if b.len() < 2 { return f64::NAN; }
        let i = match b.binary_search_by(|x| x.partial_cmp(&frame).unwrap()) { Ok(i) => i, Err(i) => i };
        let i = i.clamp(1, b.len() - 1);
        (i - 1) as f64 + (frame - b[i - 1]) / (b[i] - b[i - 1])
    }
    pub fn frame_at_beat(&self, beat: f64) -> f64 {
        let b = &self.beats;
        if b.len() < 2 { return f64::NAN; }
        let i = (beat.floor() as i64).clamp(0, b.len() as i64 - 2) as usize;
        b[i] + (beat - i as f64) * (b[i + 1] - b[i])
    }

    pub fn segment_at(&self, bar: i64) -> Option<&Segment> { self.segments.iter().find(|s| bar >= s.start_bar && bar < s.end_bar) }

    /// Mean of a bar descriptor over [a, b), ignoring non-finite values.
    pub fn bar_mean(v: &[f64], a: i64, b: i64) -> Option<f64> {
        let (mut s, mut n) = (0.0, 0.0);
        for i in a.max(0)..b.min(v.len() as i64) { let x = v[i as usize]; if x.is_finite() { s += x; n += 1.0; } }
        (n > 0.0).then(|| s / n)
    }
    pub fn mean_energy(&self) -> Option<f64> { Self::bar_mean(&self.bars.rms_db, 0, self.bar_count()) }
    pub fn mean_kick(&self) -> Option<f64> {
        if self.bars.kick_on.is_empty() { return None; }
        Some(self.bars.kick_on.iter().filter(|k| **k).count() as f64 / self.bars.kick_on.len() as f64)
    }

    /// What this recording can be in a set, from analysed low-end evidence only (R44 §5.2, ADR-070).
    pub fn role_evidence(&self) -> RoleEvidence {
        let b = &self.bars;
        let pairs: Vec<(f64, bool)> = (0..b.low_db.len().min(b.rms_db.len())).filter_map(|i| {
            let (l, r) = (b.low_db[i], b.rms_db[i]);
            (l.is_finite() && r.is_finite()).then(|| (l - r, b.kick_on.get(i).copied().unwrap_or(false)))
        }).collect();
        let n = pairs.len() as f64;
        let bass = |&&(d, _): &&(f64, bool)| d > BASS_BAR_DB;
        let foundation_bars = (n > 0.0).then(|| pairs.iter().filter(bass).count() as f64 / n);
        // the analyser's kick flag is relative to the track's own loudest low band, so on a track without any low
        // end it flags almost every bar; a kick only counts where the low band is also really there
        let kick_bars = (n > 0.0 && !b.kick_on.is_empty()).then(|| pairs.iter().filter(|p| p.1 && bass(&p)).count() as f64 / n);
        let passage_foundation = self.passages.iter().map(|p| p.foundation).filter(|f| f.is_finite()).fold(None, |m: Option<f64>, f| Some(m.map_or(f, |x| x.max(f))));
        let role = if pairs.len() < ROLE_MIN_BARS { MainRole::Unclear } else {
            let (fb, kb) = (foundation_bars.unwrap_or(0.0), kick_bars.unwrap_or(0.0));
            let tool = fb < TOOL_MAX_SHARE && kb < TOOL_MAX_SHARE && self.low_share.is_none_or(|s| s < TOOL_MAX_SHARE)
                && passage_foundation.is_none_or(|f| f < 0.5);
            // an absent kick flag (older analyses) cannot argue either way: bass-bearing bars alone then decide
            let main = fb >= MAIN_MIN_FOUNDATION && kick_bars.is_none_or(|k| k >= MAIN_MIN_KICK);
            if tool { MainRole::LayerTool } else if main { MainRole::Main } else { MainRole::Unclear }
        };
        RoleEvidence { role, foundation_bars, kick_bars, low_share: self.low_share, passage_foundation }
    }

    pub fn main_role(&self) -> MainRole { self.role_evidence().role }
}

/// A bar counts as bass-bearing when its low band is within this many dB of the whole bar (same scale as the
/// analyser's passage `foundation` role, which is 0 at −12 dB).
pub const BASS_BAR_DB: f64 = -12.0;
/// A layer tool needs both bass-bearing bars and gated kick bars below this share (and a low track-level low share).
pub const TOOL_MAX_SHARE: f64 = 0.10;
/// A main-sequence track needs at least this share of bass-bearing bars and of gated kick bars.
pub const MAIN_MIN_FOUNDATION: f64 = 0.30;
pub const MAIN_MIN_KICK: f64 = 0.25;
/// Fewer analysed bars than this: no judgement.
pub const ROLE_MIN_BARS: usize = 16;

/// `LayerTool`: percussion/texture/vocal-type material without a low-end foundation — kept for decks 3–4, not the
/// main sequence. `Unclear`: the evidence is mixed or too short, so nothing is excluded (abstain).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MainRole { Main, LayerTool, Unclear }

#[derive(Debug, Clone, Serialize)]
pub struct RoleEvidence {
    pub role: MainRole,
    /// share of bars whose low band is within `BASS_BAR_DB` of the bar level
    pub foundation_bars: Option<f64>,
    /// share of bars flagged kick by the analyser *and* bass-bearing
    pub kick_bars: Option<f64>,
    pub low_share: Option<f64>,
    /// strongest `foundation` role of any analysed passage
    pub passage_foundation: Option<f64>,
}

impl RoleEvidence {
    /// One line for diagnostics: the numbers behind the call.
    pub fn describe(&self) -> String {
        let pc = |x: Option<f64>| x.map_or("n/a".to_string(), |v| format!("{:.0}%", v * 100.0));
        format!("bass in {} of bars, kick in {}, low-band share {}", pc(self.foundation_bars), pc(self.kick_bars), pc(self.low_share))
    }
}

// ---------------------------------------------------------------- key relations

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyRelation { Same, Adjacent, Relative, Diagonal, Distant, Unknown }

impl KeyRelation {
    /// Tonal risk proxy in [0,1]; None when unknown (never imputed).
    pub fn risk(self) -> Option<f64> {
        match self { KeyRelation::Same => Some(0.0), KeyRelation::Adjacent | KeyRelation::Relative => Some(0.25), KeyRelation::Diagonal => Some(0.5), KeyRelation::Distant => Some(1.0), KeyRelation::Unknown => None }
    }
}

pub fn parse_camelot(s: &str) -> Option<(i32, char)> {
    let s = s.trim();
    let (num, l) = s.split_at(s.len().checked_sub(1)?);
    let n: i32 = num.parse().ok()?;
    let l = l.chars().next()?.to_ascii_uppercase();
    ((1..=12).contains(&n) && (l == 'A' || l == 'B')).then_some((n, l))
}

/// Shifts a Camelot key by a number of semitones (rate change without keylock).
pub fn camelot_shift(k: (i32, char), semitones: i32) -> (i32, char) {
    // one semitone up = +7 positions on the Camelot wheel
    let n = ((k.0 - 1 + 7 * semitones).rem_euclid(12)) + 1;
    (n, k.1)
}

pub fn key_relation(a: Option<(i32, char)>, b: Option<(i32, char)>) -> KeyRelation {
    let (Some(a), Some(b)) = (a, b) else { return KeyRelation::Unknown };
    let d = (a.0 - b.0).rem_euclid(12);
    let d = d.min(12 - d);
    match (d, a.1 == b.1) {
        (0, true) => KeyRelation::Same,
        (1, true) => KeyRelation::Adjacent,
        (0, false) => KeyRelation::Relative,
        (1, false) => KeyRelation::Diagonal,
        _ => KeyRelation::Distant,
    }
}

/// Key of a track after playing at `rate` without keylock; None when the key estimate is weak.
pub fn effective_key(t: &TrackModel, rate: f64, min_conf: f64) -> Option<(i32, char)> {
    if t.key_confidence.unwrap_or(0.0) < min_conf { return None; }
    let k = parse_camelot(t.camelot.as_deref()?)?;
    let semis = (12.0 * rate.log2()).round() as i32;
    Some(camelot_shift(k, semis))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn camelot() {
        assert_eq!(parse_camelot("8A"), Some((8, 'A')));
        assert_eq!(parse_camelot("12B"), Some((12, 'B')));
        assert_eq!(parse_camelot("13A"), None);
        // A minor (8A) up one semitone = A# minor (3A)
        assert_eq!(camelot_shift((8, 'A'), 1), (3, 'A'));
        assert_eq!(camelot_shift((8, 'A'), 12), (8, 'A'));
        assert_eq!(key_relation(Some((8, 'A')), Some((9, 'A'))), KeyRelation::Adjacent);
        assert_eq!(key_relation(Some((12, 'A')), Some((1, 'A'))), KeyRelation::Adjacent);
        assert_eq!(key_relation(Some((8, 'A')), Some((8, 'B'))), KeyRelation::Relative);
        assert_eq!(key_relation(Some((8, 'A')), Some((10, 'A'))), KeyRelation::Distant);
        assert_eq!(key_relation(None, Some((10, 'A'))), KeyRelation::Unknown);
    }
}
