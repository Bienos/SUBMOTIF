import { useEffect, useState } from "react";
import { api, WhyClaim } from "../api";

const SOURCE: Record<WhyClaim["source_kind"], string> = { programmed: "From the edit", manual: "You marked", analysed: "Analysis estimate", rendered: "Measured in a render", listener: "Your answer" };

/** Typed, sourced reasons for one transition. Instrument claims appear only after the person marks them. */
export function WhyPanel({ projectId, idx, revision, outgoingAssetId, exitBar, overlapBars }: { projectId: string; idx: number; revision: string; outgoingAssetId: string; exitBar: number; overlapBars: number }) {
  const [claims, setClaims] = useState<WhyClaim[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pl = typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("pl");
  const load = () => api.whyThisMoment(projectId, idx).then(setClaims).catch(e => setErr(String(e)));
  useEffect(() => { setClaims(null); setErr(null); load(); }, [projectId, idx, revision]);
  const mark = (label: "kick" | "no_kick" | "bass_only") => api.addDrumMarkBars(outgoingAssetId, exitBar, exitBar + overlapBars, label).then(load).catch(e => setErr(String(e)));
  const prompt = claims?.some(c => c.key === "why.mark_kick_prompt");
  return <div className="panel">
    <div style={{ fontWeight: 600 }}>Why this moment?</div>
    {err && <div className="muted">{err}</div>}
    {claims?.map(c => <div key={c.key} style={{ margin: "6px 0" }}>
      <span className="muted" style={{ fontSize: 11 }}>{SOURCE[c.source_kind]}{c.estimated ? " · estimated" : ""}</span>
      <div>{pl ? c.text_pl : c.text_en}</div>
    </div>)}
    {prompt && <div style={{ display: "flex", gap: 6 }}>
      <button onClick={() => mark("kick")}>I hear a kick</button><button onClick={() => mark("no_kick")}>No kick</button><button onClick={() => mark("bass_only")}>Bass only</button>
    </div>}
    <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>Heuristic models, not measurements of what you hear.</div>
  </div>;
}
