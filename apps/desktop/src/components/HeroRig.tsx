// Landing-page rig: the same player and mixer faces the Booth uses, driven by a simulated deck state (no engine,
// no transport: every callback is a no-op), shown non-interactive inside the perspective booth (HeroBooth).
import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DeckView, EqProfile, Telemetry, TrackSummary } from "../api";
import { useApp } from "../ctx";
import { HwDefs } from "./hardware/Hw";
import { PlayerFace } from "./hardware/PlayerFace";
import { MixerFace } from "./hardware/MixerFace";

export const DECK_COLORS = ["var(--deck-a)", "var(--deck-b)", "var(--deck-c)", "var(--deck-d)"];
const noop = () => {};

/** Two playing decks at the same tempo, positions advancing in real time; meters breathe. Uses real library
 *  tracks when there are any (so the screens show their waveforms), otherwise named demo tracks. */
export function useDemoRig(tracks: TrackSummary[] | null) {
  const [t0] = useState(() => performance.now());
  const [now, setNow] = useState(t0);
  useEffect(() => { const id = setInterval(() => setNow(performance.now()), 80); return () => clearInterval(id); }, []);
  const ready = (tracks ?? []).filter((x) => x.status === "ready" && !x.stem_of && x.duration_s);
  const pick = [ready[0], ready[1]];
  const s = (now - t0) / 1000;
  const bpm = 125;
  const deck = (i: number): DeckView => {
    const tr = pick[i];
    const dur = tr?.duration_s ?? (i ? 372 : 404);
    const pos = ((i ? 141 : 63) + s) % dur;
    return {
      asset_id: tr?.id ?? null, title: tr?.title ?? (i ? "Signal Fire" : "Night Bus"), playing: true, keylock: i === 1, keylock_latency_ms: 0, reverse: false, slip: false,
      slip_active: false, slip_position_s: 0, loop_armed: false, has_track: true, sync: true, is_master: i === 0, loop_active: false, end_reached: false, grid_valid: true,
      position_s: pos, duration_s: dur, position_frames: pos * 48000, rate: tr?.bpm ? bpm / tr.bpm : 1, bpm, beat: (s * bpm / 60) % 4, cue_s: 0, loop_start_s: 0, loop_end_s: 0,
      peak: 0.55 + 0.35 * Math.abs(Math.sin(s * 7.3 + i)),
    };
  };
  const decks = [deck(0), deck(1)];
  const pk = (k: number) => 0.5 + 0.4 * Math.abs(Math.sin(s * (6.1 + k) + k));
  const t: Telemetry = { rejections: [], analysis_pending: 0, decks, master_peak: [pk(0), pk(1)], cue_peak: [0, 0], controls: {}, preview_playing: false };
  const v = (id: string, _target: number, def: number) => (id === "xfader" ? Math.sin(s / 3) * 0.6 : def);
  return { decks, t, v };
}

/** Scales a natural-size rig to the available width and makes it look-only. Uses transform: scale (not CSS
 *  zoom: WebKit lays HTML faces out wrongly when zoom sits inside a 3D-transformed parent). */
export function FitRig({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null), rig = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ z: 0.4, h: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const w = wrap.current?.clientWidth ?? 0, r = rig.current;
      if (!w || !r) return;
      const nw = r.offsetWidth, nh = r.offsetHeight;   // layout size, unaffected by the transform
      if (nw > 0) { const z = Math.max(0.15, Math.min(1, (w - 4) / nw)); setFit({ z, h: nh * z }); }
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    if (rig.current) ro.observe(rig.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { rig.current?.setAttribute("inert", ""); }, []);
  return <div ref={wrap} className="hb-rigwrap" style={{ height: fit.h || undefined }}>
    <div ref={rig} className="hb-rig" aria-hidden style={{ transform: `scale(${fit.z})`, transformOrigin: "0 0" }}>{children}</div></div>;
}

/** Default build: SUBMOTIF's own club-style media players and digital club mixer (no manufacturer design). */
export function GenericHeroRig({ tracks }: { tracks: TrackSummary[] | null }) {
  const { info } = useApp();
  const { decks, t, v } = useDemoRig(tracks);
  const profile: EqProfile = info?.eq_profiles.find((p) => p.id === 2) ?? info?.eq_profiles[0] ?? { id: 0, name: "", summary: "", bands: [] };
  return <FitRig>
    <HwDefs />
    <div className="hw-rig two">
      <PlayerFace n={0} d={decks[0]} tr={noop} color={DECK_COLORS[0]} />
      <MixerFace model="sm-c9" n={2} v={v} set={noop} t={t} profile={profile} deckColors={DECK_COLORS} />
      <PlayerFace n={1} d={decks[1]} tr={noop} color={DECK_COLORS[1]} />
    </div>
  </FitRig>;
}
