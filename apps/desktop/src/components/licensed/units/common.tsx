// LICENSED SKINS — shared helpers for true-scale mixer units.
import { DeckView, EqProfile, Telemetry } from "../../../api";
import type { Tr } from "../../hardware/PlayerFace";
import { SKnob, SPush } from "../../rig/Svg";

export type V = (id: string, target: number, def: number) => number;
export type S = (id: string, target: number, value: number) => void;
export type MixerProps = { n: number; v: V; set: S; t?: Telemetry | null; profile: EqProfile };
/** A deck unit: deck index, live deck state, transport sender and the deck colour. */
export type PlayerProps = { n: number; d?: DeckView; tr: Tr; color: string; decks?: (DeckView | undefined)[] };
/** All decks' live state (KEY SYNC, master display); optional so older units keep compiling. */
/** An all-in-one controller: the mixer props plus every deck's state, the transport sender and deck colours. */
export type ControllerProps = MixerProps & { decks: (DeckView | undefined)[]; tr: Tr; colors: string[] };
export const NA = (why: string) => `Not available in SUBMOTIF: ${why}`;
export const dbFmt = (x: number) => (x <= -59.5 ? "−∞" : `${x > 0 ? "+" : ""}${x.toFixed(1)} dB`);
export const hzFmt = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`);

/** Disabled knob with the reason as tooltip. */
export const DeadKnob = (p: { x: number; y: number; r?: number; label?: string; why: string; labelBelow?: number }) =>
  <SKnob x={p.x} y={p.y} r={p.r ?? 8} label={p.label} labelBelow={p.labelBelow ?? 4.6} value={0.5} min={0} max={1} def={0.5} disabled title={NA(p.why)} />;

/** EQ knobs of the active profile, top to bottom at `ys`, with labels as printed on the unit. */
export function EqColumn({ ch, x, ys, r = 8.5, v, set, profile, live, labels }: { ch: number; x: number; ys: number[]; r?: number; v: V; set: S; profile: EqProfile; live: boolean; labels?: string[] }) {
  return <>{profile.bands.slice(0, ys.length).map((b, i) => {
    const floor = b.kill ? -26 : b.min;
    return <SKnob key={b.control} x={x} y={ys[i]} r={r} label={labels?.[i] ?? b.label.toUpperCase()} labelBelow={4.6} aria={b.control === "eq_lo" ? "Low" : `Channel ${ch + 1} ${b.label}`}
      value={Math.max(v(b.control, ch, 0), b.min)} min={b.min} max={b.max} def={0} floor={b.kill ? floor : undefined}
      format={(x) => (b.kill && x <= floor ? "kill" : dbFmt(x))}
      {...(live ? { onChange: (x: number) => set(b.control, ch, b.kill && x <= floor ? -80 : x) } : { disabled: true, title: NA("channel not in use") })} />;
  })}</>;
}

/** Three-position assign (e.g. crossfader A / THRU / B or filter 1 / OFF / 2) as three small lit keys. */
export function Assign3({ x, y, w = 8, h = 7, labels, values, value, onPick, aria, size = 4.2 }: { x: number; y: number; w?: number; h?: number; labels: string[]; values: number[]; value: number; onPick?: (v: number) => void; aria: string; size?: number }) {
  return (
    <g role="radiogroup" aria-label={aria}>
      {labels.map((l, k) => <SPush key={k} x={x + k * (w + 1)} y={y} w={w} h={h} label={l} size={size} lit={value === values[k]} aria={`${aria}: ${l === "–" ? "THRU" : l}`}
        {...(onPick ? { onClick: () => onPick(values[k]) } : { disabled: true, title: NA("channel not in use") })} />)}
    </g>
  );
}

export const panel = (w: number, h: number, extra = "") => `<rect x="0" y="0" width="${w}" height="${h}" rx="5" fill="url(#metal)" stroke="#55595b" stroke-width=".8"/>
<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="3" fill="none" stroke="#24272a" stroke-width=".7"/>${extra}`;
export const strip = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#1c1f22" stroke="#363a3c" stroke-width=".7"/>`;
