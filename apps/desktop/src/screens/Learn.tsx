import { useEffect, useMemo, useState } from "react";
import { api, errText, GrooveAction, LandingComparison, Lesson, LessonExample, Preview, RECIPE_NAMES, LessonManifest, TransferCandidate, TransferProgress } from "../api";
import { BlindPair } from "../components/BlindPair";
import { KeepLanding } from "../components/KeepLanding";
import { changedSeconds, leadInSeconds, lessonChangedSeconds } from "../landingChoice";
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

/** Transfer: the same idea on a real transition from the user's library, compared by ear. Preview only. */
function TransferStep({ master }: { master: boolean }) {
  const { notify, go } = useApp();
  const [cs, setCs] = useState<TransferCandidate[] | null>(null);
  const [progressNonce, setProgressNonce] = useState(0);
  const [open, setOpen] = useState<number>(-1);
  useEffect(() => { api.transferCandidates().then(setCs).catch((e) => notify(errText(e), "err")); }, []);
  if (cs == null) return <p className="muted">Looking for a transition in your library…</p>;
  if (cs.length === 0) return <p className="muted">No suitable pair in your library yet: this needs two analysed tracks with confirmed grids and tempos within 6% of each other. Import and analyse more music to try the idea on your own tracks.</p>;
  return (
    <div>
      <p style={{ marginBottom: 4 }}><b>Now try it on your own music.</b> These real transitions use a bass exchange, so the outgoing low end can leave earlier while the incoming track arrives at the same point.</p>
      {cs.map((c, i) => {
        return (
          <div key={c.from_id + c.to_id} className="panel" style={{ marginBottom: 8 }}>
            <div style={{ fontWeight: 600 }}>{c.from_title} → {c.to_title}</div>
            <p className="text2" style={{ margin: "4px 0" }}>{c.mixer_action}</p>
            <ul className="muted" style={{ margin: "0 0 6px", paddingLeft: 18 }}>{c.limits.map((l) => <li key={l}>{l}</li>)}</ul>
            <div className="row">
              <button className="btn" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{open === i ? "Hide comparison" : "Compare these two approaches"}</button>
              <button className="btn" onClick={() => go("lab", { from: c.from_id, to: c.to_id })}>Open in Transition lab</button>
            </div>
            {open === i && <div style={{ marginTop: 8 }}><KeepLanding master={master} resetKey={c.from_id + c.to_id} allowed={c.advance_beats}
              run={(b, m) => api.compareLanding(c.from_id, c.to_id, c.proposal, b, m).then((comparison) => ({ base_rev: null, comparison }))}
              // exposure = both takes played and answered, not merely rendered (ADR-114)
              onAnswered={(b) => api.recordTransferTrial(c.from_id, c.to_id, b, "exposure", null).then(() => setProgressNonce((n) => n + 1)).catch(() => {})} /></div>}
          </div>
        );
      })}
      <p className="muted">To make it stick, repeat this later on a different pair without looking at the numbers.</p>
      <UnheardRepeat master={master} refresh={progressNonce} />
    </div>
  );
}

/** Unhinted repeat on a pair the learner has not compared before. The correct answer comes from the edit itself. */
function UnheardRepeat({ master, refresh }: { master: boolean; refresh: number }) {
  const { notify } = useApp();
  const [prog, setProg] = useState<TransferProgress | null>(null);
  const [cand, setCand] = useState<TransferCandidate | null | undefined>(undefined);
  const [cmp, setCmp] = useState<LandingComparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => { api.transferProgress().then(setProg).catch(() => {}); }, [refresh]);
  const start = async () => {
    setBusy(true); setCmp(null); setResult(null);
    try {
      const c = await api.repeatCandidate();
      setCand(c);
      if (c) setCmp(await api.compareLanding(c.from_id, c.to_id, c.proposal, (c.advance_beats.includes(4) ? 4 : 8) as 4 | 8));
    } catch (e) { notify(errText(e), "err"); }
    setBusy(false);
  };
  if (!prog) return null;
  const beats = (cand && cand.advance_beats.includes(4) ? 4 : 8) as number;
  const answered = (variant: string | null, choice: string) => {
    if (!cand) return;
    const answer = variant ?? choice;
    api.recordTransferTrial(cand.from_id, cand.to_id, beats, "repeat", answer).then((p) => {
      setProg(p);
      setResult(answer === "earlier_low_exit" ? "Correct: that take has the outgoing lows leaving earlier." : answer === "unsure" ? "No problem. That counts as unsure, not wrong." : answer === "scheduled" ? "Not this time: the other take is the one with the lows leaving earlier." : "Recorded.");
    }).catch((e) => notify(errText(e), "err"));
  };
  return (
    <div className="panel" style={{ marginTop: 8 }} role="group" aria-label="Unheard pair check">
      <b>Unheard-pair check</b>
      <p className="text2" style={{ margin: "4px 0" }}>The same idea on two tracks you have not compared yet, with no numbers. Best done on another day.</p>
      {!prog.can_repeat && <p className="muted">Compare one pair above first.</p>}
      {prog.can_repeat && !cmp && <button className="btn primary" disabled={busy} onClick={start}>{busy ? "Preparing…" : "Start check"}</button>}
      {prog.can_repeat && cand === null && <p className="muted">No further pair in your library that you have not already compared. Import more music to continue.</p>}
      {cmp && cand && <BlindPair items={[{ id: cmp.versions[0].variant_id, cache_key: cmp.versions[0].cache_key }, { id: cmp.versions[1].variant_id, cache_key: cmp.versions[1].cache_key }]}
        startS={leadInSeconds(cmp)} mustHear={changedSeconds(cmp)} master={master} factual question="In which take do the outgoing lows leave earlier?" onChoose={answered}
        reveal={() => <div role="status"><p style={{ marginTop: 0 }}>{result ?? "…"}</p><p className="muted">{cand.from_title} → {cand.to_title}. Only the outgoing low-EQ move differed.</p>
          <button className="btn small" onClick={() => { setCmp(null); setCand(undefined); setResult(null); }}>Done</button></div>} />}
      {prog.repeats > 0 && <p className="muted" style={{ marginBottom: 0 }}>Your checks: {prog.correct} correct of {prog.repeats}{prog.unsure ? ` (${prog.unsure} unsure)` : ""}. Stored only in this library. <button className="btn small" onClick={() => api.transferReset().then(() => api.transferProgress().then(setProg))}>Clear</button></p>}
    </div>
  );
}

/** "Try it in my loop" (ADR-115): the closest groove-sketch change to what each lesson isolates. Lessons with no
 *  honest equivalent in the sketch (pulse: kick decay; pattern: phrase order) get no button. */
const TRY_IN_LOOP: Record<string, { action: GrooveAction; note: string }> = {
  return: { action: "kick_break", note: "Like the lesson, B rests the kick in bar 3 so it lands again in bar 4. Your kick pin is lifted for this change only." },
  rhythm: { action: "move_rim", note: "Like the lesson, B moves only the rim. Listen for whether it now answers the hats or doubles them." },
  timing: { action: "swing", note: "The closest change the sketch has: B delays the off-beat hats a little (the lesson delayed the clap)." },
};

const VOICE_NAMES: Record<string, string> = { kick: "Kick", bass: "Bass", clap: "Clap", hat: "Hats", perc: "Upper phrase", rim: "Rim" };

/** One controlled lesson on original synthetic audio: hear, notice, choose, reveal. Needs no music library. */
function ControlledLesson({ m, master }: { m: LessonManifest; master: boolean }) {
  const { go } = useApp();
  const tryIt = TRY_IN_LOOP[m.lesson_id];
  const span = useMemo(() => lessonChangedSeconds(m), [m]);
  const [skip, setSkip] = useState(false);
  const label = (id: string) => m.versions.find((v) => v.id === id)?.label ?? id;
  const [objOutcome, setObjOutcome] = useState<boolean | null | undefined>(undefined);
  return (
    <section className="lesson" data-lesson={m.lesson_id} style={{ marginBottom: 16 }}>
      <h3 style={{ marginBottom: 4 }}>{m.title}</h3>
      <p className="text2" style={{ marginTop: 0 }}>Two eight-bar takes at {m.bpm} BPM, original synthetic examples in a random order. Only one thing differs between them.</p>
      <BlindPair items={[{ id: m.versions[0].id, cache_key: m.versions[0].cache_key }, { id: m.versions[1].id, cache_key: m.versions[1].cache_key }]} startS={0} master={master} mustHear={span}
        question={m.question} objective={{ text: m.objective_question, answer: m.objective_answer }} onObjective={(_, c) => setObjOutcome(c)}
        reveal={(order, chosen, choice) => (
          <div className="panel">
            <p style={{ marginTop: 0 }}>{objOutcome === true ? "You identified the change. " : objOutcome === false ? "You picked the other take for the change. " : "You weren't sure which take had the change. "}
              {chosen ? `You preferred: ${label(chosen)}. ` : choice === "both" ? "Both work for you. " : ""}
              Take 1 was “{label(order[0])}”, take 2 was “{label(order[1])}”.</p>
            <p>{m.changed} {m.explanation}</p>
            {m.versions.map((v) => (
              <div key={v.id} style={{ marginBottom: 6 }}>
                <div className="text2">{v.label}</div>
                {v.lanes.map((ln) => {
                  const other = m.versions.find((x) => x.id !== v.id)!.lanes.find((l) => l.voice === ln.voice)?.steps;
                  return <div key={ln.voice} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span className="muted" style={{ width: 90, fontSize: 12, fontWeight: ln.voice === m.changed_voice ? 700 : 400 }}>{VOICE_NAMES[ln.voice]}</span>
                    <div role="img" aria-label={`${VOICE_NAMES[ln.voice]} steps in ${v.label}`} style={{ display: "grid", gridTemplateColumns: `repeat(${m.bars}, 1fr)`, gap: 3, flex: 1 }}>
                      {Array.from({ length: m.bars }, (_, bar) => <span key={bar} style={{ fontFamily: "monospace", fontSize: 10, border: "1px solid var(--line)", textAlign: "center" }}>
                        {Array.from({ length: 16 }, (_, st) => { const on = ln.steps[bar * 16 + st]; const diff = other ? other[bar * 16 + st] !== on : false; return <span key={st} style={{ color: diff ? "var(--deck-b)" : undefined, fontWeight: diff ? 700 : 400 }}>{on ? "●" : "·"}</span>; })}
                      </span>)}
                    </div>
                  </div>;
                })}
              </div>
            ))}
            {m.shared_from_bar != null && <p className="muted">Bars {m.shared_from_bar + 1}–{m.bars} are identical in both takes.</p>}
            <p className="muted">{m.level_policy} {m.limit}</p>
            <p><b>Try it:</b> {m.transfer}</p>
            {tryIt && <p><button className="btn" onClick={() => go("set", { groove: tryIt.action, note: tryIt.note, from_lesson: m.lesson_id, nonce: Date.now() })}>Try it in my loop</button> <span className="muted">Opens your groove sketch with this change ready as B.</span></p>}
            {m.has_transfer_step && <TransferStep master={master} />}
          </div>)} />
      <p className="muted" style={{ marginTop: 8 }}>{skip ? m.explanation : <button className="btn small" onClick={() => setSkip(true)}>Read the explanation instead</button>}</p>
    </section>
  );
}

function ControlledLessons() {
  const { notify } = useApp();
  const [ms, setMs] = useState<LessonManifest[] | null>(null);
  const { navArg } = useApp();
  // opened from "Show me what that means": bring the named lesson into view once it has loaded
  useEffect(() => {
    const id = navArg?.lesson;
    if (!ms || !id) return;
    document.querySelector(`[data-lesson="${CSS.escape(String(id))}"]`)?.scrollIntoView({ block: "start" });
  }, [ms, navArg]);
  const [master, setMaster] = useState(false);
  useEffect(() => { api.controlledLessons().then(setMs).catch((e) => notify(errText(e), "err")); }, []);
  if (!ms) return <p className="muted">Preparing the listening exercises…</p>;
  return (
    <div>
      <h2>Controlled exercises</h2>
      <label className="text2" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={master} onChange={(e) => setMaster(e.target.checked)} style={{ minHeight: 0, margin: 0 }} /><span>Play on master output (default: cue/headphones)</span></label>
      {ms.map((m) => <ControlledLesson key={m.lesson_id} m={m} master={master} />)}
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
      <ControlledLessons />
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
