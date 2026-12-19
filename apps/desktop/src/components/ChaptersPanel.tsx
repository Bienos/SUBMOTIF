import { useEffect, useState } from "react";
import { api, LaneResult } from "../api";

/** Target vs achieved per chapter lane. Lanes are track-relative, approximate musical-model measures (not audio loudness or a prediction of experience). */
export function ChaptersPanel({ projectId, revision }: { projectId: string; revision: string }) {
  const [rows, setRows] = useState<LaneResult[] | null>(null);
  useEffect(() => { setRows(null); api.evaluateChapters(projectId).then(setRows).catch(() => setRows([])); }, [projectId, revision]);
  if (!rows || rows.length === 0) return null;
  return <div className="panel">
    <div style={{ fontWeight: 600 }}>Chapters: target vs achieved</div>
    <table className="num" style={{ width: "100%", fontSize: 12 }}><thead><tr><th>Chapter</th><th>Lane</th><th>Target</th><th>Achieved</th><th>Data</th></tr></thead><tbody>
      {rows.map((r, i) => <tr key={i}><td>{r.chapter_id}</td><td>{r.lane}</td><td>{r.target_min.toFixed(2)}–{r.target_max.toFixed(2)}</td>
        <td>{r.achieved == null ? "no data" : r.achieved.toFixed(2)}{r.distance != null && r.distance > 0.001 ? " (outside)" : ""}</td><td>{Math.round(r.coverage * 100)}%</td></tr>)}
    </tbody></table>
    <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>Relative to each track, approximate where decks overlap. Heuristic, not a prediction of how a set will feel.</div>
  </div>;
}
