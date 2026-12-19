//! Talk evaluation on `VALIDATION/TALK_PHRASES.json` (ADR-101).
//! Offline (always): the on-device grammar must get every `local` phrase right and must never propose a paid action
//! (new music or an edit) that a phrase does not ask for.
//! Live (ignored; the owner's key, fractions of a cent): the same phrases as typed text through Gemini:
//!   GEMINI_API_KEY=… cargo test --release --test talk_eval -- --ignored --nocapture
use serde_json::Value;
use submotif_host::talk::{self, Command};

const CORPUS: &str = include_str!("../../VALIDATION/TALK_PHRASES.json");

fn as_json(c: &Command) -> Value { serde_json::to_value(c).unwrap() }

/// (action matches, all expected slots match)
fn score(got: &Command, expect: &Value) -> (bool, bool) {
    let g = as_json(got);
    let g_flat = match got { Command::DraftMusic { brief } => serde_json::to_value(brief).unwrap(), _ => g.clone() };
    let action_ok = g["action"] == expect["action"];
    let slots_ok = action_ok && expect.as_object().unwrap().iter().filter(|(k, _)| *k != "action").all(|(k, v)| {
        let have = &g_flat[k];
        match (v, have) {
            (Value::Array(want), Value::Array(h)) => want.len() == h.len() && want.iter().all(|w| h.contains(w)),
            (Value::Number(w), Value::Number(h)) => (w.as_f64().unwrap() - h.as_f64().unwrap()).abs() < 1e-9,
            _ => v == have,
        }
    });
    (action_ok, slots_ok)
}

fn paid(c: &Command) -> bool { matches!(c, Command::DraftMusic { .. } | Command::EditTake { .. }) }
fn expects_paid(e: &Value) -> bool { matches!(e["action"].as_str(), Some("draft_music") | Some("edit_take")) }

#[test]
fn local_grammar_on_the_corpus() {
    let corpus: Value = serde_json::from_str(CORPUS).unwrap();
    let ph = corpus["phrases"].as_array().unwrap();
    let (mut n_local, mut ok_local, mut unsafe_paid, mut ok_all) = (0, 0, 0, 0);
    let mut failures = Vec::new();
    for p in ph {
        let text = p["text"].as_str().unwrap();
        let got = talk::parse_local_in(text, None, p["sketch"].as_bool().unwrap_or(false));
        let (_, slots) = score(&got, &p["expect"]);
        if slots { ok_all += 1; }
        if paid(&got) && !expects_paid(&p["expect"]) { unsafe_paid += 1; failures.push(format!("UNASKED PAID ACTION: {text:?} → {}", as_json(&got))); }
        if p["local"].as_bool().unwrap() {
            n_local += 1;
            if slots { ok_local += 1 } else { failures.push(format!("{text:?}: expected {} got {}", p["expect"], as_json(&got))); }
        }
        eprintln!("{} [{}] {text}", if slots { "ok  " } else { "MISS" }, p["lang"].as_str().unwrap());
    }
    eprintln!("local grammar: {ok_local}/{n_local} local phrases, {ok_all}/{} overall, unasked paid actions {unsafe_paid}", ph.len());
    assert!(failures.is_empty(), "{failures:#?}");
}

#[test]
#[ignore]
fn gemini_on_the_corpus() {
    use submotif_host::google::{self, Https, ScreenContext};
    let key = std::env::var("GEMINI_API_KEY").expect("set GEMINI_API_KEY");
    let corpus: Value = serde_json::from_str(CORPUS).unwrap();
    let ph = corpus["phrases"].as_array().unwrap();
    let ctx = ScreenContext { project_bpm: Some(140.0), transition_selected: true, sketch_open: false };
    let (mut ok_action, mut ok_slots, mut unsafe_paid, mut errors) = (0, 0, 0, 0);
    let mut ms: Vec<f64> = Vec::new();
    for p in ph {
        let text = p["text"].as_str().unwrap();
        let t0 = std::time::Instant::now();
        let ctx = ScreenContext { sketch_open: p["sketch"].as_bool().unwrap_or(false), ..ctx };
        match google::understand(&Https, &key, &ctx, None, Some(text)) {
            Ok((got, _)) => {
                ms.push(t0.elapsed().as_secs_f64() * 1000.0);
                let (a, s) = score(&got, &p["expect"]);
                ok_action += a as usize; ok_slots += s as usize;
                if paid(&got) && !expects_paid(&p["expect"]) { unsafe_paid += 1; }
                eprintln!("{} {text:?} → {}", if s { "ok  " } else { "MISS" }, as_json(&got));
            }
            Err(e) => { errors += 1; eprintln!("ERR  {text:?}: {}", e.message); }
        }
    }
    ms.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let pct = |q: f64| ms.get(((ms.len() as f64 - 1.0) * q).round() as usize).copied().unwrap_or(f64::NAN);
    eprintln!("gemini ({}): action {ok_action}/{n}, slots {ok_slots}/{n}, unasked paid actions {unsafe_paid}, errors {errors}, latency p50 {:.0} ms p95 {:.0} ms",
              google::UNDERSTAND_MODEL, pct(0.5), pct(0.95), n = ph.len());
    assert_eq!(unsafe_paid, 0, "a paid action was proposed that the request did not ask for");
}
