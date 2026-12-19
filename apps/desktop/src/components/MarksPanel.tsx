import { useEffect, useState } from "react";
import { api, DrumMarkView } from "../api";

const LABELS: [DrumMarkView["label"], string][] = [["kick", "Kick"], ["no_kick", "No kick"], ["bass_only", "Bass only"], ["clap", "Clap"], ["hat", "Hat"]];

/** Your own marks of what you hear in a track, by bar. Marks belong to this file and its current beat grid; they are never inferred. */
export function MarksPanel({ assetId, title, maxBar, onError }: { assetId: string; title: string; maxBar: number; onError: (e: unknown) => void }) {
  const [marks, setMarks] = useState<DrumMarkView[]>([]);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(4);
  const [label, setLabel] = useState<DrumMarkView["label"]>("kick");
  const load = () => api.listDrumMarks(assetId).then(setMarks).catch(onError);
  useEffect(() => { setMarks([]); load(); }, [assetId]);
  const valid = Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from && to <= maxBar;
  return <div className="panel">
    <div style={{ fontWeight: 600 }}>Your marks: {title}</div>
    {marks.length === 0 && <div className="muted">No marks yet.</div>}
    {marks.map((m) => <div key={m.id} className="row" style={{ justifyContent: "space-between", marginTop: 4 }}>
      <span>Bars {m.from_bar + 1}–{m.to_bar}: {LABELS.find((l) => l[0] === m.label)?.[1]}</span>
      <button className="btn small" onClick={() => api.deleteDrumMark(assetId, m.id).then(load).catch(onError)}>Delete</button>
    </div>)}
    <div className="row" style={{ flexWrap: "wrap", gap: 6, marginTop: 6 }}>
      <label>bars <input aria-label="From bar" type="number" min={1} max={maxBar} style={{ width: 56 }} value={from} onChange={(e) => setFrom(+e.target.value)} />
        – <input aria-label="To bar" type="number" min={1} max={maxBar} style={{ width: 56 }} value={to} onChange={(e) => setTo(+e.target.value)} /></label>
      <select aria-label="What you hear" value={label} onChange={(e) => setLabel(e.target.value as DrumMarkView["label"])}>{LABELS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
      <button className="btn small" disabled={!valid} onClick={() => api.addDrumMarkBars(assetId, from - 1, to, label).then(load).catch(onError)}>Add mark</button>
    </div>
    {!valid && <div className="muted" style={{ fontSize: 11 }}>Bars run 1–{maxBar}.</div>}
  </div>;
}
