import { useEffect, useState } from "react";
import { api, errText, Lesson, LessonExample, Preview, RECIPE_NAMES } from "../api";
import { useApp } from "../ctx";

const fmt = (v: number | null) => (v == null ? "—" : v.toFixed(2));

/** One side of an A/B lesson: rendered on demand through the normal (host-validated) preview path. */
function ExampleCard({ e, master }: { e: LessonExample; master: boolean }) {
  const { notify } = useApp();
  const [pv, setPv] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const play = async () => {
    try {
      setBusy(true);
      const p = pv ?? (await api.renderTransition(e.from_id, e.to_id, e.proposal));
      setPv(p);
      const lead = Math.max(0, p.overlap[0] / p.schedule.rate_hz - 8);
      await api.audition(p.cache_key, master, lead);
    } catch (err) { notify(errText(err), "err"); } finally { setBusy(false); }
  };
  const j = e.proposal.junction;
  return (
    <div className="panel lesson-example" data-label={e.label} style={{ flex: 1, minWidth: 260 }}>
      <div style={{ fontWeight: 600 }}>{e.label} · {RECIPE_NAMES[j.recipe]} · {j.overlap_bars} bars</div>
      <div className="text2">{e.from_title} (bar {j.exit_bar + 1}) → {e.to_title} (bar {j.entry_bar + 1})</div>
      <p style={{ margin: "6px 0" }}>{e.listen_for}</p>
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={play}>{busy ? "Rendering…" : `▶ Play ${e.label}`}</button>
        <button className="btn" onClick={() => api.auditionStop()}>■ Stop</button>
      </div>
      {pv && <div className="text2" style={{ marginTop: 6 }}>Rendered: peak {pv.metrics.peak_dbfs.toFixed(1)} dBFS · low-band excess {pv.metrics.low_excess_db.toFixed(1)} dB · largest bar step {pv.metrics.max_bar_step_db.toFixed(1)} dB</div>}
    </div>
  );
}

function LessonView({ l, master }: { l: Lesson; master: boolean }) {
  return (
    <section className="lesson" data-lesson={l.id} style={{ marginBottom: 16 }}>
      <h3 style={{ marginBottom: 4 }}>{l.title}</h3>
      <p className="text2" style={{ marginTop: 0 }}>{l.idea}</p>
      {l.unavailable ? <p className="muted">{l.unavailable}</p> : (
        <>
          <div className="row" style={{ alignItems: "stretch", gap: 8, flexWrap: "wrap" }}>
            {l.examples.map((e) => <ExampleCard key={e.label} e={e} master={master} />)}
          </div>
          <table className="data" style={{ marginTop: 8, width: "100%" }}>
            <thead><tr><th>Model measurement</th><th className="num">A</th><th className="num">B</th><th>Cleaner when</th></tr></thead>
            <tbody>{l.measures.map((m) => (
              <tr key={m.name} title={m.explain}><td>{m.name}<div className="muted" style={{ fontSize: 12 }}>{m.explain}</div></td><td className="num">{fmt(m.a)}</td><td className="num">{fmt(m.b)}</td><td>{m.better === "neither" ? <span className="muted">a choice, not a fix</span> : m.better}</td></tr>
            ))}</tbody>
          </table>
        </>
      )}
    </section>
  );
}

function ListenAndCompare() {
  const { notify } = useApp();
  const [ls, setLs] = useState<Lesson[] | null>(null);
  const [master, setMaster] = useState(false);
  useEffect(() => { api.lessons().then(setLs).catch((e) => notify(errText(e), "err")); }, []);
  return (
    <div>
      <h2>Listen and compare</h2>
      <p className="text2">Each lesson renders two short transitions from your own library that differ in one technique. Listen to A, then B; the numbers come from the same computational models the Set Maker uses (they describe the material, not your taste).</p>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" checked={master} onChange={(e) => setMaster(e.target.checked)} style={{ minHeight: 0, margin: 0 }} /><span>Play on master output (default: cue/headphones)</span></label>
      {ls == null ? <p className="muted">Building examples from your library…</p> : ls.map((l) => <LessonView key={l.id} l={l} master={master} />)}
    </div>
  );
}

/** Practical lessons. Each one points to a real tool in the app; no neural or emotion claims. */
export default function Learn() {
  const { info, go } = useApp();
  return (
    <div style={{ maxWidth: 860 }}>
      <h1>Learn</h1>
      <p className="text2">Short, practical lessons. Every technique here is what the Transition lab and Set Maker actually generate, so you can hear it on your own music.</p>
      <ListenAndCompare />
      <h2>1. Trust, then verify the beat grid</h2>
      <p>Mixing by beat only works if the grid sits on the kick. In Library, place a marker on a kick in the overview, look at the zoomed view: green lines are downbeats. If they sit early or late, nudge the grid by 1 or 10 ms; if the bar starts on the wrong beat, use “Downbeat at marker”. Confirming creates a verified revision that later analysis keeps.</p>
      <button className="btn" onClick={() => go("library")}>Open Library</button>
      <h2>2. One bass at a time</h2>
      <p>Two kick drums and basslines playing together usually sound muddy and loud. Most techniques below keep only one track's low end at full level and hand it over on a phrase boundary.</p>
      <h2>3. Techniques</h2>
      {(info?.recipes ?? []).map((r) => (
        <div key={r.id} className="panel" style={{ marginBottom: 8 }}>
          <div style={{ fontWeight: 600 }}>{r.name} <span className="muted">· overlaps of {r.overlaps.join(" / ")} bars</span></div>
          <p style={{ margin: "4px 0 0" }}>{r.summary}</p>
        </div>
      ))}
      <button className="btn" onClick={() => go("lab")}>Try them in the Transition lab</button>
      <h2>4. Read the preview measurements</h2>
      <p><b>Peak</b>: anything reaching full scale is reported as clipping; lower channel trims instead of relying on a limiter. <b>Low-band excess</b>: how much the bass rises above the surrounding bars during the overlap (stacked basslines). <b>Deepest dip</b>: a level hole, e.g. mixing into a breakdown. <b>Largest bar step</b>: sudden level jumps. These are measurements of the rendered audio, not a verdict: a deliberate drop can be the right musical choice.</p>
      <h2>5. Plan a set, keep what you like</h2>
      <p>In Set, describe length, opening/closing tracks and an energy journey, then generate. Compare options, accept one, preview its transitions, lock the opening run you are happy with and regenerate the rest. Every change is a revision you can undo.</p>
      <button className="btn" onClick={() => go("set")}>Open Set</button>
    </div>
  );
}
