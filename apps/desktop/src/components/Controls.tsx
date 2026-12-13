import { useRef } from "react";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Rotary control: vertical drag (Shift = fine), arrows/PageUp/Down, double-click resets. */
export function Knob(p: { label: string; value: number; min: number; max: number; def: number; unit?: string; onChange: (v: number) => void; format?: (v: number) => string; floor?: number }) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const span = p.max - p.min;
  const shownMin = p.floor ?? p.min; // e.g. EQ kill shown at bottom of travel
  const norm = (clamp(p.value, shownMin, p.max) - shownMin) / (p.max - shownMin);
  const ang = -135 + norm * 270;
  const set = (v: number) => p.onChange(clamp(v, p.min, p.max));
  const fmt = p.format ?? ((v: number) => `${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}${p.unit ? " " + p.unit : ""}`);
  const rad = (a: number) => ((a - 90) * Math.PI) / 180;
  return (
    <div className="knob">
      <svg width="40" height="40" viewBox="0 0 40 40" role="slider" tabIndex={0} aria-label={p.label} aria-valuemin={p.min} aria-valuemax={p.max}
        aria-valuenow={Number(p.value.toFixed(2))} aria-valuetext={fmt(p.value)}
        onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = { y: e.clientY, v: p.value }; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dy = drag.current.y - e.clientY;
          const range = p.max - shownMin;
          set(drag.current.v + (dy / (e.shiftKey ? 600 : 150)) * range);
        }}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={() => set(p.def)}
        onKeyDown={(e) => {
          const step = span / (e.shiftKey ? 200 : 40);
          if (e.key === "ArrowUp" || e.key === "ArrowRight") { set(p.value + step); e.preventDefault(); }
          if (e.key === "ArrowDown" || e.key === "ArrowLeft") { set(p.value - step); e.preventDefault(); }
          if (e.key === "Home") set(p.min);
          if (e.key === "End") set(p.max);
          if (e.key === "Enter") set(p.def);
        }}>
        <circle cx="20" cy="20" r="15" fill="#252825" stroke="#343834" />
        <line x1={20 + Math.cos(rad(ang)) * 6} y1={20 + Math.sin(rad(ang)) * 6} x2={20 + Math.cos(rad(ang)) * 14} y2={20 + Math.sin(rad(ang)) * 14} stroke="#c9fa36" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span>{p.label}</span>
      <span className="val num">{fmt(p.value)}</span>
    </div>
  );
}

export function Fader(p: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="fader">
      <input type="range" min={0} max={1} step={0.005} value={p.value} aria-label={p.label} aria-valuetext={`${Math.round(p.value * 100)}%`}
        onChange={(e) => p.onChange(Number(e.target.value))} onDoubleClick={() => p.onChange(1)} />
      <span>{p.label}</span>
    </label>
  );
}

/** Peak meter driven by engine telemetry (linear peak → dBFS, -60..0). */
export function Meter(p: { peaks: number[]; label: string; height?: number }) {
  const h = (x: number) => { const db = 20 * Math.log10(Math.max(x, 1e-6)); return clamp((db + 60) / 60, 0, 1) * 100; };
  const maxDb = 20 * Math.log10(Math.max(...p.peaks, 1e-6));
  return (
    <div className="meter" style={p.height ? { height: p.height } : undefined} role="meter" aria-label={p.label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(maxDb, -60))} title={`${p.label}: ${maxDb > -60 ? maxDb.toFixed(1) : "-∞"} dBFS`}>
      {p.peaks.map((x, i) => <div key={i}><span style={{ height: `${h(x)}%` }} /></div>)}
    </div>
  );
}
