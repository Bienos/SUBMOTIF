import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { api, Brief, Candidate, Crate, errText, fmtTime, Insight, PlanView, Preview, ProjectInfo, ProjectView, Proposal, RECIPE_NAMES, Snapshot, TrackSummary } from "../api";
import { useApp } from "../ctx";
import { SetMap, SetThumb } from "../components/SetMap";
import { PreviewPanel } from "./Lab";

const JOURNEYS: [string, string][] = [["warm_up", "Warm-up (rising)"], ["peak_time", "Peak time (high, plateau)"], ["wave", "Waves (rise, release, rise)"], ["hypnotic", "Hypnotic (steady, slow change)"], ["open", "Open (no energy goal)"]];
const pct = (rate: number, digits = 1) => `${rate >= 1 ? "+" : "−"}${Math.abs((rate - 1) * 100).toFixed(digits)}%`;

export default function SetScreen() {
  const { notify } = useApp();
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [pid, setPid] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const refresh = () => api.listProjects().then((p) => { setProjects(p); if (!pid && p[0]) setPid(p[0].id); }).catch((e) => notify(errText(e), "err"));
  useEffect(() => { refresh(); }, []);
  return (
    <div className="set-screen">
      <aside className="set-rail" aria-label="Projects">
        <h2 className="rail-title">Projects</h2>
        <form className="rail-new" onSubmit={async (e) => {
          e.preventDefault();
          const name = newName.trim();
          if (!name) return;
          try { const id = await api.createProject(name); setNewName(""); await refresh(); setPid(id); } catch (x) { notify(errText(x), "err"); }
        }}>
          <input aria-label="New project name" placeholder="New project name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="btn primary" type="submit" disabled={!newName.trim()}>Create</button>
        </form>
        <div className="rail-list">
          {projects.map((p) => <button key={p.id} className="rail-item" aria-pressed={p.id === pid} onClick={() => setPid(p.id)}>{p.name}</button>)}
          {projects.length === 0 && <p className="muted">Create a project to plan a set.</p>}
        </div>
        <button className="btn small" onClick={async () => {
          const path = await open({ multiple: false, directory: false, filters: [{ name: "SUBMOTIF project", extensions: ["submotif"] }] });
          if (typeof path !== "string") return;
          try {
            const r = await api.importProject(path);
            await refresh(); setPid(r.project_id);
            notify(`Imported “${r.name}” (${r.tracks} tracks)${r.locks_rehashed ? `. ${r.locks_rehashed} lock(s) kept and re-checked for this library` : ""}`);
          } catch (x) { notify(errText(x), "err"); }
        }}>Import project file…</button>
      </aside>
      {pid ? <Project key={pid} id={pid} /> : <div className="empty">No project selected.</div>}
    </div>
  );
}

function Stat({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <div className="stat" title={hint}><dt>{label}</dt><dd>{children}</dd></div>;
}

function Project({ id }: { id: string }) {
  const { notify } = useApp();
  const [pv, setPv] = useState<ProjectView | null>(null);
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [cand, setCand] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [lockSel, setLockSel] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<{ p: Proposal; pv: Preview; from: string; to: string } | null>(null);
  const [master, setMaster] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [brief, setBrief] = useState<Brief>({ duration_s: 3600, tolerance_s: 120, exclude: [], max_rate_change: 0.06, energy_corridor: [], seed: 1, beam_width: 24, alternatives: 3, min_play_bars: 32, time_budget_ms: 10000, project_rate: 48000, start: null, end: null, pool: null });
  const [journey, setJourney] = useState("warm_up");
  const [crate, setCrate] = useState("");
  const [insight, setInsight] = useState<Insight | null>(null);

  const load = () => api.getProject(id).then(setPv).catch((e) => notify(errText(e), "err"));
  useEffect(() => { load(); api.listTracks("").then((t) => setTracks(t.filter((x) => x.status === "ready"))); api.listCrates().then(setCrates); }, [id]);
  useEffect(() => { const un = listen<number>("render-progress", (e) => setProgress(e.payload)); return () => { un.then((f) => f()); }; }, []);
  useEffect(() => { if (pv?.snapshot.brief) setBrief(pv.snapshot.brief); }, [pv?.snapshot.brief]);
  useEffect(() => {
    setInsight(null);
    if (pv && pv.snapshot.placements.length > 0) api.setInsight(id).then(setInsight).catch(() => setInsight(null));
  }, [pv?.revision_id]);

  const snap = pv?.snapshot;
  const title = (aid: string) => tracks.find((t) => t.id === aid)?.title ?? aid.slice(0, 8);
  const locked = useMemo(() => new Set(snap?.locks.flatMap((l) => l.placement_ids) ?? []), [snap]);
  const candidate: Candidate | undefined = plan?.result.candidates.find((c) => c.id === cand);

  const generate = async (regen: boolean) => {
    if (!pv) return;
    setBusy(regen ? "Regenerating around the locked tracks…" : "Planning set…"); setPlan(null); setCand(null);
    try {
      const b = { ...brief, pool: crate ? crates.find((c) => c.id === crate)?.members ?? null : null };
      const r = regen ? await api.regenerateAfterLocks(id, pv.revision_id, brief.seed + 1) : await api.generateSet(id, pv.revision_id, b, journey);
      setPlan(r); setCand(r.result.candidates[0]?.id ?? null);
      if (r.result.candidates.length === 0) notify(r.result.diagnostics.join(" ") || "No set found within the constraints", "warn");
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const accept = async () => {
    if (!plan || !cand) return;
    try { await api.acceptCandidate(plan.token, cand); setPlan(null); notify("Accepted as a new project revision"); load(); }
    catch (e) { notify(errText(e), "err"); }
  };
  const previewTransition = async (i: number) => {
    if (!snap) return;
    const p = snap.placements[i], prev = snap.placements[i - 1];
    if (!p?.junction || !prev) return;
    setBusy("Rendering transition preview…");
    try {
      const props = await api.proposeTransitions(prev.asset_id, p.asset_id, { master_bpm: snap.master_bpm ?? undefined, max_rate_change: 0.16, limit: 50 });
      const match = props.find((x) => JSON.stringify(x.junction) === JSON.stringify(p.junction));
      const proposal: Proposal = match ?? { junction: p.junction, rate_out: prev.rate, rate_in: p.rate, estimate: props[0]?.estimate, issues: [] } as Proposal;
      proposal.rate_out = prev.rate; proposal.rate_in = p.rate;
      const r = await api.renderTransition(prev.asset_id, p.asset_id, proposal);
      setPreview({ p: proposal, pv: r, from: prev.title, to: p.title });
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const exportFile = async (kind: "wav" | "cue_sheet" | "m3u" | "project") => {
    if (!snap) return;
    const ext = kind === "wav" ? "wav" : kind === "m3u" ? "m3u" : kind === "project" ? "submotif" : "txt";
    const dest = await save({ defaultPath: `${snap.name}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!dest) return;
    try {
      if (kind === "wav") {
        setProgress(0);
        const r = await api.renderSet(id, dest);
        notify(`Rendered ${fmtTime(r.frames / snap.project_rate_hz)}, peak ${r.peak_dbfs.toFixed(2)} dBFS. ${r.status === "full_render_verified" ? "Passed the render checks." : "Failed the render checks: " + r.issues.map((i) => i.message).join("; ")}`, r.status === "full_render_verified" ? "ok" : "err");
      } else { await api.exportText(id, kind, dest); notify(kind === "project" ? "Project file exported (track identities only, no audio)" : "Exported"); }
    } catch (e) { notify(errText(e), "err"); }
    setProgress(null);
  };

  if (!pv || !snap) return <div className="empty">Loading project…</div>;
  const has = snap.placements.length > 0;
  const segTitle: Record<string, string> = {};
  snap.schedule.segments.forEach((s) => (segTitle[s.id] = snap.placements.find((p) => p.id === s.id)?.title ?? (snap.layers ?? []).find((l) => l.segment_id === s.id)?.title ?? title(s.asset_id)));
  const segHandover: Record<string, string> = {};
  snap.placements.forEach((p) => { if (p.junction) segHandover[p.id] = `${RECIPE_NAMES[p.junction.recipe]}, ${p.junction.overlap_bars} bars`; });
  const selIdx = sel ? snap.schedule.segments.findIndex((s) => s.id === sel) : -1;
  const selP = selIdx >= 0 ? snap.placements[selIdx] : null;
  const selLayer = sel && !selP ? (snap.layers ?? []).find((l) => l.segment_id === sel) : null;
  const rev = pv.revisions.find((r) => r.id === pv.revision_id);
  const journeyLabel = JOURNEYS.find(([k]) => k === journey)?.[1] ?? journey;
  const briefSummary = `${Math.round(brief.duration_s / 60)} min ± ${Math.round(brief.tolerance_s / 60)}, ${journeyLabel.split(" (")[0].toLowerCase()}, ${brief.max_decks ?? 2} decks, tempo ±${Math.round(brief.max_rate_change * 100)}%`;

  return (
    <div className="set-main">
      <header className="set-head">
        <div className="set-title">
          <h1>{snap.name}</h1>
          <dl className="set-stats">
            {has ? <>
              <Stat label="Tracks">{snap.placements.length}</Stat>
              <Stat label="Length">{fmtTime(snap.duration_frames / snap.project_rate_hz)}</Stat>
              <Stat label="Tempo">{snap.master_bpm?.toFixed(1)}<small> BPM</small></Stat>
              <Stat label="Locked">{locked.size}</Stat>
              <Stat label="Status" hint="Estimated until the full render passes its checks">{snap.render_status === "full_render_verified" ? "Render verified" : "Estimated"}</Stat>
            </> : <Stat label="Status">No set yet</Stat>}
            <Stat label="Revision" hint={pv.revision_id}><span className="tnum">{pv.revision_id.slice(0, 8)}</span><small> ({pv.revisions.length} in history)</small></Stat>
          </dl>
        </div>
        <div className="set-actions">
          <button className="btn" disabled={!rev?.parent_id} onClick={() => api.undo(id, pv.revision_id).then(load).catch((e) => notify(errText(e), "err"))}>Undo</button>
          <div className="btn-group" role="group" aria-label="Export">
            <button className="btn" disabled={!has} onClick={() => exportFile("cue_sheet")}>Cue sheet…</button>
            <button className="btn" disabled={!has} onClick={() => exportFile("m3u")}>Playlist…</button>
            <button className="btn" onClick={() => exportFile("project")} title="Portable project file for another SUBMOTIF library (no audio)">Project file…</button>
          </div>
          <button className="btn primary" disabled={!has || progress != null} onClick={() => exportFile("wav")}>Render WAV…</button>
          {progress != null && <div className="render-progress" role="status" aria-label="Rendering"><div className="progress"><span style={{ width: `${progress * 100}%` }} /></div><span className="tnum">{Math.round(progress * 100)}%</span><button className="btn small" onClick={() => api.cancelRender()}>Cancel</button></div>}
        </div>
      </header>

      <details open={!has} className="brief">
        <summary><span className="brief-title">Set brief</span><span className="text2">{briefSummary}</span></summary>
        <div className="brief-grid">
          <label className="field">Length (min)<input type="number" min={5} max={360} value={Math.round(brief.duration_s / 60)} onChange={(e) => setBrief({ ...brief, duration_s: Number(e.target.value) * 60 })} /></label>
          <label className="field">± tolerance (min)<input type="number" min={1} max={30} value={Math.round(brief.tolerance_s / 60)} onChange={(e) => setBrief({ ...brief, tolerance_s: Number(e.target.value) * 60 })} /></label>
          <label className="field">Journey<select value={journey} onChange={(e) => setJourney(e.target.value)}>{JOURNEYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field">Crate<select value={crate} onChange={(e) => setCrate(e.target.value)}><option value="">Whole library</option>{crates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field">Opening track<select value={brief.start ?? ""} onChange={(e) => setBrief({ ...brief, start: e.target.value || null })}><option value="">Any</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label className="field">Closing track<select value={brief.end ?? ""} onChange={(e) => setBrief({ ...brief, end: e.target.value || null })}><option value="">Any</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label className="field">Decks<select value={brief.max_decks ?? 2} onChange={(e) => setBrief({ ...brief, max_decks: Number(e.target.value) })}
            title="3–4 decks add percussion and texture layers from unused tracks where they complement the playing track">
            <option value={2}>2 (classic)</option><option value={3}>3 (+ layers)</option><option value={4}>4 (+ layers)</option></select></label>
          <label className="field">Tempo range<select value={brief.max_rate_change} onChange={(e) => setBrief({ ...brief, max_rate_change: Number(e.target.value) })}>{[0.03, 0.06, 0.08, 0.1].map((x) => <option key={x} value={x}>±{x * 100}%</option>)}</select></label>
          <label className="field">Seed<input type="number" value={brief.seed} onChange={(e) => setBrief({ ...brief, seed: Number(e.target.value) })} /></label>
        </div>
        <div className="brief-foot">
          <p className="muted">Energy journeys are engineering presets over each track's relative level, not emotion science. All tracks play at one master tempo; tracks outside the tempo range are left out.</p>
          <button className="btn primary" disabled={!!busy || tracks.length < 2} onClick={() => generate(false)}>Generate</button>
        </div>
        {tracks.length < 2 && <p className="notice warn">Analyse at least two tracks in the Library to plan a set.</p>}
      </details>

      {busy && <div className="notice" role="status">{busy}</div>}

      {plan && <section className="proposals" aria-label="Generated alternatives">
        <div className="section-head">
          <h2>Proposals</h2>
          <span className="muted">{plan.result.expanded_states} options evaluated in {plan.result.elapsed_ms} ms. Nothing changes until you accept.</span>
        </div>
        {plan.profile && <p className="text2 profile-line">{plan.profile.neutral ? "Taste profile is neutral, so it was not applied." :
          [`Taste profile v${plan.profile.version} applied: ${plan.profile.favourites} favourite(s) preferred on ties`,
            plan.profile.excluded ? `${plan.profile.excluded} avoided track(s) left out` : "",
            plan.profile.avoided_recipes.length ? `not using ${plan.profile.avoided_recipes.map((r) => RECIPE_NAMES[r]).join(", ")}` : "",
            plan.profile.preferred_recipes.length ? `preferring ${plan.profile.preferred_recipes.map((r) => RECIPE_NAMES[r]).join(", ")}` : "",
            `at least ${plan.profile.min_play_bars} bars per track`, ...plan.profile.notes].filter(Boolean).join("; ") + "."}</p>}
        {plan.result.candidates.length > 0 && <div className="compare" role="group" aria-label="Choose an option">
          {plan.result.candidates.map((c, i) => <button key={c.id} className="option" aria-pressed={c.id === cand} onClick={() => setCand(c.id)}>
            <span className="option-name">Option {i + 1}{c.issues.length > 0 && <span className="badge err">validator</span>}</span>
            <SetThumb schedule={c.schedule} />
            <dl className="option-stats">
              <div><dt>Tracks</dt><dd>{c.steps.length}</dd></div>
              <div><dt>Length</dt><dd>{fmtTime(c.duration_s)}</dd></div>
              <div title="Mean estimated transition quality (0 to 1)"><dt>Mean</dt><dd>{c.transition_mean.toFixed(2)}</dd></div>
              <div title="Estimated quality of the weakest transition (0 to 1)"><dt>Weakest</dt><dd>{(1 - c.worst_transition).toFixed(2)}</dd></div>
            </dl>
          </button>)}
        </div>}
        {candidate && <>
          <SetMap label="Proposed set timeline" schedule={candidate.schedule} dev={candidate.development}
            titles={Object.fromEntries(candidate.schedule.segments.map((s) => [s.id, (s.id.startsWith("p") ? candidate.steps[Number(s.id.slice(1))]?.title : candidate.layers.find((l) => l.segment_id === s.id)?.title) ?? title(s.asset_id)]))}
            locked={new Set(candidate.steps.flatMap((s, i) => s.locked_id ? [`p${i}`] : []))}
            handovers={Object.fromEntries(candidate.steps.flatMap((s, i) => s.junction ? [[`p${i}`, `${RECIPE_NAMES[s.junction.recipe]}, ${s.junction.overlap_bars} bars`]] : []))} />
          <ol className="running">
            {candidate.steps.map((s, i) => <li key={i} className={s.locked_id ? "locked" : ""}>
              <span className="run-time tnum">{fmtTime(s.start_s)}</span>
              <div className="run-body">
                <div className="run-title">{s.locked_id && <span aria-label="locked" title="Locked: kept from the accepted set">🔒 </span>}<b>{s.title}</b>
                  <span className="run-how">{s.junction ? `${RECIPE_NAMES[s.junction.recipe]}, ${s.junction.overlap_bars} bars, estimate ${s.estimate?.score.toFixed(2)}` : "Opens the set"}</span></div>
                {s.estimate && s.estimate.notes.length > 0 && <div className="why">{s.estimate.notes.join("; ")}</div>}
              </div>
              <span className="run-tempo tnum" title="Tempo change from the track's own tempo">{pct(s.rate)}</span>
            </li>)}
          </ol>
          {candidate.layers.length > 0 && <div className="layers"><h3 className="sub">Layers on extra decks <span className="muted">(low end removed)</span></h3>
            <ul>{candidate.layers.map((l) => <li key={l.segment_id}><span className="tnum">{fmtTime(l.out_start / candidate.schedule.rate_hz)}</span> <b>{l.title}</b> on deck {l.deck + 1}{l.kind === "bridge" ? `, bridging into ${candidate.steps.find((s) => s.asset_id === l.bridge_to)?.title ?? "the next track"}` : ""}, {l.bars} bars at {l.gain_db.toFixed(0)} dB. <span className="text2">{l.reasons.join("; ")}</span></li>)}</ul></div>}
          {candidate.issues.length > 0 && <div className="notice err">Validator: {candidate.issues.map((x) => x.message).join("; ")}</div>}
          <div className="proposal-actions"><button className="btn primary" disabled={candidate.issues.length > 0} onClick={accept}>Accept this option</button><button className="btn" onClick={() => setPlan(null)}>Discard proposals</button></div>
        </>}
      </section>}

      {has && <section className="accepted" aria-label="Accepted set">
        <SetMap label="Accepted set timeline" schedule={snap.schedule} titles={segTitle} dev={insight?.development} handovers={segHandover}
          locked={new Set([...locked].map((p) => snap.schedule.segments[snap.placements.findIndex((x) => x.id === p)]?.id))} selected={sel} onSelect={(s) => { setSel(s); setPreview(null); }} />
        <div className="accepted-grid">
          <div className="order">
            <div className="lock-bar">
              <button className="btn" disabled={lockSel.size === 0} onClick={() => api.lockPlacements(id, pv.revision_id, [...lockSel]).then(() => { setLockSel(new Set()); load(); notify("Locked: regeneration keeps these tracks"); }).catch((e) => notify(errText(e), "err"))}>Lock selected</button>
              <button className="btn" disabled={locked.size === 0} onClick={() => { if (confirm("Remove all locks? Locked tracks may then be changed by regeneration.")) api.unlockAll(id, pv.revision_id).then(load).catch((e) => notify(errText(e), "err")); }}>Unlock all</button>
              <button className="btn primary" disabled={locked.size === 0 || !!busy} onClick={() => generate(true)}>Regenerate after locks</button>
              {lockSel.size > 0 && <span className="text2 tnum">{lockSel.size} ticked</span>}
            </div>
            <p className="text2 lock-hint">Lock any tracks, at the start, in the middle or at the end. Regenerating keeps each locked track's passage and the transitions between locked neighbours and replaces the rest, so a locked track may move earlier or later.</p>
            <table className="data order-table">
              <thead><tr><th>Lock</th><th>#</th><th>Start</th><th>Track</th><th>Transition in</th><th>Tempo</th><th /></tr></thead>
              <tbody>{snap.placements.map((p, i) => <tr key={p.id} className={`${snap.schedule.segments[i]?.id === sel ? "sel" : ""}${locked.has(p.id) ? " locked" : ""}`} onClick={() => { setSel(snap.schedule.segments[i]?.id); setPreview(null); }}>
                <td onClick={(e) => e.stopPropagation()}>{locked.has(p.id) ? <span aria-label={`${p.title} is locked`} title="Locked">🔒</span> : <input type="checkbox" aria-label={`Select ${p.title} to lock`} checked={lockSel.has(p.id)} onChange={() => setLockSel((s) => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; })} />}</td>
                <td className="tnum">{i + 1}</td><td className="tnum">{fmtTime(p.start_s)}</td><td className="track-cell">{p.title}</td>
                <td className="how-cell">{p.junction ? <span>{RECIPE_NAMES[p.junction.recipe]}<span className="muted">, {p.junction.overlap_bars} bars</span></span> : <span className="muted">Opens the set</span>}
                  {(insight?.steps[i]?.notes.length ?? 0) > 0 && <div className="why" title={insight!.steps[i].notes.join("\n")}>{insight!.steps[i].notes.slice(0, 2).join("; ")}</div>}</td>
                <td className="tnum">{pct(p.rate)}</td>
                <td>{p.junction && <button className="btn small" onClick={(e) => { e.stopPropagation(); previewTransition(i); }}>Preview</button>}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <aside className="set-inspector" aria-label="Details">
            {preview ? <PreviewPanel p={preview.p} pv={preview.pv} from={preview.from} to={preview.to} master={master} setMaster={setMaster} /> :
              selP ? <div className="panel"><div className="insp-title">{selP.title}</div><dl className="kv">
                <dt>Starts</dt><dd className="tnum">{fmtTime(selP.start_s)}</dd><dt>Entry bar</dt><dd className="tnum">{selP.entry_bar + 1}</dd>
                <dt>Tempo change</dt><dd className="tnum">{pct(selP.rate, 2)}</dd>
                <dt>In via</dt><dd>{selP.junction ? `${RECIPE_NAMES[selP.junction.recipe]}, out of bar ${selP.junction.exit_bar + 1}, ${selP.junction.overlap_bars} bars` : "Opens the set"}</dd>
                <dt>Locked</dt><dd>{locked.has(selP.id) ? "Yes" : "No"}</dd>
                {(insight?.steps[selIdx]?.notes.length ?? 0) > 0 && <><dt>Why</dt><dd><ul>{insight!.steps[selIdx].notes.map((n) => <li key={n}>{n}</li>)}</ul></dd></>}</dl>
                {selP.junction && <button className="btn" onClick={() => previewTransition(selIdx)}>Render and audition transition</button>}</div>
              : selLayer ? <div className="panel"><div className="insp-title">{selLayer.title}</div><dl className="kv">
                <dt>Role</dt><dd>{selLayer.kind === "bridge" ? "Bridge layer across a handover" : "Layer over one track"}</dd>
                <dt>Deck</dt><dd>{selLayer.deck + 1}</dd><dt>Length</dt><dd>{selLayer.bars} bars at {selLayer.gain_db.toFixed(0)} dB</dd>
                <dt>Why</dt><dd><ul>{selLayer.reasons.map((r) => <li key={r}>{r}</li>)}</ul></dd></dl></div>
              : <SetSummary snap={snap} title={title} crates={crates} locked={locked.size} />}
          </aside>
        </div>
      </section>}
    </div>
  );
}

/** Default inspector: the brief and quality figures behind the accepted set. */
function SetSummary({ snap, title, crates, locked }: { snap: Snapshot; title: (id: string) => string; crates: Crate[]; locked: number }) {
  const b = snap.brief, g = snap.generator ?? {};
  const pool = b?.pool ? crates.find((c) => c.members.length === b.pool!.length && c.members.every((m) => b.pool!.includes(m)))?.name ?? `${b.pool.length} tracks` : "Whole library";
  return (
    <div className="panel summary">
      <div className="insp-title">About this set</div>
      <dl className="kv">
        {b && <><dt>Target</dt><dd>{Math.round(b.duration_s / 60)} min ± {Math.round(b.tolerance_s / 60)}</dd>
          <dt>Tempo range</dt><dd>±{Math.round(b.max_rate_change * 100)}%</dd>
          <dt>Decks</dt><dd>{b.max_decks ?? 2}{(snap.layers?.length ?? 0) > 0 ? `, ${snap.layers!.length} layer(s)` : ""}</dd>
          <dt>Opening</dt><dd>{b.start ? title(b.start) : "Any"}</dd><dt>Closing</dt><dd>{b.end ? title(b.end) : "Any"}</dd>
          <dt>Tracks from</dt><dd>{pool}</dd><dt>Seed</dt><dd className="tnum">{b.seed}</dd></>}
        {typeof g.transition_mean === "number" && <><dt>Transitions</dt><dd className="tnum">mean {g.transition_mean.toFixed(2)}, weakest {(1 - g.worst_transition).toFixed(2)}</dd></>}
        <dt>Locked</dt><dd>{locked} track(s)</dd>
        <dt>Render</dt><dd>{snap.render_status === "full_render_verified" ? "Full render passed its checks" : "Estimated, not rendered yet"}</dd>
      </dl>
      <p className="muted">Select a track or a clip for details. Preview renders a single transition to audition.</p>
    </div>
  );
}
