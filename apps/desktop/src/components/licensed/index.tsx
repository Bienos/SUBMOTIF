// LICENSED SKINS entry point — only reachable when __LICENSED_SKINS__ is true at build time.
import "./skins.css";
import type { ComponentType } from "react";
import { Cdj2000Unit } from "./units/Cdj2000Unit";
import { CdjUnit } from "./units/CdjUnit";
import { Djm900Unit } from "./units/Djm900Unit";
import { DjmS11Unit } from "./units/DjmS11Unit";
import { DjmUnit } from "./units/DjmUnit";
import { DjmV10Unit } from "./units/DjmV10Unit";
import { Model1Unit } from "./units/Model1Unit";
import { RaneS72Unit } from "./units/RaneS72Unit";
import { Sc6000Unit } from "./units/Sc6000Unit";
import { Sl1200Unit } from "./units/Sl1200Unit";
import { Xone23Unit } from "./units/Xone23Unit";
import { Xone43Unit } from "./units/Xone43Unit";
import { Xone92Unit } from "./units/Xone92Unit";
import { XoneUnit } from "./units/XoneUnit";
import { Flx4Unit } from "./units/Flx4Unit";
import { Flx10Unit } from "./units/Flx10Unit";
import { Rx3Unit } from "./units/Rx3Unit";
import { Prime4Unit } from "./units/Prime4Unit";
import { S4Mk3Unit } from "./units/S4Mk3Unit";
import { Cdj3000Unit } from "./units/Cdj3000Unit";
import { Sc6000mUnit } from "./units/Sc6000mUnit";
import { Sl1210Unit } from "./units/Sl1210Unit";
import { Rp8000Unit } from "./units/Rp8000Unit";
import { Djm750Unit } from "./units/Djm750Unit";
import { Djm450Unit } from "./units/Djm450Unit";
import { XonePx5Unit } from "./units/XonePx5Unit";
import { X1850Unit } from "./units/X1850Unit";
import { Mp2015Unit } from "./units/Mp2015Unit";
import { DjmS7Unit } from "./units/DjmS7Unit";
import { DjmS5Unit } from "./units/DjmS5Unit";
import { Rane70Unit } from "./units/Rane70Unit";
import { ReloopEliteUnit } from "./units/ReloopEliteUnit";
import { XdjXzUnit } from "./units/XdjXzUnit";
import { OpusQuadUnit } from "./units/OpusQuadUnit";
import { DdjRev7Unit } from "./units/DdjRev7Unit";
import { RaneOneUnit } from "./units/RaneOneUnit";
import { MixstreamUnit } from "./units/MixstreamUnit";
import { PrimeGoUnit } from "./units/PrimeGoUnit";
import type { ControllerProps, MixerProps, PlayerProps } from "./units/common";

const PLAYERS: Record<string, ComponentType<PlayerProps>> = {
  "lic-cdj3000x": CdjUnit, "lic-cdj2000nxs2": Cdj2000Unit, "lic-sc6000": Sc6000Unit, "lic-sl1200mk7": Sl1200Unit,
  "lic-cdj3000": Cdj3000Unit, "lic-sc6000m": Sc6000mUnit, "lic-sl1210mk7": Sl1210Unit, "lic-rp8000mk2": Rp8000Unit,
};
const MIXERS: Record<string, ComponentType<MixerProps>> = {
  "lic-djma9": DjmUnit, "lic-djmv10": DjmV10Unit, "lic-djm900nxs2": Djm900Unit, "lic-djms11": DjmS11Unit,
  "lic-model1": Model1Unit, "lic-rane72": RaneS72Unit,
  "lic-xone96": XoneUnit, "lic-xone92": Xone92Unit, "lic-xone43": Xone43Unit, "lic-xone23": Xone23Unit,
  "lic-djm750mk2": Djm750Unit, "lic-djm450": Djm450Unit, "lic-xonepx5": XonePx5Unit, "lic-x1850": X1850Unit, "lic-mp2015": Mp2015Unit, "lic-djms7": DjmS7Unit, "lic-djms5": DjmS5Unit, "lic-rane70": Rane70Unit, "lic-reloopelite": ReloopEliteUnit,
};
export function LicensedPlayer({ model, ...p }: PlayerProps & { model: string }) {
  const P = PLAYERS[model] ?? CdjUnit;
  return <P {...p} />;
}
export function LicensedMixer({ model, ...p }: MixerProps & { model: string }) {
  const M = MIXERS[model] ?? DjmUnit;
  return <M {...p} />;
}

const CONTROLLERS: Record<string, ComponentType<ControllerProps>> = {
  "lic-ddjflx4": Flx4Unit, "lic-ddjflx10": Flx10Unit, "lic-xdjrx3": Rx3Unit, "lic-prime4": Prime4Unit, "lic-s4mk3": S4Mk3Unit,
  "lic-xdjxz": XdjXzUnit, "lic-opusquad": OpusQuadUnit, "lic-ddjrev7": DdjRev7Unit, "lic-raneone": RaneOneUnit, "lic-mixstreamproplus": MixstreamUnit, "lic-primegoplus": PrimeGoUnit,
};
export function LicensedController({ model, ...p }: ControllerProps & { model: string }) {
  const C = CONTROLLERS[model] ?? Flx4Unit;
  return <C {...p} />;
}

// Landing-page hero (licensed builds only): the classic club set — two CDJ-3000X and a DJM-900NXS2 — driven by
// the simulated deck state from HeroRig, look-only.
import { DECK_COLORS, FitRig, useDemoRig } from "../HeroRig";
import { useApp } from "../../ctx";
import type { EqProfile, TrackSummary } from "../../api";
export function LicensedHeroRig({ tracks }: { tracks: TrackSummary[] | null }) {
  const { info } = useApp();
  const { decks, t, v } = useDemoRig(tracks);
  const profile: EqProfile = info?.eq_profiles.find((p) => p.id === 2) ?? info?.eq_profiles[0] ?? { id: 0, name: "", summary: "", bands: [] };
  const noop = () => {};
  return <FitRig>
    <div className="hw-rig two lic-hero">
      <CdjUnit n={0} d={decks[0]} tr={noop} color={DECK_COLORS[0]} decks={decks} />
      <Djm900Unit n={4} v={v} set={noop} t={t} profile={profile} />
      <CdjUnit n={1} d={decks[1]} tr={noop} color={DECK_COLORS[1]} decks={decks} />
    </div>
  </FitRig>;
}
