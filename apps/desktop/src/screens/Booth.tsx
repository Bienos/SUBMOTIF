import { useCallback, useEffect, useState } from "react";
import { api, errText, TransportCmd } from "../api";
import { useApp, useTelemetry } from "../ctx";
import { HwDefs } from "../components/hardware/Hw";
import { PlayerFace } from "../components/hardware/PlayerFace";
import { MixerFace, MixerModel, MIXERS } from "../components/hardware/MixerFace";
import { TurntableFace } from "../components/hardware/TurntableFace";

type PlayerModel = "sm-p3k" | "sm-tt";
const PLAYERS: { id: PlayerModel; name: string }[] = [{ id: "sm-p3k", name: "SM-P3K Media Player" }, { id: "sm-tt", name: "SM-TT Turntable" }];
const MIXER_EQ: Record<MixerModel, number[]> = { "sm-a4": [0], "sm-c9": [2, 1], "sm-r4": [1] };  // first = default

/** Hardware-style rig: two or four media players and a 2/4-channel mixer. Every control maps to the host
 *  control registry or deck transport (shared with MIDI); generic SUBMOTIF design, no manufacturer replica. */
export default function Booth() {
  const { notify, info } = useApp();
  const t = useTelemetry(30);
  // Host values (shared with MIDI) are the truth; a local value only bridges the ~0.5 s while dragging.
  const [vals, setVals] = useState<Record<string, { v: number; at: number }>>({});
  const v = (id: string, target: number, def: number) => {
    const k = `${id}:${target}`, loc = vals[k];
    if (loc && Date.now() - loc.at < 500) return loc.v;
    return t?.controls?.[k] ?? loc?.v ?? def;
  };
  const set = useCallback((id: string, target: number, value: number) => {
    setVals((s) => ({ ...s, [`${id}:${target}`]: { v: value, at: Date.now() } }));
    api.setControl(id, target, value).catch((e) => notify(errText(e), "err"));
  }, [notify]);
  const tr = (deck: number, c: TransportCmd) => api.transport(deck, c).catch((e) => notify(errText(e), "err"));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT") return;
      const d = t?.decks;
      if (e.key === "q") tr(0, d?.[0]?.playing ? { action: "pause" } : { action: "play", quantize: true });
      if (e.key === "p") tr(1, d?.[1]?.playing ? { action: "pause" } : { action: "play", quantize: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const decks = t?.decks ?? [];
  const [nDecks, setNDecks] = useState<number>(() => (localStorage.getItem("booth.decks") === "4" ? 4 : 2));
  const profileId = t?.controls?.["eq_profile:0"] ?? 0;
  const profile = info?.eq_profiles.find((p) => p.id === profileId) ?? info?.eq_profiles[0] ?? { id: 0, name: "", summary: "", bands: [] };
  const colors = ["var(--deck-a)", "var(--deck-b)", "var(--deck-c)", "var(--deck-d)"];
  const [mixerModel, setMixerModel] = useState<MixerModel>(() => (localStorage.getItem("booth.mixer") as MixerModel) || "sm-a4");
  const [playerModel, setPlayerModel] = useState<PlayerModel>(() => (localStorage.getItem("booth.player") as PlayerModel) || "sm-p3k");
  // each model has its own EQ topology; the engine only switches it while every deck is stopped
  const eqOk = MIXER_EQ[mixerModel].includes(profileId);
  const anyPlaying = decks.some((d) => d?.playing);
  useEffect(() => {
    if (!t || eqOk || anyPlaying) return;
    api.setControl("eq_profile", 0, MIXER_EQ[mixerModel][0]).catch(() => {});
  }, [mixerModel, profileId, anyPlaying, !!t]);
  const chooseMixer = (m: MixerModel) => {
    if (m === "sm-r4") for (let c = 0; c < 4; c++) set("xf_assign", c, 0);  // no crossfader on a rotary mixer
    setMixerModel(m); localStorage.setItem("booth.mixer", m);
  };
  const mixer = <MixerFace model={mixerModel} n={nDecks} v={v} set={set} t={t} profile={profile} profiles={info?.eq_profiles ?? []} deckColors={colors} />;
  const deck = (i: number, compact?: boolean) => playerModel === "sm-tt"
    ? <TurntableFace n={i} d={decks[i]} tr={tr} color={colors[i]} compact={compact} />
    : <PlayerFace n={i} d={decks[i]} tr={tr} color={colors[i]} compact={compact} />;
  return (
    <div className="booth-hw">
      <HwDefs />
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Booth</h1>
        {t?.device_is_null && <span className="badge warn">No audio hardware: engine runs on a silent clock. Meters and positions are real; nothing is audible.</span>}
        <span className="grow" />
        <label className="text2 row" title="Player model">Players
          <select aria-label="Player model" value={playerModel} onChange={(e) => { const m = e.target.value as PlayerModel; setPlayerModel(m); localStorage.setItem("booth.player", m); }}>
            {PLAYERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="text2 row" title={MIXERS.find((m) => m.id === mixerModel)?.summary}>Mixer
          <select aria-label="Mixer model" value={mixerModel} onChange={(e) => chooseMixer(e.target.value as MixerModel)}>
            {MIXERS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <div className="row" role="group" aria-label="Number of decks">
          {[2, 4].map((k) => <button key={k} className="btn small" aria-pressed={nDecks === k} onClick={() => {
            if (k === 2 && (decks[2]?.playing || decks[3]?.playing)) { notify("Pause decks 3 and 4 before hiding them", "warn"); return; }
            setNDecks(k); localStorage.setItem("booth.decks", String(k));
          }}>{k} decks</button>)}
        </div>
        {!eqOk && <span className="badge warn">Mixer EQ switches when all decks are stopped</span>}
        <span className="muted">Keys: Q play/pause deck 1 · P deck 2 · Esc stop preview</span>
        <button className="btn danger" onClick={() => api.panicStop().catch(() => {})}>Stop all</button>
      </div>
      {nDecks === 2 ? (
        <div className="hw-rig two">{deck(0)}{mixer}{deck(1)}</div>
      ) : (
        <div className="hw-rig four">
          <div className="stack">{deck(0, true)}{deck(2, true)}</div>
          {mixer}
          <div className="stack">{deck(1, true)}{deck(3, true)}</div>
        </div>
      )}
      {t && (t.command_overflows! > 0 || t.late_commands! > 0 || t.over_deadline! > 0) &&
        <div className="notice warn" style={{ marginTop: 12 }}>Engine diagnostics: {t.command_overflows} queue overflows, {t.late_commands} late commands, {t.over_deadline} audio callbacks over deadline.</div>}
    </div>
  );
}
