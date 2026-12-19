import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { api, errText, GoogleStatus, MusicQuote, TalkPin, Understood } from "../api";
import { useApp } from "../ctx";

const MAX_LISTEN_MS = 20_000;
type Listening = { turn: number; started: boolean; released: boolean; timer?: number };

/** Talk (ADR-068): say or type what the mix should do. The host returns what it understood, bound to the
 *  revision and transition on screen when you started; nothing is saved or bought from here. */
export function Talk({ projectId, revisionId, placementId, onPreview, onJob }: {
  projectId: string; revisionId: string; placementId: string | null;
  onPreview: (beats: 4 | 8) => void;
  onJob: () => void;
}) {
  const { notify } = useApp();
  const [text, setText] = useState("");
  const [u, setU] = useState<Understood | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [g, setG] = useState<GoogleStatus | null>(null);
  const [listening, setListening] = useState<string | null>(null);
  const live = useRef<Listening | null>(null);
  const screen = useRef({ projectId, revisionId, placementId });
  screen.current = { projectId, revisionId, placementId };

  useEffect(() => { api.googleStatus().then(setG).catch(() => setG(null)); }, []);
  // a different revision or selection invalidates the card (the host would refuse it anyway)
  useEffect(() => { setU(null); }, [projectId, revisionId, placementId]);

  const pin = async (): Promise<TalkPin> => ({ project_id: screen.current.projectId, revision_id: screen.current.revisionId, placement_id: screen.current.placementId, turn: await api.talkBegin() });
  const act = (r: Understood) => {
    setU(r);
    if (r.command.action === "preview_low_exit") onPreview(r.command.advance_beats);
    if (r.command.action === "stop") api.talkCancel().catch(() => {});
  };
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
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    const down = (e: KeyboardEvent) => { if (e.key === "`" && !e.repeat && !typing(e.target)) { e.preventDefault(); pressRef.current(); } };
    const up = (e: KeyboardEvent) => { if (e.key === "`") { e.preventDefault(); releaseRef.current(); } };
    const blur = () => { if (live.current) cancel(); };  // lost focus: never keep the microphone open
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    const un = listen<boolean>("talk-ptt", (e) => (e.payload ? pressRef.current() : releaseRef.current()));
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); un.then((f) => f()); };
  }, []);

  return (
    <div className="panel" role="group" aria-label="Talk" style={{ marginBottom: 8 }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); cancel(); } }}>
      <b>Talk</b>
      <p className="muted" style={{ margin: "4px 0" }}>
        Say or type what the mix should do, in English or Polish: “bass out one bar earlier”, “zdejmij dół dwa takty wcześniej”,
        or “make 32 bars of dry metallic percussion at 140, no kick, no bass”. Nothing is saved or bought from here.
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
        <p className={u.command.action === "clarify" ? "notice warn" : "notice"} style={{ margin: 0 }}>{u.summary}</p>
        {u.heard && <p className="muted" style={{ margin: "4px 0 0" }}>Heard: “{u.heard}” · {u.source === "typed" ? "understood on this computer" : `understood by ${u.source}`}</p>}
        {u.command.action === "draft_music" && <MusicDraft u={u} g={g} projectId={projectId} onJob={() => { setU(null); api.googleStatus().then(setG).catch(() => {}); onJob(); }} />}
      </div>}
    </div>
  );
}

/** A priced draft. Generating needs an explicit press; the request id is made once per card, so a double click buys once. */
function MusicDraft({ u, g, projectId, onJob }: { u: Understood; g: GoogleStatus | null; projectId: string; onJob: () => void }) {
  const { notify } = useApp();
  const [q, setQ] = useState<MusicQuote | null>(null);
  const [sending, setSending] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  useEffect(() => {
    if (u.command.action !== "draft_music") return;
    api.musicQuote(u.command.brief).then(setQ).catch((e) => notify(errText(e), "err"));
  }, [u.turn]);
  if (!q) return null;
  const left = g ? g.budget_usd - g.session_spent_usd : 0;
  const go = async () => {
    setSending(true);
    try { await api.musicGenerate(q.quote_id, requestId.current, projectId); notify("Making the take in the background. It appears under Generated takes.", "ok"); onJob(); }
    catch (e) { notify(errText(e), "err"); setSending(false); }
  };
  return (
    <div className="panel" style={{ marginTop: 8 }} aria-label="New take draft">
      <dl className="kv">
        <dt>Model</dt><dd>{q.model}</dd>
        <dt>Asks for</dt><dd>about {q.seconds.toFixed(0)} s ({q.brief.bars} usable bars + margin at {q.brief.bpm.toFixed(0)} BPM)</dd>
        <dt>Exact text sent</dt><dd className="text2">{q.prompt}</dd>
        <dt>What leaves this computer</dt><dd className="text2">{q.sends}</dd>
        <dt>Price</dt><dd>US${q.price_usd.toFixed(2)} if a take is returned (blocked requests are not billed)</dd>
      </dl>
      {!g?.music_allowed
        ? <div className="notice warn">New music is off. Set it up in Settings → Talk and generated music.</div>
        : <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" disabled={sending || left < q.price_usd - 1e-9} onClick={go}>{sending ? "Sending…" : `Generate for US$${q.price_usd.toFixed(2)}`}</button>
            <span className="muted">Budget left this session: US${Math.max(0, left).toFixed(2)}. The model's timing is a hint; the take is checked before you can use it.</span>
          </div>}
    </div>
  );
}
