// The Pioneer DJ club set — CDJ-3000X and DJM-900NXS2 — in EVERY build, by owner decision of 19 Dec 2026 (ADR-069
// addenda 2–3): the landing-page hero and the Booth's default player and mixer. These are the only replicas allowed
// outside licensed builds; they live in their own chunk (pioneerSet-*) so tools/sbom.py can allow exactly these and
// still block every other replica.
// Release blocker until Pioneer DJ / AlphaTheta give written permission (COMMERCIAL/LICENSED_SKINS.md).
import "./skins.css";
import { CdjUnit } from "./units/CdjUnit";
import { Djm900Unit } from "./units/Djm900Unit";
import { DECK_COLORS, FitRig, useDemoRig } from "../HeroRig";
import { useApp } from "../../ctx";
import type { EqProfile, TrackSummary } from "../../api";
import type { MixerProps, PlayerProps } from "./units/common";

/** Booth units (same components as the licensed build's CDJ-3000X and DJM-900NXS2). */
export function PioneerPlayer(p: PlayerProps) { return <CdjUnit {...p} />; }
export function PioneerMixer(p: MixerProps) { return <Djm900Unit {...p} />; }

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
  return <p className={inline ? "pioneer-credit" : "hero-credit"}>CDJ-3000X and DJM-900NXS2 are products of Pioneer DJ / AlphaTheta, shown for illustration. SUBMOTIF is not affiliated with or endorsed by them.</p>;
}
