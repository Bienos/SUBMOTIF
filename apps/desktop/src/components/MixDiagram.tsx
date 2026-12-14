import type { Recipe } from "../api";

type Pt = [number, number]; // [position 0..1 across the overlap, level 0..1]
interface Shape { a: Pt[]; b: Pt[]; c: Pt[]; cLabel: (a: string, b: string) => string; bassSplit: [number, number]; caps: (a: string, b: string) => [string, string][] }

// Shapes follow the automation each recipe writes (host/src/transitions.rs `apply`); "dips a little" is the
// overlap headroom, which depends on the two tracks (up to 3 dB), drawn here at a typical 0.8.
const HR = 0.8;
const SHAPES: Record<Recipe, Shape> = {
  blend: {
    a: [[0, 1], [0.25, 1], [0.5, HR], [0.75, HR], [1, 0]], b: [[0, 0], [0.5, HR], [0.75, HR], [1, 1]],
    c: [[0, 0], [0.5, 0], [1, 1]], cLabel: (_a, b) => `${b} bass`, bassSplit: [0.5, 1],
    caps: (a, b) => [["First quarter", `${b} fades in without its bass.`], ["To halfway", `${a} dips a little so the two stay level.`], ["Second half", `The bass moves gradually from ${a} to ${b}.`], ["Last quarter", `${a} fades out; ${b} comes up to full.`]],
  },
  bass_swap: {
    a: [[0, 1], [0.25, 1], [0.5, HR], [0.75, HR], [1, 0]], b: [[0, 0], [0.5, HR], [0.75, HR], [1, 1]],
    c: [[0, 0], [0.5, 0], [0.52, 1], [1, 1]], cLabel: (_a, b) => `${b} bass`, bassSplit: [0.5, 0.52],
    caps: (a, b) => [["First quarter", `${b} fades in without its bass.`], ["To halfway", `Both play; ${a} keeps the bass.`], ["Halfway", `Bass swap within one beat: ${a}'s out, ${b}'s in.`], ["Last quarter", `${a} fades out; ${b} comes up to full.`]],
  },
  percussion_first: {
    a: [[0, 1], [0.75, 1], [1, 0]], b: [[0, 0], [0.25, 1], [1, 1]],
    c: [[0, 0.55], [0.75, 0.55], [1, 1]], cLabel: (_a, b) => `${b} mids`, bassSplit: [0.75, 0.77],
    caps: (a, b) => [["First quarter", `${b}'s drums and highs fade in; its bass is held back.`], ["To three quarters", `Both play; ${a} still carries the bass.`], ["Three quarters", `Bass swap within one beat: ${a}'s out, ${b}'s in.`], ["Last quarter", `${a} fades out; ${b}'s mids open up.`]],
  },
  filter_out: {
    a: [[0, 1], [0.25, 1], [0.5, HR], [0.75, HR], [1, 0]], b: [[0, 0], [0.5, HR], [0.75, HR], [1, 1]],
    c: [[0, 0], [0.5, 0], [1, 1]], cLabel: (a) => `Filter on ${a}`, bassSplit: [0.5, 0.75],
    caps: (a, b) => [["First quarter", `${b} fades in without its bass.`], ["To halfway", "Both dip a little so together they stay level."], ["Second half", `A high-pass filter thins ${a} out; ${b}'s bass comes in.`], ["Last quarter", `${a} fades away; ${b} carries on alone.`]],
  },
  breakdown: {
    a: [[0, 1], [1, 0]], b: [[0, 1], [1, 1]],
    c: [[0, 1], [0.5, 0], [1, 0]], cLabel: (a) => `${a} bass`, bassSplit: [0.5, 0.52],
    caps: (a, b) => [["From the start", `${b} comes in at full level, without its bass.`], ["To halfway", `${a}'s bass is drawn out.`], ["Halfway", `${b}'s bass comes in within one beat.`], ["To the end", `${a} fades out underneath.`]],
  },
};

const X0 = 120, W = 512;
const path = (row: number, pts: Pt[]) => "M" + pts.map(([x, v]) => `${X0 + x * W},${(10 + row * 50 + (1 - v) * 34).toFixed(1)}`).join(" L");

/** What a transition does over its overlap, drawn and captioned, with a looping playhead. */
export function MixDiagram({ recipe, bars, from, to, colA, colB }: { recipe: Recipe; bars: number; from: string; to: string; colA: string; colB: string }) {
  const s = SHAPES[recipe];
  const caps = s.caps(from, to);
  const tick = (f: number) => Math.round(1 + f * bars);
  return (
    <figure className="mix">
      <svg viewBox="0 0 640 196" width="100%" role="img" aria-label={`What happens over the ${bars} bars: volume of ${from} and ${to}, ${s.cLabel(from, to)}, and which track carries the bass`}>
        <g className="mix-labels"><text x="0" y="22">{from} (out)</text><text x="0" y="72">{to} (in)</text><text x="0" y="122">{s.cLabel(from, to)}</text><text x="0" y="168">Bass from</text></g>
        <g className="mix-rows"><line x1={X0} x2={X0 + W} y1="44" y2="44" /><line x1={X0} x2={X0 + W} y1="94" y2="94" /><line x1={X0} x2={X0 + W} y1="144" y2="144" /></g>
        <g className="mix-q">{[0.25, 0.5, 0.75].map((q) => <line key={q} x1={X0 + q * W} x2={X0 + q * W} y1="6" y2="176" />)}</g>
        <path d={path(0, s.a)} stroke={colA} className="mix-line" />
        <path d={path(1, s.b)} stroke={colB} className="mix-line" />
        <path d={path(2, s.c)} className="mix-aux" />
        <rect x={X0} y="158" width={s.bassSplit[0] * W} height="14" rx="2" fill={colA} />
        <rect x={X0 + s.bassSplit[1] * W} y="158" width={(1 - s.bassSplit[1]) * W} height="14" rx="2" fill={colB} />
        {s.bassSplit[1] > s.bassSplit[0] + 0.03 && <rect x={X0 + s.bassSplit[0] * W} y="158" width={(s.bassSplit[1] - s.bassSplit[0]) * W} height="14" fill={`url(#mixgrad)`} />}
        <defs><linearGradient id="mixgrad"><stop offset="0" stopColor={colA} /><stop offset="1" stopColor={colB} /></linearGradient></defs>
        <g className="mix-ticks">{[0, 0.25, 0.5, 0.75].map((q) => <text key={q} x={X0 + q * W} y="192">{q === 0 ? "bar 1" : tick(q)}</text>)}<text x={X0 + W} y="192" textAnchor="end">{bars}</text></g>
        <line className="mix-head" x1={X0} x2={X0} y1="4" y2="178" />
      </svg>
      <figcaption className="mix-caps">{caps.map(([when, what], i) => <div key={i} className="mix-cap" style={{ animationDelay: `${-((8 - 2 * i) % 8)}s` }}><b>{when}</b>{what}</div>)}</figcaption>
    </figure>
  );
}
