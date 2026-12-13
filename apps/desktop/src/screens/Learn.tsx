import { useApp } from "../ctx";

/** Practical lessons. Each one points to a real tool in the app; no neural or emotion claims. */
export default function Learn() {
  const { info, go } = useApp();
  return (
    <div style={{ maxWidth: 860 }}>
      <h1>Learn</h1>
      <p className="text2">Short, practical lessons. Every technique here is what the Transition lab and Set Maker actually generate, so you can hear it on your own music.</p>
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
