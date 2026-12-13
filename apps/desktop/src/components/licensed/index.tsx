// LICENSED SKINS entry point — only reachable when __LICENSED_SKINS__ is true at build time.
import "./skins.css";
import { DjmUnit } from "./units/DjmUnit";
import { DjmV10Unit } from "./units/DjmV10Unit";
import { Model1Unit } from "./units/Model1Unit";
import { Xone92Unit } from "./units/Xone92Unit";
import { XoneUnit } from "./units/XoneUnit";
import type { ComponentType } from "react";
import type { MixerProps } from "./units/common";
export { CdjUnit as CdjPlayer } from "./units/CdjUnit";

const MIXERS: Record<string, ComponentType<MixerProps>> = {
  "lic-djma9": DjmUnit, "lic-djmv10": DjmV10Unit, "lic-model1": Model1Unit, "lic-xone96": XoneUnit, "lic-xone92": Xone92Unit,
};
export function LicensedMixer({ model, ...p }: MixerProps & { model: string }) {
  const M = MIXERS[model] ?? DjmUnit;
  return <M {...p} />;
}
