import { useEffect, useRef } from "react";
import type { LanePoint } from "../api";

/** Thin lane under a deck waveform: the Anticipation model's surprise (line) and saturation (shading) per bar,
 *  phrase ticks and the suggested entry. Frames are the deck's source frames, `view` matches the beat view. */
export function AnticipationLane({ points, view, mark, color, height = 14 }: {
  points: LanePoint[]; view: [number, number]; mark?: number | null; color: string; height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = height;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const x = (f: number) => ((f - view[0]) / Math.max(1, view[1] - view[0])) * w;
    const pts = [...points].sort((a, b) => a.frame - b.frame);
    pts.forEach((p, i) => {
      const x0 = x(p.frame), x1 = i + 1 < pts.length ? x(pts[i + 1].frame) : x0 + (x0 - (i > 0 ? x(pts[i - 1].frame) : x0 - 8));
      if (x1 < 0 || x0 > w) return;
      g.fillStyle = `rgba(255,255,255,${0.05 + 0.22 * p.saturation})`;
      g.fillRect(x0, 0, Math.max(1, x1 - x0), h);
      if (p.phrase) { g.fillStyle = "rgba(255,255,255,0.45)"; g.fillRect(x0, 0, 1, 3); }
    });
    // canvas cannot read CSS variables: resolve "var(--deck-a)" to its value
    const m = /^var\((--[\w-]+)\)$/.exec(color);
    g.strokeStyle = m ? getComputedStyle(c).getPropertyValue(m[1]).trim() || "#fff" : color; g.lineWidth = 1.5;
    for (const past of [true, false]) {
      g.setLineDash(past ? [] : [3, 2]);
      g.beginPath();
      let started = false;
      pts.filter((p) => p.past === past).forEach((p) => {
        const px = x(p.frame), py = h - 1 - p.surprise * (h - 2);
        if (!started) { g.moveTo(px, py); started = true; } else g.lineTo(px, py);
      });
      g.stroke();
    }
    g.setLineDash([]);
    if (mark != null && Number.isFinite(mark)) {
      const mx = x(mark);
      if (mx >= 0 && mx <= w) { g.fillStyle = "#fff"; g.fillRect(mx - 1, 0, 2, h); }
    }
  }, [points, view[0], view[1], mark, color, height]);
  const last = points.filter((p) => p.past).slice(-1)[0];
  return <canvas ref={ref} className="ant-lane" style={{ width: "100%", height }} role="img"
    aria-label={`Anticipation lane: model surprise${last ? ` ${Math.round(last.surprise * 100)}%` : ""}, line; saturation, shading`} />;
}
