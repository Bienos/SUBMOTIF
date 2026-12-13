import { useCallback, useEffect, useState } from "react";
import { api, errText, TransportCmd } from "../api";
import { useApp, useTelemetry } from "../ctx";
import { HwDefs } from "../components/hardware/Hw";
import { PlayerFace } from "../components/hardware/PlayerFace";
import { MixerFace } from "../components/hardware/MixerFace";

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
  const mixer = <MixerFace n={nDecks} v={v} set={set} t={t} profile={profile} profiles={info?.eq_profiles ?? []} deckColors={colors} />;
  const deck = (i: number, compact?: boolean) => <PlayerFace n={i} d={decks[i]} tr={tr} color={colors[i]} compact={compact} />;
  return (
    <div className="booth-hw">
      <HwDefs />
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Booth</h1>
        {t?.device_is_null && <span className="badge warn">No audio hardware: engine runs on a silent clock. Meters and positions are real; nothing is audible.</span>}
        <span className="grow" />
        <div className="row" role="group" aria-label="Number of decks">
          {[2, 4].map((k) => <button key={k} className="btn small" aria-pressed={nDecks === k} onClick={() => {
            if (k === 2 && (decks[2]?.playing || decks[3]?.playing)) { notify("Pause decks 3 and 4 before hiding them", "warn"); return; }
            setNDecks(k); localStorage.setItem("booth.decks", String(k));
          }}>{k} decks</button>)}
        </div>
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
