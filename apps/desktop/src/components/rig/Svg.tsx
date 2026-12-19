// True-scale SVG hardware primitives (millimetre user units). A unit is one <svg viewBox="0 0 W H"> drawn like the
// physical panel; every primitive is a real, accessible control (role/aria/keyboard) bound by its parent unit.
// Shading follows the SUBMOTIF/Studio01 reference rig (brushed panel, knurled knobs, capped faders, LED meters).
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DeckView, fmtTime, TransportCmd } from "../../api";

export const UNIT_DEFS = `<defs>
<linearGradient id="metal" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#303336"/><stop offset=".42" stop-color="#25282b"/><stop offset="1" stop-color="#1a1d20"/></linearGradient>
<linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2b2e31"/><stop offset="1" stop-color="#17191b"/></linearGradient>
<radialGradient id="knob" cx="36%" cy="22%" r="80%"><stop stop-color="#73777b"/><stop offset=".4" stop-color="#33363a"/><stop offset="1" stop-color="#090b0d"/></radialGradient>
<linearGradient id="cap" x2="0" y2="1"><stop stop-color="#555a5f"/><stop offset=".48" stop-color="#292c2e"/><stop offset="1" stop-color="#111315"/></linearGradient>
<radialGradient id="capsilver" cx="36%" cy="25%" r="80%"><stop stop-color="#f4f5f3"/><stop offset=".55" stop-color="#a8aca7"/><stop offset="1" stop-color="#5c5f5b"/></radialGradient>
<radialGradient id="jog" cx="30%" cy="25%" r="75%"><stop stop-color="#393e42"/><stop offset="1" stop-color="#0e1012"/></radialGradient>
<radialGradient id="platter" cx="40%" cy="28%" r="76%"><stop stop-color="#36393c"/><stop offset=".65" stop-color="#1b1e20"/><stop offset="1" stop-color="#101214"/></radialGradient>
<linearGradient id="jogring" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d9dcdf"/><stop offset=".5" stop-color="#7c8084"/><stop offset="1" stop-color="#e3e6e8"/></linearGradient>
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rad = (a: number) => ((a - 90) * Math.PI) / 180;

/** A physical unit: panel artwork (static SVG, mm) plus live children. Width follows its container. */
/** Overlay layer of a Unit: HTML screens laid out at their own pixel size are placed over the drawing here instead of
 *  inside an SVG foreignObject — WebKit positions transformed / positioned content inside foreignObject wrongly. */
const UnitLayer = createContext<{ el: HTMLDivElement | null; k: number; ox: number; oy: number } | null>(null);

export function Unit({ w, h, bg, children, label, className }: { w: number; h: number; bg?: string; children?: ReactNode; label: string; className?: string }) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const k = (w * 1.6) / (w + 2);   // CSS px per drawing unit (viewBox has 1 unit of margin each side)
  return (
    <section className={`svg-unit ${className ?? ""}`} aria-label={label} style={{ aspectRatio: `${w} / ${h}`, width: `${w * 1.6}px`, position: "relative" }}>
      <UnitLayer.Provider value={{ el: layer, k, ox: 1, oy: 1 }}>
        <svg viewBox={`-1 -1 ${w + 2} ${h + 2}`} width="100%" height="100%" style={{ display: "block", fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif" }}>
          <g dangerouslySetInnerHTML={{ __html: UNIT_DEFS + (bg ?? "") }} />
          {children}
        </svg>
        <div ref={setLayer} className="unit-layer" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
      </UnitLayer.Provider>
    </section>
  );
}

export function Label({ x, y, children, size = 5.8, fill = "#a1a5a8", anchor = "middle", weight = 500 }: { x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: "start" | "middle" | "end"; weight?: number }) {
  return <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} fontWeight={weight} style={{ pointerEvents: "none", userSelect: "none" }}>{children}</text>;
}

/** Rotary pot. `value` in [min,max]; drag vertically (Shift = fine), arrows/PageUp/PageDown/Home/End, double-click/Enter reset. */
export function SKnob(p: {
  x: number; y: number; r?: number; label?: string; aria?: string; value: number; min: number; max: number; def: number; onChange?: (v: number) => void;
  format?: (v: number) => string; floor?: number; cap?: "dark" | "silver"; ring?: string; disabled?: boolean; title?: string; labelBelow?: number;
  /** Finish overrides (any SVG paint, e.g. a unit's own gradient url): skirt, knurled body, cap, pointer, tick marks ("none" hides), label. */
  skirt?: string; face?: string; capFill?: string; pointer?: string; tick?: string; labelFill?: string; labelSize?: number; capScale?: number;
}) {
  const r = p.r ?? 11;
  const drag = useRef<{ y: number; v: number } | null>(null);
  const shownMin = p.floor ?? p.min;
  const norm = (clamp(p.value, shownMin, p.max) - shownMin) / (p.max - shownMin);
  const ang = -135 + norm * 270;
  const fmt = p.format ?? ((v: number) => v.toFixed(1));
  const set = (v: number) => p.onChange?.(clamp(v, p.min, p.max));
  const live = !!p.onChange && !p.disabled;
  const ticks = [-135, -90, -45, 0, 45, 90, 135];
  return (
    <g className={`s-knob${live ? "" : " dead"}`} role="slider" tabIndex={live ? 0 : -1} aria-label={p.aria ?? p.label} aria-disabled={!live}
      aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={Number(p.value.toFixed(2))} aria-valuetext={live ? fmt(p.value) : "not available"}
      onPointerDown={(e) => { if (!live) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, v: p.value }; }}
      onPointerMove={(e) => { if (!drag.current) return; set(drag.current.v + ((drag.current.y - e.clientY) / (e.shiftKey ? 600 : 160)) * (p.max - shownMin)); }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => live && set(p.def)}
      onKeyDown={(e) => {
        if (!live) return;
        const st = (p.max - p.min) / (e.shiftKey ? 200 : 40);
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { set(p.value + st); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { set(p.value - st); e.preventDefault(); }
        if (e.key === "PageUp") { set(p.value + st * 5); e.preventDefault(); }
        if (e.key === "PageDown") { set(p.value - st * 5); e.preventDefault(); }
        if (e.key === "Home") set(p.min);
        if (e.key === "End") set(p.max);
        if (e.key === "Enter") set(p.def);
      }}>
      <title>{p.title ?? `${p.label ?? p.aria ?? ""}: ${live ? fmt(p.value) : "not available"}`}</title>
      <circle cx={p.x} cy={p.y} r={r} fill={p.skirt ?? "#0d1011"} stroke={p.ring ?? "#363a3d"} strokeWidth={0.7} />
      {p.tick !== "none" && ticks.map((a) => {
        const c = Math.cos(rad(a)), s = Math.sin(rad(a));
        return <line key={a} x1={p.x + c * (r - 2)} y1={p.y + s * (r - 2)} x2={p.x + c * r} y2={p.y + s * r} stroke={p.tick ?? "#878d90"} strokeWidth={0.6} />;
      })}
      <circle cx={p.x} cy={p.y} r={r * 0.73} fill={p.face ?? "url(#knob)"} stroke="#08090a" strokeWidth={1} />
      <circle cx={p.x} cy={p.y} r={r * 0.55 * (p.capScale ?? 1)} fill={p.capFill ?? (p.cap === "silver" ? "url(#capsilver)" : "url(#cap)")} stroke="#5b5e61" strokeWidth={0.4} />
      <g transform={`rotate(${ang} ${p.x} ${p.y})`}>
        <path d={`M${p.x} ${p.y - r * 0.7}v${r * 0.5}`} stroke={p.pointer ?? (p.cap === "silver" ? "#1b1d1f" : "#d2d3d2")} strokeWidth={Math.max(1.1, r * 0.14)} strokeLinecap="round" />
      </g>
      {p.label && <Label x={p.x} y={p.y + r + (p.labelBelow ?? 6)} fill={p.labelFill} size={p.labelSize}>{p.label}</Label>}
    </g>
  );
}

/** Push button (rectangular or round); `lit` = LED on, `blink` = flashing. */
export function SPush(p: {
  x?: number; y?: number; w?: number; h?: number; rx?: number; cx?: number; cy?: number; r?: number; label: ReactNode; aria?: string;
  lit?: boolean; blink?: boolean; color?: string; ring?: string; onClick?: (e: React.MouseEvent) => void; onDown?: () => void; onUp?: () => void;
  disabled?: boolean; title?: string; size?: number; textColor?: string;
  /** Finish overrides: unlit face paint, ring width, text colour when lit. */
  fill?: string; ringWidth?: number; litText?: string;
}) {
  const live = !p.disabled && !!(p.onClick || p.onDown);
  const col = p.color ?? "#e9f2ff";
  const round = p.r != null;
  const tx = round ? p.cx! : p.x! + p.w! / 2, ty = round ? p.cy! + (p.size ?? 6) * 0.35 : p.y! + p.h! / 2 + (p.size ?? 6) * 0.35;
  const fill = p.lit ? col : p.fill ?? (round ? "#1d2525" : "#25292d");
  return (
    <g className={`s-push${live ? "" : " dead"}${p.blink ? " blink" : ""}`} role="button" tabIndex={live ? 0 : -1} aria-label={p.aria ?? (typeof p.label === "string" ? p.label : undefined)}
      aria-pressed={p.lit} aria-disabled={!live}
      onClick={live ? p.onClick : undefined}
      onPointerDown={live && p.onDown ? (e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } p.onDown!(); } : undefined}
      onPointerUp={live ? p.onUp : undefined} onPointerCancel={live ? p.onUp : undefined}
      onKeyDown={live ? (e) => {
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        if (p.onDown && !e.repeat) p.onDown(); else if (p.onClick) p.onClick(e as any);
      } : undefined}
      onKeyUp={live && p.onUp ? (e) => { if (e.key === " " || e.key === "Enter") p.onUp!(); } : undefined}
      style={{ ["--led" as any]: col }}>
      {p.title && <title>{p.title}</title>}
      {round
        ? <circle cx={p.cx} cy={p.cy} r={p.r} fill={fill} stroke={p.ring ?? col} strokeWidth={p.ringWidth ?? 1.5} filter={p.lit ? "url(#glow)" : undefined} className="s-face" />
        : <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.rx ?? 2} fill={fill} stroke={p.lit ? col : p.ring ?? "#54585b"} strokeWidth={p.ringWidth ?? 0.7} filter={p.lit ? "url(#glow)" : undefined} className="s-face" />}
      <text x={tx} y={ty} fontSize={p.size ?? 6} fill={p.lit ? p.litText ?? "#0b0c0d" : p.textColor ?? (round ? col : "#c2c8cb")} textAnchor="middle" fontWeight={700}
        style={{ pointerEvents: "none", userSelect: "none" }}>{p.label}</text>
    </g>
  );
}

/** Fader in a slot. `value` in [min,max] (vertical: max at top unless `invert`). */
export function SFader(p: {
  x: number; y: number; w: number; h: number; horizontal?: boolean; capw?: number; caph?: number; ticks?: number; aria: string;
  value: number; min: number; max: number; def: number; onChange?: (v: number) => void; invert?: boolean; format?: (v: number) => string; centerDetent?: boolean; tickSide?: "left" | "right" | "none";
  /** Finish overrides: cap paint, cap line colour, slot paint, tick colour. */
  capFill?: string; capLine?: string; slotFill?: string; tick?: string;
}) {
  const ref = useRef<SVGRectElement>(null);
  const live = !!p.onChange;
  const span = p.max - p.min;
  let n = (clamp(p.value, p.min, p.max) - p.min) / span;
  if (p.invert) n = 1 - n;
  const capw = p.capw ?? (p.horizontal ? 14 : 22), caph = p.caph ?? (p.horizontal ? 15 : 12);
  const fromEvent = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    let t = p.horizontal ? (e.clientX - r.left) / r.width : 1 - (e.clientY - r.top) / r.height;
    t = clamp(t, 0, 1);
    if (p.invert) t = 1 - t;
    let v = p.min + t * span;
    if (p.centerDetent && Math.abs(v - p.def) < span * 0.012) v = p.def;
    return v;
  };
  const set = (v: number) => p.onChange?.(clamp(v, p.min, p.max));
  const fmt = p.format ?? ((v: number) => v.toFixed(2));
  const nt = p.ticks ?? 10;
  const cx = p.horizontal ? p.x + n * p.w : p.x + p.w / 2;
  const cy = p.horizontal ? p.y + p.h / 2 : p.y + (1 - n) * p.h;
  return (
    <g className={`s-fader${live ? "" : " dead"}`} role="slider" tabIndex={live ? 0 : -1} aria-label={p.aria} aria-orientation={p.horizontal ? "horizontal" : "vertical"}
      aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={Number(p.value.toFixed(3))} aria-valuetext={live ? fmt(p.value) : "not available"} aria-disabled={!live}
      onPointerDown={(e) => { if (!live) return; try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } set(fromEvent(e)); }}
      onPointerMove={(e) => { if (live && e.buttons & 1) set(fromEvent(e)); }}
      onDoubleClick={() => live && set(p.def)}
      onKeyDown={(e) => {
        if (!live) return;
        const st = (span / (e.shiftKey ? 400 : 50)) * (p.invert ? -1 : 1);
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { set(p.value + st); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { set(p.value - st); e.preventDefault(); }
        if (e.key === "Enter") set(p.def);
      }}>
      <title>{`${p.aria}: ${live ? fmt(p.value) : "not available"}`}</title>
      {p.tickSide !== "none" && Array.from({ length: nt + 1 }, (_, i) => p.horizontal
        ? <path key={i} d={`M${p.x + (i / nt) * p.w} ${p.y - 6}v3`} stroke={p.tick ?? "#85888a"} strokeWidth={0.6} />
        : <path key={i} d={`M${p.tickSide === "right" ? p.x + p.w + 4 : p.x - 8} ${p.y + (i / nt) * p.h}h4`} stroke={p.tick ?? "#85888a"} strokeWidth={0.6} />)}
      <rect ref={ref} x={p.x} y={p.y} width={p.w} height={p.h} rx={Math.min(p.w, p.h) / 2.5} fill={p.slotFill ?? "#050607"} stroke="#45494c" strokeWidth={0.7} />
      <rect x={p.horizontal ? p.x - capw / 2 : p.x + p.w / 2 - capw} y={p.horizontal ? p.y - caph / 2 : p.y - caph / 2} width={p.horizontal ? p.w + capw : capw * 2}
        height={p.horizontal ? p.h + caph : p.h + caph} fill="transparent" />
      <g transform={`translate(${cx - capw / 2} ${cy - caph / 2})`}>
        <rect width={capw} height={caph} rx={1.5} fill={p.capFill ?? "url(#cap)"} stroke="#070809" strokeWidth={0.7} />
        {p.horizontal ? <path d={`M${capw / 2} 2v${caph - 4}`} stroke={p.capLine ?? "#d0d2d3"} strokeWidth={1} /> : <path d={`M2 ${caph / 2}h${capw - 4}`} stroke={p.capLine ?? "#d0d2d3"} strokeWidth={1} />}
      </g>
    </g>
  );
}

/** LED level meter (dBFS from a linear peak), bottom-up, with peak hold. */
export function SMeter({ x, y, w, h, n = 12, peak, label, dots, off, colors }: { x: number; y: number; w: number; h: number; n?: number; peak: number; label: string;
  /** round LEDs (centred in w), unlit colour, and [green, amber, red] colours */ dots?: boolean; off?: string; colors?: [string, string, string] }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-6));
  const [hold, setHold] = useState({ db: -120, at: 0 });
  useEffect(() => { if (db >= hold.db || Date.now() - hold.at > 1500) setHold({ db, at: Date.now() }); }, [Math.round(db * 2)]);
  const segH = h / n;
  const th = (i: number) => -48 + (i / (n - 1)) * 51;  // −48 … +3 dBFS
  return (
    <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
      {Array.from({ length: n }, (_, i) => {
        const t = th(i), on = db >= t, held = !on && hold.db >= t && hold.db < th(i + 1);
        const [g, a, r] = colors ?? ["#3ee07a", "#f0c02e", "#ff3b30"];
        const col = t >= 0 ? r : t >= -9 ? a : g;
        const fill = on || held ? col : off ?? "#262d2b";
        return dots
          ? <circle key={i} cx={x + w / 2} cy={y + h - (i + 0.5) * segH} r={Math.min(w, segH) / 2 - 0.3} fill={fill} opacity={held ? 0.55 : 1} />
          : <rect key={i} x={x} y={y + h - (i + 1) * segH + 0.4} width={w} height={segH - 0.8} rx={0.3} fill={fill} opacity={held ? 0.55 : 1} />;
      })}
    </g>
  );
}

/** HTML content inside a panel screen. Inside the SVG 1 CSS px = 1 mm, so content uses mm-sized fonts; canvases
 *  pass a `resolution` to stay sharp. */
export function SScreen({ x, y, w, h, native, children }: { x: number; y: number; w: number; h: number; native?: [number, number]; children: ReactNode }) {
  // A screen laid out at its own pixel size (`native`) is drawn in the Unit's HTML overlay layer, scaled with a CSS
  // transform there (see UnitLayer): WebKit misplaces positioned / transformed content inside a foreignObject.
  if (native) return <NativeScreen x={x} y={y} w={w} h={h} native={native}>{children}</NativeScreen>;
  return (
    <foreignObject x={x} y={y} width={w} height={h}>
      <div {...({ xmlns: "http://www.w3.org/1999/xhtml" } as any)} className="s-screen" style={{ width: w, height: h, overflow: "hidden" }}>
        {children}
      </div>
    </foreignObject>
  );
}

function NativeScreen({ x, y, w, h, native, children }: { x: number; y: number; w: number; h: number; native: [number, number]; children: ReactNode }) {
  const L = useContext(UnitLayer);
  const [nw, nh] = native;
  return <>
    <rect x={x} y={y} width={w} height={h} fill="#000" />
    {L?.el && createPortal(
      <div className="s-screen native" style={{ position: "absolute", left: (x + L.ox) * L.k, top: (y + L.oy) * L.k, width: nw, height: nh, overflow: "hidden",
        transform: `scale(${(w * L.k) / nw}, ${(h * L.k) / nh})`, transformOrigin: "0 0", pointerEvents: "auto" }}>{children}</div>, L.el)}
  </>;
}

const RPM = 200; // 33⅓ rpm in degrees per second
type Tr = (deck: number, c: TransportCmd) => void;

/** Jog wheel on a unit: touch the top (vinyl) to scratch, the rim to bend; paused = scrub. Drawn over the panel ring. */
export function SJog({ cx, cy, r, n, d, tr, vinyl, sensitivity = 1, color, innerR }: { cx: number; cy: number; r: number; n: number; d?: DeckView; tr: Tr; vinyl: boolean; sensitivity?: number; color: string; innerR?: number }) {
  const ref = useRef<SVGCircleElement>(null);
  const st = useRef<{ mode: "scratch" | "bend"; a: number; t: number; idle: number | null; sent: number } | null>(null);
  const [touch, setTouch] = useState<"scratch" | "bend" | null>(null);
  const has = !!d?.has_track;
  const ir = innerR ?? r * 0.42;
  const angleOf = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    const x = e.clientX - (b.left + b.width / 2), y = e.clientY - (b.top + b.height / 2);
    return { a: (Math.atan2(y, x) * 180) / Math.PI, rr: Math.hypot(x, y) / (b.width / 2) };
  };
  const send = (mode: "scratch" | "bend", degPerS: number) => {
    if (mode === "scratch") tr(n, { action: "scratch", touch: true, speed: clamp((degPerS / RPM) * sensitivity, -8, 8) });
    else tr(n, { action: "nudge", amount: clamp(degPerS / 4000, -0.1, 0.1) });
  };
  const up = () => {
    const s = st.current;
    if (!s) return;
    if (s.idle) window.clearTimeout(s.idle);
    if (s.mode === "scratch") tr(n, { action: "scratch", touch: false, speed: 0 }); else tr(n, { action: "nudge", amount: 0 });
    st.current = null; setTouch(null);
  };
  const rot = ((d?.position_s ?? 0) * RPM) % 360;
  const frac = Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1));
  return (
    <g className="s-jog">
      <g transform={`rotate(${rot} ${cx} ${cy})`} style={{ pointerEvents: "none" }}>
        {[0.62, 0.72, 0.82].map((k) => <circle key={k} cx={cx} cy={cy} r={r * k} fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth={0.8} />)}
        <rect x={cx - 1.4} y={cy - r * 0.93} width={2.8} height={r * 0.2} rx={1.2} fill={color} opacity={0.9} />
      </g>
      <circle ref={ref} cx={cx} cy={cy} r={r} fill="transparent" role="slider" tabIndex={0} aria-label={`Deck ${n + 1} jog wheel`}
        aria-valuenow={Number((d?.position_s ?? 0).toFixed(1))} aria-valuetext={fmtTime(d?.position_s)} style={{ cursor: has ? "grab" : "default", touchAction: "none" }}
        onPointerDown={(e) => {
          if (!has) return;
          try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ }
          const { a, rr } = angleOf(e);
          const mode: "scratch" | "bend" = !d?.playing || (vinyl && rr < 0.8) ? "scratch" : "bend";
          st.current = { mode, a, t: performance.now(), idle: null, sent: 0 };
          setTouch(mode);
          if (mode === "scratch") tr(n, { action: "scratch", touch: true, speed: 0 });
        }}
        onPointerMove={(e) => {
          const s = st.current;
          if (!s) return;
          const { a } = angleOf(e), now = performance.now();
          let da = a - s.a; if (da > 180) da -= 360; if (da < -180) da += 360;
          if (now - s.sent >= 15) { send(s.mode, (da / Math.max(1, now - s.t)) * 1000); s.sent = now; s.a = a; s.t = now; }
          if (s.idle) window.clearTimeout(s.idle);
          s.idle = window.setTimeout(() => { const c = st.current; if (c) send(c.mode, 0); }, 60);
        }}
        onPointerUp={up} onPointerCancel={up}
        onKeyDown={(e) => {
          if (!has || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
          const sgn = e.key === "ArrowRight" ? 1 : -1;
          if (d?.playing) tr(n, { action: "nudge", amount: 0.04 * sgn }); else tr(n, { action: "seek", frame: Math.max(0, (d?.position_frames ?? 0) + sgn * 441) });
          e.preventDefault();
        }}
        onKeyUp={(e) => { if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && d?.playing) tr(n, { action: "nudge", amount: 0 }); }} />
      <g style={{ pointerEvents: "none" }}>
        <circle cx={cx} cy={cy} r={ir} fill="#03070a" stroke={touch ? color : "#53595c"} strokeWidth={touch ? 2 : 1.3} />
        <circle cx={cx} cy={cy} r={ir * 0.88} fill="#101c24" stroke="#1c2c35" strokeWidth={0.7} />
        <circle cx={cx} cy={cy} r={ir * 0.74} fill="none" stroke="#24343e" strokeWidth={2} />
        <circle cx={cx} cy={cy} r={ir * 0.74} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round"
          strokeDasharray={`${2 * Math.PI * ir * 0.74 * frac} 999`} transform={`rotate(-90 ${cx} ${cy})`} />
        <g transform={`rotate(${rot} ${cx} ${cy})`}><circle cx={cx} cy={cy - ir * 0.74} r={1.6} fill="#f5f8fa" /></g>
        <Label x={cx} y={cy - ir * 0.2} size={ir * 0.17} fill="#8195a2">{touch === "scratch" ? "SCRATCH" : touch === "bend" ? "BEND" : vinyl ? "VINYL" : "CDJ"}</Label>
        <Label x={cx} y={cy + ir * 0.22} size={ir * 0.32} fill="#f5f8fa" weight={700}>{fmtTime(d?.position_s)}</Label>
      </g>
    </g>
  );
}
