import { useEffect, useMemo, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { api, Brief, Candidate, Crate, errText, fmtTime, Gap, Insight, PlanView, Preview, ProjectInfo, ProjectView, Proposal, RECIPE_NAMES, TrackSummary } from "../api";
import { useApp } from "../ctx";
import { Timeline } from "../components/Timeline";
import { DevelopmentChart } from "../components/DevelopmentChart";
import { PreviewPanel } from "./Lab";

/** Pace presets: desired bars per track (a soft target; minimum play length still applies). Club and Long bracket
 *  published mix statistics: ≈17 tracks/h (Kim et al. 2020, house/trance) and ≈12.6 tracks/h (Sonnleitner et al.
 *  2016, techno/house) — at 128 BPM 112 bars ≈ 3.5 min, 160 bars ≈ 5 min (RESEARCH/R44 §4). */
/** Tempo ride (ADR-071): BPM the master tempo moves per transition, inside each overlap, both decks locked. 0 = constant (default). */
const RIDES: [number, string][] = [[0, "Constant (default)"], [0.5, "Gentle rise (+0.5 BPM per transition)"], [1, "Rise (+1 BPM per transition)"], [-1, "Fall (−1 BPM per transition)"]];
const PACES: [string, number | null, string][] = [["club", 112, "Club (~112 bars, ≈17 tracks/h at 128)"], ["long", 160, "Long blends (~160 bars, ≈12/h)"], ["quick", 48, "Quick mix (~48 bars)"], ["auto", null, "No preference"]];

const JOURNEYS: [string, string][] = [["warm_up", "Warm-up (rising)"], ["peak_time", "Peak time (high, plateau)"], ["wave", "Waves (rise, release, rise)"], ["hypnotic", "Hypnotic (steady, slow change)"], ["open", "Open (no energy goal)"]];

export default function SetScreen() {
  const { notify } = useApp();
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [pid, setPid] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const refresh = () => api.listProjects().then((p) => { setProjects(p); if (!pid && p[0]) setPid(p[0].id); }).catch((e) => notify(errText(e), "err"));
  useEffect(() => { refresh(); }, []);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "220px minmax(0,1fr)", gap: 16 }}>
      <aside aria-label="Projects">
        <h3 style={{ marginTop: 0 }}>Projects</h3>
        <form className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }} onSubmit={async (e) => {
          e.preventDefault();
          const name = newName.trim();
          if (!name) return;
          try { const id = await api.createProject(name); setNewName(""); await refresh(); setPid(id); } catch (x) { notify(errText(x), "err"); }
        }}>
          <input aria-label="New project name" placeholder="New project name" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ minWidth: 0, flex: 1 }} />
          <button className="btn primary" type="submit" disabled={!newName.trim()}>Create</button>
        </form>
        {projects.map((p) => <button key={p.id} className="btn" aria-pressed={p.id === pid} style={{ width: "100%", textAlign: "left", marginBottom: 4 }} onClick={() => setPid(p.id)}>{p.name}</button>)}
        {projects.length === 0 && <p className="muted">Create a project to plan a set.</p>}
        <button className="btn small" style={{ marginTop: 8 }} onClick={async () => {
          const path = await open({ multiple: false, directory: false, filters: [{ name: "SUBMOTIF project", extensions: ["submotif"] }] });
          if (typeof path !== "string") return;
          try {
            const r = await api.importProject(path);
            await refresh(); setPid(r.project_id);
            notify(`Imported “${r.name}” (${r.tracks} tracks)${r.locks_rehashed ? ` · ${r.locks_rehashed} lock(s) kept and re-checked for this library` : ""}`);
          } catch (x) { notify(errText(x), "err"); }
        }}>Import project file…</button>
      </aside>
      {pid ? <Project key={pid} id={pid} /> : <div className="empty">No project selected.</div>}
    </div>
  );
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
  const [brief, setBrief] = useState<Brief>({ duration_s: 3600, tolerance_s: 120, exclude: [], max_rate_change: 0.06, energy_corridor: [], seed: 1, beam_width: 24, alternatives: 3, min_play_bars: 32, time_budget_ms: 10000, project_rate: 48000, start: null, end: null, pool: null, target_play_bars: 112, fade_end: true });
  const [journey, setJourney] = useState("warm_up");
  const [crate, setCrate] = useState("");
  const [insight, setInsight] = useState<Insight | null>(null);
  const [gaps, setGaps] = useState<Gap[] | null>(null);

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
  useEffect(() => {
    setGaps(null);
    if (plan && cand) api.planGaps(plan.token, cand).then(setGaps).catch(() => setGaps(null));
  }, [plan?.token, cand]);

  const generate = async (regen: boolean) => {
    if (!pv) return;
    setBusy(regen ? "Regenerating after locked tracks…" : "Planning set…"); setPlan(null); setCand(null);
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
        notify(`Rendered ${fmtTime(r.frames / snap.project_rate_hz)} · peak ${r.peak_dbfs.toFixed(2)} dBFS · ${r.status === "full_render_verified" ? "passed gates" : "FAILED gates: " + r.issues.map((i) => i.message).join("; ")}`, r.status === "full_render_verified" ? "ok" : "err");
      } else { await api.exportText(id, kind, dest); notify(kind === "project" ? "Project file exported (track identities only — no audio is included)" : "Exported"); }
    } catch (e) { notify(errText(e), "err"); }
    setProgress(null);
  };

  if (!pv || !snap) return <div className="empty">Loading project…</div>;
  const segTitle: Record<string, string> = {};
  snap.schedule.segments.forEach((s) => (segTitle[s.id] = snap.placements.find((p) => p.id === s.id)?.title ?? (snap.layers ?? []).find((l) => l.segment_id === s.id)?.title ?? title(s.asset_id)));
  const candTitle: Record<string, string> = {};
  candidate?.schedule.segments.forEach((s) => (candTitle[s.id] = (s.id.startsWith("p") ? candidate.steps[Number(s.id.slice(1))]?.title : candidate.layers.find((l) => l.segment_id === s.id)?.title) ?? title(s.asset_id)));
  const selIdx = sel ? snap.schedule.segments.findIndex((s) => s.id === sel) : -1;
  const selP = selIdx >= 0 ? snap.placements[selIdx] : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
      <div className="row">
        <h1 style={{ margin: 0 }}>{snap.name}</h1>
        <span className="badge" title={pv.revision_id}>rev {pv.revision_id.slice(0, 8)} · {pv.revisions.length} in history</span>
        <span className={`badge ${snap.placements.length ? "info" : ""}`}>{snap.placements.length ? `${snap.placements.length} tracks · ${fmtTime(snap.duration_frames / snap.project_rate_hz)} · ${snap.master_bpm?.toFixed(1)}${snap.brief?.tempo_ride ? ` → ${(snap.master_bpm! + snap.brief.tempo_ride * (snap.placements.length - 1)).toFixed(1)}` : ""} BPM · estimated` : "empty"}</span>
        <span className="grow" />
        <button className="btn" disabled={!pv.revisions.find((r) => r.id === pv.revision_id)?.parent_id} onClick={() => api.undo(id, pv.revision_id).then(load).catch((e) => notify(errText(e), "err"))}>Undo</button>
        <button className="btn" disabled={!snap.placements.length} onClick={() => exportFile("cue_sheet")}>Cue sheet…</button>
        <button className="btn" disabled={!snap.placements.length} onClick={() => exportFile("m3u")}>Playlist…</button>
        <button className="btn" onClick={() => exportFile("project")} title="Portable project file for another SUBMOTIF library (no audio)">Project file…</button>
        <button className="btn primary" disabled={!snap.placements.length || progress != null} onClick={() => exportFile("wav")}>Render WAV…</button>
        {progress != null && <><div className="progress" style={{ width: 120 }}><span style={{ width: `${progress * 100}%` }} /></div><button className="btn small" onClick={() => api.cancelRender()}>Cancel</button></>}
      </div>

      <details open={!snap.placements.length} className="panel">
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>Set brief</summary>
        <div className="row end" style={{ marginTop: 8 }}>
          <label className="field">Length (min)<input type="number" min={5} max={360} value={Math.round(brief.duration_s / 60)} onChange={(e) => setBrief({ ...brief, duration_s: Number(e.target.value) * 60 })} /></label>
          <label className="field">± tolerance (min)<input type="number" min={1} max={30} value={Math.round(brief.tolerance_s / 60)} onChange={(e) => setBrief({ ...brief, tolerance_s: Number(e.target.value) * 60 })} /></label>
          <label className="field">Crate<select value={crate} onChange={(e) => setCrate(e.target.value)}><option value="">Whole library</option>{crates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field">Opening track<select value={brief.start ?? ""} onChange={(e) => setBrief({ ...brief, start: e.target.value || null })}><option value="">Any</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label className="field">Closing track<select value={brief.end ?? ""} onChange={(e) => setBrief({ ...brief, end: e.target.value || null })}><option value="">Any</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label className="field">Journey<select value={journey} onChange={(e) => setJourney(e.target.value)}>{JOURNEYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field">Decks<select value={brief.max_decks ?? 2} onChange={(e) => setBrief({ ...brief, max_decks: Number(e.target.value) })}
            title="3–4 decks: adds layers from unused tracks where they complement the playing track. Deck 3 takes percussion, deck 4 texture and vocal/lead lines (with three decks, deck 3 takes all of them)">
            <option value={2}>2 (classic)</option><option value={3}>3 (+ layers)</option><option value={4}>4 (+ layers, roles)</option></select></label>
          {(brief.max_decks ?? 2) > 2 && <label className="field">Layer loops<select value={brief.layer_loops === false ? "off" : "on"} onChange={(e) => setBrief({ ...brief, layer_loops: e.target.value !== "off" })}
            title="On: a layer may be a short loop (1–8 bars of its source repeated, held 16–32 bars) when that complements the playing track better than a played-through passage. Off: layers are always played through">
            <option value="on">Allowed</option><option value="off">Played through only</option></select></label>}
          <label className="field">Pace<select value={PACES.find((x) => x[1] === (brief.target_play_bars ?? null))?.[0] ?? "auto"} onChange={(e) => setBrief({ ...brief, target_play_bars: PACES.find((x) => x[0] === e.target.value)?.[1] ?? null })}
            title="How long each track plays before the next one takes over (soft target)">{PACES.map(([k, , l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field" title="If the last track's natural end would overshoot the length, close earlier with a fade on a phrase boundary">
            <span><input type="checkbox" checked={brief.fade_end ?? true} onChange={(e) => setBrief({ ...brief, fade_end: e.target.checked })} /> Fade-out ending allowed</span></label>
          <label className="field">Tempo<select value={brief.tempo_ride ?? 0} onChange={(e) => setBrief({ ...brief, tempo_ride: Number(e.target.value) })}
            title="Constant keeps one master tempo for the whole set. A ride moves it a little at every transition — beat by beat inside the overlap, both tracks locked to it — so the set builds or relaxes gradually">
            {RIDES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="field">Vocals and leads<select value={brief.lead_overlap_max_s === null ? "allow" : "avoid"} onChange={(e) => setBrief({ ...brief, lead_overlap_max_s: e.target.value === "allow" ? null : 2 })}
            title="Avoid: a transition or layer is dropped when a lead or vocal-like line (one dominant melodic line — a heuristic, not a singing-voice detector) sounds on both tracks for more than 2 s. Tracks analysed before analyser 0.4 are not judged until re-analysed">
            <option value="avoid">Avoid overlapping (2 s)</option><option value="allow">Allow overlapping</option></select></label>
          <label className="field">Tempo range<select value={brief.max_rate_change} onChange={(e) => setBrief({ ...brief, max_rate_change: Number(e.target.value) })}>{[0.03, 0.06, 0.08, 0.1].map((x) => <option key={x} value={x}>±{x * 100}%</option>)}</select></label>
          <label className="field">Seed<input type="number" value={brief.seed} onChange={(e) => setBrief({ ...brief, seed: Number(e.target.value) })} /></label>
          <button className="btn primary" disabled={!!busy || tracks.length < 2} onClick={() => generate(false)}>Generate</button>
        </div>
        <p className="muted" style={{ marginTop: 6 }}>Energy journeys are engineering presets over each track's relative level, not emotion science. Unless Tempo is set to ride, all tracks play at one master tempo; tracks outside the tempo range are excluded.</p>
      </details>

      {busy && <div className="notice" role="status">{busy}</div>}

      {plan && <section className="panel" aria-label="Generated alternatives">
        <div className="row"><h2 style={{ margin: 0 }}>Proposals</h2><span className="muted">{plan.result.expanded_states} options evaluated in {plan.result.elapsed_ms} ms · nothing changes until you accept</span></div>
        {plan.result.diagnostics.length > 0 && <p className="text2" style={{ margin: "4px 0" }}>{plan.result.diagnostics.join(" · ")}</p>}
        {plan.profile && <p className="text2" style={{ margin: "4px 0" }}>{plan.profile.neutral ? "Taste profile: neutral (not applied)." :
          `Taste profile v${plan.profile.version} applied: ${plan.profile.favourites} favourite(s) preferred on ties` +
          (plan.profile.excluded ? ` · ${plan.profile.excluded} avoided track(s) excluded` : "") +
          (plan.profile.avoided_recipes.length ? ` · not using ${plan.profile.avoided_recipes.map((r) => RECIPE_NAMES[r]).join(", ")}` : "") +
          (plan.profile.preferred_recipes.length ? ` · preferring ${plan.profile.preferred_recipes.map((r) => RECIPE_NAMES[r]).join(", ")}` : "") +
          ` · at least ${plan.profile.min_play_bars} bars per track` + (plan.profile.notes.length ? ` · ${plan.profile.notes.join("; ")}` : "")}</p>}
        <div className="row" style={{ margin: "8px 0" }}>
          {plan.result.candidates.map((c, i) => <button key={c.id} className="btn" aria-pressed={c.id === cand} onClick={() => setCand(c.id)}>
            Option {i + 1}: {c.steps.length} tracks · {fmtTime(c.duration_s)} · mean {c.transition_mean.toFixed(2)} · weakest {(1 - c.worst_transition).toFixed(2)}{i > 0 ? ` · ${Math.round(c.shared_with_first * 100)}% same tracks as option 1` : ""}</button>)}
        </div>
        {candidate && <>
          <Timeline label="Proposed set timeline" schedule={candidate.schedule} titles={candTitle} />
          <p className="text2" style={{ margin: "4px 0" }}>About {Math.round(candidate.mean_play_bars)} bars per track · {candidate.ending.kind === "fade_out" ? `ends with a ${candidate.ending.bars}-bar fade from bar ${candidate.ending.bar + 1} of the last track` : "the last track plays out"}</p>
          {candidate.development && <DevelopmentChart dev={candidate.development} titles={candidate.steps.map((s) => s.title)} />}
          <ol style={{ margin: "8px 0", paddingLeft: 20 }}>
            {candidate.steps.map((s, i) => <li key={i}>{fmtTime(s.start_s)} <b>{s.title}</b> {s.junction ? <span className="text2">— {RECIPE_NAMES[s.junction.recipe]} {s.junction.overlap_bars} bars, est. {s.estimate?.score.toFixed(2)}</span> : <span className="text2">— opens</span>}{s.estimate && s.estimate.notes.length > 0 && <div className="muted why" style={{ fontSize: 12 }}>{s.estimate.notes.join(" · ")}</div>} <span className="muted num">({((s.rate - 1) * 100).toFixed(1)}%)</span></li>)}
          </ol>
          {candidate.layers.length > 0 && <div className="text2" style={{ margin: "4px 0 8px" }}><b>Layers</b> (extra decks, low end removed):
            <ul style={{ margin: "4px 0", paddingLeft: 20 }}>{candidate.layers.map((l) => <li key={l.segment_id}>{fmtTime(l.out_start / candidate.schedule.rate_hz)} <b>{l.title}</b> ({l.role === "vocal" ? "vocal/lead" : l.role ?? "percussion"}) on deck {l.deck + 1}{l.kind === "bridge" ? ` — bridge into ${candidate.steps.find((s) => s.asset_id === l.bridge_to)?.title ?? "the next track"}` : ""}, {l.loop_bars ? `bars ${l.source_bar + 1}–${l.source_bar + l.loop_bars} looped ${Math.round(l.bars / l.loop_bars)}× for ${l.bars} bars` : `${l.bars} bars`} at {l.gain_db.toFixed(0)} dB — {l.reasons.join("; ")}</li>)}</ul></div>}
          {gaps && gaps.length > 0 && <div className="text2" style={{ margin: "4px 0 8px" }} aria-label="Crate gaps"><b>What would make this set stronger</b> (descriptions to search with, not specific recordings):
            <ul style={{ margin: "4px 0", paddingLeft: 20 }}>{gaps.map((g, i) => <li key={i}>
              {g.kind === "pool" ? <>About {g.tracks_needed} more track(s) at {g.bpm_min.toFixed(0)}–{g.bpm_max.toFixed(0)} BPM — {g.reason}</>
                : <>Before <b>{candidate.steps[g.before_step ?? 0]?.title}</b>: a track at {g.bpm_min.toFixed(1)}–{g.bpm_max.toFixed(1)} BPM{g.keys.length ? ` in ${g.keys.join(" / ")}` : ""} with {g.wants.join("; ")} <span className="muted">({g.reason})</span></>}
              {g.library_fits.length > 0 && <div className="muted">Already in your library, outside this set: {g.library_fits.map((x) => x[1]).join(", ")}</div>}
            </li>)}</ul></div>}
          {candidate.issues.length > 0 && <div className="notice err">Validator: {candidate.issues.map((x) => x.message).join("; ")}</div>}
          <div className="row"><button className="btn primary" disabled={candidate.issues.length > 0} onClick={accept}>Accept this option</button><button className="btn" onClick={() => setPlan(null)}>Discard proposals</button></div>
        </>}
      </section>}

      {snap.placements.length > 0 && <section className="split" style={{ height: "auto" }}>
        <div style={{ minWidth: 0 }}>
          <Timeline label="Accepted set timeline" schedule={snap.schedule} titles={segTitle} locked={new Set([...locked].map((p) => snap.schedule.segments[snap.placements.findIndex((x) => x.id === p)]?.id))} selected={sel} onSelect={setSel} />
          {insight?.development && <DevelopmentChart dev={insight.development} titles={snap.placements.map((p) => p.title)} />}
          <table className="data" style={{ marginTop: 8 }}>
            <thead><tr><th>Lock</th><th>#</th><th>Start</th><th>Track</th><th>Transition in</th><th>Tempo</th><th /></tr></thead>
            <tbody>{snap.placements.map((p, i) => <tr key={p.id} className={snap.schedule.segments[i]?.id === sel ? "sel" : ""} onClick={() => setSel(snap.schedule.segments[i]?.id)}>
              <td onClick={(e) => e.stopPropagation()}>{locked.has(p.id) ? "🔒" : <input type="checkbox" aria-label={`Select ${p.title} to lock`} checked={lockSel.has(p.id)} style={{ minHeight: 0 }} onChange={() => setLockSel((s) => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; })} />}</td>
              <td className="num">{i + 1}</td><td className="num">{fmtTime(p.start_s)}</td><td>{p.title}</td>
              <td className="text2">{p.junction ? `${RECIPE_NAMES[p.junction.recipe]} · ${p.junction.overlap_bars} bars` : "opening"}
                {(insight?.steps[i]?.notes.length ?? 0) > 0 && <div className="muted why" style={{ fontSize: 12 }} title={insight!.steps[i].notes.join("\n")}>{insight!.steps[i].notes.slice(0, 2).join(" · ")}</div>}</td>
              <td className="num">{((p.rate - 1) * 100).toFixed(1)}%</td>
              <td>{p.junction && <button className="btn small" onClick={(e) => { e.stopPropagation(); previewTransition(i); }}>Preview</button>}</td>
            </tr>)}</tbody>
          </table>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" disabled={lockSel.size === 0} onClick={() => api.lockPlacements(id, pv.revision_id, [...lockSel]).then(() => { setLockSel(new Set()); load(); notify("Locked: future regeneration keeps these exactly"); }).catch((e) => notify(errText(e), "err"))}>Lock selected</button>
            <button className="btn" disabled={locked.size === 0} onClick={() => { if (confirm("Remove all locks? Locked tracks may then be changed by regeneration.")) api.unlockAll(id, pv.revision_id).then(load).catch((e) => notify(errText(e), "err")); }}>Unlock all</button>
            <button className="btn primary" disabled={locked.size === 0 || !!busy} onClick={() => generate(true)}>Regenerate after locks</button>
            <span className="muted">Lock the opening tracks you like, then regenerate: only the unlocked rest is replaced.</span>
          </div>
        </div>
        <aside>
          {preview ? <PreviewPanel p={preview.p} pv={preview.pv} from={preview.from} to={preview.to} master={master} setMaster={setMaster} /> :
            selP ? <div className="panel"><div style={{ fontWeight: 600 }}>{selP.title}</div><dl className="kv">
              <dt>Starts</dt><dd className="num">{fmtTime(selP.start_s)}</dd><dt>Entry bar</dt><dd className="num">{selP.entry_bar + 1}</dd>
              <dt>Tempo change</dt><dd className="num">{((selP.rate - 1) * 100).toFixed(2)}%</dd>
              <dt>In via</dt><dd>{selP.junction ? `${RECIPE_NAMES[selP.junction.recipe]}, out of bar ${selP.junction.exit_bar + 1}, ${selP.junction.overlap_bars} bars` : "opening"}</dd>
              <dt>Locked</dt><dd>{locked.has(selP.id) ? "yes" : "no"}</dd>
              {(insight?.steps[selIdx]?.notes.length ?? 0) > 0 && <><dt>Why</dt><dd><ul style={{ margin: 0, paddingLeft: 16 }}>{insight!.steps[selIdx].notes.map((n) => <li key={n}>{n}</li>)}</ul></dd></>}</dl>
              {selP.junction && <button className="btn" style={{ marginTop: 8 }} onClick={() => previewTransition(selIdx)}>Render & audition transition</button>}</div>
              : <div className="empty">Select a track or press Preview on a transition.</div>}
        </aside>
      </section>}
    </div>
  );
}
