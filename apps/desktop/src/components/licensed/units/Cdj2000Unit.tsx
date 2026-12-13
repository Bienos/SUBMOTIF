// LICENSED SKIN placeholder — replaced by the measured redraw (compiled only with SUBMOTIF_LICENSED_SKINS=1).
import { Label, Unit } from "../../rig/Svg";
import type { PlayerProps } from "./common";
export function Cdj2000Unit({ n }: PlayerProps) {
  return <Unit w={320} h={453} bg={`<rect width="320" height="453" rx="6" fill="#1b1c1e"/>`} label={`Deck ${n + 1}`} className="lic-unit"><Label x={160} y={226} size={12}>CDJ-2000NXS2</Label></Unit>;
}
