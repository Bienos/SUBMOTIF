import { useEffect, useState } from "react";
import { api, errText, ToneComparison } from "../api";
import { useApp } from "../ctx";

/** Darker/brighter on the selected track's solo part (ADR-101): before/after with the measured change; Keep commits one revision. */
export function ToneCompare({ projectId, placementId, title, request, onKept, onClose }: {
  projectId: string; placementId: string; title: string; request: { delta_db: number; nonce: number }; onKept: () => void; onClose: () => void;
}) {
  const { notify } = useApp();
  const [r, setR] = useState<{ base_rev: string; comparison: ToneComparison } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setR(null); setErr(null);
    api.compareTone(projectId, placementId, request.delta_db).then((x) => alive && setR(x)).catch((e) => alive && setErr(errText(e)));
    return () => { alive = false; };
  }, [request.nonce, placementId]);
  const c = r?.comparison;
  const play = (i: 0 | 1) => c && api.audition(c.versions[i].cache_key, false, Math.max(0, (c.plan.from_frame - c.window_start_frame) / c.rate_hz - 2)).catch((e) => notify(errText(e), "err"));
  const word = request.delta_db < 0 ? "darker" : "brighter";
  return (
    <div className="panel" role="group" aria-label="Tone comparison" style={{ marginBottom: 8 }}>
      <div className="row"><b>“{title}” {word}</b><button className="btn small" onClick={() => { api.auditionStop().catch(() => {}); onClose(); }}>Close</button></div>
      {!c && !err && <p className="muted" role="status">Rendering before and after…</p>}
      {err && <p className="notice warn">{err}</p>}
      {c && <>
        <p className="text2" style={{ margin: "4px 0" }}>High shelf {c.plan.delta_db > 0 ? "+" : ""}{c.plan.delta_db} dB on deck {c.plan.deck + 1} from {(c.plan.from_frame / c.rate_hz).toFixed(1)} s to {(c.plan.to_frame / c.rate_hz).toFixed(1)} s (its solo part; ramped over one bar at each end).
          Measured high-frequency level: {c.measured_high_change_db > 0 ? "+" : ""}{c.measured_high_change_db.toFixed(1)} dB.{c.plan.replaces_earlier ? " Replaces the earlier tone change on this track." : ""}</p>
        <div className="row">
          <button className="btn" onClick={() => play(0)}>Listen before</button>
          <button className="btn" onClick={() => play(1)}>Listen {word}</button>
          <button className="btn" onClick={() => api.auditionStop().catch(() => {})}>Stop</button>
          <button className="btn primary" onClick={() => api.keepTone(projectId, r!.base_rev, placementId, request.delta_db)
            .then(() => { notify(`Kept: “${title}” ${word} in a new revision. Undo removes it.`, "ok"); onKept(); }).catch((e) => notify(errText(e), "err"))}>Keep {word}</button>
        </div>
      </>}
    </div>
  );
}
