// LICENSED SKIN placeholder — replaced by the measured redraw (compiled only with SUBMOTIF_LICENSED_SKINS=1).
import { Label, Unit } from "../../rig/Svg";
import type { PlayerProps } from "./common";
export function Rp8000Unit({ n }: PlayerProps) {
  return <Unit w={453} h={353} bg={`<rect width="453" height="353" rx="6" fill="#1b1c1e"/>`} label={`Deck ${n + 1}`} className="lic-unit"><Label x={226} y={176} size={12}>RP-8000 MK2</Label></Unit>;
}
