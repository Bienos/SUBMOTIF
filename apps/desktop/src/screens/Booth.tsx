import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, BoothAnticipation, errText, Intent, TransportCmd } from "../api";
import { AnticipationNext, AnticipationPanel } from "../components/AnticipationPanel";
import { UnitBoundary } from "../components/UnitBoundary";
import { useApp, useTelemetry } from "../ctx";
import { HwDefs } from "../components/hardware/Hw";
import { PlayerFace } from "../components/hardware/PlayerFace";
import { MixerFace, MixerModel, MIXERS } from "../components/hardware/MixerFace";
import { TurntableFace } from "../components/hardware/TurntableFace";
import { BoothBrowser } from "../components/BoothBrowser";

type PlayerModel = string;
// Licensed replica skins exist only in builds made with SUBMOTIF_LICENSED_SKINS=1 (written licences required,
// COMMERCIAL/LICENSED_SKINS.md). With the flag off these branches are constant-false and removed by the bundler.
const LicController = __LICENSED_SKINS__ ? lazy(() => import("../components/licensed").then((m) => ({ default: m.LicensedController }))) : null;
const LicPlayer = __LICENSED_SKINS__ ? lazy(() => import("../components/licensed").then((m) => ({ default: m.LicensedPlayer }))) : null;
const LicMixer = __LICENSED_SKINS__ ? lazy(() => import("../components/licensed").then((m) => ({ default: m.LicensedMixer }))) : null;
// Pioneer DJ units in every build, CDJ-3000X + DJM-900NXS2 as the Booth default — owner decision, ADR-096 addenda 3–4.
// Ids only here (names come from the pioneer chunk); same ids as in licensed builds, so the tables below apply.
const PIO_PLAYER = "lic-cdj3000x", PIO_MIXER = "lic-djm900nxs2";
const PIO_PLAYER_IDS = [PIO_PLAYER, "lic-cdj3000", "lic-cdj2000nxs2"];
const PIO_MIXER_IDS = [PIO_MIXER, "lic-djma9", "lic-djmv10", "lic-djm750mk2", "lic-djm450", "lic-djms11", "lic-djms7", "lic-djms5"];
const PIO_CONTROLLERS: { id: string; decks: number; eq: number[] }[] = [{ id: "lic-ddjflx4", decks: 2, eq: [2] }, { id: "lic-ddjflx10", decks: 4, eq: [2, 1] },
  { id: "lic-ddjrev7", decks: 2, eq: [2, 1] }, { id: "lic-xdjrx3", decks: 2, eq: [2, 1] }, { id: "lic-xdjxz", decks: 2, eq: [2, 1] }, { id: "lic-opusquad", decks: 4, eq: [2, 1] }];
const PioPlayer = lazy(() => import("../components/licensed/pioneerSet").then((m) => ({ default: m.PioneerPlayer })));
const PioMixer = lazy(() => import("../components/licensed/pioneerSet").then((m) => ({ default: m.PioneerMixer })));
const PioController = lazy(() => import("../components/licensed/pioneerSet").then((m) => ({ default: m.PioneerController })));
const PioCredit = lazy(() => import("../components/licensed/pioneerSet").then((m) => ({ default: m.PioneerCredit })));
const PLAYERS: { id: PlayerModel; name: string }[] = [{ id: "sm-p3k", name: "SM-P3K Media Player" }, { id: "sm-tt", name: "SM-TT Turntable" },
  ...(__LICENSED_SKINS__ ? [{ id: "lic-cdj3000x", name: "CDJ-3000X (licensed skin)" }, { id: "lic-cdj2000nxs2", name: "CDJ-2000NXS2 (licensed skin)" },
    { id: "lic-sc6000", name: "SC6000 PRIME (licensed skin)" }, { id: "lic-sl1200mk7", name: "SL-1200MK7 turntable (licensed skin)" },
    { id: "lic-cdj3000", name: "CDJ-3000 (licensed skin)" }, { id: "lic-sc6000m", name: "SC6000M PRIME (licensed skin)" }, { id: "lic-sl1210mk7", name: "SL-1210MK7 turntable, EU model of the black MK7 (licensed skin)" }, { id: "lic-rp8000mk2", name: "RP-8000 MK2 turntable (licensed skin)" }] : [])];
const MIXER_LIST: { id: string; name: string; summary?: string }[] = [...MIXERS,
  ...(__LICENSED_SKINS__ ? [{ id: "lic-djma9", name: "DJM-A9 (licensed skin)" }, { id: "lic-djmv10", name: "DJM-V10 (licensed skin)" },
    { id: "lic-djm900nxs2", name: "DJM-900NXS2 (licensed skin)" }, { id: "lic-djms11", name: "DJM-S11, 2 ch (licensed skin)" },
    { id: "lic-rane72", name: "SEVENTY-TWO, 2 ch (licensed skin)" },
    { id: "lic-xone96", name: "XONE:96 (licensed skin)" }, { id: "lic-xone92", name: "XONE:92 (licensed skin)" },
    { id: "lic-xone43", name: "XONE:43 (licensed skin)" }, { id: "lic-xone23", name: "XONE:23, 2 ch (licensed skin)" },
    { id: "lic-model1", name: "MODEL 1 (licensed skin)" },
    { id: "lic-djm750mk2", name: "DJM-750MK2 (licensed skin)" },
    { id: "lic-djm450", name: "DJM-450, 2 ch (licensed skin)" },
    { id: "lic-xonepx5", name: "XONE:PX5 (licensed skin)" },
    { id: "lic-x1850", name: "X1850 PRIME (licensed skin)" },
    { id: "lic-mp2015", name: "MP2015 (licensed skin)" },
    { id: "lic-djms7", name: "DJM-S7, 2 ch (licensed skin)" },
    { id: "lic-djms5", name: "DJM-S5, 2 ch (licensed skin)" },
    { id: "lic-rane70", name: "SEVENTY, 2 ch (licensed skin)" },
    { id: "lic-reloopelite", name: "ELITE, 2 ch (licensed skin)" }] : [])];
const MIXER_EQ: Record<string, number[]> = { "sm-a4": [0], "sm-c9": [2, 1], "sm-r4": [1], "lic-djma9": [2, 1], "lic-djmv10": [4],
  "lic-djm900nxs2": [2, 1], "lic-djms11": [2, 1], "lic-rane72": [2, 1], "lic-xone96": [0], "lic-xone92": [3], "lic-xone43": [1], "lic-xone23": [1], "lic-model1": [5],
  "lic-djm750mk2": [2, 1], "lic-djm450": [2], "lic-xonepx5": [1], "lic-x1850": [2], "lic-mp2015": [1], "lic-djms7": [2, 1], "lic-djms5": [2], "lic-rane70": [2, 1], "lic-reloopelite": [2], };
// All-in-one controllers replace both players and the mixer: deck count and EQ topology per model.
const CONTROLLERS: { id: string; name: string; decks: number; eq: number[] }[] = __LICENSED_SKINS__ ? [
  { id: "lic-ddjflx4", name: "DDJ-FLX4 controller (licensed skin)", decks: 2, eq: [2] },
  { id: "lic-ddjflx10", name: "DDJ-FLX10 controller (licensed skin)", decks: 4, eq: [2, 1] },
  { id: "lic-xdjrx3", name: "XDJ-RX3 all-in-one (licensed skin)", decks: 2, eq: [2, 1] },
  { id: "lic-prime4", name: "PRIME 4+ standalone (licensed skin)", decks: 4, eq: [2] },
  { id: "lic-s4mk3", name: "KONTROL S4 MK3 controller (licensed skin)", decks: 4, eq: [2] },
  { id: "lic-xdjxz", name: "XDJ-XZ (licensed skin)", decks: 2, eq: [2, 1] },
  { id: "lic-opusquad", name: "OPUS-QUAD (licensed skin)", decks: 4, eq: [2, 1] },
  { id: "lic-ddjrev7", name: "DDJ-REV7 (licensed skin)", decks: 2, eq: [2, 1] },
  { id: "lic-raneone", name: "ONE (licensed skin)", decks: 2, eq: [2] },
  { id: "lic-mixstreamproplus", name: "MIXSTREAM PRO+ (licensed skin)", decks: 2, eq: [2] },
  { id: "lic-primegoplus", name: "PRIME GO+ (licensed skin)", decks: 2, eq: [2] },
] : [];
// Mixers with fewer than four channels limit the Booth to that many decks.
const MIXER_CH: Record<string, number> = { "lic-djms11": 2, "lic-rane72": 2, "lic-xone23": 2, "lic-djm450": 2, "lic-djms7": 2, "lic-djms5": 2, "lic-rane70": 2, "lic-reloopelite": 2, };  // first = default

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
    // trim/gain knobs drawn from −24 dB: the bottom stop is off (−∞), like the real units' TRIM
    if (id === "trim" && value <= -23.95) value = -80;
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
  // Anticipation (ADR-099): polled twice a second while shown; the host only does work when a bar starts
  const [antOn, setAntOn] = useState(() => localStorage.getItem("booth.anticipation") !== "off");
  const [ant, setAnt] = useState<BoothAnticipation | null>(null);
  const [intent, setIntentS] = useState<Intent>("keep");
  useEffect(() => {
    if (!antOn) { setAnt(null); return; }
    let live = true;
    const poll = () => api.boothAnticipation(5).then((a) => { if (live) { setAnt(a); setIntentS(a.intent); } }).catch(() => {});
    poll();
    const id = setInterval(poll, 500);
    return () => { live = false; clearInterval(id); };
  }, [antOn]);
  const setIntent = (i: Intent) => { setIntentS(i); api.setBoothIntent(i).catch((e) => notify(errText(e), "err")); };
  const laneFor = (i: number) => {
    if (!ant) return undefined;
    const points = ant.lanes.find((l) => l.deck === i)?.points ?? [];
    const asIn = ant.entry.find((e) => e.deck === i && e.suggestion != null);
    const asOut = ant.entry.find((e) => e.outgoing_deck === i && e.suggestion != null);
    const mark = asIn ? asIn.moments[asIn.suggestion!].entry_frame : asOut ? asOut.moments[asOut.suggestion!].exit_frame : null;
    return points.length || mark != null ? { points, mark } : undefined;
  };
  const [deckPref, setNDecks] = useState<number>(() => { const k = Number(localStorage.getItem("booth.decks")); return k === 3 || k === 4 ? k : 2; });
  const profileId = t?.controls?.["eq_profile:0"] ?? 0;
  const profile = info?.eq_profiles.find((p) => p.id === profileId) ?? info?.eq_profiles[0] ?? { id: 0, name: "", summary: "", bands: [] };
  const colors = ["var(--deck-a)", "var(--deck-b)", "var(--deck-c)", "var(--deck-d)"];
  // default build: Pioneer DJ units first (names load with the pioneer chunk), then SUBMOTIF's own units
  const [pioNames, setPioNames] = useState<Record<string, string> | null>(null);
  useEffect(() => { if (!__LICENSED_SKINS__) import("../components/licensed/pioneerSet").then((m) => setPioNames(m.PIONEER_NAMES)).catch(() => {}); }, []);
  const pname = (id: string) => pioNames?.[id] ?? "Pioneer DJ unit";
  const players = __LICENSED_SKINS__ ? PLAYERS : [...PIO_PLAYER_IDS.map((id) => ({ id, name: pname(id) })), ...PLAYERS];
  const mixerList: { id: string; name: string; summary?: string }[] = __LICENSED_SKINS__ ? MIXER_LIST : [...PIO_MIXER_IDS.map((id) => ({ id, name: pname(id) })), ...MIXER_LIST];
  const controllers = __LICENSED_SKINS__ ? CONTROLLERS : PIO_CONTROLLERS.map((c) => ({ ...c, name: pname(c.id) }));
  const [mixerModel, setMixerModel] = useState<string>(() => { const m = localStorage.getItem("booth.mixer") ?? ""; return MIXER_LIST.some((x) => x.id === m) || PIO_MIXER_IDS.includes(m) ? m : PIO_MIXER; });
  const [playerModel, setPlayerModel] = useState<PlayerModel>(() => { const m = localStorage.getItem("booth.player") ?? ""; return PLAYERS.some((x) => x.id === m) || PIO_PLAYER_IDS.includes(m) ? m : PIO_PLAYER; });
  // setup: separate players + mixer, or one all-in-one controller (replaces both)
  const [setup, setSetup] = useState<string>(() => { const s = localStorage.getItem("booth.setup") ?? ""; return CONTROLLERS.some((c) => c.id === s) || PIO_CONTROLLERS.some((c) => c.id === s) ? s : "separate"; });
  const ctrl = controllers.find((c) => c.id === setup) ?? null;
  const maxCh = ctrl ? ctrl.decks : MIXER_CH[mixerModel] ?? 4;
  const nDecks = ctrl ? ctrl.decks : Math.min(deckPref, maxCh);
  const eqList = ctrl ? ctrl.eq : MIXER_EQ[mixerModel];
  // each model has its own EQ topology; the engine only switches it while every deck is stopped
  const eqOk = eqList.includes(profileId);
  const anyPlaying = decks.some((d) => d?.playing);
  useEffect(() => {
    if (!t || eqOk || anyPlaying) return;
    api.setControl("eq_profile", 0, eqList[0]).catch(() => {});
  }, [mixerModel, setup, profileId, anyPlaying, !!t]);
  const chooseSetup = (s: string) => {
    const c = controllers.find((x) => x.id === s);
    if (c && c.decks < 4 && (decks[2]?.playing || decks[3]?.playing)) { notify("Pause decks 3 and 4 before choosing a two-deck controller", "warn"); return; }
    setSetup(s); localStorage.setItem("booth.setup", s);
  };
  const chooseMixer = (m: string) => {
    if ((MIXER_CH[m] ?? 4) < 4 && (decks[2]?.playing || decks[3]?.playing)) { notify("Pause decks 3 and 4 before choosing a two-channel mixer", "warn"); return; }
    if (m === "sm-r4" || m === "lic-model1" || m === "lic-mp2015") for (let c = 0; c < 4; c++) set("xf_assign", c, 0);  // no crossfader on a rotary mixer
    setMixerModel(m); localStorage.setItem("booth.mixer", m);
  };
  const pioMixer = !LicMixer && PIO_MIXER_IDS.includes(mixerModel), pioPlayer = !LicPlayer && PIO_PLAYER_IDS.includes(playerModel), pioCtrl = !!ctrl && !LicController;
  const mixer = pioMixer ? <UnitBoundary name={mixerModel}><Suspense fallback={null}><PioMixer model={mixerModel} n={nDecks} v={v} set={set} t={t} profile={profile} /></Suspense></UnitBoundary>
    : mixerModel.startsWith("lic-") && LicMixer ? <UnitBoundary name={mixerModel}><Suspense fallback={null}><LicMixer model={mixerModel} n={nDecks} v={v} set={set} t={t} profile={profile} /></Suspense></UnitBoundary>
    : <MixerFace model={(MIXERS.some((m) => m.id === mixerModel) ? mixerModel : "sm-a4") as MixerModel} n={nDecks} v={v} set={set} t={t} profile={profile} profiles={info?.eq_profiles ?? []} deckColors={colors} />;
  const deck = (i: number, compact?: boolean) => pioPlayer ? <UnitBoundary name={playerModel}><Suspense fallback={null}><PioPlayer model={playerModel} n={i} d={decks[i]} tr={tr} color={colors[i]} decks={decks} /></Suspense></UnitBoundary>
    : playerModel.startsWith("lic-") && LicPlayer ? <UnitBoundary name={playerModel}><Suspense fallback={null}><LicPlayer model={playerModel} n={i} d={decks[i]} tr={tr} color={colors[i]} decks={decks} /></Suspense></UnitBoundary>
    : playerModel === "sm-tt" ? <TurntableFace n={i} d={decks[i]} tr={tr} color={colors[i]} compact={compact} />
    : <PlayerFace n={i} d={decks[i]} tr={tr} color={colors[i]} compact={compact} lane={laneFor(i)} />;
  // Each unit keeps its natural proportions; the whole rig scales to the window like a photo of a real booth
  // (CSS zoom keeps pointer coordinates consistent for knobs, faders and jog wheels).
  const wrapRef = useRef<HTMLDivElement>(null), rigRef = useRef<HTMLDivElement>(null), zoomRef = useRef(1);
  const [rigZoom, setRigZoom] = useState(1);
  useLayoutEffect(() => {
    const fit = () => {
      const w = wrapRef.current?.clientWidth ?? 0, rig = rigRef.current;
      if (!w || !rig) return;
      const natural = rig.getBoundingClientRect().width / zoomRef.current;
      // a few pixels of margin: rounding of zoomed widths must never clip the right-hand deck
      const z = Math.max(0.5, Math.min(1.25, (w - 6) / Math.max(1, natural)));
      if (Math.abs(z - zoomRef.current) > 0.001) { zoomRef.current = z; setRigZoom(z); }
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (wrapRef.current) ro.observe(wrapRef.current);
    if (rigRef.current) ro.observe(rigRef.current);
    return () => ro.disconnect();
  }, [nDecks, mixerModel, playerModel, setup]);
  return (
    <div className="booth-hw">
      <HwDefs />
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Booth</h1>
        {t?.device_is_null && <span className="badge warn">No audio hardware: engine runs on a silent clock. Meters and positions are real; nothing is audible.</span>}
        <span className="grow" />
        {controllers.length > 0 && <label className="text2 row" title="Separate players and mixer, or one all-in-one controller">Setup
          <select aria-label="Setup" value={setup} onChange={(e) => chooseSetup(e.target.value)}>
            <option value="separate">Players + mixer</option>
            {controllers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {!ctrl && <><label className="text2 row" title="Player model">Players
          <select aria-label="Player model" value={playerModel} onChange={(e) => { const m = e.target.value as PlayerModel; setPlayerModel(m); localStorage.setItem("booth.player", m); }}>
            {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="text2 row" title={mixerList.find((m) => m.id === mixerModel)?.summary}>Mixer
          <select aria-label="Mixer model" value={mixerModel} onChange={(e) => chooseMixer(e.target.value)}>
            {mixerList.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label></>}
        {!ctrl && <div className="row" role="group" aria-label="Number of decks">
          {[2, 3, 4].map((k) => <button key={k} className="btn small" aria-pressed={nDecks === k} disabled={k > maxCh}
            title={k > maxCh ? "This mixer has two channels" : undefined} onClick={() => {
            const hiding = [2, 3].filter((i) => i >= k && decks[i]?.playing);
            if (hiding.length) { notify(`Pause deck ${hiding.map((i) => i + 1).join(" and ")} before hiding it`, "warn"); return; }
            setNDecks(k); localStorage.setItem("booth.decks", String(k));
          }}>{k} decks</button>)}
        </div>}
        {!eqOk && <span className="badge warn">Mixer EQ switches when all decks are stopped</span>}
        <span className="muted" title="Keyboard: Q play/pause deck 1 · P deck 2 · Esc stops a preview"><kbd>Q</kbd> deck 1 · <kbd>P</kbd> deck 2</span>
        <button className="btn danger" onClick={() => api.panicStop().catch(() => {})}>Stop all</button>
      </div>
      <AnticipationPanel a={ant} on={antOn} setOn={(on) => { setAntOn(on); localStorage.setItem("booth.anticipation", on ? "on" : "off"); }}
        intent={intent} setIntent={setIntent} reset={() => api.resetAnticipation().catch(() => {})} colors={colors} />
      <div ref={wrapRef} className="hw-rig-wrap">
        {ctrl && LicController ? (
          <div ref={rigRef} className="hw-rig two" style={{ zoom: rigZoom } as React.CSSProperties}>
            <UnitBoundary name={ctrl.id}><Suspense fallback={null}><LicController model={ctrl.id} n={nDecks} v={v} set={set} t={t} profile={profile} decks={decks} tr={tr} colors={colors} /></Suspense></UnitBoundary>
          </div>
        ) : ctrl ? (
          <div ref={rigRef} className="hw-rig two" style={{ zoom: rigZoom } as React.CSSProperties}>
            <UnitBoundary name={ctrl.id}><Suspense fallback={null}><PioController model={ctrl.id} n={nDecks} v={v} set={set} t={t} profile={profile} decks={decks} tr={tr} colors={colors} /></Suspense></UnitBoundary>
          </div>
        ) : nDecks === 2 ? (
          <div ref={rigRef} className="hw-rig two" style={{ zoom: rigZoom } as React.CSSProperties}>{deck(0)}{mixer}{deck(1)}</div>
        ) : (
          <div ref={rigRef} className="hw-rig four" style={{ zoom: rigZoom } as React.CSSProperties}>
            <div className="stack">{deck(0, true)}{deck(2, true)}</div>
            {mixer}
            <div className="stack">{deck(1, true)}{nDecks === 4 && deck(3, true)}</div>
          </div>
        )}
      </div>
      {antOn && <AnticipationNext a={ant} intent={intent} decks={decks} nDecks={nDecks} load={(deck, id) => api.loadDeck(deck, id).catch((e) => notify(errText(e), "err"))} />}
      <BoothBrowser decks={decks} n={nDecks} colors={colors} />
      {/* the non-affiliation note shows whenever Pioneer DJ models are on screen, drawn or licensed replica */}
      {(pioCtrl || (!ctrl && (PIO_MIXER_IDS.includes(mixerModel) || PIO_PLAYER_IDS.includes(playerModel)))) && <Suspense fallback={null}><PioCredit inline /></Suspense>}
      {t && (t.command_overflows! > 0 || t.late_commands! > 0 || t.over_deadline! > 0) &&
        <div className="notice warn" style={{ marginTop: 12 }}>Engine diagnostics: {t.command_overflows} queue overflows, {t.late_commands} late commands, {t.over_deadline} audio callbacks over deadline.</div>}
    </div>
  );
}
