import { useEffect, useMemo, useRef } from "react";
import type { CueInfo, Waveform as WF } from "../api";

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Three-band overview waveform with beat grid, cues and playhead (frames are source frames). */
export function Waveform(p: {
  wf: WF | null; height?: number; beats?: number[]; beatInBar?: number[]; cues?: CueInfo[]; segments?: { start_frame: number; end_frame: number; label: string }[];
  position?: number; frames?: number; view?: [number, number]; onSeek?: (frame: number) => void; label: string; placeholder?: string;
  /** extra internal resolution (e.g. inside a true-scale panel screen where 1 CSS px = 1 mm) */ resolution?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useMemo(() => (p.wf ? { low: b64(p.wf.low), mid: b64(p.wf.mid), high: b64(p.wf.high), peak: b64(p.wf.peak) } : null), [p.wf]);
  const h = p.height ?? 96;
  useEffect(() => {
    const c = ref.current;
    if (!c || !data || !p.wf) return;
    const dpr = (window.devicePixelRatio || 1) * (p.resolution ?? 1);
    const w = c.clientWidth;
    const stp = 1 / (p.resolution ?? 1);
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const fpb = p.wf.frames_per_bin;
    const total = p.frames ?? p.wf.bins * fpb;
    const [v0, v1] = p.view ?? [0, total];
    const x = (f: number) => ((f - v0) / (v1 - v0)) * w;
    const mid = h / 2;
    if (p.segments) for (const s of p.segments) {
      g.fillStyle = s.label === "breakdown" || s.label === "intro" || s.label === "outro" ? "#ffffff08" : "#00000000";
      g.fillRect(x(s.start_frame), 0, x(s.end_frame) - x(s.start_frame), h);
    }
    for (let px = 0; px < w; px += stp) {
      const b0 = Math.floor((v0 + (px / w) * (v1 - v0)) / fpb), b1 = Math.max(b0 + 1, Math.floor((v0 + ((px + stp) / w) * (v1 - v0)) / fpb));
      let lo = 0, mi = 0, hi = 0;
      for (let b = b0; b < b1 && b < p.wf.bins; b++) { if (b < 0) continue; lo = Math.max(lo, data.low[b]); mi = Math.max(mi, data.mid[b]); hi = Math.max(hi, data.high[b]); }
      const s = (v: number) => (v / 255) * (mid - 2);
      g.fillStyle = "#4f6fb3"; g.fillRect(px, mid - s(lo), stp, 2 * s(lo));
      g.fillStyle = "#c99a4a"; g.fillRect(px, mid - s(mi), stp, 2 * s(mi));
      g.fillStyle = "#ededed"; g.fillRect(px, mid - s(hi) * 0.8, stp, 2 * s(hi) * 0.8);
    }
    if (p.beats && (v1 - v0) / (p.beats[1] - p.beats[0] || 1) < w / 3) {
      p.beats.forEach((b, i) => {
        if (b < v0 || b > v1) return;
        const down = p.beatInBar?.[i] === 0;
        g.fillStyle = down ? "#c9fa36aa" : "#ffffff30";
        g.fillRect(Math.round(x(b)), down ? 0 : h - 8, 1, down ? h : 8);
      });
    }
    if (p.cues) for (const cu of p.cues) {
      const cx = x(cu.frame);
      if (cx < 0 || cx > w) continue;
      g.fillStyle = cu.origin === "user" ? "#ff8a80" : cu.role === "entry" ? "#9ebeff" : cu.role === "exit" ? "#ffcb78" : "#8a8a8a";
      g.beginPath(); g.moveTo(cx - 4, 0); g.lineTo(cx + 4, 0); g.lineTo(cx, 6); g.fill();
    }
    if (p.position != null) { g.fillStyle = "#ffffff"; g.fillRect(Math.round(x(p.position)), 0, 2, h); }
  }, [data, p.wf, p.view, p.position, p.beats, p.cues, h, p.frames, p.segments]);
  if (!p.wf) return <div className="empty" style={{ height: h, padding: 8 }}>{p.placeholder ?? "No waveform yet (analysis pending)"}</div>;
  return (
    <canvas ref={ref} className="wave" style={{ height: h }} role="img" aria-label={p.label}
      onClick={(e) => {
        if (!p.onSeek || !p.wf) return;
        const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
        const total = p.frames ?? p.wf.bins * p.wf.frames_per_bin;
        const [v0, v1] = p.view ?? [0, total];
        p.onSeek(v0 + ((e.clientX - r.left) / r.width) * (v1 - v0));
      }} />
  );
}
