import { LockIcon } from "../components/Controls";
import { useEffect, useMemo, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { api, Brief, Candidate, Crate, errText, fmtTime, Gap, Insight, PlanView, Preview, ProjectInfo, ProjectView, Proposal, RECIPE_NAMES, TrackSummary, RepairIntent } from "../api";
import { useApp } from "../ctx";
import { Timeline } from "../components/Timeline";
import { DevelopmentChart } from "../components/DevelopmentChart";
import { AnticipationView } from "../components/AnticipationView";
import { Discovery, REVEAL_NAMES, SHAPES } from "../api";
import { PreviewPanel } from "./Lab";
import { Icon } from "../components/Icon";
import { TempoHistogram } from "./Home";

/** Pace presets: desired bars per track (a soft target; minimum play length still applies). Club and Long bracket
 *  published mix statistics: ≈17 tracks/h (Kim et al. 2020, house/trance) and ≈12.6 tracks/h (Sonnleitner et al.
 *  2016, techno/house) — at 128 BPM 112 bars ≈ 3.5 min, 160 bars ≈ 5 min (RESEARCH/R44 §4). */
/** Tempo ride (ADR-071): BPM the master tempo moves per transition, inside each overlap, both decks locked. 0 = constant (default). */
const RIDES: [number, string][] = [[0, "Constant (default)"], [0.5, "Gentle rise (+0.5 BPM per transition)"], [1, "Rise (+1 BPM per transition)"], [-1, "Fall (−1 BPM per transition)"]];
const PACES: [string, number | null, string][] = [["club", 112, "Club (~112 bars, ≈17 tracks/h at 128)"], ["long", 160, "Long blends (~160 bars, ≈12/h)"], ["quick", 48, "Quick mix (~48 bars)"], ["auto", null, "No preference"]];
import { KeepLanding } from "../components/KeepLanding";
import { Talk } from "../components/Talk";
import { TakeInbox } from "../components/TakeInbox";
import { TakeLayer } from "../components/TakeLayer";
import { ToneCompare } from "../components/ToneCompare";
import { GrooveSketch } from "../components/GrooveSketch";
import { ChaptersPanel } from "../components/ChaptersPanel";
import { ChapterEditor } from "../components/ChapterEditor";
import { RepairPanel } from "../components/RepairPanel";
import { MarksPanel } from "../components/MarksPanel";
import { WhyPanel } from "../components/WhyPanel";

const JOURNEYS: [string, string][] = [["warm_up", "Warm-up (rising)"], ["peak_time", "Peak time (high, plateau)"], ["wave", "Waves (rise, release, rise)"], ["hypnotic", "Hypnotic (steady, slow change)"], ["hardgroove", "Hardgroove (rolling, syncopated)"], ["open", "Open (no energy goal)"]];
const VIBES: { id: string; name: string; hint: string; path: string }[] = [
  { id: "warm_up", name: "Warm-up", hint: "starts gentle, keeps rising", path: "M2 26 C12 24 20 18 30 12 S44 4 54 3" },
  { id: "peak_time", name: "Peak time", hint: "gets high fast and stays there", path: "M2 24 C8 8 14 5 22 5 S44 5 54 5" },
  { id: "wave", name: "Waves", hint: "rise, breathe, rise again", path: "M2 22 C10 6 16 6 22 16 S34 26 40 12 S50 4 54 6" },
  { id: "hypnotic", name: "Hypnotic", hint: "steady, slow evolution", path: "M2 16 C14 14 26 15 34 14 S48 13 54 12" },
  { id: "open", name: "Free flow", hint: "best transitions, no energy plan", path: "M2 18 C10 10 18 22 28 14 S44 20 54 10" },
];
const BASE_BRIEF: Brief = { duration_s: 3600, tolerance_s: 120, exclude: [], max_rate_change: 0.06, energy_corridor: [], seed: 1, beam_width: 24, alternatives: 3, min_play_bars: 32, time_budget_ms: 10000, project_rate: 48000, start: null, end: null, pool: null };
type Auto = { brief: Brief; journey: string; n: number };

export default function SetScreen() {
  const { notify, navArg } = useApp();
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [pid, setPid] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [auto, setAuto] = useState<Auto | null>(null);
  const refresh = () => api.listProjects().then((p) => { setProjects(p); if (!pid && p[0]) setPid(p[0].id); return p; }).catch((e) => { notify(errText(e), "err"); return [] as ProjectInfo[]; });
  useEffect(() => {
    refresh().then(async (p) => {
      // A lesson's "Try it in my loop" with no project yet: make one to hold the sketch, and say so
      if (!p.length && navArg?.groove) {
        try { const id = await api.createProject("Sketches"); await refresh(); setPid(id); notify("Created the project “Sketches” to hold your groove sketch."); } catch (x) { notify(errText(x), "err"); }
      }
    });
  }, []);
  const quick = async (brief: Brief, journey: string) => {
    const vibe = VIBES.find((v) => v.id === journey)?.name ?? "Set";
    const name = `${vibe} · ${Math.round(brief.duration_s / 60)} min · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
    try { const id = await api.createProject(name); await refresh(); setAuto({ brief, journey, n: Date.now() }); setPid(id); }
    catch (e) { notify(errText(e), "err"); }
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <QuickSet onMake={quick} />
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
        {projects.map((p) => <button key={p.id} className="btn listbtn" aria-pressed={p.id === pid} style={{ width: "100%", textAlign: "left", marginBottom: 2 }} onClick={() => setPid(p.id)}>{p.name}</button>)}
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
      {pid ? <Project key={pid} id={pid} auto={auto} /> : <div className="empty">No project selected. Use “Make my set” above, or create a project.</div>}
    </div>
    </div>
  );
}

/** One-click set: vibe, length and source; everything else uses sensible defaults (ADR-095). */
function QuickSet({ onMake }: { onMake: (b: Brief, journey: string) => void }) {
  const { libraryVersion, go } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [vibe, setVibe] = useState(() => localStorage.getItem("quick.vibe") ?? "warm_up");
  const [len, setLen] = useState<number | null>(null);
  const [layers, setLayers] = useState(false);
  const [crate, setCrate] = useState("");
  useEffect(() => { api.listTracks("").then(setTracks).catch(() => {}); api.listCrates().then(setCrates).catch(() => {}); }, [libraryVersion]);
  const members = crate ? new Set(crates.find((c) => c.id === crate)?.members ?? []) : null;
  const pool = tracks.filter((t) => !t.stem_of && (!members || members.has(t.id)));
  const ready = pool.filter((t) => t.status === "ready");
  const pending = pool.filter((t) => !["ready", "failed", "missing"].includes(t.status)).length;
  const minutes = ready.reduce((a, t) => a + (t.duration_s ?? 0), 0) / 60;
  // overlaps and minimum play lengths: a set uses roughly 70 % of the material's running time
  const maxLen = Math.max(5, Math.min(240, Math.floor((minutes * 0.7) / 5) * 5));
  const length = Math.min(len ?? Math.min(60, maxLen), maxLen);
  const canMake = ready.length >= 3;
  const bpms = ready.map((t) => t.bpm).filter((b): b is number => b != null).sort((a, b) => a - b);
  const median = bpms.length ? bpms[Math.floor(bpms.length / 2)] : null;
  const make = () => {
    localStorage.setItem("quick.vibe", vibe);
    onMake({ ...BASE_BRIEF, duration_s: length * 60, tolerance_s: Math.max(60, length * 6), pool: members ? [...members] : null, max_decks: layers ? 4 : 2, seed: Math.floor(Math.random() * 1e6) }, vibe);
  };
  return (
    <section className="card quickset" aria-label="Quick set">
      <div className="row" style={{ alignItems: "flex-start", gap: 16 }}>
        <div className="grow" style={{ minWidth: 300 }}>
          <p className="eyebrow">Set maker</p>
          <h2 style={{ marginTop: 0 }}>What kind of set?</h2>
          <div className="vibes" role="radiogroup" aria-label="Vibe">
            {VIBES.map((v) => <button key={v.id} role="radio" aria-checked={vibe === v.id} className="vibe" onClick={() => setVibe(v.id)}>
              <svg viewBox="0 0 56 30" width="56" height="30" aria-hidden><path d={v.path} /></svg>
              <b>{v.name}</b><span className="muted">{v.hint}</span></button>)}
          </div>
          <div className="row end" style={{ marginTop: 12, gap: 16 }}>
            <label className="field">Length: <b className="num" style={{ color: "var(--text)" }}>{length} min</b>
              <input type="range" aria-label="Set length in minutes" min={5} max={maxLen} step={5} value={length} disabled={!canMake} onChange={(e) => setLen(Number(e.target.value))} style={{ width: 220 }} /></label>
            <label className="field">From<select value={crate} onChange={(e) => setCrate(e.target.value)}><option value="">Whole library</option>{crates.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.members.length})</option>)}</select></label>
            <label className="row text2" title="Adds percussion and texture layers from spare tracks on decks 3–4 where they complement the main track"><input type="checkbox" checked={layers} onChange={(e) => setLayers(e.target.checked)} />Layer extra decks</label>
            <button className="btn primary big" disabled={!canMake} onClick={make}><Icon name="wand" size={18} /> Make my set</button>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>
            {!canMake ? (pending ? `Analysing ${pending} track(s)… the button wakes up once three are ready.` : <>A set needs at least three analysed tracks. <button className="linkbtn" onClick={() => go("get")}>Get music →</button></>)
              : `${ready.length} tracks · ${Math.round(minutes)} min of music${pending ? ` · ${pending} still analysing` : ""} → up to ~${maxLen} min of set. Nothing changes until you keep an option.`}
          </p>
        </div>
        {ready.length > 0 && <div className="coverage">
          <TempoHistogram bpms={bpms} highlight={median} />
          <p className="muted" style={{ margin: 0, maxWidth: 260 }}>{maxLen < 60 && median ? `For a 60-minute set, add about ${Math.ceil((60 / 0.7 - minutes) / 5)} tracks around ${Math.round(median * 0.97)}–${Math.round(median * 1.03)} BPM.` : "Tempo spread of the tracks this set can use."}
            {maxLen < 60 && <> <button className="linkbtn" onClick={() => go("get")}>Find more →</button></>}</p>
        </div>}
      </div>
    </section>
  );
}

function Project({ id, auto }: { id: string; auto: Auto | null }) {
  const { notify, go, navArg } = useApp();
  const [listPool, setListPool] = useState<string[] | null>(Array.isArray(navArg?.pool) ? navArg.pool : null);   // tracks matched from a playlist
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
  const [here, setHere] = useState<{ want: number; list: Discovery[] } | null>(null);
  useEffect(() => setHere(null), [sel]);
  const [gaps, setGaps] = useState<Gap[] | null>(null);
  const [landReq, setLandReq] = useState<{ beats: 4 | 8; nonce: number } | null>(null);
  const [takes, setTakes] = useState(0);
  const [takeReq, setTakeReq] = useState<{ asset_id: string; placement_id: string; nonce: number } | null>(null);
  const [repairReq, setRepairReq] = useState<{ from: number; intent: RepairIntent; nonce: number } | null>(null);
  const [toneReq, setToneReq] = useState<{ delta_db: number; placement_id: string; nonce: number } | null>(null);
  // a request belongs to the track and revision it was made for: another selection or revision closes it
  useEffect(() => { setToneReq((r) => r && r.placement_id === sel ? r : null); setTakeReq((r) => r && r.placement_id === sel ? r : null); }, [sel]);
  useEffect(() => { setToneReq(null); setTakeReq(null); }, [pv?.revision_id]);

  const load = () => api.getProject(id).then(setPv).catch((e) => notify(errText(e), "err"));
  // leaving the project must stop native playback too (clearing React state alone cannot)
  useEffect(() => () => { api.auditionStop().catch(() => {}); }, [id]);
  useEffect(() => { load(); api.listTracks("").then((t) => setTracks(t.filter((x) => x.status === "ready"))); api.listCrates().then(setCrates); }, [id]);
  useEffect(() => { const un = listen<number>("render-progress", (e) => setProgress(e.payload)); return () => { un.then((f) => f()); }; }, []);
  useEffect(() => { if (pv?.snapshot.brief) {
    setBrief(pv.snapshot.brief);
    setJourney(prev => pv.snapshot.brief?.hardgroove ? "hardgroove" : prev === "hardgroove" ? "warm_up" : prev);
  } }, [pv?.snapshot.brief]);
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

  // "Set from example tracks": rank the library by similarity to the examples, plan only from the best matches
  const [examples, setExamples] = useState<string[]>([]);
  const [vibe, setVibe] = useState<"similar" | "balanced" | "varied">("balanced");
  const fromExamples = async () => {
    if (!pv || examples.length === 0) return;
    setBusy("Finding tracks like your examples…");
    try {
      const modes = vibe === "similar" ? ["familiar"] : vibe === "balanced" ? ["familiar", "complement"] : ["complement", "fresh"];
      const lists = await Promise.all(examples.flatMap((sid) => modes.map((m) => api.discoverMode(sid, m as "familiar" | "complement" | "fresh", brief.max_rate_change, 150))));
      const best = new Map<string, number>();
      lists.flat().forEach((d) => { if (!examples.includes(d.id)) best.set(d.id, Math.max(best.get(d.id) ?? 0, d.score)); });
      const dur = (tid: string) => tracks.find((t) => t.id === tid)?.duration_s ?? 300;
      const pool = [...examples]; let total = pool.reduce((a, t) => a + dur(t), 0);
      for (const [tid] of [...best.entries()].sort((a, b) => b[1] - a[1])) { if (total >= brief.duration_s * 2.5) break; pool.push(tid); total += dur(tid); }
      if (total < brief.duration_s * 1.2) { notify("Too few similar tracks for that length; adding the rest of your library", "warn"); tracks.forEach((t) => { if (!pool.includes(t.id)) pool.push(t.id); }); }
      setListPool(null);
      setBrief({ ...brief, start: examples[0] });
      await generate(false, { brief: { pool, start: examples[0] } });
    } catch (e) { notify(errText(e), "err"); setBusy(null); }
  };

  // over.brief: settings to apply (a quick set passes a whole brief, example sets a pool and start); over.journey: its journey
  const generate = async (regen: boolean, over?: { brief?: Partial<Brief>; journey?: string }) => {
    if (!pv) return;
    setBusy(regen ? "Regenerating after locked tracks…" : "Planning set… comparing thousands of orders, entry points and transitions");
    if (plan) api.recordSkip(plan.token).catch(() => {});
    setPlan(null); setCand(null);
    try {
      const ob = over?.brief;
      let b: Brief = { ...brief, ...(ob ?? {}), pool: ob && "pool" in ob ? ob.pool ?? null : listPool ?? (crate ? crates.find((c) => c.id === crate)?.members ?? null : null) };
      const j = over?.journey ?? journey;
      const asked = Math.round(b.duration_s / 60);
      let r = regen ? await api.regenerateAfterLocks(id, pv.revision_id, brief.seed + 1) : await api.generateSet(id, pv.revision_id, b, j);
      // proactive fallback: if the library cannot fill the length, try shorter rather than giving up
      for (let k = 0; !regen && r.result.candidates.length === 0 && k < 3 && b.duration_s > 600; k++) {
        b = { ...b, duration_s: Math.round(b.duration_s * 0.75 / 60) * 60, tolerance_s: Math.max(60, b.tolerance_s) };
        setBusy(`No ${asked}-minute set fits this music — trying ${Math.round(b.duration_s / 60)} minutes…`);
        r = await api.generateSet(id, pv.revision_id, b, j);
        if (r.result.candidates.length) notify(`Shortened to ${Math.round(b.duration_s / 60)} minutes to fit the music you have. Add tracks to go longer.`, "warn");
      }
      if (over) { setBrief(b); if (over.journey) setJourney(j); }
      setPlan(r); setCand(r.result.candidates[0]?.id ?? null);
      if (r.result.candidates.length === 0) notify(r.result.diagnostics.join(" ") || "No set found within the constraints — widen the tempo range or add tracks", "warn");
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const swapStep = async (i: number) => {
    if (!plan || !cand) return;
    setBusy("Re-planning with the runner-up…");
    try {
      const r = await api.swapStep(plan.token, cand, i);
      if (r.result.candidates.length === 0) notify(r.result.diagnostics.join(" ") || "No set found with that track there", "warn");
      else { setPlan(r); setCand(r.result.candidates[0].id); }
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const [autoDone, setAutoDone] = useState<number | null>(null);
  useEffect(() => { if (auto && pv && autoDone !== auto.n && pv.snapshot.placements.length === 0) { setAutoDone(auto.n); generate(false, auto); } }, [auto?.n, !!pv]);
  const toBooth = async () => {
    if (!snap || snap.placements.length < 1) return;
    try {
      await api.loadDeck(0, snap.placements[0].asset_id);
      if (snap.placements[1]) await api.loadDeck(1, snap.placements[1].asset_id);
      localStorage.setItem("booth.setProject", id);
      notify("Loaded the first two tracks; the Booth browser shows the rest of the set in order");
      go("booth");
    } catch (e) { notify(errText(e), "err"); }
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
  // "Surprise it well here" (ADR-105): what could follow this placement, ranked by the model's handover surprise
  // against the shape's value at that point (or a lift when there is no shape)
  const surpriseHere = async () => {
    if (!selP) return;
    const next = snap.placements[selIdx + 1];
    const t = next?.start_s ?? snap.duration_frames / snap.project_rate_hz;
    const tg = brief.expectation_target, x = Math.min(1, Math.max(0, t / Math.max(1, brief.duration_s)));
    let want = 0.5;
    if (tg && tg.points.length) {
      const ps = tg.points, i = ps.findIndex((p) => p.x >= x);
      want = i < 0 ? ps[ps.length - 1].surprise : i === 0 ? ps[0].surprise
        : ps[i - 1].surprise + (ps[i].surprise - ps[i - 1].surprise) * ((x - ps[i - 1].x) / Math.max(1e-9, ps[i].x - ps[i - 1].x));
    }
    try { setHere({ want, list: await api.discoverSurprise(selP.asset_id, want, next?.junction?.exit_bar ?? null, brief.max_rate_change, snap.placements.map((p) => p.asset_id)) }); }
    catch (e) { notify(errText(e), "err"); }
  };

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
        <button className="btn primary" disabled={!snap.placements.length} onClick={toBooth} title="Load the first two tracks onto decks 1 and 2 and open the Booth with this set in the browser"><Icon name="play" size={14} /> Play in Booth</button>
        {progress != null && <><div className="progress" style={{ width: 120 }}><span style={{ width: `${progress * 100}%` }} /></div><button className="btn small" onClick={() => api.cancelRender()}>Cancel</button></>}
      </div>

      <details open={!snap.placements.length && !auto} className="panel">
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>Set brief (all settings)</summary>
        <div className="panel" style={{ marginTop: 8 }} aria-label="Set from example tracks">
          <b>Build a whole set from example tracks</b>
          <p className="muted" style={{ margin: "4px 0 8px" }}>Pick one or more tracks that show the vibe. SUBMOTIF finds the library tracks that fit, starts from your first example and plans the full set (length and options below apply).</p>
          <div className="row end">
            <label className="field">Add an example<select value="" onChange={(e) => e.target.value && setExamples([...examples, e.target.value])}><option value="">Choose a track…</option>
              {tracks.filter((t) => !examples.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.title}{t.bpm ? ` · ${t.bpm.toFixed(0)}` : ""}</option>)}</select></label>
            <label className="field">Vibe<select value={vibe} onChange={(e) => setVibe(e.target.value as typeof vibe)}>
              <option value="similar">Close to the examples</option><option value="balanced">Balanced</option><option value="varied">More variety</option></select></label>
            <button className="btn primary" disabled={!!busy || examples.length === 0 || tracks.length < 2} onClick={fromExamples}>Build set from examples</button>
          </div>
          {examples.length > 0 && <div className="row" style={{ marginTop: 6, flexWrap: "wrap" }}>{examples.map((e, i) => <span key={e} className="badge info">{i === 0 ? "start: " : ""}{title(e)} <button className="btn small" aria-label={`Remove ${title(e)}`} onClick={() => setExamples(examples.filter((x) => x !== e))}>×</button></span>)}</div>}
        </div>
        <div className="row end" style={{ marginTop: 8 }}>
          <label className="field">Length (min)<input type="number" min={5} max={360} value={Math.round(brief.duration_s / 60)} onChange={(e) => setBrief({ ...brief, duration_s: Number(e.target.value) * 60 })} /></label>
          <label className="field">± tolerance (min)<input type="number" min={1} max={30} value={Math.round(brief.tolerance_s / 60)} onChange={(e) => setBrief({ ...brief, tolerance_s: Number(e.target.value) * 60 })} /></label>
          <label className="field">Crate<select value={crate} onChange={(e) => setCrate(e.target.value)}><option value="">Whole library</option>{crates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          {listPool && <span className="badge info" role="status">Planning from {listPool.length} tracks matched from your playlist <button className="btn small" onClick={() => setListPool(null)}>Use whole library</button></span>}
          <label className="field">Opening track<select value={brief.start ?? ""} onChange={(e) => setBrief({ ...brief, start: e.target.value || null })}><option value="">Any</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label className="field">Closing track<select value={brief.end ?? ""} onChange={(e) => setBrief({ ...brief, end: e.target.value || null })}><option value="">Any</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label className="field">Journey<select value={journey} onChange={(e) => setJourney(e.target.value)}>{JOURNEYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field" title="Anticipation shape: the model surprise you want over the set (draw it on the Anticipation view once a set exists)">Surprise shape
            <select value="" onChange={(e) => { const k = e.target.value; if (k === "none") setBrief({ ...brief, expectation_target: null }); else if (k) api.shapePreset(k, brief.expectation_target ?? null).then((t) => setBrief((b) => ({ ...b, expectation_target: t }))).catch((er) => notify(errText(er), "err")); }}>
              <option value="">{brief.expectation_target ? `Custom (${brief.expectation_target.points.length} points)` : "None"}</option>
              {SHAPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}{brief.expectation_target && <option value="none">Remove shape</option>}</select></label>
          {brief.expectation_target && <label className="field" title="0 = shown only, plans unchanged">Shape influence
            <input type="range" min={0} max={1} step={0.05} value={brief.expectation_target.influence} aria-label="Shape influence (brief)"
              onChange={(e) => setBrief({ ...brief, expectation_target: { ...brief.expectation_target!, influence: Number(e.target.value) } })} /></label>}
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
        {journey === "hardgroove" && <p className="text2">Listen for a steady kick, bass between beats and percussion that answers the previous track. Set Maker favours these patterns, a little swing and recurring 8 or 16 bar phrases. Tempo follows your music. Try the hats exercise in Learn.</p>}
        <ChapterEditor brief={brief} setBrief={setBrief} rate={brief.project_rate} />
        <p className="muted" style={{ marginTop: 6 }}>Energy journeys are engineering presets over each track's relative level, not emotion science. Unless Tempo is set to ride, all tracks play at one master tempo; tracks outside the tempo range are excluded.</p>
      </details>

      {busy && <div className="notice" role="status">{busy}</div>}

      {plan && <section className="panel" aria-label="Generated alternatives">
        <div className="row"><h2 style={{ margin: 0 }}>Proposals</h2><span className="muted">{plan.result.expanded_states} options evaluated in {plan.result.elapsed_ms} ms · nothing changes until you accept</span></div>
        <p className="muted" style={{ margin: "2px 0" }}>Flow = average transition score from the models (beat alignment, low-end overlap, key, tempo change, masking, groove, phrasing). A rough spot is a transition where one of these is at its limit — press Preview on it after accepting to hear it.</p>
        {plan.result.diagnostics.length > 0 && <p className="text2" style={{ margin: "4px 0" }}>{plan.result.diagnostics.join(" · ")}</p>}
        {plan.profile && <p className="text2" style={{ margin: "4px 0" }}>{plan.profile.neutral ? "Taste profile: neutral (not applied)." :
          `Taste profile v${plan.profile.version} applied: ${plan.profile.favourites} favourite(s) preferred on ties` +
          (plan.profile.excluded ? ` · ${plan.profile.excluded} avoided track(s) excluded` : "") +
          (plan.profile.avoided_recipes.length ? ` · not using ${plan.profile.avoided_recipes.map((r) => RECIPE_NAMES[r]).join(", ")}` : "") +
          (plan.profile.preferred_recipes.length ? ` · preferring ${plan.profile.preferred_recipes.map((r) => RECIPE_NAMES[r]).join(", ")}` : "") +
          ` · at least ${plan.profile.min_play_bars} bars per track` + (plan.profile.notes.length ? ` · ${plan.profile.notes.join("; ")}` : "")}</p>}
        <div className="row" style={{ margin: "8px 0" }}>
          {plan.result.candidates.map((c, i) => <button key={c.id} className="btn" aria-pressed={c.id === cand} onClick={() => setCand(c.id)}>
            Option {i + 1}: {c.steps.length} tracks · {fmtTime(c.duration_s)} · flow {Math.round(c.transition_mean * 100)}%{c.worst_transition >= 0.8 ? " · one rough spot" : ""}{i > 0 ? ` · ${Math.round(c.shared_with_first * 100)}% same tracks as option 1` : ""}</button>)}
        </div>
        {candidate && <>
          <Timeline label="Proposed set timeline" schedule={candidate.schedule} titles={candTitle} />
          <p className="text2" style={{ margin: "4px 0" }}>About {Math.round(candidate.mean_play_bars)} bars per track · {candidate.ending.kind === "fade_out" ? `ends with a ${candidate.ending.bars}-bar fade from bar ${candidate.ending.bar + 1} of the last track` : "the last track plays out"}</p>
          {candidate.development && <DevelopmentChart dev={candidate.development} titles={candidate.steps.map((s) => s.title)} schedule={candidate.schedule} />}
          <ol style={{ margin: "8px 0", paddingLeft: 20 }}>
            {candidate.steps.map((s, i) => <li key={i}>{fmtTime(s.start_s)} <b>{s.title}</b> {s.junction ? <span className="text2">— {RECIPE_NAMES[s.junction.recipe]} {s.junction.overlap_bars} bars, est. {s.estimate?.score.toFixed(2)}</span> : <span className="text2">— opens</span>}{s.estimate && s.estimate.notes.length > 0 && <div className="muted why" style={{ fontSize: 12 }}>{s.estimate.notes.join(" · ")}</div>}
              {candidate.anticipation?.[i] && (() => { const w = candidate.anticipation![i]!; return <div className="ant-why text2">
                Anticipation: {s.junction?.reveal && s.junction.reveal !== "phrase" ? `reveal ${REVEAL_NAMES[s.junction.reveal].toLowerCase()}; ` : ""}model surprise {Math.round(w.surprise * 100)}% here (shape wants {Math.round(w.target * 100)}%{w.cause !== "settled" ? `; change in ${w.cause === "harmony" ? "key" : w.cause}` : ""}), step score {w.local_score.toFixed(2)}.
                {w.runner_up ? <> Best other track here: <b>{w.runner_up.title}</b> (surprise {w.runner_up.surprise != null ? `${Math.round(w.runner_up.surprise * 100)}%` : "unknown"}, step score {w.runner_up.local_score.toFixed(2)}){w.runner_up.local_score > w.local_score ? " — it scores higher at this step alone; the plan chose for the whole set (later handovers, energy journey, length)" : ""}.{" "}
                  <button className="btn small" disabled={!!busy} onClick={() => swapStep(i)}>Use {w.runner_up.title} instead</button></> : " No other track fits this handover."}
              </div>; })()} <span className="muted num">({((s.rate - 1) * 100).toFixed(1)}%)</span></li>)}
          </ol>
          {candidate.layers.length > 0 && <div className="text2" style={{ margin: "4px 0 8px" }}><b>Layers</b> (extra decks, low end removed):
            <ul style={{ margin: "4px 0", paddingLeft: 20 }}>{candidate.layers.map((l) => <li key={l.segment_id}>{fmtTime(l.out_start / candidate.schedule.rate_hz)} <b>{l.title}</b>{l.refresh && <span className="badge info" title="Chosen to refresh a long-running groove: opens the music up without a big surprise (Anticipation model)">refresh</span>} ({l.role === "vocal" ? "vocal/lead" : l.role ?? "percussion"}) on deck {l.deck + 1}{l.kind === "bridge" ? ` — bridge into ${candidate.steps.find((s) => s.asset_id === l.bridge_to)?.title ?? "the next track"}` : ""}, {l.loop_bars ? `bars ${l.source_bar + 1}–${l.source_bar + l.loop_bars} looped ${Math.round(l.bars / l.loop_bars)}× for ${l.bars} bars` : `${l.bars} bars`} at {l.gain_db.toFixed(0)} dB — {l.reasons.join("; ")}</li>)}</ul></div>}
          {gaps && gaps.length > 0 && <div className="text2" style={{ margin: "4px 0 8px" }} aria-label="Crate gaps"><b>What would make this set stronger</b> (descriptions to search with, not specific recordings):
            <ul style={{ margin: "4px 0", paddingLeft: 20 }}>{gaps.map((g, i) => <li key={i}>
              {g.kind === "pool" ? <>About {g.tracks_needed} more track(s) at {g.bpm_min.toFixed(0)}–{g.bpm_max.toFixed(0)} BPM — {g.reason}</>
                : <>Before <b>{candidate.steps[g.before_step ?? 0]?.title}</b>: a track at {g.bpm_min.toFixed(1)}–{g.bpm_max.toFixed(1)} BPM{g.keys.length ? ` in ${g.keys.join(" / ")}` : ""} with {g.wants.join("; ")} <span className="muted">({g.reason})</span></>}
              {g.library_fits.length > 0 && <div className="muted">Already in your library, outside this set: {g.library_fits.map((x) => x[1]).join(", ")}</div>}
            </li>)}</ul></div>}
          {candidate.issues.length > 0 && <div className="notice err">Validator: {candidate.issues.map((x) => x.message).join("; ")}</div>}
          <div className="row"><button className="btn primary big" disabled={candidate.issues.length > 0} onClick={accept}>Accept this option</button><button className="btn" onClick={() => setPlan(null)}>Discard proposals</button></div>
        </>}
      </section>}

      <details open={!snap.placements.length || !!navArg?.groove} className="panel" style={{ padding: 0, border: "none" }}>
        <summary style={{ cursor: "pointer", fontWeight: 600, padding: "4px 0" }}>Groove sketch (beta)</summary>
        <GrooveSketch projectId={id} revisionId={pv.revision_id} projectBpm={snap.master_bpm ?? null} />
      </details>
      {snap.placements.length > 0 && <section className="split" style={{ height: "auto" }}>
        <div style={{ minWidth: 0 }}>
          <Timeline label="Accepted set timeline" schedule={snap.schedule} titles={segTitle} locked={new Set([...locked].map((p) => snap.schedule.segments[snap.placements.findIndex((x) => x.id === p)]?.id))} selected={sel} onSelect={setSel} />
          {insight?.development && <DevelopmentChart dev={insight.development} titles={snap.placements.map((p) => p.title)} schedule={snap.schedule} />}
          {pv && <AnticipationView projectId={id} revisionId={pv.revision_id} handovers={snap.placements.slice(1).map((p) => p.start_s)} master={master} notify={notify}
            target={brief.expectation_target ?? null} setTarget={(t) => setBrief((b) => ({ ...b, expectation_target: t }))} onPlan={() => generate(false)} planning={!!busy}
            weights={brief.stream_weights ?? null} setWeights={(w) => setBrief((b) => ({ ...b, stream_weights: w }))} />}
          <table className="data" style={{ marginTop: 8 }}>
            <thead><tr><th>Lock</th><th>#</th><th>Start</th><th>Track</th><th>Transition in</th><th>Tempo</th><th /></tr></thead>
            <tbody>{snap.placements.map((p, i) => <tr key={p.id} className={snap.schedule.segments[i]?.id === sel ? "sel" : ""} onClick={() => setSel(snap.schedule.segments[i]?.id)}>
              <td onClick={(e) => e.stopPropagation()}>{locked.has(p.id) ? <LockIcon label="Locked" /> : <label className="hit"><input type="checkbox" aria-label={`Select ${p.title} to lock`} checked={lockSel.has(p.id)} style={{ minHeight: 0 }} onChange={() => setLockSel((s) => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; })} /></label>}</td>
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
          <Talk projectId={id} revisionId={pv.revision_id} placementId={selP?.id ?? null} onPreview={(beats) => setLandReq({ beats, nonce: Date.now() })} onJob={() => setTakes((n) => n + 1)}
            onTakeLayer={(asset_id, placement_id) => { setSel(placement_id); setTakeReq({ asset_id, placement_id, nonce: Date.now() }); }}
            onTone={(delta_db) => selP && setToneReq({ delta_db, placement_id: selP.id, nonce: Date.now() })}
            onLesson={(lesson) => go("learn", { lesson })}
            onRepair={(intent, placement_id) => { const i = snap.placements.findIndex((p) => p.id === placement_id); if (i > 0) setRepairReq({ from: i, intent, nonce: Date.now() }); }} />
          {toneReq && selP?.id === toneReq.placement_id && <ToneCompare projectId={id} placementId={selP.id} title={selP.title} request={toneReq}
            onKept={() => { setToneReq(null); load(); }} onClose={() => setToneReq(null)} />}
          {takeReq && selP?.id === takeReq.placement_id && <TakeLayer projectId={id} placementId={selP.id} overTitle={selP.title} request={takeReq}
            onKept={() => { setTakeReq(null); load(); }} onClose={() => setTakeReq(null)} />}
          <TakeInbox refresh={takes} projectBpm={snap.master_bpm ?? null} maxRateChange={snap.brief?.max_rate_change ?? 0.06}
            canLayer={!!selP} onTryLayer={(asset_id) => selP && setTakeReq({ asset_id, placement_id: selP.id, nonce: Date.now() })} />
          {snap && <RepairPanel projectId={id} titles={snap.placements.map((p) => p.title)} tracks={tracks} usedIds={snap.placements.map((p) => p.asset_id)} locked={new Set(snap.placements.map((p, i) => (locked.has(p.id) ? i : -1)).filter((i) => i >= 0))} request={repairReq}
            onApplied={() => { load(); notify("Repaired as a new revision"); }} onError={(e) => notify(errText(e), "err")} />}
          <ChaptersPanel projectId={id} revision={pv.revision_id} />
          {selP && <MarksPanel assetId={selP.asset_id} title={selP.title} maxBar={(() => { const t = tracks.find((x) => x.id === selP.asset_id); return t?.duration_s && t.bpm ? Math.floor(t.duration_s * t.bpm / 240) : 999; })()} onError={(e) => notify(errText(e), "err")} />}
          {selP?.junction && selIdx > 0 && <WhyPanel projectId={id} idx={selIdx} revision={pv.revision_id} outgoingAssetId={snap.placements[selIdx - 1].asset_id} exitBar={selP.junction.exit_bar} overlapBars={selP.junction.overlap_bars} />}
          {selP?.junction && selP.junction.recipe !== "filter_out" && selIdx > 0 && !locked.has(selP.id) && !locked.has(snap.placements[selIdx - 1].id) &&
            <KeepLanding master={master} resetKey={`${pv.revision_id}|${selP.id}`} run={(b, m) => api.compareLandingInSet(id, selP.id, b, m)}
              keep={(b, base) => api.keepLanding(id, base, selP.id, b).then(() => { load(); notify("Kept as a new revision"); })} request={landReq} onExplain={() => go("learn", { lesson: "return" })} />}
          {preview ? <PreviewPanel p={preview.p} pv={preview.pv} from={preview.from} to={preview.to} master={master} setMaster={setMaster} /> :
            selP ? <div className="panel"><div style={{ fontWeight: 600 }}>{selP.title}</div><dl className="kv">
              <dt>Starts</dt><dd className="num">{fmtTime(selP.start_s)}</dd><dt>Entry bar</dt><dd className="num">{selP.entry_bar + 1}</dd>
              <dt>Tempo change</dt><dd className="num">{((selP.rate - 1) * 100).toFixed(2)}%</dd>
              <dt>In via</dt><dd>{selP.junction ? `${RECIPE_NAMES[selP.junction.recipe]}, out of bar ${selP.junction.exit_bar + 1}, ${selP.junction.overlap_bars} bars` : "opening"}</dd>
              <dt>Locked</dt><dd>{locked.has(selP.id) ? "yes" : "no"}</dd>
              {(insight?.steps[selIdx]?.notes.length ?? 0) > 0 && <><dt>Why</dt><dd><ul style={{ margin: 0, paddingLeft: 16 }}>{insight!.steps[selIdx].notes.map((n) => <li key={n}>{n}</li>)}</ul></dd></>}</dl>
              {selP.junction && <button className="btn" style={{ marginTop: 8 }} onClick={() => previewTransition(selIdx)}>Render & audition transition</button>}
              <button className="btn" style={{ marginTop: 8 }} onClick={surpriseHere} title="Tracks that could follow this one, ranked by the Anticipation model's surprise at the handover">Surprise it well here</button>
              {here && <div style={{ marginTop: 6 }} aria-label="Surprise it well here">
                <div className="text2" style={{ fontSize: 12 }}>Wanted surprise {Math.round(here.want * 100)}%{brief.expectation_target ? " (from your shape)" : " (a lift; draw a shape to set it)"} · tracks not in this set:</div>
                {here.list.length === 0 ? <p className="muted">No mixable, analysed track outside the set.</p> :
                  <ol style={{ margin: "4px 0", paddingLeft: 18, fontSize: 12 }}>{here.list.slice(0, 5).map((d) => <li key={d.id}><b>{d.title}</b> — {d.reasons[1]}{" "}
                    <button className="btn small" onClick={() => go("lab", { from: selP.asset_id, to: d.id })}>Mix into…</button></li>)}</ol>}
              </div>}</div>
              : <div className="empty">Select a track or press Preview on a transition.</div>}
        </aside>
      </section>}
    </div>
  );
}
