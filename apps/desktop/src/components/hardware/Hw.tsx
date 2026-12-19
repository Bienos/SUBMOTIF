// Hardware-style control primitives for the Booth faces. Every primitive is a real, accessible control
// (role/aria/keyboard) bound to a host value; the look follows physical DJ equipment, the behaviour
// follows the engine. Generic SUBMOTIF design: no manufacturer names, logos or trade dress.
import { ReactNode, useEffect, useRef, useState } from "react";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
const pt = (cx: number, cy: number, r: number, a: number) => [cx + Math.cos(rad(a)) * r, cy + Math.sin(rad(a)) * r];

/** Rotary encoder/pot: vertical drag (Shift = fine), arrows, PageUp/Down, Home/End, double-click/Enter resets. */
export function HwKnob(p: {
  label: string; value: number; min: number; max: number; def: number; onChange: (v: number) => void;
  format?: (v: number) => string; unit?: string; floor?: number; size?: number; cap?: "black" | "silver" | "accent"; bipolar?: boolean; hideLabel?: boolean;
}) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const size = p.size ?? 38;
  const shownMin = p.floor ?? p.min;
  const norm = (clamp(p.value, shownMin, p.max) - shownMin) / (p.max - shownMin);
  const ang = -135 + norm * 270;
  const defNorm = (clamp(p.def, shownMin, p.max) - shownMin) / (p.max - shownMin);
  const fmt = p.format ?? ((v: number) => `${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}${p.unit ? " " + p.unit : ""}`);
  const set = (v: number) => p.onChange(clamp(v, p.min, p.max));
  const c = size / 2, rOut = size / 2 - 1.5, rCap = size * 0.34;
  const a0 = p.bipolar ? -135 + defNorm * 270 : -135;
  const [s0, s1] = ang >= a0 ? [a0, ang] : [ang, a0];
  const arc = (r: number, from: number, to: number) => {
    const [x0, y0] = pt(c, c, r, from), [x1, y1] = pt(c, c, r, to);
    return `M ${x0} ${y0} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const [px0, py0] = pt(c, c, rCap * 0.25, ang), [px1, py1] = pt(c, c, rCap * 0.95, ang);
  const capFill = p.cap === "silver" ? "url(#hw-cap-silver)" : p.cap === "accent" ? "url(#hw-cap-accent)" : "url(#hw-cap-black)";
  return (
    <div className="hw-knob" style={{ width: Math.max(size + 6, 44) }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="slider" tabIndex={0} aria-label={p.label}
        aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={Number(p.value.toFixed(2))} aria-valuetext={fmt(p.value)}
        onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic or ended pointer */ } drag.current = { y: e.clientY, v: p.value }; }}
        onPointerMove={(e) => { if (!drag.current) return; const range = p.max - shownMin; set(drag.current.v + ((drag.current.y - e.clientY) / (e.shiftKey ? 600 : 150)) * range); }}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={() => set(p.def)}
        onKeyDown={(e) => {
          const step = (p.max - p.min) / (e.shiftKey ? 200 : 40);
          if (e.key === "ArrowUp" || e.key === "ArrowRight") { set(p.value + step); e.preventDefault(); }
          if (e.key === "ArrowDown" || e.key === "ArrowLeft") { set(p.value - step); e.preventDefault(); }
          if (e.key === "PageUp") { set(p.value + step * 5); e.preventDefault(); }
          if (e.key === "PageDown") { set(p.value - step * 5); e.preventDefault(); }
          if (e.key === "Home") set(p.min);
          if (e.key === "End") set(p.max);
          if (e.key === "Enter") set(p.def);
        }}>
        {/* scale ticks */}
        {Array.from({ length: 11 }, (_, i) => -135 + i * 27).map((a) => {
          const [x0, y0] = pt(c, c, rOut, a), [x1, y1] = pt(c, c, rOut - 2.5, a);
          return <line key={a} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#5e5e5e" strokeWidth={1} />;
        })}
        <path d={arc(rOut - 1, -135, 135)} stroke="#1b1b1b" strokeWidth={2.5} fill="none" />
        {s1 - s0 > 0.5 && <path d={arc(rOut - 1, s0, s1)} stroke="var(--hw-led, #c9fa36)" strokeWidth={2.5} fill="none" />}
        {/* skirt + knurled cap */}
        <circle cx={c} cy={c} r={rCap + 3} fill="#0b0b0b" />
        <circle cx={c} cy={c} r={rCap + 2} fill="url(#hw-skirt)" />
        <circle cx={c} cy={c} r={rCap} fill={capFill} stroke="#000" strokeWidth={0.6} />
        {Array.from({ length: 24 }, (_, i) => i * 15).map((a) => {
          const [x0, y0] = pt(c, c, rCap - 0.2, a), [x1, y1] = pt(c, c, rCap - 1.6, a);
          return <line key={a} x1={x0} y1={y0} x2={x1} y2={y1} stroke="rgba(255,255,255,0.08)" strokeWidth={0.8} />;
        })}
        <line x1={px0} y1={py0} x2={px1} y2={py1} stroke="#f1f1f1" strokeWidth={2} strokeLinecap="round" />
      </svg>
      {!p.hideLabel && <span className="hw-label">{p.label}</span>}
      <span className="hw-val num">{fmt(p.value)}</span>
    </div>
  );
}

/** Shared SVG gradients for knob caps (rendered once per face). */
export function HwDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <defs>
        <radialGradient id="hw-cap-black" cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#4b4b4b" /><stop offset="0.55" stopColor="#262626" /><stop offset="1" stopColor="#121212" /></radialGradient>
        <radialGradient id="hw-cap-silver" cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#f3f3f3" /><stop offset="0.6" stopColor="#a9a9a9" /><stop offset="1" stopColor="#5d5d5d" /></radialGradient>
        <radialGradient id="hw-cap-accent" cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#e8ffa0" /><stop offset="0.6" stopColor="#9ec22a" /><stop offset="1" stopColor="#4d5f12" /></radialGradient>
        <linearGradient id="hw-skirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3b3b3b" /><stop offset="1" stopColor="#151515" /></linearGradient>
        <radialGradient id="hw-platter" cx="50%" cy="45%" r="60%"><stop offset="0" stopColor="#2c2c2c" /><stop offset="0.8" stopColor="#161616" /><stop offset="1" stopColor="#0c0c0c" /></radialGradient>
        <linearGradient id="hw-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8d8d8d" /><stop offset="0.5" stopColor="#3c3c3c" /><stop offset="1" stopColor="#9a9a9a" /></linearGradient>
      </defs>
    </svg>
  );
}

/** Backlit rubber/hard button. `lit` = steady LED, `blink` = flashing LED (e.g. paused & ready). */
export function HwButton(p: {
  children: ReactNode; onClick?: (e: React.MouseEvent) => void; onDown?: () => void; onUp?: () => void; lit?: boolean; blink?: boolean; color?: string;
  disabled?: boolean; ariaLabel?: string; pressed?: boolean; title?: string; shape?: "rect" | "round" | "pad" | "small"; className?: string;
}) {
  const style = p.color ? ({ ["--led" as any]: p.color } as React.CSSProperties) : undefined;
  return (
    <button type="button" className={`hw-btn ${p.shape ?? "rect"}${p.lit ? " lit" : ""}${p.blink ? " blink" : ""}${p.className ? " " + p.className : ""}`}
      style={style} disabled={p.disabled} aria-label={p.ariaLabel} aria-pressed={p.pressed} title={p.title}
      onClick={p.onClick}
      onPointerDown={p.onDown ? (e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic or ended pointer */ } p.onDown!(); } : undefined}
      onPointerUp={p.onUp} onPointerCancel={p.onUp}
      onKeyDown={p.onDown ? (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); p.onDown!(); } } : undefined}
      onKeyUp={p.onUp ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); p.onUp!(); } } : undefined}>
      {p.children}
    </button>
  );
}

/** Long-throw fader (vertical or horizontal) with a real cap; drag anywhere on the slot, keyboard steps. */
export function HwFader(p: {
  label: string; value: number; min: number; max: number; def: number; onChange: (v: number) => void; length?: number;
  orientation?: "vertical" | "horizontal"; invert?: boolean; format?: (v: number) => string; ticks?: number; centerDetent?: boolean; disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const vert = (p.orientation ?? "vertical") === "vertical";
  const len = p.length ?? 150;
  const span = p.max - p.min;
  let n = (clamp(p.value, p.min, p.max) - p.min) / span;
  if (p.invert) n = 1 - n;
  const fmt = p.format ?? ((v: number) => v.toFixed(2));
  const fromEvent = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    let t = vert ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    t = clamp(t, 0, 1);
    if (p.invert) t = 1 - t;
    let v = p.min + t * span;
    if (p.centerDetent && Math.abs(v - p.def) < span * 0.012) v = p.def;
    return v;
  };
  const set = (v: number) => p.onChange(clamp(v, p.min, p.max));
  return (
    <div className={`hw-fader ${vert ? "v" : "h"}${p.disabled ? " disabled" : ""}`} style={vert ? { height: len } : { width: len }}>
      <div ref={ref} className="slot" role="slider" tabIndex={p.disabled ? -1 : 0} aria-label={p.label} aria-orientation={vert ? "vertical" : "horizontal"}
        aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={Number(p.value.toFixed(3))} aria-valuetext={fmt(p.value)} aria-disabled={p.disabled}
        onPointerDown={(e) => { if (p.disabled) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic or ended pointer */ } set(fromEvent(e)); }}
        onPointerMove={(e) => { if (!p.disabled && e.buttons & 1) set(fromEvent(e)); }}
        onDoubleClick={() => !p.disabled && set(p.def)}
        onKeyDown={(e) => {
          if (p.disabled) return;
          const st = span / (e.shiftKey ? 400 : 50) * (p.invert ? -1 : 1);
          if (e.key === "ArrowUp" || e.key === "ArrowRight") { set(p.value + st); e.preventDefault(); }
          if (e.key === "ArrowDown" || e.key === "ArrowLeft") { set(p.value - st); e.preventDefault(); }
          if (e.key === "Home") set(p.invert ? p.max : p.min);
          if (e.key === "End") set(p.invert ? p.min : p.max);
          if (e.key === "Enter") set(p.def);
        }}>
        {Array.from({ length: (p.ticks ?? 10) + 1 }, (_, i) => <span key={i} className="tick" style={vert ? { bottom: `calc((100% - 22px) * ${i / (p.ticks ?? 10)} + 11px)` } : { left: `calc((100% - 18px) * ${i / (p.ticks ?? 10)} + 9px)` }} />)}
        <span className="groove" />
        <span className="cap" style={vert ? { bottom: `calc((100% - 22px) * ${n})` } : { left: `calc((100% - 18px) * ${n})` }} />
      </div>
    </div>
  );
}

const SEG_DB = [-42, -36, -30, -24, -20, -16, -12, -9, -6, -4, -3, -2, -1, 0, 0.5];
/** Segmented LED level meter (engine peak telemetry, dBFS) with 1.5 s peak hold. */
export function HwMeter(p: { peaks: number[]; label: string; segments?: number }) {
  const segs = SEG_DB.slice(SEG_DB.length - (p.segments ?? SEG_DB.length));
  const dbs = p.peaks.map((x) => 20 * Math.log10(Math.max(x, 1e-6)));
  const [hold, setHold] = useState<{ db: number; at: number }[]>([]);
  useEffect(() => {
    setHold((h) => dbs.map((d, i) => (!h[i] || d >= h[i].db || Date.now() - h[i].at > 1500 ? { db: d, at: Date.now() } : h[i])));
  }, [dbs.map((d) => d.toFixed(1)).join(",")]);
  const max = Math.max(...dbs, -120);
  return (
    <div className="hw-meter" role="meter" aria-label={p.label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(max, -60))}
      title={`${p.label}: ${max > -60 ? max.toFixed(1) : "-∞"} dBFS`}>
      {dbs.map((d, i) => (
        <div key={i} className="col">
          {[...segs].reverse().map((s) => {
            const on = d >= s, held = hold[i] && hold[i].db >= s && hold[i].db < s + 3 && !on;
            const cls = s >= 0 ? "r" : s >= -6 ? "a" : "g";
            return <span key={s} className={`seg ${cls}${on ? " on" : ""}${held ? " hold" : ""}`} />;
          })}
        </div>
      ))}
    </div>
  );
}

/** Three-position toggle switch (e.g. crossfader assign A | THRU | B, curve). */
export function HwSwitch(p: { label: string; options: { value: number; label: string }[]; value: number; onChange: (v: number) => void }) {
  return (
    <div className="hw-switch" role="radiogroup" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={p.value === o.value} aria-label={`${p.label}: ${o.label}`}
          className={p.value === o.value ? "on" : ""} onClick={() => p.onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Screw({ pos }: { pos: "tl" | "tr" | "bl" | "br" }) { return <span className={`hw-screw ${pos}`} aria-hidden />; }
