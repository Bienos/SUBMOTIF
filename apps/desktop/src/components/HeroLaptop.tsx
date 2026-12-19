// The DJ laptop on its stand behind the mixer, running SUBMOTIF live: two scrolling deck waveforms, tempo,
// recording clock, the planned set with its energy curve and playhead, and the next transition counting down.
import { useEffect, useState } from "react";

/** Deterministic waveform heights (0..1) with kick-like peaks every 4 bins. */
function wave(seed: number, n: number) {
  let x = seed;
  const r = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  return Array.from({ length: n }, (_, i) => {
    const kick = i % 4 === 0 ? 0.35 : 0;
    const phrase = 0.55 + 0.45 * Math.sin((i / n) * Math.PI * 4 + seed);
    return Math.min(1, 0.18 + kick + 0.45 * r() * phrase);
  });
}
const WA = wave(7, 96), WB = wave(23, 96);
const NEXT = [{ t: "Signal Fire", k: "8A → 9A", how: "Bass swap" }, { t: "Glass Rooms", k: "9A → 9A", how: "Filter handover" }, { t: "Cold Engine", k: "9A → 10A", how: "Breakdown handover" }];

function WaveStrip({ y, data, color, dim, dir }: { y: number; data: number[]; color: string; dim: string; dir: number }) {
  const bw = 3.6, h = 26;
  const bars = (off: number) => data.map((v, i) => {
    const hh = v * h;
    return <g key={`${off}-${i}`}><rect x={off + i * bw} y={y + h - hh} width={bw - 1} height={hh} fill={color} opacity={0.9} />
      <rect x={off + i * bw} y={y + h} width={bw - 1} height={hh * 0.85} fill={dim} opacity={0.75} /></g>;
  });
  return <g clipPath="url(#hl-clip)">
    <g className={`hl-scroll${dir ? " b" : ""}`}>{bars(0)}{bars(data.length * bw)}</g>
  </g>;
}

export function HeroLaptop() {
  const [s, setS] = useState(0);
  useEffect(() => { const id = setInterval(() => setS((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const elapsed = 42 * 60 + 17 + s;
  const clock = `${Math.floor(elapsed / 3600)}:${String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
  const nx = NEXT[Math.floor(s / 12) % NEXT.length];
  const bars = 16 - (Math.floor(s / 0.75) % 16);   // ~0.75 s per bar countdown, loops with the card
  const blocks = [{ x: 18, w: 92, y: 172, c: "#9ebeff" }, { x: 92, w: 96, y: 186, c: "#ffcb78" }, { x: 170, w: 92, y: 172, c: "#b9f0c8" }, { x: 244, w: 90, y: 186, c: "#f5a8d0" }, { x: 316, w: 70, y: 172, c: "#c9fa36" }];
  return (
    <div className="hl" aria-hidden>
      <svg className="hl-svg" viewBox="0 0 420 300">
        <defs>
          <linearGradient id="hl-alu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d9dde1" /><stop offset=".5" stopColor="#a8adb2" /><stop offset="1" stopColor="#7d8287" /></linearGradient>
          <linearGradient id="hl-bezel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1a1c1e" /><stop offset="1" stopColor="#050506" /></linearGradient>
          <linearGradient id="hl-screen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f1310" /><stop offset="1" stopColor="#070908" /></linearGradient>
          <linearGradient id="hl-energy" x1="0" x2="1"><stop offset="0" stopColor="#9ebeff" /><stop offset=".55" stopColor="#c9fa36" /><stop offset="1" stopColor="#f5a8d0" /></linearGradient>
          <linearGradient id="hl-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c9fa36" stopOpacity=".12" /><stop offset="1" stopColor="#c9fa36" stopOpacity="0" /></linearGradient>
          <linearGradient id="hl-gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".09" /><stop offset=".4" stopColor="#fff" stopOpacity="0" /></linearGradient>
          <clipPath id="hl-clip"><rect x={18} y={60} width={384} height={92} /></clipPath>
          <clipPath id="hl-scr"><rect x={14} y={14} width={392} height={232} rx={4} /></clipPath>
        </defs>
        {/* stand: two aluminium arms behind the laptop */}
        <path d="M150 238 L132 296 M270 238 L288 296" stroke="url(#hl-alu)" strokeWidth={9} strokeLinecap="round" />
        <rect x={118} y={290} width={184} height={8} rx={4} fill="url(#hl-alu)" />
        {/* lid */}
        <rect x={2} y={2} width={416} height={256} rx={14} fill="url(#hl-bezel)" stroke="#55595d" strokeWidth={1.5} />
        <rect x={4} y={4} width={412} height={252} rx={12} fill="none" stroke="#ffffff10" />
        <rect x={192} y={6} width={36} height={6} rx={3} fill="#050506" /><circle cx={210} cy={9} r={1.6} fill="#1d3a26" />
        <g clipPath="url(#hl-scr)">
          <rect x={14} y={14} width={392} height={232} fill="url(#hl-screen)" />
          {/* title bar */}
          <rect x={14} y={14} width={392} height={22} fill="#141814" />
          <circle cx={27} cy={25} r={5} fill="#c9fa36" /><circle cx={27} cy={25} r={2.2} fill="#101110" />
          <text x={38} y={28.5} className="hl-t b">SUBMOTIF</text><text x={88} y={28.5} className="hl-t dim">LIVE SET · Peak time</text>
          <circle cx={286} cy={25} r={3.2} fill="#ff4d3d" className="hl-rec" /><text x={293} y={28.5} className="hl-t rec">REC {clock}</text>
          <text x={396} y={28.5} textAnchor="end" className="hl-t b">125.0 BPM</text>
          {/* deck rows */}
          <text x={18} y={49} className="hl-t"><tspan className="hl-badge a">A</tspan> Night Bus</text><text x={210} y={49} textAnchor="end" className="hl-t dim">8A · −1:12</text>
          <text x={402} y={49} textAnchor="end" className="hl-t"><tspan className="hl-badge b">B</tspan> Signal Fire · 9A</text>
          <rect x={18} y={60} width={384} height={92} fill="#0b0e0c" />
          <WaveStrip y={62} data={WA} color="#9ebeff" dim="#4b5e86" dir={0} />
          <WaveStrip y={110} data={WB} color="#ffcb78" dim="#86683a" dir={1} />
          <line x1={210} y1={58} x2={210} y2={154} stroke="#fff" strokeWidth={1.5} />
          <path d="M206 58 h8 l-4 5z" fill="#fff" />
          {/* beat-phase strip */}
          {Array.from({ length: 4 }, (_, i) => <rect key={i} x={160 + i * 26} y={155} width={22} height={4} rx={1} className={`hl-beat i${i}`} />)}
          {/* set timeline */}
          <text x={18} y={168} className="hl-t dim">SET · 9 tracks · 62 min</text>
          {blocks.map((b, i) => <g key={i}><rect x={b.x} y={b.y} width={b.w} height={11} rx={3} fill={b.c} opacity={i < 2 ? 0.95 : 0.55} />
            {i > 0 && <rect x={b.x} y={171} width={blocks[i - 1].x + blocks[i - 1].w - b.x} height={28} rx={2} fill="#ffffff0c" stroke="#ffffff2a" strokeDasharray="2 2" />}</g>)}
          <path d="M18 236 C60 234 80 226 120 222 S170 214 200 212 S250 202 290 198 S360 188 402 182 L402 240 L18 240 Z" fill="url(#hl-area)" />
          <path className="hl-energy" d="M18 236 C60 234 80 226 120 222 S170 214 200 212 S250 202 290 198 S360 188 402 182" fill="none" stroke="url(#hl-energy)" strokeWidth={2.4} strokeLinecap="round" />
          <line className="hl-phead" x1={108} y1={170} x2={108} y2={242} />
          {/* next-up card */}
          <g className="hl-card" key={nx.t}>
            <rect x={268} y={204} width={130} height={36} rx={7} fill="#1b1f1b" stroke="#c9fa3655" />
            <text x={276} y={216} className="hl-t dim">NEXT · {nx.how}</text>
            <text x={276} y={229} className="hl-t b">{nx.t}</text>
            <text x={276} y={237} className="hl-t key">{nx.k}</text>
            <text x={392} y={233} textAnchor="end" className="hl-count">{bars}</text>
            <text x={392} y={216} textAnchor="end" className="hl-t dim">bars</text>
          </g>
          <rect x={14} y={14} width={392} height={232} fill="url(#hl-gloss)" />
        </g>
        {/* hinge and base edge */}
        <rect x={0} y={256} width={420} height={10} rx={4} fill="url(#hl-alu)" />
        <rect x={170} y={256} width={80} height={4} rx={2} fill="#6d7277" />
        <text x={210} y={252.5} textAnchor="middle" className="hl-t dim" style={{ fontSize: 5 }}>SUBMOTIF</text>
      </svg>
      <div className="hl-spill" />
    </div>
  );
}
