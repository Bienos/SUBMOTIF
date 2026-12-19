// Pioneer DJ / AlphaTheta units in EVERY build, by owner decision of 19 Dec 2026 (ADR-069 addenda 2–4): the
// landing-page hero (CDJ-3000X + DJM-900NXS2) and every Pioneer DJ player, mixer and all-in-one unit in the Booth
// (CDJ-3000X default). These are the only replicas allowed outside licensed builds; in the default build everything
// under components/licensed/ is bundled into one chunk (pioneer-*, vite.config.ts) so tools/sbom.py can allow exactly
// the Pioneer DJ marks there and still block every other manufacturer's replica.
// Release blocker until Pioneer DJ / AlphaTheta give written permission (COMMERCIAL/LICENSED_SKINS.md).
import "./skins.css";
import type { ComponentType } from "react";
import { CdjUnit } from "./units/CdjUnit";
import { Cdj3000Unit } from "./units/Cdj3000Unit";
import { Cdj2000Unit } from "./units/Cdj2000Unit";
import { Djm900Unit } from "./units/Djm900Unit";
import { DjmUnit } from "./units/DjmUnit";
import { DjmV10Unit } from "./units/DjmV10Unit";
import { Djm750Unit } from "./units/Djm750Unit";
import { Djm450Unit } from "./units/Djm450Unit";
import { DjmS11Unit } from "./units/DjmS11Unit";
import { DjmS7Unit } from "./units/DjmS7Unit";
import { DjmS5Unit } from "./units/DjmS5Unit";
import { Flx4Unit } from "./units/Flx4Unit";
import { Flx10Unit } from "./units/Flx10Unit";
import { Rx3Unit } from "./units/Rx3Unit";
import { XdjXzUnit } from "./units/XdjXzUnit";
import { OpusQuadUnit } from "./units/OpusQuadUnit";
import { DdjRev7Unit } from "./units/DdjRev7Unit";
import { DECK_COLORS, FitRig, useDemoRig } from "../HeroRig";
import { useApp } from "../../ctx";
import type { EqProfile, TrackSummary } from "../../api";
import type { ControllerProps, MixerProps, PlayerProps } from "./units/common";

// Same model ids and components as the licensed build, so the Booth's EQ / channel tables apply unchanged.
const PLAYERS: Record<string, [string, ComponentType<PlayerProps>]> = {
  "lic-cdj3000x": ["CDJ-3000X (Pioneer DJ)", CdjUnit], "lic-cdj3000": ["CDJ-3000 (Pioneer DJ)", Cdj3000Unit], "lic-cdj2000nxs2": ["CDJ-2000NXS2 (Pioneer DJ)", Cdj2000Unit],
};
const MIXERS: Record<string, [string, ComponentType<MixerProps>]> = {
  "lic-djm900nxs2": ["DJM-900NXS2 (Pioneer DJ)", Djm900Unit], "lic-djma9": ["DJM-A9 (Pioneer DJ)", DjmUnit], "lic-djmv10": ["DJM-V10 (Pioneer DJ)", DjmV10Unit],
  "lic-djm750mk2": ["DJM-750MK2 (Pioneer DJ)", Djm750Unit], "lic-djm450": ["DJM-450, 2 ch (Pioneer DJ)", Djm450Unit], "lic-djms11": ["DJM-S11, 2 ch (Pioneer DJ)", DjmS11Unit],
  "lic-djms7": ["DJM-S7, 2 ch (Pioneer DJ)", DjmS7Unit], "lic-djms5": ["DJM-S5, 2 ch (Pioneer DJ)", DjmS5Unit],
};
const CONTROLLERS: Record<string, [string, ComponentType<ControllerProps>]> = {
  "lic-ddjflx4": ["DDJ-FLX4 controller (Pioneer DJ)", Flx4Unit], "lic-ddjflx10": ["DDJ-FLX10 controller (Pioneer DJ)", Flx10Unit],
  "lic-ddjrev7": ["DDJ-REV7 controller (Pioneer DJ)", DdjRev7Unit], "lic-xdjrx3": ["XDJ-RX3 all-in-one (Pioneer DJ)", Rx3Unit],
  "lic-xdjxz": ["XDJ-XZ all-in-one (Pioneer DJ)", XdjXzUnit], "lic-opusquad": ["OPUS-QUAD all-in-one (Pioneer DJ)", OpusQuadUnit],
};
/** Display names by model id, for the Booth's selectors. */
export const PIONEER_NAMES: Record<string, string> = Object.fromEntries([PLAYERS, MIXERS, CONTROLLERS].flatMap((r) => Object.entries(r).map(([id, [name]]) => [id, name])));
export function PioneerPlayer({ model, ...p }: PlayerProps & { model: string }) { const C = (PLAYERS[model] ?? PLAYERS["lic-cdj3000x"])[1]; return <C {...p} />; }
export function PioneerMixer({ model, ...p }: MixerProps & { model: string }) { const C = (MIXERS[model] ?? MIXERS["lic-djm900nxs2"])[1]; return <C {...p} />; }
export function PioneerController({ model, ...p }: ControllerProps & { model: string }) { const C = (CONTROLLERS[model] ?? CONTROLLERS["lic-ddjflx4"])[1]; return <C {...p} />; }

export default function PioneerHeroRig({ tracks }: { tracks: TrackSummary[] | null }) {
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

/** Shown under the hero: who makes the equipment, and that SUBMOTIF is not affiliated (CLAUDE.md). */
export function PioneerCredit({ inline }: { inline?: boolean }) {
  return <p className={inline ? "pioneer-credit" : "hero-credit"}>{inline ? "Pioneer DJ units are products of Pioneer DJ / AlphaTheta, shown for illustration." : "CDJ-3000X and DJM-900NXS2 are products of Pioneer DJ / AlphaTheta, shown for illustration."} SUBMOTIF is not affiliated with or endorsed by them.</p>;
}
