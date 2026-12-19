import { Brief, Chapter, ChapterLane } from "../api";

const LANES: [ChapterLane, string][] = [["low_pulse", "Low pulse"], ["upper_density", "Upper density"], ["brightness", "Brightness"], ["repeat_2", "2-bar repeat"]];
const INTENTS: Chapter["intent"][] = ["hold", "build", "space", "return"];

/** Edits brief.chapters (minutes of the set). Applied the next time the set is planned; lanes are relative heuristic measures. */
export function ChapterEditor({ brief, setBrief, rate }: { brief: Brief; setBrief: (b: Brief) => void; rate: number }) {
  const cs = brief.chapters ?? [];
  const put = (next: Chapter[]) => setBrief({ ...brief, chapters: next });
  const upd = (i: number, f: (c: Chapter) => Chapter) => put(cs.map((c, k) => (k === i ? f(c) : c)));
  const min = (fr: number) => +(fr / rate / 60).toFixed(1);
  const add = () => { const from = cs.length ? cs[cs.length - 1].until_frame : 0; put([...cs, { id: `c${cs.length + 1}`, from_frame: from, until_frame: from + 10 * 60 * rate, intent: "hold", goals: {} }]); };
  return <div className="panel">
    <div style={{ fontWeight: 600 }}>Chapters (optional)</div>
    <p className="muted" style={{ fontSize: 11, margin: "4px 0" }}>Describe sections of the set. Used when you plan the set next; chapters must not overlap.</p>
    {cs.map((c, i) => <div key={i} style={{ borderTop: "1px solid var(--border, #444)", padding: "6px 0" }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
        <input aria-label="Chapter name" value={c.id} style={{ width: 70 }} onChange={(e) => upd(i, (x) => ({ ...x, id: e.target.value }))} />
        <label>from <input aria-label="From minute" type="number" min={0} step={0.5} style={{ width: 60 }} value={min(c.from_frame)} onChange={(e) => upd(i, (x) => ({ ...x, from_frame: Math.max(0, Math.round(+e.target.value * 60 * rate)) }))} /> min</label>
        <label>to <input aria-label="To minute" type="number" min={0} step={0.5} style={{ width: 60 }} value={min(c.until_frame)} onChange={(e) => upd(i, (x) => ({ ...x, until_frame: Math.round(+e.target.value * 60 * rate) }))} /></label>
        <select aria-label="Intent" value={c.intent} onChange={(e) => upd(i, (x) => ({ ...x, intent: e.target.value as Chapter["intent"] }))}>{INTENTS.map((t) => <option key={t}>{t}</option>)}</select>
        <button className="btn small" onClick={() => put(cs.filter((_, k) => k !== i))}>Remove</button>
      </div>
      {LANES.map(([lane, label]) => {
        const g = c.goals[lane];
        return <div key={lane} className="row" style={{ gap: 6, fontSize: 12 }}>
          <label><input type="checkbox" checked={!!g} onChange={(e) => upd(i, (x) => { const goals = { ...x.goals }; if (e.target.checked) goals[lane] = { min: 0.3, max: 0.7, weight: 1 }; else delete goals[lane]; return { ...x, goals }; })} /> {label}</label>
          {g && <>
            <input aria-label={`${label} minimum`} type="number" min={0} max={1} step={0.05} style={{ width: 56 }} value={g.min} onChange={(e) => upd(i, (x) => ({ ...x, goals: { ...x.goals, [lane]: { ...g, min: Math.min(+e.target.value, g.max) } } }))} />
            –<input aria-label={`${label} maximum`} type="number" min={0} max={1} step={0.05} style={{ width: 56 }} value={g.max} onChange={(e) => upd(i, (x) => ({ ...x, goals: { ...x.goals, [lane]: { ...g, max: Math.max(+e.target.value, g.min) } } }))} />
          </>}
        </div>;
      })}
    </div>)}
    <button className="btn small" onClick={add}>Add chapter</button>
    {cs.length > 0 && <button className="btn small" style={{ marginLeft: 6 }} onClick={() => put([])}>Clear</button>}
  </div>;
}
