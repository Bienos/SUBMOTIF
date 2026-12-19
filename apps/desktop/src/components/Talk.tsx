import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { api, errText, GoogleStatus, GrooveAction, GrooveLane, MusicJob, MusicQuote, TalkCommand, TalkPin, Understood, RepairIntent } from "../api";
import { useApp } from "../ctx";
import { QuoteCard } from "./QuoteCard";

const MAX_LISTEN_MS = 20_000;
type Listening = { turn: number; started: boolean; released: boolean; timer?: number };

/** Talk (ADR-098): say or type what the mix should do. The host returns what it understood, bound to the
 *  revision and transition on screen when you started; nothing is saved or bought from here. */
export function Talk({ projectId, revisionId, placementId, onPreview, onJob, onTakeLayer, onTone, onLesson, onRepair, sketch, shortcuts = true, title = "Talk" }: {
  projectId: string; revisionId: string; placementId: string | null;
  onPreview: (beats: 4 | 8) => void;
  onJob: () => void;
  onTakeLayer: (assetId: string, placementId: string) => void;
  onLesson: (lesson: string) => void;
  onTone: (deltaDb: number) => void;
  /** chapter intent for the selected stretch (ADR-115): list replacements ranked by fit */
  onRepair?: (intent: RepairIntent, placementId: string) => void;
  /** the groove sketch's own Talk: requests carry its pins, and groove changes come back through onGroove */
  sketch?: { pins: GrooveLane[]; onGroove: (a: GrooveAction, replace: boolean) => void } | null;
  /** global push-to-talk shortcuts (backquote key, MIDI button); only one Talk on screen should own them */
  shortcuts?: boolean;
  title?: string;
}) {
  const { notify } = useApp();
  const [text, setText] = useState("");
  const [u, setU] = useState<Understood | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [g, setG] = useState<GoogleStatus | null>(null);
  const [listening, setListening] = useState<string | null>(null);
  const misses = useRef(0);
  const [fallback, setFallback] = useState(false);
  const live = useRef<Listening | null>(null);
  const screen = useRef({ projectId, revisionId, placementId });
  screen.current = { projectId, revisionId, placementId };

  useEffect(() => { api.googleStatus().then(setG).catch(() => setG(null)); }, []);
  // a different revision or selection invalidates the card (the host would refuse it anyway)
  useEffect(() => { setU(null); }, [projectId, revisionId, placementId]);

  const sketchRef = useRef(sketch); sketchRef.current = sketch;
  const pin = async (): Promise<TalkPin> => ({ project_id: screen.current.projectId, revision_id: screen.current.revisionId, placement_id: screen.current.placementId, turn: await api.talkBegin(),
    sketch: sketchRef.current ? { pins: sketchRef.current.pins } : null });
  const act = (r: Understood) => {
    setU(r);
    if (r.command.action === "preview_low_exit") onPreview(r.command.advance_beats);
    if (r.command.action === "stop") api.talkCancel().catch(() => {});
    if (r.command.action === "preview_take_layer" && r.command.take_asset_id && r.command.placement_id) onTakeLayer(r.command.take_asset_id, r.command.placement_id);
    if (r.command.action === "show_lesson") onLesson(r.command.lesson);
    if (r.command.action === "try_groove") sketchRef.current?.onGroove(r.command.change, r.command.replace);
    // two requests in a row not understood: offer the most useful buttons instead of asking again (guide: error recovery)
    misses.current = r.command.action === "clarify" ? misses.current + 1 : 0;
    setFallback(misses.current >= 2);
    if (r.command.action === "preview_tone") onTone(r.command.delta_db);
    if (r.command.action === "repair_intent" && r.command.placement_id) onRepair?.(r.command.intent, r.command.placement_id);
  };
  const choose = async (c: TalkCommand) => {
    try { act(await api.talkChoose(await pin(), c)); } catch (e) { notify(errText(e), "warn"); }
  };
  const label = (c: TalkCommand) => c.action === "preview_tone" ? (c.delta_db < 0 ? "Darker in this mix (compare)" : "Brighter in this mix (compare)") : c.action;
  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy("Understanding…");
    try { act(await api.talkText(await pin(), text)); setText(""); } catch (e) { notify(errText(e), "warn"); }
    setBusy(null);
  };
  const cancel = () => {
    if (live.current?.timer) clearTimeout(live.current.timer);
    live.current = null; setListening(null);
    api.talkCancel().catch(() => {}); setU(null); setBusy(null);
  };

  // push-to-talk: press opens the microphone, release sends once
  const release = async () => {
    const l = live.current;
    if (!l) return;
    l.released = true;
    if (!l.started) return; // start still pending; it will release itself
    if (l.timer) clearTimeout(l.timer);
    live.current = null; setListening(null); setBusy("Understanding…");
    try { act(await api.talkListenStop(l.turn)); } catch (e) { notify(errText(e), "warn"); }
    setBusy(null);
  };
  const press = async () => {
    if (live.current || busy) return;
    if (!g?.voice_allowed) { notify("Spoken requests are off. Set them up in Settings → Talk and generated music, or type the request.", "warn"); return; }
    const p = await pin();
    const l: Listening = { turn: p.turn, started: false, released: false };
    live.current = l; setU(null);
    try {
      const name = await api.talkListenStart(p);
      if (live.current?.turn !== l.turn) return; // cancelled while the device opened
      l.started = true; setListening(name);
      l.timer = window.setTimeout(release, MAX_LISTEN_MS);
      if (l.released) release();
    } catch (e) { live.current = null; setListening(null); notify(errText(e), "warn"); }
  };
  const pressRef = useRef(press); pressRef.current = press;
  const releaseRef = useRef(release); releaseRef.current = release;
  useEffect(() => {
    if (!shortcuts) return;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    const down = (e: KeyboardEvent) => { if (e.key === "`" && !e.repeat && !typing(e.target)) { e.preventDefault(); pressRef.current(); } };
    const up = (e: KeyboardEvent) => { if (e.key === "`") { e.preventDefault(); releaseRef.current(); } };
    const blur = () => { if (live.current) cancel(); };  // lost focus: never keep the microphone open
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    const un = listen<boolean>("talk-ptt", (e) => (e.payload ? pressRef.current() : releaseRef.current()));
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); un.then((f) => f()); };
  }, []);

  return (
    <div className="panel" role="group" aria-label={title} style={{ marginBottom: 8 }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); cancel(); } }}>
      <b>{title}</b>
      <p className="muted" style={{ margin: "4px 0" }}>
        {sketch ? <>Say or type a change to the loop, in English or Polish: “make it roll”, “dodaj ruch”, “too busy”, “więcej swingu”, “drop the kick”. “No, the hats” starts again from A. Pinned parts stay put.</>
          : <>Say or type what the mix should do, in English or Polish: “bass out one bar earlier”, “zdejmij dół dwa takty wcześniej”,
        or “make 32 bars of dry metallic percussion at 140, no kick, no bass”. Nothing is saved or bought from here.</>}
      </p>
      <div className="row">
        <button className={`btn ${listening ? "primary" : ""}`} aria-pressed={!!listening} disabled={!!busy || !g?.voice_allowed}
          title={g?.voice_allowed ? "Hold to speak (or hold the ` key, or a learned MIDI button). Release to send." : "Set up spoken requests in Settings"}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(); }} onPointerUp={release} onPointerCancel={cancel}>
          {listening ? "● Listening… release to send" : "Hold to talk"}
        </button>
        <input aria-label="Request" value={text} maxLength={600} placeholder="…or type a request" style={{ flex: 1, minWidth: 160 }}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
        <button className="btn" disabled={!!busy || !text.trim()} onClick={submit}>Ask</button>
        {(u || busy || listening) && <button className="btn" onClick={cancel} title="Escape">Stop</button>}
      </div>
      {listening && <p className="muted" role="status" style={{ margin: "4px 0 0" }}>Microphone: {listening}. Only this input is recorded, never the decks or the master.</p>}
      {busy && <p className="muted" role="status" style={{ margin: "4px 0 0" }}>{busy}</p>}
      {u && <div role="status" style={{ marginTop: 8 }}>
        <p className={u.command.action === "clarify" || u.command.action === "choose" ? "notice warn" : "notice"} style={{ margin: 0 }}>{u.summary}</p>
        {fallback && <div className="row" role="group" aria-label="Suggestions" style={{ marginTop: 4 }}>
          <span className="muted">Not getting it? Try one of these:</span>
          {sketch ? (["roll", "space", "darken"] as GrooveAction[]).map((a) => <button key={a} className="btn small" onClick={() => { misses.current = 0; setFallback(false); sketch.onGroove(a, false); }}>{({ roll: "Make it roll", space: "More space", darken: "Make it darker" } as Record<string, string>)[a]}</button>)
            : <>{placementId && <button className="btn small" onClick={() => { misses.current = 0; setFallback(false); onPreview(4); }}>Bass out 1 bar earlier</button>}
                {placementId && <button className="btn small" onClick={() => { misses.current = 0; setFallback(false); onTone(-6); }}>Darker in the mix</button>}
                <button className="btn small" onClick={() => { misses.current = 0; setFallback(false); onLesson("return"); }}>Show me a lesson</button></>}
        </div>}
        {u.command.action === "choose" && <div className="row" style={{ marginTop: 4 }}>{u.command.options.map((o, i) => <button key={i} className="btn" onClick={() => choose(o)}>{label(o)}</button>)}</div>}
        {u.heard && <p className="muted" style={{ margin: "4px 0 0" }}>Heard: “{u.heard}” · {u.source === "typed" ? "understood on this computer" : `understood by ${u.source}`}</p>}
        {u.command.action === "draft_music" && <MusicDraft u={u} g={g} projectId={projectId} onJob={() => { setU(null); api.googleStatus().then(setG).catch(() => {}); onJob(); }} />}
        {u.command.action === "edit_take" && <EditDraft u={u} g={g} projectId={projectId} onJob={() => { setU(null); api.googleStatus().then(setG).catch(() => {}); onJob(); }} />}
      </div>}
    </div>
  );
}

/** A priced draft of a new take; "Keep editable" re-quotes with Google storage. */
function MusicDraft({ u, g, projectId, onJob }: { u: Understood; g: GoogleStatus | null; projectId: string; onJob: () => void }) {
  const { notify } = useApp();
  const [q, setQ] = useState<MusicQuote | null>(null);
  const [editable, setEditable] = useState(false);
  const [similar, setSimilar] = useState<{ job: MusicJob; reasons: string[] }[]>([]);
  useEffect(() => {
    if (u.command.action !== "draft_music") return;
    api.musicQuote(u.command.brief, editable).then(setQ).catch((e) => notify(errText(e), "err"));
  }, [u.turn, editable]);
  useEffect(() => { if (u.command.action === "draft_music") api.musicSimilar(u.command.brief).then(setSimilar).catch(() => setSimilar([])); }, [u.turn]);
  if (!q) return null;
  return <>
    {similar.length > 0 && <div className="notice" role="region" aria-label="Takes you already have" style={{ marginTop: 8 }}>
      <b>You may already have this</b> — listen before paying again:
      {similar.map((x) => <div key={x.job.id} className="row" style={{ marginTop: 4 }}>
        <span className="text2" style={{ flex: 1 }}>{x.job.brief.bars} bars · {x.job.brief.bpm.toFixed(0)} BPM · “{x.job.brief.style}” <span className="muted">({x.reasons.join("; ")})</span></span>
        <button className="btn small" onClick={() => api.musicAudition(x.job.id, 0).catch((e) => notify(errText(e), "err"))}>Listen (cue)</button>
      </div>)}
    </div>}
    <QuoteCard key={q.quote_id} q={q} g={g} projectId={projectId} onJob={onJob}>
    {g?.edit_allowed && <label className="text2" style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <input type="checkbox" checked={editable} onChange={(e) => setEditable(e.target.checked)} />
      Keep editable (Google keeps this take for up to 55 days so you can edit parts of it later)</label>}
  </QuoteCard></>;
}

/** A priced edit of the latest editable take. */
function EditDraft({ u, g, projectId, onJob }: { u: Understood; g: GoogleStatus | null; projectId: string; onJob: () => void }) {
  const { notify } = useApp();
  const [q, setQ] = useState<MusicQuote | null>(null);
  useEffect(() => {
    if (u.command.action !== "edit_take" || !u.command.take_id) return;
    api.musicQuoteEdit(u.command.take_id, u.command.instruction).then(setQ).catch((e) => notify(errText(e), "err"));
  }, [u.turn]);
  return q ? <QuoteCard key={q.quote_id} q={q} g={g} projectId={projectId} onJob={onJob} /> : null;
}
