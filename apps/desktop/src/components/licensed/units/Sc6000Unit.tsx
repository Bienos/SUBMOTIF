// LICENSED SKIN placeholder — replaced by the measured redraw (compiled only with SUBMOTIF_LICENSED_SKINS=1).
import { Label, Unit } from "../../rig/Svg";
import type { PlayerProps } from "./common";
export function Sc6000Unit({ n }: PlayerProps) {
  return <Unit w={342} h={456} bg={`<rect width="342" height="456" rx="6" fill="#1b1c1e"/>`} label={`Deck ${n + 1}`} className="lic-unit"><Label x={171} y={228} size={12}>SC6000 PRIME</Label></Unit>;
}
