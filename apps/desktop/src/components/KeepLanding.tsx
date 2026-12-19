import { useEffect, useRef, useState } from "react";
import { errText, LandingComparison, LandingMode } from "../api";
import { useApp } from "../ctx";
import { canKeep, leadInSeconds, offeredBeats, resultMatches } from "../landingChoice";
import { BlindPair, Choice } from "./BlindPair";

/** Two approaches to the same bass-exchange arrival, compared blind. `keep` is only offered for a saved set:
 *  it sends the choice back to the host, which recomputes the edit itself and commits one revision (undoable).
 *  ADR-109: options are frozen while rendering, a result is shown only if it is the one asked for, listening starts
 *  3 s before the first edit, and Keep needs the same-gain comparison (what the set will really play). */
export function KeepLanding({ run, keep, master, resetKey, request, onExplain, allowed, onAnswered }: {
  run: (beats: 4 | 8, mode: LandingMode) => Promise<{ base_rev: string | null; comparison: LandingComparison }>;
  keep?: (beats: 4 | 8, baseRev: string) => Promise<void>; master: boolean; resetKey: string;
  /** A spoken/typed request (Talk) that selects the advance and renders both; Keep stays a separate press. */
  request?: { beats: 4 | 8; nonce: number } | null;
  /** "Show me what that means": opens the Return lesson (not offered inside Learn itself) */
  onExplain?: () => void;
  /** advance sizes this pair supports; others are not offered (never silently substituted) */
  allowed?: number[];
  /** called once the listener has played both takes and answered */
  onAnswered?: (beats: 4 | 8, variant: string | null, choice: Choice) => void;
}) {
  const { notify } = useApp();
  const sizes = offeredBeats(allowed);
  const [beats, setBeats] = useState<4 | 8>(sizes[0] ?? 4);
  const [r, setR] = useState<{ base_rev: string | null; comparison: LandingComparison } | null>(null);
  const [mode, setMode] = useState<LandingMode>("context");
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(false);
  const token = useRef(0);
  // anything that changes what would be heard invalidates the shown result and any render still in flight
  useEffect(() => { token.current++; setR(null); setKept(false); setBusy(false); }, [resetKey, beats, mode, master]);
  useEffect(() => { if (!sizes.includes(beats) && sizes.length) setBeats(sizes[0]); }, [allowed?.join(",")]);
  const go = async (b: 4 | 8 = beats) => {
    if (!sizes.includes(b)) { notify(`This pair can't move the lows ${b} beats earlier.`, "warn"); return; }
    const asked = { beats: b, mode, token: ++token.current };
    setBusy(true); setKept(false); setR(null);
    try {
      const res = await run(b, mode);
      if (asked.token !== token.current) return;                       // replaced or reset meanwhile: drop silently
      if (!resultMatches(res.comparison, asked, token.current)) { notify("The preview that came back was not the one asked for; render again.", "warn"); return; }
      setR(res);
    } catch (e) { if (asked.token === token.current) notify(errText(e), "err"); }
    if (asked.token === token.current) setBusy(false);
  };
  const [pending, setPending] = useState<4 | 8 | null>(null);
  useEffect(() => { if (request) { setBeats(request.beats); setPending(request.beats); } }, [request?.nonce]);
  // run after the reset effect for the new advance has cleared the previous result
  useEffect(() => { if (pending != null && pending === beats) { setPending(null); go(pending); } }, [pending, beats]);
  const c = r?.comparison;
  const shownBeats = c?.advance_beats ?? beats;
  const names: Record<string, string> = { scheduled: "The scheduled handover", earlier_low_exit: `Outgoing lows leave ${shownBeats} beats earlier` };
  return (
    <div className="panel" role="group" aria-label="Keep the landing" style={{ marginBottom: 8 }}>
      <b>Keep the landing</b>
      <p className="muted" style={{ margin: "4px 0" }}>Same incoming cue, two approaches to the handover. Only when the outgoing low EQ leaves differs.</p>
      <div className="row">
        <label className="field">Earlier by<select value={beats} disabled={busy} onChange={(e) => setBeats(Number(e.target.value) as 4 | 8)}>
          {sizes.map((b) => <option key={b} value={b}>{b} beats ({b / 4} bar{b === 4 ? "" : "s"})</option>)}</select></label>
        <label className="field">Levels<select value={mode} disabled={busy} onChange={(e) => setMode(e.target.value as LandingMode)}><option value="context">Same gain (what the set plays)</option><option value="level_matched">Level-matched (fair preference)</option></select></label>
        <button className="btn primary" disabled={busy} onClick={() => go()}>{busy ? "Rendering both…" : "Render both"}</button>
      </div>
      {c && r && <div style={{ marginTop: 8 }}>
        {c.warnings.map((w, i) => <div key={i} className="notice warn">{w}</div>)}
        <BlindPair items={[{ id: c.versions[0].variant_id, cache_key: c.versions[0].cache_key }, { id: c.versions[1].variant_id, cache_key: c.versions[1].cache_key }]}
          startS={leadInSeconds(c)} master={master} question="Which approach suits this part of the set?"
          onChoose={(variant, choice) => onAnswered?.(c.advance_beats as 4 | 8, variant, choice)}
          reveal={(order, chosen) => <div>
            <p style={{ marginTop: 0 }}>Take 1 was “{names[order[0]]}”, take 2 was “{names[order[1]]}”.{chosen ? ` You preferred: ${names[chosen]}.` : ""}</p>
            {c.changed_controls.map((k, i) => <p key={i} className="text2">Outgoing low EQ (deck {k.deck + 1}) moves from {(k.baseline_from_frame / c.rate_hz).toFixed(1)}–{(k.baseline_to_frame / c.rate_hz).toFixed(1)} s to {(k.from_frame / c.rate_hz).toFixed(1)}–{(k.to_frame / c.rate_hz).toFixed(1)} s. On a stereo mix this lowers all of the outgoing track's low end, not only its kick.</p>)}
            {onExplain && <button className="btn small" onClick={onExplain}>Show me what that means</button>}
            <p className="muted">{c.same_suffix ? `The audio is the same from ${((c.same_from_frame ?? 0) / c.rate_hz).toFixed(1)} s, just after the landing.` : "The renders differ after the landing; see the note above."}</p>
            {keep && r.base_rev && (kept ? <p className="notice ok" role="status">Kept as a new revision. Use Undo to go back.</p> : <div className="row">
              {chosen === "earlier_low_exit" && (canKeep(c, true)
                ? <button className="btn primary" onClick={() => keep(c.advance_beats as 4 | 8, r.base_rev!).then(() => setKept(true)).catch((e) => notify(errText(e), "err"))}>Keep this approach</button>
                : <span className="muted">You compared level-matched takes. Switch Levels to “Same gain” and listen again before keeping: that is what the set will play.</span>)}
              {chosen === "scheduled" && <span className="muted">The set already uses this approach; nothing to change.</span>}
              {chosen !== "earlier_low_exit" && chosen !== "scheduled" && <span className="muted">Choose a take to keep one.</span>}
            </div>)}
          </div>} />
      </div>}
    </div>
  );
}
