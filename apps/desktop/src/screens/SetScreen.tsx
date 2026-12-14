import { useEffect, useMemo, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { api, Brief, Candidate, Crate, errText, fmtTime, Insight, PlanView, Preview, ProjectInfo, ProjectView, Proposal, RECIPE_NAMES, RenderReport, Schedule, TrackDetail, TrackSummary } from "../api";
import { useApp, useTelemetry } from "../ctx";
import { mainSegments, outSeconds, Section, SetStrip } from "../components/SetStrip";
import { MixDiagram } from "../components/MixDiagram";

type Step = "describe" | "choose" | "shape" | "finish";
const STEPS: [Step, string][] = [["describe", "Describe"], ["choose", "Choose"], ["shape", "Shape"], ["finish", "Finish"]];
// Journey presets: the same corridors as host/src/planner.rs `journey_preset` (position, low, high).
const JOURNEYS: { id: string; name: string; line: string; c: [number, number, number][] }[] = [
  { id: "warm_up", name: "Warm-up", line: "Starts low, keeps rising", c: [[0, 0, 0.45], [0.5, 0.2, 0.65], [1, 0.4, 0.85]] },
  { id: "peak_time", name: "Peak time", line: "High early, holds", c: [[0, 0.4, 0.8], [0.4, 0.6, 1], [0.8, 0.7, 1], [1, 0.5, 0.9]] },
  { id: "wave", name: "Waves", line: "Rise, release, rise", c: [[0, 0.2, 0.6], [0.33, 0.5, 1], [0.55, 0.1, 0.5], [0.8, 0.6, 1], [1, 0.3, 0.7]] },
  { id: "hypnotic", name: "Hypnotic", line: "Steady, slow change", c: [[0, 0.3, 0.7], [0.5, 0.4, 0.8], [1, 0.4, 0.8]] },
  { id: "open", name: "Open", line: "No energy goal", c: [[0, 0, 1], [1, 0, 1]] },
];
const XS = [0, 0.2, 0.33, 0.4, 0.5, 0.55, 0.65, 0.8, 0.9, 1];
function at(c: [number, number, number][], x: number): [number, number] {
  for (let i = 1; i < c.length; i++) if (x <= c[i][0]) { const t = (x - c[i - 1][0]) / (c[i][0] - c[i - 1][0]); return [c[i - 1][1] + t * (c[i][1] - c[i - 1][1]), c[i - 1][2] + t * (c[i][2] - c[i - 1][2])]; }
  const l = c[c.length - 1]; return [l[1], l[2]];
}
// same point count for every journey, so the preview morphs smoothly (CSS `d` transition)
function band(c: [number, number, number][], W: number, H: number, p: number) {
  const y = (v: number) => (p + (1 - v) * (H - 2 * p)).toFixed(1);
  return "M" + XS.map((x) => `${(x * W).toFixed(1)},${y(at(c, x)[1])}`).join(" L") + " L" + [...XS].reverse().map((x) => `${(x * W).toFixed(1)},${y(at(c, x)[0])}`).join(" L") + " Z";
}
function mid(c: [number, number, number][], W: number, H: number, p: number) {
  return "M" + XS.map((x) => { const v = at(c, x); return `${(x * W).toFixed(1)},${(p + (1 - (v[0] + v[1]) / 2) * (H - 2 * p)).toFixed(1)}`; }).join(" L");
}
const minutes = (s: number) => Math.round(s / 60);
const slower = (rate: number) => Math.abs(rate - 1) < 0.0005 ? "recorded speed" : `${Math.abs((rate - 1) * 100).toFixed(1)}% ${rate < 1 ? "slower" : "faster"}`;
const DECK = ["var(--deck-a)", "var(--deck-b)"];

export default function SetScreen() {
  const { notify } = useApp();
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [pid, setPid] = useState<string | null>(null);
  const refresh = () => api.listProjects().then((p) => { setProjects(p); if (!pid && p[0]) setPid(p[0].id); return p; }).catch((e) => { notify(errText(e), "err"); return [] as ProjectInfo[]; });
  useEffect(() => { refresh(); }, []);
  return pid ? <Project key={pid} id={pid} projects={projects} setPid={setPid} refresh={refresh} />
    : <ProjectStart refresh={refresh} setPid={setPid} />;
}

function NewProject({ refresh, setPid }: { refresh: () => Promise<ProjectInfo[]>; setPid: (id: string) => void }) {
  const { notify } = useApp();
  const [name, setName] = useState("");
  return (
    <form className="rail-new" onSubmit={async (e) => {
      e.preventDefault();
      if (!name.trim()) return;
      try { const id = await api.createProject(name.trim()); setName(""); await refresh(); setPid(id); } catch (x) { notify(errText(x), "err"); }
    }}>
      <input aria-label="New project name" placeholder="New project name" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn primary" type="submit" disabled={!name.trim()}>Create</button>
    </form>
  );
}

function ImportProject({ refresh, setPid }: { refresh: () => Promise<ProjectInfo[]>; setPid: (id: string) => void }) {
  const { notify } = useApp();
  return <button className="btn small ghost" onClick={async () => {
    const path = await open({ multiple: false, directory: false, filters: [{ name: "SUBMOTIF project", extensions: ["submotif"] }] });
    if (typeof path !== "string") return;
    try {
      const r = await api.importProject(path);
      await refresh(); setPid(r.project_id);
      notify(`Imported “${r.name}” (${r.tracks} tracks)${r.locks_rehashed ? `. ${r.locks_rehashed} lock(s) kept and re-checked for this library` : ""}`);
    } catch (x) { notify(errText(x), "err"); }
  }}>Import project file…</button>;
}

function ProjectStart({ refresh, setPid }: { refresh: () => Promise<ProjectInfo[]>; setPid: (id: string) => void }) {
  return (
    <div className="sm-start">
      <h1>Make a set</h1>
      <p className="text2">Name a project, describe the set in a sentence, and compare three planned options. Nothing is changed until you pick one.</p>
      <NewProject refresh={refresh} setPid={setPid} />
      <ImportProject refresh={refresh} setPid={setPid} />
    </div>
  );
}

interface Clip { pv: Preview; proposal: Proposal; label: string }
interface Audition { title: string; sub: string; from: string; to: string; a: Clip; b: Clip | null; side: "a" | "b"; next: { asset_id: string; rate: number }; prev: { asset_id: string; rate: number } }

function Project({ id, projects, setPid, refresh }: { id: string; projects: ProjectInfo[]; setPid: (id: string) => void; refresh: () => Promise<ProjectInfo[]> }) {
  const { notify, go } = useApp();
  const [pv, setPv] = useState<ProjectView | null>(null);
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [regenerated, setRegenerated] = useState(false);
  const [cand, setCand] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [briefState, setBrief] = useState<Brief>({ duration_s: 3600, tolerance_s: 120, exclude: [], max_rate_change: 0.06, energy_corridor: [], seed: 1, beam_width: 24, alternatives: 3, min_play_bars: 32, time_budget_ms: 10000, project_rate: 48000, start: null, end: null, pool: null });
  const brief = briefState;
  const [journey, setJourney] = useState("warm_up");
  const [crate, setCrate] = useState("");
  const [insight, setInsight] = useState<Insight | null>(null);
  const [details, setDetails] = useState<Record<string, TrackDetail | null>>({});
  const [selJoin, setSelJoin] = useState<number | null>(null);
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const [replan, setReplan] = useState(false);
  const [aud, setAud] = useState<Audition | null>(null);
  const [master, setMaster] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [report, setReport] = useState<{ rev: string; r: RenderReport } | null>(null);

  const load = () => api.getProject(id).then((v) => { setPv(v); return v; }).catch((e) => { notify(errText(e), "err"); return null; });
  useEffect(() => { load(); api.listTracks("").then((t) => setTracks(t.filter((x) => x.status === "ready"))); api.listCrates().then(setCrates); }, [id]);
  useEffect(() => { const un = listen<number>("render-progress", (e) => setProgress(e.payload)); return () => { un.then((f) => f()); }; }, []);
  useEffect(() => { if (pv?.snapshot.brief) setBrief(pv.snapshot.brief); }, [pv?.snapshot.brief]);
  useEffect(() => {
    setInsight(null); setKeep(new Set()); setReplan(false);
    if (pv && pv.snapshot.placements.length > 0) api.setInsight(id).then(setInsight).catch(() => setInsight(null));
  }, [pv?.revision_id]);
  useEffect(() => { if (pv && step == null) setStep(pv.snapshot.placements.length ? "shape" : "describe"); }, [pv]);
  // analysed sections of every track on screen (accepted set and proposals)
  useEffect(() => {
    const ids = new Set<string>([...(pv?.snapshot.placements ?? []).map((p) => p.asset_id), ...(plan?.result.candidates ?? []).flatMap((c) => c.steps.map((s) => s.asset_id))]);
    const missing = [...ids].filter((a) => !(a in details));
    if (!missing.length) return;
    Promise.all(missing.map((a) => api.trackDetail(a).then((d) => [a, d] as const).catch(() => [a, null] as const))).then((rows) => setDetails((d) => ({ ...d, ...Object.fromEntries(rows) })));
  }, [pv?.revision_id, plan]);

  const snap = pv?.snapshot;
  const title = (aid: string) => tracks.find((t) => t.id === aid)?.title ?? details[aid]?.summary.title ?? aid.slice(0, 8);
  const locked = useMemo(() => new Set(snap?.locks.flatMap((l) => l.placement_ids) ?? []), [snap]);
  const has = !!snap && snap.placements.length > 0;
  const verified = !!snap && (snap.render_status === "full_render_verified" || (report?.rev === pv?.revision_id && report.r.status === "full_render_verified"));
  const jr = JOURNEYS.find((j) => j.id === journey) ?? JOURNEYS[0];

  const sectionsFor = (schedule: Schedule, assetOf: (segId: string) => string | undefined) => {
    const out: Record<string, Section[]> = {};
    const fs = schedule.rate_hz || 48000;
    for (const g of mainSegments(schedule)) {
      const segs = (details[assetOf(g.id) ?? ""]?.analysis?.structure?.segments ?? []) as { start_frame: number; end_frame: number; label: string }[];
      out[g.id] = segs.map((s) => ({ t0: outSeconds(g, s.start_frame, fs), t1: outSeconds(g, s.end_frame, fs), label: s.label }));
    }
    return out;
  };
  const sectionAt = (secs: Section[] | undefined, t: number) => secs?.find((s) => t >= s.t0 && t < s.t1)?.label;

  // ---------------------------------------------------------------- actions
  const generate = async (regen: boolean, over?: Brief) => {
    if (!pv) return;
    const brief = over ?? briefState;
    setBusy(regen ? "Planning new versions around your kept tracks…" : "Planning your set…"); setPlan(null); setAud(null);
    setStep("choose");
    try {
      const b = { ...brief, pool: crate ? crates.find((c) => c.id === crate)?.members ?? null : null };
      const r = regen ? await api.regenerateAfterLocks(id, pv.revision_id, brief.seed + 1) : await api.generateSet(id, pv.revision_id, b, journey);
      setPlan(r); setCand(0); setRegenerated(regen);
      if (r.result.candidates.length === 0) notify(r.result.diagnostics.join(" ") || "No set fits these constraints", "warn");
    } catch (e) { notify(errText(e), "err"); setStep(regen ? "shape" : "describe"); }
    setBusy(null);
  };
  const accept = async (c: Candidate) => {
    if (!plan) return;
    try { await api.acceptCandidate(plan.token, c.id); setPlan(null); setSelJoin(null); notify("Accepted as a new project revision"); await load(); setStep("shape"); }
    catch (e) { notify(errText(e), "err"); }
  };
  const play = (clip: Clip) => api.audition(clip.pv.cache_key, master, Math.max(0, clip.pv.overlap[0] / clip.pv.schedule.rate_hz - 8)).catch((e) => notify(errText(e), "err"));
  const hear = async (prev: { asset_id: string; rate: number; title: string }, next: { asset_id: string; rate: number; title: string; junction: Proposal["junction"]; estimate?: Proposal["estimate"] | null }, sub: string) => {
    setBusy("Rendering the join…");
    try {
      let estimate = next.estimate ?? null;
      if (!estimate) {
        const props = await api.proposeTransitions(prev.asset_id, next.asset_id, { master_bpm: snap?.master_bpm ?? undefined, max_rate_change: 0.16, limit: 50 });
        estimate = props.find((x) => JSON.stringify(x.junction) === JSON.stringify(next.junction))?.estimate ?? props[0]?.estimate ?? null;
      }
      const proposal = { junction: next.junction, rate_out: prev.rate, rate_in: next.rate, estimate, issues: [] } as unknown as Proposal;
      const pv2 = await api.renderTransition(prev.asset_id, next.asset_id, proposal);
      const a: Clip = { pv: pv2, proposal, label: RECIPE_NAMES[next.junction.recipe] };
      setAud({ title: `${prev.title} into ${next.title}`, sub, from: prev.title, to: next.title, a, b: null, side: "a", prev, next });
      play(a);
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const pickSide = async (side: "a" | "b") => {
    if (!aud) return;
    if (side === "a") { setAud({ ...aud, side }); play(aud.a); return; }
    if (aud.b) { setAud({ ...aud, side }); play(aud.b); return; }
    setBusy("Finding and rendering another way to join these two…");
    try {
      const props = await api.proposeTransitions(aud.prev.asset_id, aud.next.asset_id, { master_bpm: snap?.master_bpm ?? undefined, max_rate_change: 0.16, limit: 50 });
      const alt = props.find((x) => x.junction.recipe !== aud.a.proposal.junction.recipe);
      if (!alt) { notify("No other technique fits these two tracks", "warn"); setBusy(null); return; }
      alt.rate_out = aud.prev.rate; alt.rate_in = aud.next.rate;
      const pv2 = await api.renderTransition(aud.prev.asset_id, aud.next.asset_id, alt);
      const b: Clip = { pv: pv2, proposal: alt, label: `${RECIPE_NAMES[alt.junction.recipe]}, estimate ${alt.estimate.score.toFixed(2)}` };
      setAud({ ...aud, b, side: "b" }); play(b);
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const doReplan = async () => {
    if (!pv) return;
    try {
      let rev = pv.revision_id;
      const add = [...keep].filter((k) => !locked.has(k));
      if (add.length) rev = await api.lockPlacements(id, rev, add);
      setBusy("Planning new versions around your kept tracks…"); setPlan(null); setAud(null); setReplan(false); setStep("choose");
      const r = await api.regenerateAfterLocks(id, rev, brief.seed + 1);
      await load();
      setPlan(r); setCand(0); setRegenerated(true);
      if (r.result.candidates.length === 0) notify(r.result.diagnostics.join(" ") || "No set fits around the kept tracks", "warn");
    } catch (e) { notify(errText(e), "err"); await load(); setStep("shape"); }
    setBusy(null);
  };
  const exportFile = async (kind: "wav" | "cue_sheet" | "m3u" | "project") => {
    if (!snap || !pv) return;
    const ext = kind === "wav" ? "wav" : kind === "m3u" ? "m3u" : kind === "project" ? "submotif" : "txt";
    const dest = await save({ defaultPath: `${snap.name}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!dest) return;
    try {
      if (kind === "wav") {
        setProgress(0);
        const r = await api.renderSet(id, dest);
        setReport({ rev: pv.revision_id, r });
        notify(r.status === "full_render_verified" ? "Rendered and passed the checks" : "Rendered, but failed the checks", r.status === "full_render_verified" ? "ok" : "err");
        load();
      } else { await api.exportText(id, kind, dest); notify(kind === "project" ? "Project file exported (track identities only, no audio)" : "Exported"); }
    } catch (e) { notify(errText(e), "err"); }
    setProgress(null);
  };

  if (!pv || !snap || !step) return <div className="empty">Loading project…</div>;

  // ---------------------------------------------------------------- rail
  const nOpts = plan?.result.candidates.length ?? 0;
  const railSub: Record<Step, string> = {
    describe: `${minutes(brief.duration_s)} min, ${jr.name.toLowerCase()}`,
    choose: plan ? `${nOpts} option${nOpts === 1 ? "" : "s"} to compare` : has ? `${snap.placements.length} tracks, ${fmtTime(snap.duration_frames / snap.project_rate_hz)}` : "Compare options",
    shape: has ? `${locked.size} kept, ${snap.placements.length - 1} joins` : "After you pick an option",
    finish: verified ? "Rendered and checked" : "Render, rehearse, export",
  };
  const reachable: Record<Step, boolean> = { describe: true, choose: !!plan || has, shape: has, finish: has };
  const stepIdx = STEPS.findIndex(([s]) => s === step);
  const rev = pv.revisions.find((r) => r.id === pv.revision_id);

  return (
    <div className="sm">
      <aside className="sm-rail" aria-label="Set Maker steps">
        <div className="sm-project">
          <label className="field">Project<select value={id} onChange={(e) => setPid(e.target.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <h1>{snap.name}</h1>
        </div>
        <ol className="sm-steps" style={{ ["--fill-n" as any]: Math.max(0, stepIdx) / 3 }}>
          {STEPS.map(([s, name], i) => {
            const cur = s === step, done = i < stepIdx && reachable[s];
            return <li key={s}><button className={`sm-step${cur ? " cur" : ""}${done ? " done" : ""}`} aria-current={cur ? "step" : undefined} disabled={!reachable[s]} onClick={() => setStep(s)}>
              <span className="sm-dot">{done ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg> : i + 1}</span>
              <span><b>{name}</b><small>{railSub[s]}</small></span>
            </button></li>;
          })}
        </ol>
        <div className="sm-status">
          <div><span className={`sm-led ${verified ? "ok" : has ? "est" : ""}`} />{verified ? "Verified: full render passed" : has ? "Estimated: not rendered yet" : "No set yet"}</div>
          <small title={pv.revision_id}>Version {pv.revisions.length}, {rev?.reason ?? "saved"}</small>
          <button className="btn small" disabled={!rev?.parent_id} onClick={() => api.undo(id, pv.revision_id).then(load).catch((e) => notify(errText(e), "err"))}>Undo</button>
        </div>
        <details className="sm-projects"><summary>New or import</summary><NewProject refresh={refresh} setPid={setPid} /><ImportProject refresh={refresh} setPid={setPid} /></details>
      </aside>

      <div className="sm-main">
        <div className="sm-body">
          {busy && step !== "choose" && <div className="notice" role="status">{busy}</div>}
          {step === "describe" && <Describe brief={brief} setBrief={setBrief} journey={journey} setJourney={setJourney} crate={crate} setCrate={setCrate}
            crates={crates} tracks={tracks} busy={!!busy} onMake={() => generate(false)} go={go} />}

          {step === "choose" && (busy || !plan
            ? <Building label={busy ?? "Planning your set…"} />
            : <Choose plan={plan} cand={cand} setCand={setCand} brief={brief} regenerated={regenerated} title={title} sectionsFor={sectionsFor}
                onAccept={accept} onBack={() => { setPlan(null); setStep(has ? "shape" : "describe"); }} onMore={() => { const b2 = { ...brief, seed: brief.seed + 1 }; setBrief(b2); generate(false, b2); }}
                onHear={(c, k) => { const a = c.steps[k], b = c.steps[k + 1]; if (b.junction) hear(a, { ...b, junction: b.junction }, `option ${plan.result.candidates.indexOf(c) + 1}, its lowest join`); }} />)}

          {step === "shape" && has && (() => {
            const ps = snap.placements;
            const joinScores = ps.slice(1).map((_, k) => insight?.steps[k + 1]?.score ?? null);
            const valid = joinScores.map((s, k) => [s ?? 9, k] as const).sort((a, b) => a[0] - b[0]);
            const lowest = valid.length && valid[0][0] < 9 ? valid[0][1] : null;
            const sel = selJoin ?? lowest ?? 0;
            const segIdOf = (pid2: string) => snap.schedule.segments[ps.findIndex((x) => x.id === pid2)]?.id;
            const assetOfSeg = (segId: string) => ps[Number(segId.slice(1))]?.asset_id;
            const sections = sectionsFor(snap.schedule, assetOfSeg);
            const keptSet = new Set([...locked, ...keep]);
            const a = ps[sel], b = ps[sel + 1];
            const segs = mainSegments(snap.schedule);
            const fs = snap.schedule.rate_hz;
            const ov = segs[sel + 1] ? segs[sel + 1].out_start / fs + 0.5 : 0;
            const ctxA = sectionAt(sections[segs[sel]?.id], ov), ctxB = sectionAt(sections[segs[sel + 1]?.id], ov);
            const score = joinScores[sel];
            return <div className="sm-step-body">
              <header className="sm-head">
                <div><span className="sm-kicker">Step 3 of 4</span><h2>Shape your set</h2><p className="text2">Click a join to see and hear what happens there. Keep the tracks you like; the rest can be replanned around them.</p></div>
                <dl className="sm-stats">
                  <div><dt>Length</dt><dd>{fmtTime(snap.duration_frames / snap.project_rate_hz)}</dd></div>
                  <div><dt>Tracks</dt><dd>{ps.length}</dd></div>
                  <div><dt>Tempo</dt><dd>{snap.master_bpm?.toFixed(1)}<small> BPM</small></dd></div>
                  {typeof snap.generator?.transition_mean === "number" && <div><dt>Average join</dt><dd>{snap.generator.transition_mean.toFixed(2)}</dd></div>}
                </dl>
                <button className="btn primary big" onClick={() => setStep("finish")}>Looks good: finish the set</button>
              </header>
              <section className="sm-stage" aria-label="Accepted set">
                <SetStrip label="Accepted set timeline" schedule={snap.schedule} bpm={snap.master_bpm} sections={sections}
                  tracks={ps.map((p) => ({ segId: segIdOf(p.id) ?? p.id, title: p.title, kept: keptSet.has(p.id) }))}
                  joins={joinScores.map((s, k) => ({ score: s, aria: `Join ${k + 1}, ${ps[k].title} into ${ps[k + 1].title}${s != null ? `, ${s.toFixed(2)}` : ""}` }))}
                  selectedJoin={sel} lowestJoin={lowest} onJoin={(k) => setSelJoin(k)} replan={replan} tension={insight?.development?.tension} />
                {(snap.layers ?? []).length > 0 && <p className="text2 sm-layers">Layers on extra decks: {(snap.layers ?? []).map((l) => `${l.title} on deck ${l.deck + 1} at ${fmtTime(l.out_start / fs)}`).join("; ")}.</p>}
              </section>
              {replan && <div className="sm-confirm in">
                <span>The striped tracks and the joins around them will be planned again ({ps.length - keptSet.size} track{ps.length - keptSet.size === 1 ? "" : "s"}). {ps.filter((p) => keptSet.has(p.id)).map((p) => p.title).join(", ")} keep{keptSet.size === 1 ? "s its" : " their"} passage and may move a little in time. You can undo it.</span>
                <button className="btn" onClick={() => setReplan(false)}>Cancel</button>
                <button className="btn primary" onClick={doReplan}>Plan new versions</button>
              </div>}
              <div className="sm-grid">
                {a && b?.junction && <section className="sm-join" aria-label="Selected join">
                  <div className="sm-join-head">
                    <div>
                      <span className="sm-kicker muted">Join {sel + 1} of {ps.length - 1}, at {fmtTime(b.start_s)}</span>
                      <h3>{a.title} into {b.title}</h3>
                      <div className="text2">{RECIPE_NAMES[b.junction.recipe]}, {b.junction.overlap_bars} bars</div>
                      {(ctxA || ctxB) && <div className="sm-ctx"><span style={{ background: DECK[segs[sel]?.deck % 2] }}>{a.title}'s {ctxA ?? "?"}</span><span className="muted">overlaps</span><span style={{ background: DECK[segs[sel + 1]?.deck % 2] }}>{b.title}'s {ctxB ?? "?"}</span></div>}
                    </div>
                    <div className="sm-score">
                      <div className={`sm-score-n${lowest === sel ? " low" : ""}`}>{score != null ? score.toFixed(2) : "?"}</div>
                      <small>{score == null ? "Not estimated" : lowest === sel ? "Lowest in this set" : score >= 0.85 ? "Should be smooth" : "Should work"}</small>
                      <button className="btn primary" onClick={() => hear({ asset_id: a.asset_id, rate: a.rate, title: a.title }, { asset_id: b.asset_id, rate: b.rate, title: b.title, junction: b.junction! }, `at ${fmtTime(b.start_s)}`)}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8z" /></svg>Hear it</button>
                    </div>
                  </div>
                  <MixDiagram recipe={b.junction.recipe} bars={b.junction.overlap_bars} from={a.title} to={b.title} colA={DECK[segs[sel]?.deck % 2]} colB={DECK[segs[sel + 1]?.deck % 2]} />
                  {(insight?.steps[sel + 1]?.notes.length ?? 0) > 0 && <p className="why">Why it should work: {insight!.steps[sel + 1].notes.join("; ")}.</p>}
                  <button className="btn small ghost" onClick={() => go("lab", { from: a.asset_id, to: b.asset_id })}>Open in the Transition lab</button>
                </section>}
                <section className="sm-keep" aria-label="Keep tracks">
                  <h3>Keep what you like</h3>
                  <div className="row">
                    <button className="btn" disabled={keptSet.size === 0 || keptSet.size === ps.length || !!busy} onClick={() => setReplan(true)}>
                      {keptSet.size === 0 ? "Keep a track to replan the rest" : keptSet.size === ps.length ? "Everything is kept" : `Replan around ${keptSet.size} kept`}</button>
                    {locked.size > 0 && <button className="btn small ghost" onClick={() => { if (confirm("Remove all locks? Kept tracks may then be changed by replanning.")) api.unlockAll(id, pv.revision_id).then(load).catch((e) => notify(errText(e), "err")); }}>Unlock all</button>}
                  </div>
                  <ul>{ps.map((p) => {
                    const isLocked = locked.has(p.id), on = isLocked || keep.has(p.id);
                    return <li key={p.id}>
                      <span className="num">{fmtTime(p.start_s)}</span>
                      <span><b>{p.title}</b> <small>{slower(p.rate)}</small></span>
                      <button className={`chip-btn${on ? " on" : ""}`} aria-pressed={on} disabled={isLocked} title={isLocked ? "Kept in this version; Unlock all to release" : undefined}
                        aria-label={`${on ? "Kept" : "Keep"} ${p.title}`}
                        onClick={() => { setReplan(false); setKeep((s) => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; }); }}>{on ? "Kept" : "Keep"}</button>
                    </li>;
                  })}</ul>
                </section>
              </div>
            </div>;
          })()}

          {step === "finish" && has && <div className="sm-step-body sm-finish">
            <header className="sm-head"><div><span className="sm-kicker">Step 4 of 4</span><h2>Finish the set</h2></div></header>
            <section className="sm-card">
              <div className="sm-card-row">
                <div><h3>1. Render the audio</h3><p className="text2">Plays the whole plan through the same audio engine as live and checks peak level, clipping and gaps. Saves a WAV file.</p></div>
                <button className="btn primary" disabled={progress != null} onClick={() => exportFile("wav")}>{report?.rev === pv.revision_id ? "Render again…" : "Render WAV…"}</button>
              </div>
              <div className="sm-progress"><span style={{ width: `${progress != null ? progress * 100 : report?.rev === pv.revision_id || verified ? 100 : 0}%` }} className={verified ? "ok" : ""} /></div>
              {progress != null && <div className="row"><span className="text2">Rendering… {Math.round(progress * 100)}%</span><button className="btn small" onClick={() => api.cancelRender()}>Cancel</button></div>}
              {progress == null && <p className={verified ? "sm-ok" : "text2"}>{report?.rev === pv.revision_id
                ? report.r.status === "full_render_verified" ? `Passed the render checks: peak ${report.r.peak_dbfs.toFixed(2)} dBFS, ${report.r.clipped_samples} clipped samples. The set is verified.` : `Failed the render checks: ${report.r.issues.map((i) => i.message).join("; ")}`
                : verified ? "This version has passed a full render." : "Not rendered yet: what you see is an estimate."}</p>}
            </section>
            <section className="sm-card sm-card-row">
              <div><h3>2. Rehearse it</h3><p className="text2">Practise the set on the decks in the Booth.</p></div>
              <button className="btn" onClick={() => go("booth")}>Go to the Booth</button>
            </section>
            <section className="sm-card">
              <h3>3. Take it with you</h3>
              <div className="row"><button className="btn" onClick={() => exportFile("cue_sheet")}>Cue sheet…</button><button className="btn" onClick={() => exportFile("m3u")}>Playlist…</button>
                <button className="btn" onClick={() => exportFile("project")} title="Portable project file for another SUBMOTIF library (no audio)">Project file…</button></div>
              <p className="text2">The WAV file comes from step 1. A project file carries track identities only, never audio.</p>
            </section>
          </div>}
        </div>
        <AuditionBar aud={aud} master={master} setMaster={setMaster} onPlay={() => aud && play(aud.side === "a" ? aud.a : aud.b!)} onSide={pickSide} />
      </div>
    </div>
  );
}

function Describe(p: { brief: Brief; setBrief: (b: Brief) => void; journey: string; setJourney: (j: string) => void; crate: string; setCrate: (c: string) => void; crates: Crate[]; tracks: TrackSummary[]; busy: boolean; onMake: () => void; go: (s: any) => void }) {
  const { brief, setBrief } = p;
  const jr = JOURNEYS.find((j) => j.id === p.journey) ?? JOURNEYS[0];
  const lens = Array.from(new Set([10, 20, 30, 45, 60, 75, 90, 120, 180, 240, 360, minutes(brief.duration_s)])).sort((a, b) => a - b);
  const tols = Array.from(new Set([1, 2, 5, 10, 15, minutes(brief.tolerance_s)])).sort((a, b) => a - b);
  return (
    <div className="sm-step-body sm-describe">
      <span className="sm-kicker">Step 1 of 4</span>
      <p className="sm-sentence">
        Make me a <label className="tok"><span className="sr">Length (min)</span><select value={minutes(brief.duration_s)} onChange={(e) => setBrief({ ...brief, duration_s: Number(e.target.value) * 60 })}>{lens.map((m) => <option key={m} value={m}>{m}-minute</option>)}</select></label>{" "}
        set, give or take <label className="tok"><span className="sr">± tolerance (min)</span><select value={minutes(brief.tolerance_s)} onChange={(e) => setBrief({ ...brief, tolerance_s: Number(e.target.value) * 60 })}>{tols.map((m) => <option key={m} value={m}>{m} minute{m === 1 ? "" : "s"}</option>)}</select></label>,
        that opens with <label className="tok"><span className="sr">Opening track</span><select value={brief.start ?? ""} onChange={(e) => setBrief({ ...brief, start: e.target.value || null })}><option value="">any track</option>{p.tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>{" "}
        and ends with <label className="tok"><span className="sr">Closing track</span><select value={brief.end ?? ""} onChange={(e) => setBrief({ ...brief, end: e.target.value || null })}><option value="">any track</option>{p.tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>,
        from <label className="tok"><span className="sr">Crate</span><select value={p.crate} onChange={(e) => p.setCrate(e.target.value)}><option value="">my whole library</option>{p.crates.map((c) => <option key={c.id} value={c.id}>the {c.name} crate</option>)}</select></label>.
      </p>
      <div className="sm-shape">
        <div className="sm-journeys" role="radiogroup" aria-label="Journey">
          {JOURNEYS.map((j) => <button key={j.id} role="radio" aria-checked={j.id === p.journey} className={`sm-jt${j.id === p.journey ? " on" : ""}`} onClick={() => p.setJourney(j.id)}>
            <svg viewBox="0 0 120 40" width="100%" height="34" preserveAspectRatio="none" aria-hidden="true"><path d={band(j.c, 120, 40, 2)} /></svg>
            <b>{j.name}</b><small>{j.line}</small>
          </button>)}
        </div>
        <figure className="sm-preview">
          <div className="row"><b>{jr.name}</b><span className="grow" /><span className="muted">target energy, first track to last</span></div>
          <svg viewBox="0 0 1000 150" width="100%" height="150" preserveAspectRatio="none" role="img" aria-label={`${jr.name}: target energy band from the first track to the last`}>
            <line x1="0" x2="1000" y1="144" y2="144" className="base" />
            <path d={band(jr.c, 1000, 150, 6)} className="band" />
            <path d={mid(jr.c, 1000, 150, 6)} className="mid" />
          </svg>
          <figcaption className="muted">The planner keeps each track's level, relative to the others you choose from, inside this band where it can. Engineering presets, not emotion science.</figcaption>
        </figure>
      </div>
      <div className="sm-tune">
        <div><span className="sm-label">Decks</span><div className="seg" role="group" aria-label="Decks">{[[2, "2, classic"], [3, "3 + layers"], [4, "4 + layers"]].map(([v, l]) => <button key={v} aria-pressed={(brief.max_decks ?? 2) === v} onClick={() => setBrief({ ...brief, max_decks: v as number })}>{l}</button>)}</div></div>
        <div><span className="sm-label">Tempo can change by</span><div className="seg" role="group" aria-label="Tempo range">{[0.03, 0.06, 0.08, 0.1].map((x) => <button key={x} aria-pressed={brief.max_rate_change === x} onClick={() => setBrief({ ...brief, max_rate_change: x })}>±{Math.round(x * 100)}%</button>)}</div></div>
        <label className="field">Variation seed<input type="number" value={brief.seed} onChange={(e) => setBrief({ ...brief, seed: Number(e.target.value) })} style={{ width: 90 }} /></label>
        <span className="grow" />
        <button className="btn primary big" disabled={p.busy || p.tracks.length < 2} onClick={p.onMake}>Make {brief.alternatives} options</button>
      </div>
      {p.tracks.length < 2 && <p className="notice warn">Analyse at least two tracks to plan a set. <button className="btn small" onClick={() => p.go("library")}>Go to the Library</button></p>}
      <p className="muted sm-foot">All tracks play at one master tempo; tracks outside the tempo range are left out. Nothing changes in your project until you pick an option.</p>
    </div>
  );
}

function Building({ label }: { label: string }) {
  return (
    <div className="sm-building" role="status">
      <h2>{label}</h2>
      <div className="sm-build-strip" aria-hidden="true">{[14, 5, 10, 5, 20, 5, 9, 5, 12].map((w, i) => <span key={i} className={i % 2 ? "x" : i % 4 === 0 ? "a" : "b"} style={{ flex: w, animationDelay: `${i * 0.12}s` }} />)}</div>
      <p className="muted">Trying tracks, passages and techniques; every option is checked by an independent validator before you see it.</p>
    </div>
  );
}

function Choose(p: { plan: PlanView; cand: number; setCand: (i: number) => void; brief: Brief; regenerated: boolean; title: (a: string) => string;
  sectionsFor: (s: Schedule, assetOf: (segId: string) => string | undefined) => Record<string, Section[]>;
  onAccept: (c: Candidate) => void; onBack: () => void; onMore: () => void; onHear: (c: Candidate, k: number) => void }) {
  const cs = p.plan.result.candidates;
  const target = p.brief.duration_s, tol = p.brief.tolerance_s;
  const axis = Math.max(target + tol, ...cs.map((c) => c.duration_s)) * 1.02;
  const low = (c: Candidate) => { let k = -1, v = 9; c.steps.forEach((s, i) => { if (i > 0 && s.estimate && s.estimate.score < v) { v = s.estimate.score; k = i - 1; } }); return k >= 0 ? { k, v } : null; };
  const tags = cs.map(() => [] as string[]);
  if (cs.length > 1) {
    const by = (f: (c: Candidate) => number) => cs.reduce((bi, c, i) => (f(c) > f(cs[bi]) ? i : bi), 0);
    tags[by((c) => c.duration_s)].push("Fullest");
    tags[by((c) => c.transition_mean)].push("Best joins");
    tags[by((c) => -Math.abs(c.duration_s - target))].push("On target");
  }
  const c = cs[p.cand];
  const diff = (d: number) => { const s = Math.round(d - target); return s === 0 ? "exactly on target" : `${fmtTime(Math.abs(s))} ${s > 0 ? "over" : "under"} ${minutes(target)} min`; };
  return (
    <div className="sm-step-body" aria-label="Generated alternatives" role="region">
      {p.regenerated && <div className="sm-banner">New versions planned around your kept tracks. Kept tracks are pinned in each option.</div>}
      <header className="sm-head"><div><span className="sm-kicker">Step 2 of 4</span><h2>Proposals</h2>
        <p className="text2">{p.plan.result.expanded_states.toLocaleString()} combinations checked in {p.plan.result.elapsed_ms} ms. Blocks are tracks, blends are transitions, the number under a blend is its estimated quality (0 to 1). Your project stays as it is until you pick one.</p>
        {p.plan.profile && !p.plan.profile.neutral && <p className="muted">Taste profile v{p.plan.profile.version} applied: {p.plan.profile.favourites} favourite(s) preferred on ties{p.plan.profile.excluded ? `, ${p.plan.profile.excluded} avoided track(s) left out` : ""}{p.plan.profile.avoided_recipes.length ? `, not using ${p.plan.profile.avoided_recipes.map((r) => RECIPE_NAMES[r]).join(", ")}` : ""}.</p>}
      </div></header>
      {cs.length === 0 && <div className="notice warn">{p.plan.result.diagnostics.join(" ") || "No set fits these constraints."} <button className="btn small" onClick={p.onBack}>Change the brief</button></div>}
      {cs.length > 0 && <div className="sm-options">
        <div className="sm-axis"><span /><div>
          <span className="sm-axis-band" style={{ left: `${(100 * (target - tol)) / axis}%`, width: `${(100 * 2 * tol) / axis}%` }} />
          <span className="sm-axis-target" style={{ left: `${(100 * target) / axis}%` }}>Your {minutes(target)} min</span>
          <span style={{ left: 0 }}>0:00</span><span style={{ right: 0 }}>{fmtTime(axis)}</span>
        </div><span /></div>
        {cs.map((x, i) => {
          const l = low(x);
          const assetOf = (segId: string) => x.steps[Number(segId.slice(1))]?.asset_id;
          return <div key={x.id} className={`sm-option${i === p.cand ? " on" : ""}`}>
            <button className="sm-option-name" aria-pressed={i === p.cand} onClick={() => p.setCand(i)}>
              <span><b>Option {i + 1}</b>{tags[i].map((t) => <em key={t}>{t}</em>)}</span>
              <small>{x.steps.length} tracks, {diff(x.duration_s)}</small>
              <small>Average join {x.transition_mean.toFixed(2)}{l ? `, lowest ${l.v.toFixed(2)}` : ""}</small>
            </button>
            <SetStrip compact label={`Option ${i + 1} timeline`} schedule={x.schedule} axisMax={axis} target={{ at: target, lo: target - tol, hi: target + tol }}
              sections={p.sectionsFor(x.schedule, assetOf)} lowestJoin={l?.k ?? null} endLabel={fmtTime(x.duration_s)}
              tracks={x.steps.map((s, k) => ({ segId: `p${k}`, title: s.title, kept: !!s.locked_id }))}
              joins={x.steps.slice(1).map((s, k) => ({ score: s.estimate?.score ?? null, aria: `${x.steps[k].title} into ${s.title}` }))} />
            <button className="btn small" disabled={!l} onClick={() => l && p.onHear(x, l.k)}><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8z" /></svg>Lowest join</button>
            {x.issues.length > 0 && <div className="notice err sm-option-issues">Validator: {x.issues.map((v) => v.message).join("; ")}</div>}
          </div>;
        })}
      </div>}
      <div className="sm-actions">
        <button className="btn ghost" onClick={p.onBack}>Back</button>
        <span className="grow" />
        {!p.regenerated && <button className="btn" onClick={p.onMore}>Show 3 different options</button>}
        {c && <button className="btn primary big" disabled={c.issues.length > 0} onClick={() => p.onAccept(c)}>Accept this option</button>}
      </div>
      {c && <ol className="sm-order">{c.steps.map((s, i) => <li key={i} className={s.locked_id ? "kept" : ""}>
        <span className="num">{fmtTime(s.start_s)}</span>
        <span>{s.locked_id && <span aria-label="locked" title="Kept from the accepted set">🔒 </span>}<b>{s.title}</b> <span className="text2">{s.junction ? `${RECIPE_NAMES[s.junction.recipe]}, ${s.junction.overlap_bars} bars, estimate ${s.estimate?.score.toFixed(2)}` : "opens the set"}</span>
          {s.estimate && s.estimate.notes.length > 0 && <span className="why">{s.estimate.notes.join("; ")}</span>}</span>
        <span className="num text2">{slower(s.rate)}</span>
      </li>)}</ol>}
      {c && c.layers.length > 0 && <p className="text2">Layers on extra decks: {c.layers.map((l) => `${l.title} on deck ${l.deck + 1} (${l.reasons.join("; ")})`).join(" · ")}</p>}
    </div>
  );
}

function AuditionBar({ aud, master, setMaster, onPlay, onSide }: { aud: Audition | null; master: boolean; setMaster: (b: boolean) => void; onPlay: () => void; onSide: (s: "a" | "b") => void }) {
  const t = useTelemetry(10);
  const playing = !!aud && !!t?.preview_playing;
  const clip = aud ? (aud.side === "a" ? aud.a : aud.b) : null;
  const pos = t?.preview_duration_s ? (100 * (t.preview_position_s ?? 0)) / t.preview_duration_s : 0;
  return (
    <footer className="sm-audition" aria-label="Audition">
      <button className="sm-play" aria-label={playing ? "Stop" : "Play"} disabled={!aud} onClick={() => (playing ? api.auditionStop() : onPlay())}>
        {playing ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h12v14H6z" /></svg> : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8z" /></svg>}
      </button>
      <div className="sm-aud-main">
        <div className="sm-aud-title">{playing && <span className="eq" aria-hidden="true"><i /><i /><i /></span>}<b>{aud ? aud.title : "Nothing to play yet"}</b>
          <span className="muted">{aud ? `${aud.sub}${clip ? `, ${clip.label}` : ""}${clip ? `, peak ${clip.pv.metrics.peak_dbfs.toFixed(1)} dBFS` : ""}` : "Press Hear it on any join, or Lowest join on an option."}</span></div>
        <div className="sm-aud-track"><span style={{ width: `${playing ? pos : 0}%` }} /></div>
      </div>
      <div className="seg" role="group" aria-label="Compare techniques">
        <button aria-pressed={aud?.side === "a"} disabled={!aud} onClick={() => onSide("a")}>A: this way</button>
        <button aria-pressed={aud?.side === "b"} disabled={!aud} onClick={() => onSide("b")}>B: another way</button>
      </div>
      <label className="sm-master"><input type="checkbox" checked={master} onChange={(e) => setMaster(e.target.checked)} />Master output</label>
    </footer>
  );
}
