import { save } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { api, errText, Groove, GrooveAction, GrooveLane, GrooveStep, GrooveTake } from "../api";
import { useApp } from "../ctx";
import { Talk } from "./Talk";

const LANES: { id: GrooveLane; name: string }[] = [{ id: "kick", name: "Kick" }, { id: "bass", name: "Bass" }, { id: "hats", name: "Hats" }, { id: "rim", name: "Rim" }];
const ACTIONS: { id: GrooveAction; en: string; pl: string; lane: GrooveLane }[] = [
  { id: "roll", en: "Make it roll", pl: "Dodaj ruch", lane: "bass" }, { id: "space", en: "More space", pl: "Mniej basu", lane: "bass" },
  { id: "swing", en: "More swing", pl: "Więcej swingu", lane: "hats" }, { id: "darken", en: "Make it darker", pl: "Przyciemnij", lane: "hats" },
  { id: "move_rim", en: "Move the rim", pl: "Przesuń obręcz", lane: "rim" }, { id: "hat_build", en: "Build the hats", pl: "Dodaj hi-haty", lane: "hats" },
  { id: "kick_break", en: "Drop the kick", pl: "Wyłącz stopę", lane: "kick" },
];

/** Groove sketch (ADR-114): an original four-bar loop you can change one part at a time. A is the current take, B the
 *  experiment. Everything plays on the cue route; nothing touches the set. Takes keep the editable pattern. */
/** `projectId`/`revisionId` null = the stand-alone sketch (Track designer): takes are kept without a set, and "Talk to the sketch" is
 *  hidden because spoken/typed requests are pinned to a set revision (they stay available inside the Set maker). */
export function GrooveSketch({ projectId, revisionId, projectBpm }: { projectId: string | null; revisionId: string | null; projectBpm: number | null }) {
  const { notify, navArg } = useApp();
  const tried = useRef<number | null>(null);
  const [takes, setTakes] = useState<GrooveTake[] | null>(null);
  const [cur, setCur] = useState<GrooveTake | null>(null);
  const [b, setB] = useState<GrooveStep | null>(null);
  const [pins, setPins] = useState<GrooveLane[]>(["kick"]);
  const [playing, setPlaying] = useState<"A" | "B" | null>(null);
  const [switching, setSwitching] = useState<"A" | "B" | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const audio = useRef<{ A?: string; B?: string }>({});
  const [tapLane, setTapLane] = useState<GrooveLane>("rim");
  const [tap, setTap] = useState<{ phase: "wait" | "tap"; startsIn: number; count: number } | null>(null);
  const [tapResult, setTapResult] = useState<string | null>(null);
  const taps = useRef<number[]>([]);
  const tapClock = useRef<{ p0: number; t0: number; start: number; end: number } | null>(null);
  const bpm0 = Math.round(Math.min(180, Math.max(90, projectBpm ?? 140)));

  const load = () => api.grooveTakes(projectId).then((t) => { setTakes(t); return t; });
  useEffect(() => { load().catch((e) => notify(errText(e), "err")); return () => { api.auditionStop().catch(() => {}); }; }, [projectId]);

  const render = async (g: Groove, slot: "A" | "B") => { const r = await api.grooveRender(g); audio.current[slot] = r.cache_key; return r.cache_key; };
  // ADR-115: while the loop plays, the other version crossfades in at the next bar at the same position
  const play = async (slot: "A" | "B", rendered?: string) => {
    const g = slot === "A" ? cur?.groove : b?.groove;
    if (!rendered && !g) return;
    try {
      const key = rendered ?? audio.current[slot] ?? await render(g!, slot);
      const t = playing ? await api.telemetry() : null;
      if (t?.preview_playing && playing !== slot) {
        await api.auditionSwap(key, (g ?? cur!.groove).bpm ? 240 / (g ?? cur!.groove).bpm : 0, 30);
        setSwitching(slot);
        setTimeout(() => setSwitching(null), 2200);
      } else {
        await api.audition(key, false, 0);
      }
      setPlaying(slot);
    } catch (e) { notify(errText(e), "err"); }
  };
  const stop = () => { api.auditionStop().catch(() => {}); setPlaying(null); };
  const setCurrent = (t: GrooveTake) => { setCur(t); setB(null); setChoice(null); audio.current = {}; setPins(t.pins); if (playing) stop(); };

  const start = async () => {
    try { const t = await api.grooveStart(projectId, bpm0); await load(); setCurrent(t); const k = await render(t.groove, "A"); await play("A", k); }
    catch (e) { notify(errText(e), "err"); }
  };
  const tryChange = async (step: Promise<GrooveStep>) => {
    try {
      const s = await step;
      setB(s); setChoice(null); delete audio.current.B;
      const k = await render(s.groove, "B");
      if (playing) play("B", k);
      return true;
    } catch (e) { notify(errText(e), (e as { code?: string })?.code === "pinned" || (e as { code?: string })?.code === "no_change" ? "warn" : "err"); return false; }
  };
  // B builds on the selected sound; a correction ("No, the hats") starts again from A
  const vary = (a: GrooveAction, fromA = false) => cur && tryChange(api.grooveTry(fromA ? cur.groove : b?.groove ?? cur.groove, a, pins));
  const inspire = async () => {
    if (!cur) return;
    const options = ACTIONS.filter((a) => !pins.includes(a.lane)).sort(() => Math.random() - 0.5);
    for (const a of options) {
      try { await tryChange(Promise.resolve(await api.grooveTry(b?.groove ?? cur.groove, a.id, pins))); return; } catch { /* already in this version: try the next */ }
    }
    notify("Every unpinned change is already in this version. Unpin a part to go further.", "warn");
  };
  // "Try it in my loop" from a lesson (ADR-115): the same idea as B on your latest idea (or a new starter), not played
  // until you press it. A pin on that part is lifted for this one change, and the note says so.
  useEffect(() => {
    const req = navArg as { groove?: GrooveAction; note?: string; nonce?: number } | null;
    if (!takes || !req?.groove || tried.current === req.nonce) return;
    tried.current = req.nonce ?? 0;
    (async () => {
      try {
        const base = cur ?? takes[0] ?? await api.grooveStart(projectId, bpm0);
        if (!takes.length) await load();
        if (base !== cur) setCurrent(base);
        const lane = ACTIONS.find((a) => a.id === req.groove)!.lane;
        const p = base.pins.filter((x) => x !== lane);
        setPins(p);
        if (await tryChange(api.grooveTry(base.groove, req.groove!, p))) setChoice(`From the lesson: ${req.note ?? ""} Press B to hear it, then keep or discard it.`);
      } catch (e) { notify(errText(e), "err"); }
    })();
  }, [takes, navArg]);
  const keepB = async () => {
    if (!cur || !b) return;
    try {
      const t = await api.grooveKeep(projectId, cur.id, b.groove, pins, b.name, b.change);
      await load(); const wasPlaying = playing; setCurrent(t); setChoice(`You kept B (“${t.name}”). It is now A.`);
      if (wasPlaying) { const k = await render(t.groove, "A"); await play("A", k); }
    } catch (e) { notify(errText(e), "err"); }
  };
  const undo = () => { const p = takes?.find((t) => t.id === cur?.parent_id); if (p) { setCurrent(p); setChoice(`Back to “${p.name}”.`); } };
  // Tap my rhythm (ADR-115): two bars from the next bar line, timed against the loop's own position
  const startTaps = async () => {
    if (!cur) return;
    try {
      if (!playing) { await play("A"); await new Promise((r) => setTimeout(r, 150)); }
      const t = await api.telemetry();
      if (!t.preview_playing) { notify("Play the loop first, then tap along.", "warn"); return; }
      const bar = 240 / (b?.groove ?? cur.groove).bpm;
      const p0 = t.preview_position_s ?? 0, t0 = performance.now();
      const start = Math.ceil((p0 + 0.05) / bar) * bar;
      tapClock.current = { p0, t0, start, end: start + 2 * bar };
      taps.current = []; setTapResult(null);
      setTap({ phase: "wait", startsIn: start - p0, count: 0 });
      const tick = setInterval(() => {
        const c = tapClock.current; if (!c) { clearInterval(tick); return; }
        const pos = c.p0 + (performance.now() - c.t0) / 1000;
        if (pos >= c.end + 0.08) { clearInterval(tick); finishTaps(); return; }
        setTap({ phase: pos < c.start - 0.08 ? "wait" : "tap", startsIn: Math.max(0, c.start - pos), count: taps.current.length });
      }, 50);
    } catch (e) { notify(errText(e), "err"); }
  };
  const hit = () => {
    const c = tapClock.current; if (!c) return;
    taps.current.push(c.p0 + (performance.now() - c.t0) / 1000 - c.start);
  };
  const finishTaps = async () => {
    const base = b?.groove ?? cur?.groove; tapClock.current = null; setTap(null);
    if (!base) return;
    try {
      const r = await api.grooveTaps(base, tapLane, taps.current, 2);
      setTapResult(`You tapped: ${r.hits.map((h) => `bar ${h.bar} step ${h.step}${Math.abs(h.offset_ms) >= 5 ? ` (${h.offset_ms > 0 ? "+" : ""}${h.offset_ms} ms)` : ""}`).join(", ")}. Average distance from the grid ${r.mean_abs_offset_ms} ms. B is the tidied version on 16ths.`);
      await tryChange(Promise.resolve({ groove: r.groove, change: r.change, name: `Tapped ${tapLane} · ${r.groove.bpm}`, listen_for: "Is that what you played? Compare with A, or tap again." }));
    } catch (e) { notify(errText(e), "warn"); }
  };
  useEffect(() => {
    if (!tap) return;
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !e.repeat) { e.preventDefault(); hit(); } };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [!!tap]);
  const exportWav = async () => {
    if (!cur) return;
    const dest = await save({ defaultPath: `${cur.name.replace(/[^\w· -]/g, "")}.wav`, filters: [{ name: "WAV", extensions: ["wav"] }] });
    if (dest) api.grooveExport(cur.groove, dest).then(() => notify("Exported 16 bars (four passes of the loop)", "ok")).catch((e) => notify(errText(e), "err"));
  };

  if (!takes) return null;
  const shown = b?.groove ?? cur?.groove;
  return (
    <section className="panel" aria-label="Groove sketch">
      <div className="row"><b>Groove sketch</b><span className="muted">Four bars of original sounds. Change one part, compare, keep what you like. Plays on the cue route only.</span></div>
      {!cur && <div className="row" style={{ marginTop: 8 }}>
        <button className="btn primary" onClick={start}>Play a starter at {bpm0} BPM</button>
        {takes.length > 0 && <button className="btn" onClick={() => setCurrent(takes[0])}>Continue your last idea (“{takes[0].name}”)</button>}
      </div>}
      {cur && shown && <>
        <div className="row" style={{ marginTop: 8 }}>
          <button className={`btn ${playing === "A" ? "primary" : ""}`} aria-pressed={playing === "A"} onClick={() => play("A")}>A · {cur.name}</button>
          {b && <button className={`btn ${playing === "B" ? "primary" : ""}`} aria-pressed={playing === "B"} onClick={() => play("B")}>B · {b.name}</button>}
          <button className="btn" onClick={stop}>■ Stop</button>
          {switching && <span className="muted" role="status">{switching} from the next bar…</span>}
          {b && <button className="btn primary" onClick={keepB}>Keep B</button>}
          {b && <button className="btn" onClick={() => { setB(null); delete audio.current.B; setChoice("You kept A. Discarding B is a useful outcome too."); if (playing === "B") play("A", audio.current.A); }}>Discard B</button>}
          {cur.parent_id && !b && <button className="btn" onClick={undo}>Undo</button>}
          <button className="btn" onClick={exportWav}>Export WAV…</button>
          <span className="muted">{shown.bpm} BPM</span>
        </div>
        <div role="grid" aria-label={b ? "Pattern of B" : "Pattern of A"} style={{ marginTop: 8 }}>
          {LANES.map((l) => {
            const pinned = pins.includes(l.id);
            const stepsOf = (g: Groove) => g[l.id];
            return <div key={l.id} role="row" style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 2 }}>
              <label className="text2" style={{ width: 92, display: "flex", gap: 4, alignItems: "center" }}>
                <input type="checkbox" checked={pinned} aria-label={`Pin ${l.name}`} onChange={() => setPins((p) => pinned ? p.filter((x) => x !== l.id) : [...p, l.id])} />
                {pinned ? "📌 " : ""}{l.name}</label>
              {stepsOf(shown).map((on, i) => {
                const diff = b && cur ? stepsOf(cur.groove)[i] !== on : false;
                return <button key={i} role="gridcell" className="btn small" aria-pressed={on} aria-label={`${l.name} step ${i + 1}, ${on ? "on" : "off"}${diff ? ", changed in B" : ""}`}
                  title={`${l.name} step ${i + 1}`} style={{ minWidth: 26, padding: "2px 0", fontWeight: diff ? 700 : 400, borderStyle: diff ? "dashed" : undefined, marginLeft: i % 4 === 0 ? 6 : 0 }}
                  onClick={() => tryChange(api.grooveToggle(shown, l.id, i + 1))}>{on ? (diff ? "◆" : "●") : (diff ? "◇" : "·")}</button>;
              })}
              {l.id === "kick" && shown.kick_break && <span className="muted">rests in bar 3</span>}
              {l.id === "hats" && (shown.hat_swing_ms > 0 || shown.hat_bright < 1) && <span className="muted">{shown.hat_swing_ms > 0 ? `+${shown.hat_swing_ms} ms` : ""}{shown.hat_bright < 1 ? " softer" : ""}</span>}
            </div>;
          })}
          <p className="muted" style={{ margin: "2px 0 0" }}>● on · off; ◆/◇ = changed in B. Tap a step to make the loop yours (that also becomes B). Pins guard a part against suggested changes.</p>
        </div>
        <div className="row" role="group" aria-label="Changes" style={{ marginTop: 6 }}>
          {ACTIONS.map((a) => <button key={a.id} className="btn small" disabled={pins.includes(a.lane)} title={pins.includes(a.lane) ? `${a.lane} is pinned` : a.pl} onClick={() => vary(a.id)}>{a.en} / {a.pl}</button>)}
          <button className="btn small" onClick={inspire}>Inspire me</button>
        </div>
        <div className="row" role="group" aria-label="Tap my rhythm" style={{ marginTop: 6 }}>
          <label className="field">Tap<select value={tapLane} disabled={!!tap} onChange={(e) => setTapLane(e.target.value as GrooveLane)}>
            {LANES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          {!tap ? <button className="btn small" onClick={startTaps}>Tap my rhythm (2 bars)</button>
            : <button className="btn primary" style={{ minWidth: 160, minHeight: 44 }} onPointerDown={hit} aria-live="polite">
                {tap.phase === "wait" ? `Starts in ${tap.startsIn.toFixed(1)} s` : `TAP (or Space) · ${tap.count}`}</button>}
          <span className="muted">Taps start at the next bar line and run for two bars. What you play goes in as B; A stays.</span>
        </div>
        {tapResult && <p className="text2" role="status" style={{ margin: "4px 0 0" }}>{tapResult}</p>}
        {b && <div className="notice" role="status" style={{ marginTop: 6 }}>
          <div><b>Changed:</b> {b.change}</div>
          {b.listen_for && <div><b>Listen for:</b> {b.listen_for}</div>}
        </div>}
        {choice && <p className="text2" role="status" style={{ margin: "6px 0 0" }}><b>Your choice:</b> {choice}</p>}
        {projectId && revisionId && <Talk key={cur.id} projectId={projectId} revisionId={revisionId} placementId={null} title="Talk to the sketch" shortcuts={false}
          sketch={{ pins, onGroove: (a, replace) => vary(a, replace) }} onPreview={() => {}} onJob={() => {}} onTakeLayer={() => {}} onTone={() => {}} onLesson={() => {}} />}
        <details>
          <summary className="muted">Takes ({takes.length})</summary>
          <ul style={{ margin: 0, paddingLeft: 16 }}>{takes.map((t) => <li key={t.id} className="text2">
            {t.name} <span className="muted">— {t.change}{t.id === cur.id ? " (A)" : ""}</span> {t.id !== cur.id && <button className="btn small" onClick={() => setCurrent(t)}>Recall</button>}</li>)}</ul>
        </details>
      </>}
    </section>
  );
}
