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
import type { MixerProps, PlayerProps } from "./units/common";

const PLAYERS: Record<string, ComponentType<PlayerProps>> = {
  "lic-cdj3000x": CdjUnit, "lic-cdj2000nxs2": Cdj2000Unit, "lic-sc6000": Sc6000Unit, "lic-sl1200mk7": Sl1200Unit,
};
const MIXERS: Record<string, ComponentType<MixerProps>> = {
  "lic-djma9": DjmUnit, "lic-djmv10": DjmV10Unit, "lic-djm900nxs2": Djm900Unit, "lic-djms11": DjmS11Unit,
  "lic-model1": Model1Unit, "lic-rane72": RaneS72Unit,
  "lic-xone96": XoneUnit, "lic-xone92": Xone92Unit, "lic-xone43": Xone43Unit, "lic-xone23": Xone23Unit,
};
export function LicensedPlayer({ model, ...p }: PlayerProps & { model: string }) {
  const P = PLAYERS[model] ?? CdjUnit;
  return <P {...p} />;
}
export function LicensedMixer({ model, ...p }: MixerProps & { model: string }) {
  const M = MIXERS[model] ?? DjmUnit;
  return <M {...p} />;
}
