import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, DeckAction, errText, MidiActivity, MidiBinding, MidiStatus, MidiTarget } from "../api";
import { useApp } from "../ctx";

const DECK_ACTIONS: { label: string; a: DeckAction }[] = [
  { label: "Play / pause", a: { action: "play_pause" } },
  { label: "Cue (hold)", a: { action: "cue" } },
  { label: "Sync on/off", a: { action: "sync" } },
  { label: "Key lock on/off", a: { action: "keylock" } },
  { label: "Tempo master", a: { action: "master" } },
  { label: "Loop 4 beats", a: { action: "loop", beats: 4 } },
  { label: "Loop 8 beats", a: { action: "loop", beats: 8 } },
  { label: "Exit loop", a: { action: "loop_exit" } },
  { label: "Jump back 16 beats", a: { action: "beat_jump", beats: -16 } },
  { label: "Jump forward 16 beats", a: { action: "beat_jump", beats: 16 } },
];

export function targetText(t: MidiTarget, labels: Record<string, string>): string {
  if (t.type === "talk") return "Talk (push to talk)";
  if (t.type === "control") {
    const scope = labels[`scope:${t.id}`];
    const where = scope === "channel" ? ` · ch ${t.target + 1}` : scope === "filter" ? ` · filter ${t.target + 1}` : scope === "fx_unit" ? ` · FX ${t.target + 1}` : "";
    return `${labels[t.id] ?? t.id}${where}`;
  }
  const beats = "beats" in t ? t.beats : undefined;
  const a = DECK_ACTIONS.find((x) => x.a.action === t.action && ("beats" in x.a ? x.a.beats : undefined) === beats);
  return `Deck ${t.deck + 1} · ${a?.label ?? (beats != null ? `${t.action} ${beats}` : t.action)}`;
}
const srcText = (b: MidiBinding) => `${b.source.kind === "cc" ? "CC" : "Note"} ${b.source.number} · ch ${b.source.channel + 1}`;

export default function MidiPanel() {
  const { info, notify } = useApp();
  const [st, setSt] = useState<MidiStatus | null>(null);
  const [act, setAct] = useState<MidiActivity | null>(null);
  const [kind, setKind] = useState<"control" | "deck" | "talk">("control");
  const [control, setControl] = useState("fader");
  const [target, setTarget] = useState(0);
  const [deckAction, setDeckAction] = useState(0);
  const [relative, setRelative] = useState(false);
  const controls = info?.controls ?? [];
  const labels: Record<string, string> = {};
  controls.forEach((c) => { labels[c.id] = c.label; labels[`scope:${c.id}`] = c.scope; });
  const def = controls.find((c) => c.id === control);
  const targets = kind === "talk" ? 1 : kind === "deck" ? 4 : def?.scope === "channel" ? 4 : def?.scope === "filter" || def?.scope === "fx_unit" ? 2 : 1;

  useEffect(() => {
    api.midiStatus().then(setSt).catch(() => setSt(null));
    const un1 = listen<MidiActivity>("midi-activity", (e) => setAct(e.payload));
    const un2 = listen("midi-learned", () => { api.midiStatus().then(setSt); notify("MIDI control learned"); });
    return () => { un1.then((f) => f()); un2.then((f) => f()); };
  }, [notify]);

  const learn = () => {
    const t: MidiTarget = kind === "talk" ? { type: "talk" } : kind === "control" ? { type: "control", id: control, target: Math.min(target, targets - 1) }
      : { type: "deck", deck: Math.min(target, 3), ...DECK_ACTIONS[deckAction].a };
    api.midiLearn(t, relative).then(setSt).catch((e) => notify(errText(e), "err"));
  };

  return (
    <section className="panel" aria-label="MIDI controllers">
      <h2 style={{ marginTop: 0 }}>MIDI controllers</h2>
      {st && !st.available && <div className="notice warn">{st.error}. The rest of the app works without MIDI; connect a controller and press Rescan.</div>}
      <div className="row">
        <span className="text2">Inputs: {st?.ports.length ? st.ports.join(", ") : "none connected"}</span>
        <button className="btn small" onClick={() => api.midiRescan().then(setSt)}>Rescan</button>
        <span className="grow" />
        <span className="muted num" aria-live="polite">{act ? `${act.port}: ${act.event.kind === "cc" ? "CC" : "Note"} ${act.event.number} ch ${act.event.channel + 1} = ${act.event.value}${act.applied ? "" : " (unmapped)"}${act.error ? ` — ${act.error}` : ""}` : "no MIDI activity yet"}</span>
      </div>
      <h3>Learn a control</h3>
      <div className="row end">
        <label className="field">Type<select value={kind} onChange={(e) => { setKind(e.target.value as "control" | "deck" | "talk"); setTarget(0); }}>
          <option value="control">Mixer control</option><option value="deck">Deck button</option><option value="talk">Talk (hold to speak)</option></select></label>
        {kind === "talk" ? <span className="muted">Press and hold the button on your controller to speak; release to send.</span> : kind === "control"
          ? <label className="field">Control<select value={control} onChange={(e) => { setControl(e.target.value); setTarget(0); }}>
              {controls.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          : <label className="field">Action<select value={deckAction} onChange={(e) => setDeckAction(Number(e.target.value))}>
              {DECK_ACTIONS.map((a, i) => <option key={i} value={i}>{a.label}</option>)}</select></label>}
        {targets > 1 && <label className="field">{kind === "deck" ? "Deck" : def?.scope === "filter" ? "Filter" : def?.scope === "fx_unit" ? "FX unit" : "Channel"}<select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
          {Array.from({ length: targets }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}</select></label>}
        {kind === "control" && <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={relative} onChange={(e) => setRelative(e.target.checked)} />Endless encoder</label>}
        {st?.learning
          ? <><span className="badge warn" role="status">Move a control on your device… ({targetText(st.learning, labels)})</span><button className="btn" onClick={() => api.midiCancelLearn().then(setSt)}>Cancel</button></>
          : <button className="btn primary" onClick={learn}>Learn</button>}
      </div>
      <h3>Mappings</h3>
      {st?.bindings.length ? <table className="data"><thead><tr><th>MIDI</th><th>Controls</th><th>Mode</th><th /></tr></thead><tbody>
        {st.bindings.map((b, i) => <tr key={i}><td className="num">{srcText(b)}</td><td>{targetText(b.target, labels)}</td><td className="text2">{b.mode === "relative" ? "endless" : "absolute"}</td>
          <td><button className="btn small danger" onClick={() => api.midiDeleteBinding(i).then(setSt).catch((e) => notify(errText(e), "err"))}>Remove</button></td></tr>)}
      </tbody></table> : <p className="muted">No mappings yet. Choose a control, press Learn, then move a knob or press a button on your controller.</p>}
      <p className="muted">MIDI drives exactly the same controls as the screen. Knobs with a centre detent put EQ and trim at 0 dB in the middle. No controller has been qualified on hardware yet.</p>
    </section>
  );
}
