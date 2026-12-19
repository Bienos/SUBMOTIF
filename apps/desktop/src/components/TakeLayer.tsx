import { useEffect, useState } from "react";
import { api, errText, TakeComparison } from "../api";
import { useApp } from "../ctx";

/** A saved take layered over the selected track (ADR-100): the same window rendered without and with it.
 *  Keep commits one revision (checked against the version you compared; Undo removes it). */
export function TakeLayer({ projectId, placementId, overTitle, request, onKept, onClose }: {
  projectId: string; placementId: string; overTitle: string;
  request: { asset_id: string; nonce: number }; onKept: () => void; onClose: () => void;
}) {
  const { notify } = useApp();
  const [r, setR] = useState<{ base_rev: string; comparison: TakeComparison } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    setR(null); setErr(null); setBusy(true);
    api.compareTakeLayer(projectId, placementId, request.asset_id).then((x) => { if (alive) setR(x); }).catch((e) => { if (alive) setErr(errText(e)); }).finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [request.nonce, placementId]);
  const c = r?.comparison;
  const l = c?.plan.layer;
  const lead = c ? Math.max(0, (l!.out_start - c.window_start_frame) / c.rate_hz - 4) : 0;
  const play = (i: 0 | 1) => c && api.audition(c.versions[i].cache_key, false, lead).catch((e) => notify(errText(e), "err"));
  return (
    <div className="panel" role="group" aria-label="Take as a layer" style={{ marginBottom: 8 }}>
      <div className="row"><b>Take under “{overTitle}”</b><button className="btn small" onClick={() => { api.auditionStop().catch(() => {}); onClose(); }}>Close</button></div>
      {busy && <p className="muted" role="status">Rendering this part of the set without and with the take…</p>}
      {err && <p className="notice warn">{err}</p>}
      {c && l && <>
        <p className="text2" style={{ margin: "4px 0" }}>
          {l.bars} bars of “{l.title}” on deck {l.deck + 1}, from {(l.out_start / c.rate_hz).toFixed(1)} s to {(l.out_end / c.rate_hz).toFixed(1)} s of the set,
          low end removed{l.mid_cut_db < 0 ? `, mids ${l.mid_cut_db} dB` : ""}, {l.gain_db} dB, 4-bar fades. Speed {((c.plan.rate - 1) * 100).toFixed(2)}%.
        </p>
        <ul className="text2" style={{ margin: "4px 0", paddingLeft: 16 }}>{l.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
        {c.plan.warnings.map((w) => <div key={w} className="notice warn">{w}</div>)}
        <div className="row">
          <button className="btn" onClick={() => play(0)}>Listen without</button>
          <button className="btn" onClick={() => play(1)}>Listen with the take</button>
          <button className="btn" onClick={() => api.auditionStop().catch(() => {})}>Stop</button>
          <button className="btn primary" onClick={() => api.keepTakeLayer(projectId, r!.base_rev, placementId, request.asset_id)
            .then(() => { notify("Kept: the take is a layer in a new revision. Undo removes it.", "ok"); onKept(); })
            .catch((e) => notify(errText(e), "err"))}>Keep this layer</button>
        </div>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          Peaks: without {c.versions[0].metrics.peak_dbfs.toFixed(1)} dBFS, with {c.versions[1].metrics.peak_dbfs.toFixed(1)} dBFS
          {c.versions[1].metrics.clipped_samples > 0 ? ` (${c.versions[1].metrics.clipped_samples} clipped samples)` : ""}. Previews play on the cue route.
        </p>
      </>}
    </div>
  );
}
