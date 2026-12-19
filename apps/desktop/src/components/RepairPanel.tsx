import { useEffect, useState } from "react";
import { api, Recipe, RepairIntent, RepairSpec } from "../api";

type Opt = { id: string; titles: string[]; detail: string; mean_estimate: number; duration_delta_s: number; intent_fit: number | null };
const INTENTS: [RepairIntent, string][] = [["build", "builds"], ["space", "makes space"], ["hold", "holds steady"]];

/** Replace up to 3 middle tracks. Everything before stays identical; everything after only moves in time. Nothing changes until you apply. */
export function RepairPanel({ projectId, titles, tracks, usedIds, locked, onApplied, onError, request }: { projectId: string; titles: string[]; tracks: { id: string; title: string }[]; usedIds: string[]; locked: Set<number>; onApplied: () => void; onError: (e: unknown) => void;
  /** from Talk (ADR-115): replace this one track, ranked by the intent */
  request?: { from: number; intent: RepairIntent; nonce: number } | null }) {
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);
  const [state, setState] = useState<{ base: string; from: number; to: number; spec: RepairSpec; opts: Opt[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [include, setInclude] = useState("");
  const [exclude, setExclude] = useState("");
  const [recipe, setRecipe] = useState<"" | Recipe>("");
  const [keepLength, setKeepLength] = useState(false);
  const [intent, setIntent] = useState<"" | RepairIntent>("");
  const spec = (over?: Partial<RepairSpec>): RepairSpec => ({ include: include ? [include] : [], exclude: exclude ? [exclude] : [], recipes: recipe ? [recipe] : null, keep_length: keepLength, intent: intent || null, ...over });
  useEffect(() => {
    if (!request || titles.length < 3) return;
    setFrom(request.from); setTo(request.from); setIntent(request.intent);
    find(request.from, request.from, spec({ intent: request.intent }));
  }, [request?.nonce]);
  if (titles.length < 3) return null;
  const free = tracks.filter((t) => !usedIds.includes(t.id));
  const last = titles.length - 2; // a fixed track must remain after the region
  const lockedInRange = [...Array(to - from + 2)].some((_, k) => locked.has(from + k));
  const find = async (f = from, t = to, sp = spec()) => {
    setBusy(true); setState(null);
    try { const [base, opts] = await api.repairOptions(projectId, f, t, sp); setState({ base, from: f, to: t, spec: sp, opts }); } catch (e) { onError(e); }
    setBusy(false);
  };
  const apply = async (o: Opt) => {
    if (!state) return;
    setBusy(true);
    try { await api.applyRepair(projectId, state.base, state.from, state.to, o.id, state.spec); setState(null); onApplied(); } catch (e) { onError(e); }
    setBusy(false);
  };
  const sel = (v: number, set: (n: number) => void, label: string, lo: number, hi: number) =>
    <select aria-label={label} value={v} onChange={(e) => set(+e.target.value)}>{[...Array(Math.max(0, hi - lo + 1))].map((_, k) => <option key={k} value={lo + k}>{lo + k + 1}. {titles[lo + k]}</option>)}</select>;
  return <div className="panel">
    <div style={{ fontWeight: 600 }}>Repair a section</div>
    <div className="row" style={{ flexWrap: "wrap", gap: 6, margin: "6px 0" }}>
      <span>Replace</span>{sel(from, (n) => { setFrom(n); if (to < n) setTo(n); else if (to > n + 2) setTo(n + 2); setState(null); }, "First track to replace", 1, last)}
      <span>to</span>{sel(to, (n) => { setTo(n); setState(null); }, "Last track to replace", from, Math.min(last, from + 2))}
    </div>
    <div className="row" style={{ flexWrap: "wrap", gap: 6, fontSize: 12 }}>
      <label>Must include <select aria-label="Must include" value={include} onChange={(e) => { setInclude(e.target.value); setState(null); }}><option value="">any</option>{free.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      <label>Avoid <select aria-label="Avoid" value={exclude} onChange={(e) => { setExclude(e.target.value); setState(null); }}><option value="">none</option>{free.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      <label>Technique <select aria-label="Technique" value={recipe} onChange={(e) => { setRecipe(e.target.value as "" | Recipe); setState(null); }}><option value="">any</option>{(["bass_swap", "blend", "percussion_first", "breakdown"] as Recipe[]).map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}</select></label>
      <label>This stretch <select aria-label="Intent" value={intent} onChange={(e) => { setIntent(e.target.value as "" | RepairIntent); setState(null); }}><option value="">any</option>{INTENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label><input type="checkbox" checked={keepLength} onChange={(e) => { setKeepLength(e.target.checked); setState(null); }} /> Keep length</label>
    </div>
    {lockedInRange && <div className="muted">A locked track is in or right after this range; unlock it first.</div>}
    <button className="btn small" disabled={busy || lockedInRange} onClick={() => find()}>{busy ? "Working…" : "Find alternatives"}</button>
    {state && state.opts.map((o) => <div key={o.id} className="row" style={{ justifyContent: "space-between", gap: 6, marginTop: 6 }}>
      <span>{o.detail} <span className="muted num">({o.duration_delta_s >= 0 ? "+" : ""}{o.duration_delta_s.toFixed(0)} s)</span>
        {state.spec.intent && <span className="muted"> · {o.intent_fit == null ? "fit not measured (too little analysis)" : `fit ${Math.round(o.intent_fit * 100)}%`}</span>}</span>
      <button className="btn small" disabled={busy} onClick={() => apply(o)}>Apply</button>
    </div>)}
    <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>Applied as a new revision; use undo to go back. Tracks before the range are untouched and those after only shift in time.{state?.spec.intent ? " Fit is a relative, approximate measure on the analysed lanes (density, brightness, low pulse), not a prediction of the crowd." : ""}</div>
  </div>;
}
