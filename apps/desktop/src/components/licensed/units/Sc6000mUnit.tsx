// LICENSED SKIN placeholder — replaced by the measured redraw (compiled only with SUBMOTIF_LICENSED_SKINS=1).
import { Label, Unit } from "../../rig/Svg";
import type { PlayerProps } from "./common";
export function Sc6000mUnit({ n }: PlayerProps) {
  return <Unit w={320} h={462} bg={`<rect width="320" height="462" rx="6" fill="#1b1c1e"/>`} label={`Deck ${n + 1}`} className="lic-unit"><Label x={160} y={231} size={12}>SC6000M PRIME</Label></Unit>;
}
