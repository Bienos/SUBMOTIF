// LICENSED SKIN placeholder — replaced by the measured redraw (compiled only with SUBMOTIF_LICENSED_SKINS=1).
import { Label, Unit } from "../../rig/Svg";
import type { PlayerProps } from "./common";
export function Sl1200Unit({ n }: PlayerProps) {
  return <Unit w={310} h={450} bg={`<rect width="310" height="450" rx="6" fill="#1b1c1e"/>`} label={`Deck ${n + 1}`} className="lic-unit"><Label x={155} y={225} size={12}>SL-1200MK7</Label></Unit>;
}
