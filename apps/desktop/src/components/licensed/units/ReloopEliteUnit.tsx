// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale replica of the ELITE two-channel DVS battle
// mixer: top panel 290 × 400 mm (width 290 mm from the spec sheet; measured on the official 1800 px top-down product image,
// panel x 318…1481 px ⇒ 4.010 px/mm, converted with X()/Y()/L()), with the front control band (mic section, line-fader /
// crossfader curve + reverse, sampler / aux volume, headphones split) drawn below it from the official front image
// (front face 1590 px = 290 mm, FX()/FY()). Layout and behaviour follow the ELITE instruction manual (behaviour table:
// scratchpad behaviour/lic-reloopelite.md): GAIN / 3-band EQ (active EQ profile), TWEAK FX (FILTER / BITCRUSH / WHITE NOISE
// on the colour-FX engine, FLANGER on the beat-FX engine) with MODE, line faders with curve + REVERSE, crossfader with curve
// + REVERSE (always acts on both channels), MASTER, BOOTH (+ STEREO/MONO), CUE VOL / CUE MIX / cue channel slider / SPLIT;
// the two FX units (FX 1–3 arm — several at once in the Multi view, one in the Advanced view — hold + BEATS = effect select,
// BEATS, LEVEL/DEPTH, ON / HOLD, SHIFT: BANK A/B presets, SAVE, MODE view, TAP, FX BPM per unit) on SUBMOTIF's beat-FX engine
// (ADR-092: unit 1 → engine FX units 0…2, unit 2 → units 3…5, one per slot, chained in slot order; the TweakFX flangers use
// units 6 / 7); the setup utility (SHIFT + BACK; MASTER OUTPUT, MASTER LIMITER, FX FADER CONTROL); the LOOP section (size / set, IN/OUT, KEY / KEY SYNC); the pads in
// every buildable mode (hot cue, pitch play, loop roll, saved loop, transport, slicer, slicer loop) through api.transport /
// api.setHotcue / api.addMemoryCue (saved loops = the track's memory loops) / api.deleteCue on the matching deck; BROWSE / LOAD / BACK. Mic, aux, sampler, input selectors, Flip, user
// pad pages, RP-8000 Platter Play, second-computer focus and the setup-utility items that need the hardware are drawn but
// disabled with the reason.
// No manufacturer logos or wordmarks are reproduced; the model name is plain text.
import { ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, errText, TrackDetail, TrackSummary } from "../../../api";
import { useApp } from "../../../ctx";
import { SFader, SKnob, SScreen, Unit } from "../../rig/Svg";
import { MixerProps, NA, dbFmt } from "./common";

// ---------- reference-pixel → millimetre mapping ----------
const K = 290 / 1163;                                   // mm per top-view pixel
const X = (p: number) => +((p - 318) * K).toFixed(2);
const Y = (p: number) => +((p - 92) * K).toFixed(2);
const L = (p: number) => +(p * K).toFixed(2);
const MP = (p: number) => 1799 - p;                     // mirror a top-view x pixel about the centre line
const W = 290, TH = Y(1696);                            // 400.0 mm top panel
const FK = 290 / 1590;                                  // mm per front-image pixel
const F0 = TH + 3;                                      // front band origin (mm)
const FX = (p: number) => +((p - 105) * FK).toFixed(2);
const FY = (p: number) => +(F0 + (p - 770) * FK).toFixed(2);
const FL = (p: number) => +(p * FK).toFixed(2);
const H = +FY(1172).toFixed(1);

const INK = "#eef0f2", CYAN = "#3fb6e6", RED = "#ec5a3f", YEL = "#fdc63b", PINK = "#ee9fa2", BLUE = "#0a9fdc";
const FONT = "'Arial Narrow','Roboto Condensed','DIN Condensed',Inter,'Helvetica Neue',Arial,sans-serif";
const f = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// ---------- static artwork ----------
const t = (x: number, y: number, s: string, size = 2.6, fill = INK, anchor = "middle", weight = 700) =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}" font-family="${FONT}">${esc(s)}</text>`;
/** Grey shift-legend box (text dark), centred on x. */
const gbox = (cx: number, cy: number, w: number, s: string, size = 2.3) =>
  `<rect x="${f(cx - w / 2)}" y="${f(cy - 1.75)}" width="${f(w)}" height="3.5" rx=".3" fill="#878b92"/>` + t(cx, cy + size * 0.36, s, size, "#141416");
const screw = (px: number, py: number, fx = false) => {
  const x = fx ? FX(px) : X(px), y = fx ? FY(py) : Y(py);
  return `<circle cx="${f(x)}" cy="${f(y)}" r="2.3" fill="#0d0d0f" stroke="#38393d" stroke-width=".45"/><path d="M${f(x - 1.2)} ${f(y - 1.2)}l2.4 2.4M${f(x + 1.2)} ${f(y - 1.2)}l-2.4 2.4" stroke="#55575c" stroke-width=".55"/>`;
};
const rad = (a: number) => ((a - 90) * Math.PI) / 180;
/** Printed scale dots round a knob (SKnob sweeps −135°…+135°), optional ▲ at 12 o'clock and −∞ / max legends. */
const dots = (x: number, y: number, r: number, n = 11, lo = "-∞", hi = "max", tri = true) => Array.from({ length: n }, (_, i) => {
  const a = rad(-135 + (270 * i) / (n - 1));
  return `<circle cx="${f(x + r * Math.cos(a))}" cy="${f(y + r * Math.sin(a))}" r=".42" fill="#d9dcdf"/>`;
}).join("") + (tri ? `<path d="M${f(x - 0.75)} ${f(y - r - 0.4)}h1.5l-.75 -1.3Z" fill="#d9dcdf"/>` : "")
  + (lo ? t(x - r * 0.72, y + r + 1.6, lo, 2.3, "#cfd2d5", "middle", 600) : "") + (hi ? t(x + r * 0.78, y + r + 1.6, hi, 2.3, "#cfd2d5", "middle", 600) : "");
const fdots = (x: number, y: number, r: number, lo: string, hi: string) => {
  const n = 11;
  return Array.from({ length: n }, (_, i) => { const a = rad(-135 + (270 * i) / (n - 1)); return `<circle cx="${f(x + r * Math.cos(a))}" cy="${f(y + r * Math.sin(a))}" r=".42" fill="#d9dcdf"/>`; }).join("")
    + `<path d="M${f(x - 0.75)} ${f(y - r - 0.4)}h1.5l-.75 -1.3Z" fill="#d9dcdf"/>` + t(x - r * 0.75, y + r + 1.8, lo, 2.3, "#cfd2d5", "middle", 600) + t(x + r * 0.8, y + r + 1.8, hi, 2.3, "#cfd2d5", "middle", 600);
};
const dotted = (x0: number, y0: number, x1: number, y1: number) => `<rect x="${f(X(x0))}" y="${f(Y(y0))}" width="${f(L(x1 - x0))}" height="${f(L(y1 - y0))}" fill="url(#rel-dots)"/>`;

const BG = (() => {
  const s: string[] = [];
  s.push(`<defs>
<linearGradient id="rel-top" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#141416"/><stop offset=".5" stop-color="#111113"/><stop offset="1" stop-color="#0e0e10"/></linearGradient>
<linearGradient id="rel-front" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1a1a1d"/><stop offset="1" stop-color="#121214"/></linearGradient>
<linearGradient id="rel-glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#5d5e63"/><stop offset=".16" stop-color="#2c2d31"/><stop offset=".6" stop-color="#1c1d20"/><stop offset="1" stop-color="#151618"/></linearGradient>
<radialGradient id="rel-knurl" cx="42%" cy="35%" r="72%"><stop stop-color="#3a3b3f"/><stop offset=".55" stop-color="#1b1b1e"/><stop offset="1" stop-color="#08080a"/></radialGradient>
<radialGradient id="rel-cap" cx="40%" cy="32%" r="75%"><stop stop-color="#45464b"/><stop offset=".6" stop-color="#202124"/><stop offset="1" stop-color="#0e0e10"/></radialGradient>
<radialGradient id="rel-white" cx="40%" cy="32%" r="75%"><stop stop-color="#ffffff"/><stop offset=".65" stop-color="#e6e8ea"/><stop offset="1" stop-color="#a9adb1"/></radialGradient>
<linearGradient id="rel-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3b3c40"/><stop offset=".3" stop-color="#1a1a1d"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
<linearGradient id="rel-xcap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0b0b0c"/><stop offset=".5" stop-color="#2a2a2e"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
<pattern id="rel-dots" width=".95" height=".95" patternUnits="userSpaceOnUse"><circle cx=".47" cy=".47" r=".2" fill="#2f3034"/></pattern>
<radialGradient id="rel-jack" cx="45%" cy="40%" r="60%"><stop stop-color="#d9dcdf"/><stop offset=".6" stop-color="#8d9195"/><stop offset="1" stop-color="#3c3f42"/></radialGradient>
</defs>`);
  // top panel
  s.push(`<rect x="0" y="0" width="${W}" height="${f(TH)}" rx="3" fill="url(#rel-top)" stroke="#050506" stroke-width=".8"/>`);
  // header bars (rear-panel sections)
  [[627, 850, "CHANNEL 1"], [853, 946, "MASTER"], [949, 1172, "CHANNEL 2"]].forEach(([a, b, l]) => {
    s.push(`<rect x="${f(X(a as number))}" y="${f(Y(96))}" width="${f(L((b as number) - (a as number)))}" height="${f(L(17))}" fill="#86898e"/>`);
    s.push(t(X(((a as number) + (b as number)) / 2), Y(109), l as string, 2.5, "#111113", "middle", 800));
  });
  s.push(t(X(388), Y(108), "A", 2.3, "#bfc2c6", "middle", 600) + t(X(470), Y(108), "B", 2.3, "#bfc2c6", "middle", 600));
  s.push(`<circle cx="${f(X(1337))}" cy="${f(Y(106))}" r="1.3" fill="none" stroke="#bfc2c6" stroke-width=".4"/><path d="M${f(X(1337))} ${f(Y(99))}v2.3" stroke="#bfc2c6" stroke-width=".45"/>`);
  // display bezels + unit legends
  for (const c of [0, 1]) {
    const x0 = c ? MP(608) : 377;
    s.push(`<rect x="${f(X(x0))}" y="${f(Y(117))}" width="${f(L(231))}" height="${f(L(135))}" rx="1.6" fill="url(#rel-glass)" stroke="#2b2c30" stroke-width=".5"/>`);
    s.push(t(X(c ? MP(492) : 492), Y(270), `FX UNIT ${c + 1}`, 3, INK, "middle", 800));
  }
  // channel-strip outlines
  for (const x of [627, 742, MP(627), MP(742)]) s.push(`<path d="M${f(X(x))} ${f(Y(132))}V${f(Y(792))}" stroke="#4a4c50" stroke-width=".4"/>`);
  for (const x of [744, MP(744)]) s.push(`<path d="M${f(X(x))} ${f(Y(132))}V${f(Y(505))}" stroke="#4a4c50" stroke-width=".4"/>`);
  // FX / loop separators
  for (const [a, b] of [[353, 608], [MP(608), MP(353)]]) s.push(`<path d="M${f(X(a))} ${f(Y(625))}H${f(X(b))}" stroke="#4a4c50" stroke-width=".45"/>`);
  // dotted (halftone) control fields
  s.push(dotted(627, 656, 855, 792) + dotted(MP(855), 656, MP(627), 792) + dotted(755, 418, 852, 506) + dotted(MP(852), 418, MP(755), 506) + dotted(853, 388, 946, 512));
  // booth bracket
  s.push(`<path d="M${f(X(866))} ${f(Y(222))}H${f(X(848))}V${f(Y(358))}H${f(X(862))}M${f(X(933))} ${f(Y(222))}H${f(X(951))}V${f(Y(358))}H${f(X(937))}" fill="none" stroke="#bfc2c6" stroke-width=".4"/>`);
  // screws
  [[358, 385], [MP(358), 385], [739, 520], [MP(739), 520], [645, 130], [MP(645), 130], [900, 795], [900, 1135], [358, 1240], [MP(358), 1240],
    [358, 1542], [MP(358), 1542], [558, 1660], [MP(558), 1660]].forEach(([x, y]) => s.push(screw(x, y)));
  // printed knob scales
  for (const c of [0, 1]) {
    const x = c ? MP(685) : 685;
    for (const y of [197, 330, 468, 602]) s.push(dots(X(x), Y(y), L(42)));
  }
  s.push(dots(X(900), Y(160), L(42)) + dots(X(900), Y(300), L(42)));
  s.push(dots(X(796), Y(557), L(27), 11, "-∞", "max", false) + dots(X(MP(796)), Y(557), L(27), 11, "cue", "mst", false));
  // SOURCE selector legends (switch slot drawn live)
  for (const c of [0, 1]) {
    const lx = c ? MP(773) : 773;
    s.push(t(X(lx), Y(152), "SOURCE", 2.3, INK, "middle", 600));
    ["A", "PHONO", "LINE", "B"].forEach((l, i) => {
      const y = Y(164 + i * 13.7);
      s.push(c ? t(X(MP(803)) + 2.1, y + 0.8, l, 2.3, INK, "end", 700) : t(X(803) - 2.1, y + 0.8, l, 2.3, INK, "start", 700));
      s.push(`<path d="M${f(c ? X(MP(780)) : X(780))} ${f(y)}h${c ? -2.4 : 2.4}" stroke="#bfc2c6" stroke-width=".35"/>`);
    });
  }
  // loop-length bar
  for (const c of [0, 1]) {
    const o = (p: number) => (c ? MP(p) : p);
    const xb = Math.min(X(o(406)), X(o(578)));
    s.push(`<rect x="${f(xb)}" y="${f(Y(651))}" width="${f(L(172))}" height="${f(L(14))}" rx=".9" fill="#070708" stroke="#2c2d31" stroke-width=".4"/>`);
    const xs = c ? [MP(562), MP(534), MP(506), MP(478), MP(450), MP(422)] : [422, 450, 478, 506, 534, 562];
    const xn = c ? xs.map((x) => x).sort((a, b) => a - b) : xs;
    ["1", "2", "4", "8", "16", "32"].forEach((l, i) => s.push(t(X(xn[i]), Y(645), l, 2.2, INK, "middle", 700)));
    ["1", "1/2", "1/4", "1/8", "1/16", "1/32"].forEach((l, i) => s.push(t(X(xn[i]), Y(680), l, 2.2, INK, "middle", 700)));
    s.push(t(X(o(368)), Y(662), "LOOP", 3, INK, "middle", 800));
    const q = (p: number) => p + (c ? 943 : 0);
    s.push(`<circle cx="${f(X(q(380)) - 3)}" cy="${f(Y(692))}" r=".85" fill="none" stroke="${INK}" stroke-width=".35"/>` + t(X(q(380)) - 1.6, Y(695), "SIZE", 2.3, INK, "start", 800));
    s.push(`<circle cx="${f(X(q(470)) - 3)}" cy="${f(Y(692))}" r=".85" fill="none" stroke="${INK}" stroke-width=".35"/><circle cx="${f(X(q(470)) - 3)}" cy="${f(Y(692))}" r=".35" fill="${INK}"/>` + t(X(q(470)) - 1.6, Y(695), "SET", 2.3, INK, "start", 800));
    s.push(t(X(q(392)), Y(771), "−", 2.8, INK) + t(X(q(466)), Y(771), "+", 2.8, INK));
    s.push(gbox(X(o(414)), Y(791), L(118), "○KEY ◎KEY SYNC", 2.1));
    s.push(gbox(X(o(557)), Y(773), L(64), "OUT"));
    // FX unit legends
    s.push(t(X(o(428)), Y(527), "LEVEL / DEPTH", 2.8, INK, "middle", 800) + t(X(o(558)), Y(384), "BEATS", 2.8, INK, "middle", 800));
    s.push(t(X(c ? MP(598) : 516), Y(476), "−", 2.8, INK) + t(X(c ? MP(516) : 598), Y(476), "+", 2.8, INK) + gbox(X(o(558)), Y(499), L(64), "FX BPM"));
    s.push(gbox(X(o(428)), Y(553), L(64), "MODE") + gbox(X(o(556)), Y(553), L(64), "TAP") + t(X(o(492)), Y(593), "FX", 3.2, INK, "middle", 800));
    [["BANK A", 402], ["BANK B", 492], ["SAVE", 585]].forEach(([l, x]) => s.push(gbox(X((x as number) + (c ? 813 : 0)), Y(342), L(44), l as string, 2.1)));
    // level/depth slider ticks
    for (let i = 0; i < 8; i++) {
      const y = Y(392 + i * 15.5);
      s.push(`<path d="M${f(X(o(390)))} ${f(y)}H${f(X(o(418)))}M${f(X(o(436)))} ${f(y)}H${f(X(o(466)))}" stroke="#e8eaec" stroke-width="${i === 0 || i === 7 ? 0.55 : 0.4}"/>`);
    }
    // BEATS / LOOP encoder white arcs
    for (const [ex, ey] of [[558, 440], [428, 737]]) {
      const cx = X(o(ex)), cy = Y(ey), r = L(45);
      const a0 = rad(-140), a1 = rad(140);
      s.push(`<path d="M${f(cx + r * Math.cos(a0))} ${f(cy + r * Math.sin(a0))}A${f(r)} ${f(r)} 0 1 1 ${f(cx + r * Math.cos(a1))} ${f(cy + r * Math.sin(a1))}" fill="none" stroke="#d6d9dc" stroke-width=".9"/>`);
    }
    // mixer strip legends
    const sx = X(o(685));
    [["GAIN", 150], ["HIGH", 284], ["MID", 419], ["LOW", 553]].forEach(([l, y]) => s.push(t(sx, Y(y as number), l as string, 3, INK, "middle", 800)));
    s.push(t(X(o(686)), Y(675), "TWEAK FX", 3, INK, "middle", 800) + `<circle cx="${f(X(o(636)))}" cy="${f(Y(671))}" r="1.1" fill="${CYAN}"/>`);
    s.push(t(X(c ? MP(716) : 656), Y(787), "<", 2.6, CYAN, "middle", 800) + t(X(c ? MP(656) : 716), Y(787), ">", 2.6, CYAN, "middle", 800));
    s.push(gbox(X(o(795)), Y(772), L(66), "INTERNAL") + gbox(X(o(794)), Y(494), L(66), c ? "FOCUS PC 2" : "FOCUS PC 1"));
    s.push(t(X(o(798)), Y(279), c ? "UNIT 2 ▶" : "◀ UNIT 1", 2.3, INK, "middle", 700) + gbox(X(o(798)), Y(344), L(46), "AUX FX", 2.1));
    s.push(t(X(o(796)), Y(523), c ? "CUE MIX" : "CUE VOL", 2.5, INK, "middle", 800));
    s.push(t(X(o(795)), Y(650), c ? "CH2" : "CH1", 3, INK, "middle", 800));
    // pads section legends
    const padX = c ? [986, 1114, 1242, 1370] : [428, 556, 685, 813];
    const tops = ["PITCH PLAY", "SAVED LOOP", "SLICER LOOP", "SAVED FLIPS"], subs = [": PLATTER PLAY", ": TRANSPORT", ": USER 1", ": USER 2"];
    padX.forEach((px, i) => {
      const cx = X(px), w = L(108);
      s.push(`<rect x="${f(cx - w / 2)}" y="${f(Y(1078))}" width="${f(w)}" height="${f(L(14))}" rx=".3" fill="#878b92"/>`);
      s.push(`<path d="M${f(cx - w / 2 + 0.9)} ${f(Y(1083))}h4.4M${f(cx - w / 2 + 0.9)} ${f(Y(1087.5))}h4.4" stroke="#141416" stroke-width=".55"/>`);
      s.push(t(cx + 2.6, Y(1089.5), tops[i], 2.3, "#141416", "middle", 800));
      s.push(t(cx - w / 2 + 0.2, Y(1152), subs[i], 2.1, "#b9bcc0", "start", 600));
    });
    const pl = X(c ? 1243 : 558);
    s.push(t(pl, Y(1181), "◀ PARAMETER 1 ▶", 2.6, INK, "middle", 800) + gbox(pl, Y(1195), L(108), "PARAMETER 2", 2.2));
  }
  s.push(t(X(900), Y(404), "BROWSE", 2.9, INK, "middle", 800) + `<circle cx="${f(X(900) - 6.6)}" cy="${f(Y(400))}" r=".85" fill="none" stroke="${INK}" stroke-width=".35"/>`);
  s.push(t(X(900), Y(503), "ENTER", 2.1, "#bfc2c6", "middle", 700) + gbox(X(900), Y(591), L(48), "UTILITY", 2.1));
  s.push(t(X(848), Y(243), "STEREO", 2.2, INK, "middle", 700) + t(X(951), Y(243), "MONO", 2.2, INK, "middle", 700) + t(X(900), Y(372), "BOOTH", 2.6, INK, "middle", 800));
  // VU panel
  s.push(`<rect x="${f(X(823))}" y="${f(Y(1188))}" width="${f(L(153))}" height="${f(L(242))}" rx="1.4" fill="#18181a" stroke="#2c2d31" stroke-width=".45"/>`);
  [["CH1", 851], ["ML", 888], ["MR", 912], ["CH2", 948]].forEach(([l, x]) => s.push(t(X(x as number), Y(1217), l as string, 2.1, "#7c8086", "middle", 700)));
  ["OVR", "6", "0", "-6", "-12", "-24"].forEach((l, i) => {
    const y = Y(1246 + i * 32);
    s.push(t(X(870), y, l, 1.9, "#6c7076", "middle", 600) + t(X(930), y, l, 1.9, "#6c7076", "middle", 600));
  });
  // line-fader tick lines
  for (const x of [693, MP(693)]) for (let i = 0; i < 11; i++) {
    const y = Y(1239 + i * 16.65);
    s.push(`<path d="M${f(X(x - 41))} ${f(y)}H${f(X(x - 7))}M${f(X(x + 7))} ${f(y)}H${f(X(x + 41))}" stroke="#eceef0" stroke-width=".55"/>`);
  }
  // crossfader tick lines
  for (const x of [816, 833, 850, 867, 933, 950, 966.5, 983]) s.push(`<path d="M${f(X(x))} ${f(Y(1530))}V${f(Y(1565))}M${f(X(x))} ${f(Y(1577))}V${f(Y(1611))}" stroke="#eceef0" stroke-width=".55"/>`);
  s.push(`<rect x="${f(X(798))}" y="${f(Y(1565))}" width="${f(L(203))}" height="${f(L(12))}" rx="1" fill="#1d1d20" stroke="#2c2d31" stroke-width=".3"/>`);
  // cue channel select slider furniture
  for (const x of [839, 859, 940, 960]) s.push(`<path d="M${f(X(x))} ${f(Y(607))}V${f(Y(685))}" stroke="#eceef0" stroke-width=".5"/>`);
  s.push(`<rect x="${f(X(825))}" y="${f(Y(640))}" width="${f(L(150))}" height="${f(L(10))}" rx="1" fill="#26262a" stroke="#38393d" stroke-width=".3"/>`);
  // model name (plain text)
  s.push(`<text x="${f(X(900))}" y="${f(Y(1488))}" font-size="10.4" fill="#83868c" text-anchor="middle" font-weight="900" font-family="${FONT}" letter-spacing=".4">ELITE</text>`);

  // ---- front band ----
  s.push(`<rect x="0" y="${f(TH + 0.6)}" width="${W}" height="${f(F0 - TH - 0.6)}" fill="#050506"/>`);
  s.push(`<rect x="0" y="${f(F0)}" width="${W}" height="${f(H - F0)}" rx="1.5" fill="url(#rel-front)" stroke="#060607" stroke-width=".6"/>`);
  const bracket = (x0: number, x1: number, y: number, l: string) => {
    const xm = (FX(x0) + FX(x1)) / 2, half = l.length * 0.95 + 1.6;
    return `<path d="M${f(FX(x0))} ${f(FY(y) + 1)}v-1H${f(xm - half)}M${f(xm + half)} ${f(FY(y))}H${f(FX(x1))}v1" fill="none" stroke="#cfd2d5" stroke-width=".4"/>` + t(xm, FY(y) + 1, l, 2.9, INK, "middle", 800);
  };
  s.push(bracket(125, 468, 801, "MIC SECTION") + bracket(497, 767, 955, "LINE FADER 1") + bracket(775, 1045, 955, "CROSSFADER") + bracket(1053, 1323, 955, "LINE FADER 2"));
  s.push(bracket(1332, 1470, 832, "SAMPLER") + bracket(1480, 1660, 832, "HEADPHONES"));
  s.push(`<path d="M${f(FX(1332))} ${f(FY(1134) - 1)}v1H${f(FX(1362))}M${f(FX(1440))} ${f(FY(1134))}H${f(FX(1470))}v-1" fill="none" stroke="#cfd2d5" stroke-width=".4"/>` + t(FX(1401), FY(1134) + 1, "AUX VOL", 2.9, INK, "middle", 800));
  [["MIC VOL", 205, 833], ["MIC HIGH", 389, 833], ["MIC ECHO", 205, 978], ["MIC LOW", 389, 978]].forEach(([l, x, y]) => s.push(t(FX(x as number), FY(y as number) + 1, l as string, 2.6, INK, "middle", 800)));
  s.push(fdots(FX(205), FY(903), FL(55), "-∞", "max") + fdots(FX(389), FY(903), FL(55), "min", "max") + fdots(FX(205), FY(1048), FL(55), "min", "max") + fdots(FX(389), FY(1048), FL(55), "min", "max"));
  s.push(fdots(FX(1401), FY(903), FL(55), "-∞", "max") + fdots(FX(1401), FY(1048), FL(55), "-∞", "max"));
  for (const x of [567, 849, 1128]) {
    s.push(fdots(FX(x), FY(1048), FL(55), "", "") + t(FX(x), FY(1121) + 1, "CURVE", 2.6, INK, "middle", 800));
  }
  for (const x of [711, 990, 1268]) s.push(t(FX(x), FY(1015) + 1, "REVERSE", 2.6, INK, "middle", 800) + t(FX(x - 30), FY(1084) + 1, "OFF", 2.4, INK, "middle", 700) + t(FX(x + 34), FY(1084) + 1, "ON", 2.4, INK, "middle", 700));
  s.push(t(FX(263), FY(1142) + 1, "OFF", 2.1, INK, "middle", 700) + t(FX(297), FY(1142) + 1, "ON", 2.1, INK, "middle", 700) + t(FX(342), FY(1142) + 1, "TLKOVR", 2.1, INK, "middle", 700));
  s.push(t(FX(1508), FY(888) + 1, "OFF", 2.4, INK, "middle", 700) + t(FX(1613), FY(888) + 1, "ON", 2.4, INK, "middle", 700) + t(FX(1562), FY(922) + 1, "SPLIT", 2.4, INK, "middle", 700));
  for (const [x, y, r] of [[1562, 991, 21], [1562, 1090, 28]]) s.push(`<circle cx="${f(FX(x))}" cy="${f(FY(y))}" r="${f(FL(r))}" fill="url(#rel-jack)" stroke="#2a2b2e" stroke-width=".5"/><circle cx="${f(FX(x))}" cy="${f(FY(y))}" r="${f(FL(r) * 0.6)}" fill="#2a2c2f"/><circle cx="${f(FX(x))}" cy="${f(FY(y))}" r="${f(FL(r) * 0.36)}" fill="#030303"/>`);
  s.push(`<text x="${f(FX(900))}" y="${f(FY(880))}" font-size="12.5" fill="#e9ebed" text-anchor="middle" font-weight="900" font-family="${FONT}" letter-spacing=".5">ELITE</text>`);
  // curve icons under the curve knobs
  for (const x of [567, 1128]) s.push(`<path d="M${f(FX(x - 47))} ${f(FY(1103))}l2.2 -1.6v1.6ZM${f(FX(x + 40))} ${f(FY(1103))}h2.2v-1.6q-1.6 0 -2.2 1.6Z" fill="none" stroke="#cfd2d5" stroke-width=".35"/>`);
  s.push(`<path d="M${f(FX(797))} ${f(FY(1105))}l1.1 -1.8l1.1 1.8M${f(FX(797) - 0.3)} ${f(FY(1103))}h2.8M${f(FX(890))} ${f(FY(1105))}v-1.6h2.4v1.6" fill="none" stroke="#cfd2d5" stroke-width=".35"/>`);
  [[428, 782], [293, 852], [655, 852], [1165, 852], [1374, 782], [1474, 852], [151, 1124], [901, 1124], [1649, 1124]].forEach(([x, y]) => s.push(screw(x, y, true)));
  return s.join("");
})();

// ---------- live primitives ----------
const mix = (hex: string, k: number, base = [16, 16, 18]) => {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return `#${c.map((v, i) => Math.round(base[i] + (v - base[i]) * k).toString(16).padStart(2, "0")).join("")}`;
};
const BLINK = { animation: "hw-blink-flag 0.8s steps(2, start) infinite" };

/** Back-lit rubber key with a coloured outline and legend (dim when off, bright + glow when lit). `why` = SUBMOTIF limitation. */
function Btn({ x, y, w, h, col, label, size = 2.8, lit, blink, aria, onClick, onDown, onUp, why, note, rx = 0.8, lines }: {
  x: number; y: number; w: number; h: number; col: string; label?: ReactNode; size?: number; lit?: boolean; blink?: boolean; aria: string; rx?: number; lines?: string[];
  onClick?: () => void; onDown?: () => void; onUp?: () => void; why?: string; note?: string;
}) {
  const live = !why && !!(onClick || onDown);
  const c = lit ? col : mix(col, 0.72);
  return (
    <g className={`s-push${live ? "" : " dead"}`} role="button" tabIndex={live ? 0 : -1} aria-label={aria} aria-pressed={!!lit} aria-disabled={!live}
      style={{ cursor: live ? "pointer" : "not-allowed" }}
      onClick={live && onClick ? () => onClick() : undefined}
      onPointerDown={live && onDown ? (e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } onDown(); } : undefined}
      onPointerUp={live && onUp ? () => onUp() : undefined} onPointerCancel={live && onUp ? () => onUp() : undefined}
      onKeyDown={live ? (e) => { if (e.key !== " " && e.key !== "Enter") return; e.preventDefault(); if (onDown) { if (!e.repeat) onDown(); } else onClick?.(); } : undefined}
      onKeyUp={live && onUp ? (e) => { if (e.key === " " || e.key === "Enter") onUp(); } : undefined}>
      <title>{why ? NA(why) : note ?? aria}</title>
      <rect x={x} y={y} width={w} height={h} rx={rx} fill="#0c0c0d" stroke="#000" strokeWidth={0.4} />
      <g style={lit && blink ? BLINK : undefined}>
        <rect x={x + 0.45} y={y + 0.45} width={w - 0.9} height={h - 0.9} rx={rx * 0.7} fill={lit ? mix(col, 0.16, [8, 8, 9]) : "none"} stroke={c} strokeWidth={0.85}
          style={lit ? { filter: `drop-shadow(0 0 0.8px ${col})` } : undefined} />
        {lines
          ? lines.map((l, i) => <text key={i} x={x + w / 2} y={y + h / 2 + (i - (lines.length - 1) / 2) * size * 1.02 + size * 0.36} fontSize={size} fill={c} textAnchor="middle" fontWeight={800} style={{ pointerEvents: "none", userSelect: "none" }}>{l}</text>)
          : <text x={x + w / 2} y={y + h / 2 + size * 0.36} fontSize={size} fill={c} textAnchor="middle" fontWeight={800} style={{ pointerEvents: "none", userSelect: "none" }}>{label}</text>}
      </g>
    </g>
  );
}
/** Velocity pad: dim tint when off, bright when lit. */
function Pad({ x, y, s, col, lit, off, blink, aria, onDown, onUp, why, note }: { x: number; y: number; s: number; col: string; lit?: boolean; off?: boolean; blink?: boolean; aria: string;
  onDown: () => void; onUp: () => void; why?: string; note?: string }) {
  const live = !why;
  const face = lit ? col : mix(col, off ? 0.2 : 0.4);
  return (
    <g className={`s-push${live ? "" : " dead"}`} role="button" tabIndex={live ? 0 : -1} aria-label={aria} aria-pressed={!!lit} aria-disabled={!live} style={{ cursor: live ? "pointer" : "not-allowed" }}
      onPointerDown={live ? (e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } onDown(); } : undefined}
      onPointerUp={live ? onUp : undefined} onPointerCancel={live ? onUp : undefined}
      onKeyDown={live ? (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); onDown(); } } : undefined}
      onKeyUp={live ? (e) => { if (e.key === " " || e.key === "Enter") onUp(); } : undefined}>
      <title>{why ? NA(why) : note ?? aria}</title>
      <rect x={x - 0.5} y={y - 0.5} width={s + 1} height={s + 1} rx={1.6} fill="#050506" />
      <rect x={x} y={y} width={s} height={s} rx={1.3} fill={face} stroke={mix(col, lit ? 0.8 : 0.3)} strokeWidth={0.4} style={lit && blink ? BLINK : undefined} />
      {lit && <rect x={x + s * 0.12} y={y + s * 0.12} width={s * 0.76} height={s * 0.76} rx={s * 0.3} fill="#ffffff" opacity={0.22} style={{ pointerEvents: "none", filter: "blur(2px)" }} />}
    </g>
  );
}
/** Black knurled knob (GAIN / EQ / MASTER …); `ring` = the white collar of the EQ knobs, `blue` = the blue collar of MASTER / curve knobs. */
function EKnob({ ring, ...p }: React.ComponentProps<typeof SKnob> & { r: number; ring?: string }) {
  return (
    <>
      <circle cx={p.x + 0.4} cy={p.y + 0.7} r={p.r + 0.6} fill="#000" opacity={0.45} style={{ pointerEvents: "none" }} />
      {ring && <circle cx={p.x} cy={p.y} r={p.r + 0.55} fill="none" stroke={ring} strokeWidth={1.1} style={{ pointerEvents: "none" }} />}
      <SKnob skirt="#0a0a0b" ring="#030304" tick="none" face="url(#rel-knurl)" capFill="url(#rel-cap)" capScale={1.05} pointer="#e9ecee" {...p} />
      <circle cx={p.x} cy={p.y} r={p.r * 0.86} fill="none" stroke="#2b2c30" strokeWidth={p.r * 0.18} strokeDasharray=".45 .45" opacity={0.85} style={{ pointerEvents: "none" }} />
    </>
  );
}
/** Endless encoder: drag / arrow keys step it, click / Enter presses it. */
function Encoder({ x, y, r, aria, text, onStep, onPress, white }: { x: number; y: number; r: number; aria: string; text: string; onStep: (d: number) => void; onPress: () => void; white?: boolean }) {
  const drag = useRef<{ y: number; acc: number; moved: boolean } | null>(null);
  return (
    <g role="slider" aria-label={aria} aria-valuetext={text} tabIndex={0} className="s-knob" style={{ cursor: "ns-resize" }}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } drag.current = { y: e.clientY, acc: 0, moved: false }; }}
      onPointerMove={(e) => {
        const g = drag.current; if (!g) return;
        g.acc += g.y - e.clientY; g.y = e.clientY;
        while (Math.abs(g.acc) >= 7) { const s = Math.sign(g.acc); onStep(s); g.acc -= s * 7; g.moved = true; }
      }}
      onPointerUp={() => { if (drag.current && !drag.current.moved) onPress(); drag.current = null; }} onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { onStep(1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") { onStep(-1); e.preventDefault(); }
        if (e.key === "Enter" || e.key === " ") { onPress(); e.preventDefault(); }
      }}>
      <title>{`${aria}: ${text} (turn to step, press to push)`}</title>
      <circle cx={x + 0.4} cy={y + 0.8} r={r + 0.4} fill="#000" opacity={0.5} />
      <circle cx={x} cy={y} r={r} fill={white ? "url(#rel-white)" : "#0b0b0c"} stroke="#030304" strokeWidth={0.6} />
      <circle cx={x} cy={y} r={r * 0.9} fill="none" stroke={white ? "#b9bdc1" : "#2c2d31"} strokeWidth={r * 0.16} strokeDasharray=".5 .45" />
      <circle cx={x} cy={y} r={r * 0.68} fill={white ? "url(#rel-white)" : "url(#rel-cap)"} stroke={white ? "#9da1a5" : "#3a3b3f"} strokeWidth={0.3} />
    </g>
  );
}
/** Small toggle / slide switch. `n` positions left→right (or top→bottom when vertical). */
function Switch({ x, y, w, h, pos, n, aria, values, onPick, why, title }: { x: number; y: number; w: number; h: number; pos: number; n: number; aria: string; values: string[];
  onPick?: (i: number) => void; why?: string; title?: string }) {
  const live = !why && !!onPick;
  const vert = h > w;
  const kw = vert ? w - 0.8 : Math.max(2.2, (w - 0.8) / n), kh = vert ? Math.max(2.2, (h - 0.8) / n) : h - 0.8;
  const kx = vert ? x + 0.4 : x + 0.4 + ((w - 0.8 - kw) * pos) / Math.max(1, n - 1);
  const ky = vert ? y + 0.4 + ((h - 0.8 - kh) * pos) / Math.max(1, n - 1) : y + 0.4;
  return (
    <g role="radiogroup" aria-label={aria} aria-disabled={!live} className={live ? "" : "dead"} tabIndex={live ? 0 : -1} style={{ cursor: live ? "pointer" : "not-allowed" }}
      onClick={live ? () => onPick!((pos + 1) % n) : undefined}
      onKeyDown={live ? (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); onPick!(Math.min(n - 1, pos + 1)); }
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); onPick!(Math.max(0, pos - 1)); }
        if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!((pos + 1) % n); }
      } : undefined}>
      <title>{why ? NA(why) : title ?? `${aria}: ${values[pos]}`}</title>
      <rect role="radio" aria-checked aria-label={`${aria}: ${values[pos]}`} x={x} y={y} width={w} height={h} rx={0.6} fill="#050506" stroke="#45474b" strokeWidth={0.35} />
      <rect x={kx} y={ky} width={kw} height={kh} rx={0.4} fill="#2b2c30" stroke="#5c5f63" strokeWidth={0.3} />
      <path d={vert ? `M${kx + 0.5} ${ky + kh / 2}h${kw - 1}` : `M${kx + kw / 2} ${ky + 0.5}v${kh - 1}`} stroke="#e8eaec" strokeWidth={0.7} />
    </g>
  );
}

// ---------- model data ----------
const kc = (p: number, lo: number, hi: number) => (p < 0.5 ? lo * (1 - p / 0.5) : hi * ((p - 0.5) / 0.5));         // knob position → dB (unity at 12)
const kp = (db: number, lo: number, hi: number) => (db <= lo ? 0 : db < 0 ? 0.5 * (1 - db / lo) : 0.5 + 0.5 * Math.min(1, db / hi));
const midBand = <B extends { control: string }>(bands: B[]) => bands.find((b) => b.control === "eq_lomid") ?? bands.find((b) => b.control !== "eq_hi" && b.control !== "eq_lo");
const clampN = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// TweakFX modes (MODE key cycles): FILTER, BITCRUSH, WHITE NOISE on the colour-FX engine; FLANGER on the beat-FX engine.
const TW = [{ name: "FILTER", fx: 0, col: "#2fa8ff" }, { name: "BITCRUSH", fx: 1, col: "#ff4b3b" }, { name: "WHITE NOISE", fx: 2, col: "#f4f6f8" }, { name: "FLANGER", fx: -1, col: "#58f07a" }];
// Beat FX types (engine ids) with the display's abbreviated spelling.
const FXN = ["DELAY", "ECHO", "PING PONG", "SPIRAL", "REVERB", "SHIMMER", "FLANGER", "PHASER", "FILTER", "TRIPLET FILTER", "TRANS", "ROLL", "TRIPLET ROLL", "PITCH", "VINYL BRAKE", "HELIX", "MOBIUS",
  "TIME SWEEP ECHO", "DUCKING ECHO", "ECHO OUT", "FILL OUT", "HELIX OUT", "HP FILTER", "LP FILTER", "FADER SYNTH", "BACK SPIN",
  "TIMEWARP", "ENIGMA JET", "STRETCH", "BIT CRUSH", "REV ROLL", "BEAT BREAK"];
const FXA = ["DLY", "ECHO", "PING", "SPRL", "RVRB", "SHMR", "FLNG", "PHSR", "FLTR", "TFLT", "TRNS", "ROLL", "TROL", "PTCH", "BRAK", "HLIX", "MOBS", "TSWP", "DUCK", "EOUT", "FILL", "HOUT", "HPF", "LPF", "SYNT", "SPIN", "TWRP", "EJET", "STRC", "BITC", "RROL", "BBRK"];
const FX_BEATS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32];
const frac = (b: number) => (b >= 1 ? `${b}` : b === 0.75 ? "3/4" : `1/${Math.round(1 / b)}`);
const fxTime = (type: number, i: number) => (type === 4 || type === 5 ? i / (FX_BEATS.length - 1) : type === 13 ? -1 + (2 * i) / (FX_BEATS.length - 1) : FX_BEATS[i]);
const fxTimeText = (type: number, i: number) => (type === 29 || type === 31 ? "—" : type === 4 || type === 5 ? `SIZE ${Math.round(fxTime(type, i) * 100)}%` : type === 13 ? `${fxTime(type, i) > 0 ? "+" : ""}${Math.round(fxTime(type, i) * 100)}%` : `${frac(FX_BEATS[i])} BEAT`);
/** One FX unit: three slots (effect, armed flag, beat length, level) — several armed slots sound together in the Multi view (`adv` false). */
type Unit = { types: number[]; armed: boolean[]; beats: number[]; depths: number[]; foc: number; on: boolean; hold: boolean; adv: boolean };
const UNIT0: Unit = { types: [1, 4, 6], armed: [false, false, false], beats: [5, 5, 5], depths: [0.5, 0.5, 0.5], foc: 0, on: false, hold: false, adv: false };
/** Sub-parameters of the engine's beat FX the unit has no controls for: held at the engine defaults on every unit it drives. */
const FX_SUB_DEF: Record<string, number> = { beat_fx_param: -1, beat_fx_hpf: 0, beat_fx_swing: 0, beat_fx_rate: -1, beat_fx_mod_depth: -1, beat_fx_mute: -1, beat_fx_shape: -1, beat_fx_freeze: 0,
  beat_fx_polarity: 0, beat_fx_lpf: 0, beat_fx_fine: -1, beat_fx_scale: 0, beat_fx_pitch: 0, beat_fx_cue: 0, beat_fx_pattern: 4369 };
const ATT_DB = [0, -3, -6, -12];   // setup utility MASTER LIMITER: reduction of the master output
const FXF_KEY = "elite.fxFaderControl";
const PRESET_B = [0, 7, 8];
// Loop lengths (LOOP encoder, bar LEDs 1…32 top row, 1…1/32 bottom row).
const LOOPS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32];
const ROLLS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4];
// Pad modes: [press, press twice, SHIFT + press] for HOT CUE, LOOP ROLL, SLICER, SAMPLER.
type Mode = "cue" | "pitch" | "platter" | "roll" | "saved" | "transport" | "slicer" | "sloop" | "user1" | "sampler" | "flips" | "user2";
const GROUPS: Mode[][] = [["cue", "pitch", "platter"], ["roll", "saved", "transport"], ["slicer", "sloop", "user1"], ["sampler", "flips", "user2"]];
const MODE_KEYS = ["HOT CUE", "LOOP ROLL", "SLICER", "SAMPLER"];
const MODE_NAME: Record<Mode, string> = { cue: "HOT CUE", pitch: "PITCH PLAY", platter: "PLATTER PLAY", roll: "LOOP ROLL", saved: "SAVED LOOP", transport: "TRANSPORT",
  slicer: "SLICER", sloop: "SLICER LOOP", user1: "USER 1", sampler: "SAMPLER", flips: "SAVED FLIPS", user2: "USER 2" };
const MODE_NA: Partial<Record<Mode, string>> = { platter: "Platter Play needs a connected RP-8000 MK2 turntable", user1: "user-defined DJ-software MIDI pad pages",
  user2: "user-defined DJ-software MIDI pad pages", sampler: "the software sampler (not built)", flips: "Flip (DJ-software expansion)" };
const HOT = ["#ff3b3b", "#ff8a1f", "#3b6bff", "#ffe23b", "#3bff5a", "#ff3bf0", "#3bf3ff", "#9b3bff"];
const PITCH: number[][] = [[-3, -2, -1, 0, -7, -6, -5, -4], [0, 1, 2, 3, -4, -3, -2, -1], [4, 5, 6, 7, 0, 1, 2, 3]];
const PITCH_RANGE = ["DOWN", "MIDDLE", "UP"];
const DOMAINS = [2, 4, 8, 16, 32];
const TRANSPORT = ["PLAY/PAUSE", "CUE", "SYNC", "KEYLOCK", "BEND −", "BEND +", "CENSOR", "REVERSE"];
// VU meter: 6 rows (−24, −12, −6, 0, +6, OVR) with 0 VU = −12 dBFS.
const VU = [-36, -24, -18, -12, -6, -1];

/** Camelot helpers (KEY SYNC: semitone shift with the least change to the opposite deck's key or a neighbour). */
function camelot(c?: string | null) {
  const m = /^(\d{1,2})([AB])$/i.exec((c ?? "").trim());
  if (!m) return null;
  const num = Number(m[1]), minor = m[2].toUpperCase() === "A";
  if (num < 1 || num > 12) return null;
  return { num, minor, pc: (((minor ? 9 : 0) + 7 * (num - 8)) % 12 + 24) % 12 };
}
const wrap12 = (x: number) => ((x - 1) % 12 + 12) % 12 + 1;
function keySyncShift(src?: string | null, dst?: string | null): number | null {
  const s = camelot(src), m = camelot(dst);
  if (!s || !m) return null;
  let best: number | null = null;
  for (const num of [m.num, wrap12(m.num + 1), wrap12(m.num - 1)]) for (const minor of [m.minor, !m.minor]) {
    if (minor !== s.minor) continue;
    const c = camelot(`${num}${minor ? "A" : "B"}`)!;
    let d = ((c.pc - s.pc) % 12 + 12) % 12;
    if (d > 6) d -= 12;
    if (best == null || Math.abs(d) < Math.abs(best)) best = d;
  }
  return best;
}

export function ReloopEliteUnit({ n, v, set, t: tel, profile }: MixerProps) {
  const { notify, go } = useApp();
  const live = (c: number) => c < n;
  const na = { disabled: true, title: NA("channel not in use") };
  const tr = (c: number, cmd: Parameters<typeof api.transport>[1]) => { api.transport(c, cmd).catch((e) => notify(errText(e), "err")); };
  const dk = (c: number) => tel?.decks?.[c];

  // ---- SHIFT (hold on the unit; the on-screen key latches for the next action; the computer's Shift key also works) ----
  const [shift, setShift] = useState(false);
  const shiftKey = useRef(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Shift") shiftKey.current = e.type === "keydown"; };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);
  const sh = () => shift || shiftKey.current;
  const used = () => setShift(false);

  // ---- track details per deck (hot cues, grid, key, sample rate) ----
  const [details, setDetails] = useState<(TrackDetail | null)[]>([null, null]);
  const loadDetail = (c: number) => {
    const id = dk(c)?.asset_id;
    if (!id) { setDetails((a) => a.map((x, i) => (i === c ? null : x))); return; }
    api.trackDetail(id).then((d) => setDetails((a) => a.map((x, i) => (i === c ? (d && (d as TrackDetail).cues ? d : null) : x)))).catch(() => {});
  };
  const ids = [dk(0)?.asset_id ?? null, dk(1)?.asset_id ?? null];
  useEffect(() => loadDetail(0), [ids[0]]);
  useEffect(() => loadDetail(1), [ids[1]]);
  const sr = (c: number) => details[c]?.sample_rate ?? 44100;
  const pos = (c: number) => dk(c)?.position_frames ?? 0;
  const hot = (c: number): (CueInfo | undefined)[] => Array.from({ length: 8 }, (_, i) => details[c]?.cues?.find((q) => q.hotcue_slot === i));
  const fpb = (c: number) => { const b = dk(c)?.bpm || details[c]?.summary?.bpm || 0; return b > 0 ? (60 / b) * sr(c) : 0; };  // frames per beat (track tempo)
  const loopSet = (c: number, s: number, e: number) => { const d = dk(c); if (d && e > s && s >= 0 && e <= d.duration_s * sr(c)) tr(c, { action: "loop_set", start: Math.round(s), end: Math.round(e) }); };

  // ---- display overlays (per FX display): browse, pad mode, key, loop size … for 2.5 s ----
  const [ov, setOv] = useState<({ a: string; b: string; at: number } | null)[]>([null, null]);
  const flash = (c: number, a: string, b = "") => setOv((o) => o.map((x, i) => (i === c ? { a, b, at: Date.now() } : x)));
  useEffect(() => {
    if (!ov[0] && !ov[1]) return;
    const id = window.setTimeout(() => setOv((o) => o.map((x) => (x && Date.now() - x.at >= 2400 ? null : x))), 2500);
    return () => window.clearTimeout(id);
  }, [ov]);

  // ---- crossfader acts on both channels (no THRU on this mixer): a THRU channel goes to its side ----
  const xa = v("xf_assign", 0, 0), xb = v("xf_assign", 1, 0);
  useEffect(() => {
    if (!tel) return;
    if (xa === 0 && xb === 0) { set("xf_assign", 0, 1); set("xf_assign", 1, 2); }
    else if (xa === 0) set("xf_assign", 0, 3 - xb);
    else if (xb === 0) set("xf_assign", 1, 3 - xa);
  }, [xa, xb, !!tel]);
  const xfRev = xa === 2 && xb === 1;

  // ---- line-fader REVERSE (fader polarity per channel; caps stay where they are) ----
  const [rev, setRev] = useState([false, false]);
  const phys = (c: number) => { const fv = v("fader", c, 1); return rev[c] ? 1 - fv : fv; };
  const setPhys = (c: number, p: number, rv = rev) => { if (live(c)) set("fader", c, rv[c] ? 1 - p : p); };
  const toggleRev = (c: number) => { const p = phys(c), r = rev.map((b, i) => (i === c ? !b : b)); setRev(r); setPhys(c, p, r); };

  // ---- cue channel select slider (CH1 … CH2): left third = CH1, centre = both, right third = CH2 ----
  const cue0 = v("cue", 0, 0) > 0.5, cue1 = v("cue", 1, 0) > 0.5;
  const [cueSel, setCueSel] = useState<number | null>(null);
  const cuePos = cueSel ?? (cue0 && !cue1 ? -1 : cue1 && !cue0 ? 1 : 0);
  const setCuePos = (p: number) => {
    setCueSel(p);
    const z = p < -1 / 3 ? 0 : p > 1 / 3 ? 2 : 1;
    if (live(0)) set("cue", 0, z <= 1 ? 1 : 0);
    if (live(1)) set("cue", 1, z >= 1 ? 1 : 0);
  };

  // ---- TWEAK FX (each channel has its own MODE: per-channel colour-FX type `color_fx_ch`) ----
  const cfx = v("color_fx", 0, 0);
  const [flg, setFlg] = useState([false, false]);               // FLANGER mode selected (per channel)
  const chFx = (c: number) => { const t = Math.round(v("color_fx_ch", c, -1)); return t >= 0 ? t : cfx; };
  const twMode = (c: number) => (flg[c] ? 3 : Math.max(0, TW.findIndex((m) => m.fx === chFx(c))));
  const fxKey = `${chFx(0)}|${chFx(1)}`;
  useEffect(() => {   // SPACE / DUB ECHO etc. are not TweakFX modes: the channel starts in FILTER
    if (tel) for (const c of [0, 1]) if (live(c) && !flg[c] && (chFx(c) < 0 || chFx(c) > 2)) set("color_fx_ch", c, 0);
  }, [fxKey, !!tel]);
  const [flgPos, setFlgPos] = useState([0, 0]);                 // knob positions while in FLANGER mode (colour FX off)
  const twVal = (c: number) => (twMode(c) === 3 ? flgPos[c] : v("color", c, 0));
  const setTw = (c: number, x: number) => {
    const y = Math.abs(x) < 0.02 ? 0 : x;
    if (twMode(c) === 3) { setFlgPos((a) => a.map((q, i) => (i === c ? y : q))); }
    else set("color", c, y);
  };
  const tweakMode = (c: number) => {
    if (sh()) { used(); notify(NA("TweakFX always uses the mixer's internal effects in SUBMOTIF (no software-controlled TweakFX)"), "warn"); return; }
    const cur = twMode(c), next = (cur + 1) % TW.length;
    const setFlgC = (on: boolean) => setFlg((a) => a.map((q, i) => (i === c ? on : q)));
    if (next === 3) {   // FILTER/CRUSH/NOISE → FLANGER: keep the knob position, colour FX off on this channel
      setFlgPos((a) => a.map((q, i) => (i === c ? v("color", c, 0) : q)));
      if (live(c)) { set("color", c, 0); set("color_fx_ch", c, 0); }
      setFlgC(true);
    } else if (cur === 3) {
      setFlgC(false);
      if (live(c)) { set("color_fx_ch", c, TW[next].fx); set("color", c, flgPos[c]); }
    } else if (live(c)) set("color_fx_ch", c, TW[next].fx);
    flash(c, "TWEAK FX", TW[next].name);
  };

  // ---- FX units (unit 1 → deck 1, unit 2 → deck 2; manual p. 20: "this assignment cannot be changed") ----
  // Engine mapping (ADR-092): FX unit c, slot k → engine beat-FX unit 3c + k, target bit c. Slots of one FX unit share the same
  // target bits, so every armed slot chains in slot order (FX 1 → FX 2 → FX 3) = Serato's Multi mode, up to three effects per
  // module. The channel's TweakFX flanger is engine unit 6 + c, after the FX unit's chain.
  const [units, setUnits] = useState<Unit[]>([UNIT0, UNIT0]);
  const [presets, setPresets] = useState<number[][][]>([[UNIT0.types, PRESET_B], [UNIT0.types, PRESET_B]]);   // BANK A / BANK B per unit
  const uUpd = (c: number, fn: (u: Unit) => Unit) => setUnits((a) => a.map((u, i) => (i === c ? fn(u) : u)));
  const held = useRef<{ c: number; k: number; turned: boolean; at: number } | null>(null);   // FX 1–3 key held (for effect select)
  // A mouse cannot hold FX 1–3 and turn BEATS at once: a long press (≥ 0.5 s) latches the effect select until BEATS is pushed,
  // another FX key is pressed or 5 s pass without turning.
  const [selecting, setSelecting] = useState<{ c: number; k: number; at: number } | null>(null);
  useEffect(() => { if (!selecting) return; const id = window.setTimeout(() => setSelecting(null), 5000 - (Date.now() - selecting.at)); return () => window.clearTimeout(id); }, [selecting]);
  // Effect bank BPM per FX unit (manual p. 20: "usually the loaded track's BPM", TAP / SHIFT + BEATS set it by hand): 0 = AUTO =
  // the unit's deck (`beat_fx_tempo_deck` c), otherwise the unit's own tempo (`beat_fx_unit_bpm`).
  const [mBpm, setMBpm] = useState([0, 0]);
  const setBpmOf = (c: number, x: number) => setMBpm((a) => a.map((q, i) => (i === c ? x : q)));
  const tapTimes = useRef<number[][]>([[], []]);
  const autoBpm = (c: number) => { const d = dk(c); const own = (d?.has_track && d.bpm ? d.bpm * (d.rate || 1) : 0); const m = tel?.decks?.find((x) => x?.is_master); return own || (m?.bpm ?? 0) * (m?.rate || 1) || 120; };
  const fxBpm = (c: number) => (mBpm[c] > 0 ? mBpm[c] : autoBpm(c));
  const tap = (c: number) => {
    const now = performance.now(), a = tapTimes.current[c].filter((x) => now - x < 2500);
    a.push(now); tapTimes.current[c] = a.slice(-5);
    if (a.length >= 2) { const iv = (a[a.length - 1] - a[0]) / (a.length - 1); if (iv > 150 && iv < 2000) setBpmOf(c, clampN(Math.round((60000 / iv) * 10) / 10, 40, 300)); }
  };
  // FX FADER CONTROL (setup utility): does the LEVEL/DEPTH slider move slot 1 only, or slots 1–3 together? (manual p. 18)
  const [fxFader, setFxFader] = useState<number>(() => { try { return localStorage.getItem(FXF_KEY) === "0" ? 0 : 1; } catch { return 1; } });
  const fxAll = fxFader === 1;
  const fxKeyDown = (c: number, k: number) => {
    if (sh()) {
      used();
      if (k < 2) { const p = presets[c][k]; uUpd(c, (u) => ({ ...u, types: [...p] })); flash(c, `BANK ${k ? "B" : "A"}`, p.map((x) => FXA[x]).join(" ")); }
      else { const cur = units[c].types; setPresets((a) => a.map((p, i) => (i === c ? [[...cur], p[1]] : p))); flash(c, "SAVED", "BANK A"); }
      return;
    }
    setSelecting(null);
    held.current = { c, k, turned: false, at: Date.now() };
  };
  const fxKeyUp = (c: number, k: number) => {
    const h = held.current; held.current = null;
    if (!h || h.c !== c || h.k !== k || h.turned) return;
    if (Date.now() - h.at >= 500) { setSelecting({ c, k, at: Date.now() }); uUpd(c, (u) => ({ ...u, foc: k })); flash(c, `SELECT FX ${k + 1}`, FXN[units[c].types[k]]); return; }
    // Multi view: every key arms / disarms its own slot (up to three effects at once); Advanced view: one effect, the keys select it
    uUpd(c, (u) => ({ ...u, foc: k, armed: u.armed.map((a, i) => (i === k ? !a : u.adv ? false : a)) }));
  };
  const beats = (c: number, d: number) => {
    const h = held.current ?? (selecting?.c === c ? selecting : null);
    if (h && h.c === c) {   // hold FX 1–3 + turn = select the slot's effect
      if (held.current) held.current.turned = true; else setSelecting({ c, k: h.k, at: Date.now() });
      const ty = (units[c].types[h.k] + d + FXN.length) % FXN.length;
      uUpd(c, (u) => ({ ...u, foc: h.k, types: u.types.map((x, i) => (i === h.k ? ty : x)) }));
      flash(c, `FX ${h.k + 1}`, FXN[ty]);
      return;
    }
    if (sh()) { const x = clampN(Math.round(fxBpm(c)) + d, 40, 300); setBpmOf(c, x); return; }   // SHIFT + turn = FX BPM ±1
    uUpd(c, (u) => ({ ...u, beats: u.beats.map((b, i) => (i === u.foc ? clampN(b + d, 0, FX_BEATS.length - 1) : b)) }));   // the last-used slot's beat length
  };
  /** SHIFT + ON = MODE: Multi ⇄ Advanced view. Advanced is the single-effect view: only the last-used armed slot stays on. */
  const toggleView = (c: number) => uUpd(c, (q) => {
    if (q.adv) return { ...q, adv: false };
    const keep = q.armed[q.foc] ? q.foc : q.armed.indexOf(true);
    return { ...q, adv: true, armed: q.armed.map((_, i) => i === keep) };
  });
  const armedAny = (u: Unit) => u.armed.some(Boolean);
  // engine state per beat-FX unit 0…7: slots of FX unit 1 (0…2) and 2 (3…5), TweakFX flangers (6, 7)
  type Want = { on: boolean; type: number; time: number; depth: number; target: number; bpm: number; deck: number };
  const wants: Want[] = Array.from({ length: 8 }, (_, e): Want => {
    if (e < 6) {
      const c = Math.floor(e / 3), k = e % 3, u = units[c];
      return { on: live(c) && (u.on || u.hold) && u.armed[k], type: u.types[k], time: fxTime(u.types[k], u.beats[k]), depth: u.depths[k], target: 1 << c, bpm: mBpm[c], deck: c };
    }
    const c = e - 6;
    return { on: live(c) && twMode(c) === 3 && flgPos[c] !== 0, type: 6, time: flgPos[c] < 0 ? 16 : 2, depth: Math.abs(flgPos[c]), target: 1 << c, bpm: 0, deck: -1 };
  });
  const lastKey = useRef<string[]>(Array(8).fill("off"));
  const engKey = JSON.stringify(wants.map((w) => (w.on ? w : null)));
  useEffect(() => {
    wants.forEach((w, e) => {
      const key = w.on ? JSON.stringify(w) : "off";
      if (key === lastKey.current[e]) return;
      lastKey.current[e] = key;
      if (!w.on) { set("beat_fx_on", e, 0); return; }
      for (const [id, x] of Object.entries(FX_SUB_DEF)) set(id, e, x);
      set("beat_fx_type", e, w.type); set("beat_fx_time", e, w.time); set("beat_fx_depth", e, w.depth); set("beat_fx_bands", e, 7); set("beat_fx_target", e, w.target);
      set("beat_fx_unit_bpm", e, w.bpm); set("beat_fx_tempo_deck", e, w.deck); set("beat_fx_on", e, 1);
    });
  }, [engKey]);

  // ---- LOOP section ----
  const [loopIdx, setLoopIdx] = useState([7, 7]);   // 4 beats
  const [inPt, setInPt] = useState<(number | null)[]>([null, null]);
  useEffect(() => setInPt((a) => [null, a[1]]), [ids[0]]);
  useEffect(() => setInPt((a) => [a[0], null]), [ids[1]]);
  const loopTurn = (c: number, d: number) => {
    if (sh()) {   // SHIFT + turn = KEY (needs key shift on the deck)
      const k = clampN(v("key_shift", c, 0) + d, -12, 12);
      set("key_shift", c, k); flash(c, "KEY", `${k > 0 ? "+" : ""}${k}`); return;
    }
    const i = clampN(loopIdx[c] + d, 0, LOOPS.length - 1);
    setLoopIdx((a) => a.map((x, j) => (j === c ? i : x)));
    const dd = dk(c), b = fpb(c);
    if (dd?.loop_active && b > 0) { const s = dd.loop_start_s * sr(c); loopSet(c, s, s + LOOPS[i] * b); }
    flash(c, "LOOP", `${frac(LOOPS[i])} BEAT${LOOPS[i] > 1 ? "S" : ""}`);
  };
  const loopPress = (c: number) => {
    if (sh()) {   // SHIFT + press = KEY SYNC to the opposite deck
      used();
      const mine = details[c]?.summary?.camelot, other = details[1 - c]?.summary?.camelot;
      const st = keySyncShift(mine, other);
      if (st == null) { notify("KEY SYNC: the key of one of the tracks is not known", "warn"); return; }
      set("key_shift", c, st); flash(c, "KEY SYNC", `${st > 0 ? "+" : ""}${st}`); return;
    }
    const d = dk(c);
    if (d?.loop_active) tr(c, { action: "loop_exit" }); else tr(c, { action: "loop", beats: LOOPS[loopIdx[c]] });
  };
  const inOut = (c: number) => {
    const d = dk(c), r = sr(c), p = pos(c), s = sh();
    if (s) used();
    if (d?.loop_active) {
      const a = d.loop_start_s * r, b = d.loop_end_s * r;
      if (s) { if (p > a) loopSet(c, a, p); } else if (p < b) loopSet(c, p, b);
      return;
    }
    const a = inPt[c];
    if (a == null) setInPt((x) => x.map((q, i) => (i === c ? p : q)));
    else { if (p > a) loopSet(c, a, p); setInPt((x) => x.map((q, i) => (i === c ? null : q))); }
  };

  // ---- pad modes ----
  const [mode, setMode] = useState<Mode[]>(["cue", "cue"]);
  const upd = <T,>(fn: React.Dispatch<React.SetStateAction<T[]>>, c: number, val: NoInfer<T>) => fn((a) => a.map((x, i) => (i === c ? val : x)));
  const [pitchRange, setPitchRange] = useState([1, 1]);
  const [pitchCue, setPitchCue] = useState<(number | null)[]>([null, null]);
  // SAVED LOOP slots: stored with the track in the library as memory loops (loop_end_frame set), so they persist like the
  // software's saved loops. A slot keeps the loop stored on it this session; loops already in the track fill the free
  // slots in track order.
  const [loopPads, setLoopPads] = useState<(string | null)[][]>([Array(8).fill(null), Array(8).fill(null)]);
  useEffect(() => setLoopPads((a) => a.map((x, i) => (i === 0 ? Array(8).fill(null) : x))), [ids[0]]);
  useEffect(() => setLoopPads((a) => a.map((x, i) => (i === 1 ? Array(8).fill(null) : x))), [ids[1]]);
  const savedLoops = (c: number): (CueInfo | undefined)[] => {
    const loops = (details[c]?.cues ?? []).filter((q) => q.role === "memory" && q.origin === "user" && q.loop_end_frame != null);
    const out = loopPads[c].map((id) => (id ? loops.find((q) => q.id === id) : undefined));
    const free = loops.filter((q) => !out.includes(q));
    return out.map((q) => q ?? free.shift());
  };
  const [domain, setDomain] = useState([2, 2]);
  const [secLoop, setSecLoop] = useState([false, false]);   // SLICER LOOP set the section loop
  const [padHeld, setPadHeld] = useState<{ c: number; k: number; kind: Mode; own?: boolean; at: number } | null>(null);

  const pickMode = (c: number, i: number) => {
    const g = GROUPS[i], cur = mode[c];
    let next: Mode;
    if (sh()) {
      used();
      if (g[2] === "platter") { notify(NA(MODE_NA.platter!), "warn"); return; }
      next = g[2];
    } else next = cur === g[0] ? g[1] : g[0];
    if (padHeld?.c === c) padUp(c, padHeld.k);
    if (cur === "sloop" && next !== "sloop" && secLoop[c]) { tr(c, { action: "loop_exit" }); upd(setSecLoop, c, false); }
    upd(setMode, c, next);
    flash(c, MODE_NAME[next], MODE_NA[next] ? "not available" : next === "pitch" ? PITCH_RANGE[pitchRange[c]] : next === "slicer" || next === "sloop" ? `${DOMAINS[domain[c]]} BEATS` : "");
  };

  const slices = (c: number) => {
    const beatsArr = details[c]?.grid?.beats ?? [];
    if (!dk(c)?.grid_valid || beatsArr.length < 2) return null;
    const p = pos(c), dom = DOMAINS[domain[c]];
    let bi = 0;
    while (bi + 1 < beatsArr.length && beatsArr[bi + 1] <= p) bi++;
    const start = bi - (bi % dom), per = dom / 8;
    return { start, per, beats: beatsArr, dom, cur: Math.floor((bi - start) / per) };
  };

  const padLabel = (c: number, k: number): string => {
    const m = mode[c];
    switch (m) {
      case "cue": return `HOT CUE ${k + 1}`;
      case "pitch": { const s = PITCH[pitchRange[c]][k]; return `${s > 0 ? "+" : ""}${s} ST`; }
      case "roll": return `ROLL ${frac(ROLLS[k])}`;
      case "saved": return `SAVED LOOP ${k + 1}`;
      case "transport": return TRANSPORT[k];
      case "slicer": case "sloop": return `SLICE ${k + 1}`;
      default: return MODE_NAME[m];
    }
  };

  const padDown = (c: number, k: number) => {
    const d = dk(c), m = mode[c], asset = d?.asset_id, r = sr(c);
    switch (m) {
      case "cue": {
        if (!asset) return;
        const hc = hot(c)[k];
        if (hc && sh()) { used(); api.deleteCue(hc.id).then(() => loadDetail(c)).catch((e) => notify(errText(e), "err")); }
        else if (hc) tr(c, { action: "seek", frame: hc.frame });
        else api.setHotcue(asset, k, Math.round(pos(c))).then(() => loadDetail(c)).catch((e) => notify(errText(e), "err"));
        return;
      }
      case "pitch": {
        const hs = hot(c);
        if (sh()) { used(); if (hs[k]) { upd(setPitchCue, c, k); flash(c, "PITCH PLAY", `CUE ${k + 1}`); } return; }
        const slot = pitchCue[c] ?? hs.findIndex(Boolean), hc = slot >= 0 ? hs[slot] : undefined;
        if (!hc) return;
        set("key_shift", c, PITCH[pitchRange[c]][k]);
        tr(c, { action: "seek", frame: hc.frame });
        if (!d?.playing) tr(c, { action: "play", quantize: false });
        return;
      }
      case "roll": {
        const own = !d?.slip;
        if (own) tr(c, { action: "slip", on: true });
        tr(c, { action: "loop", beats: ROLLS[k] });
        setPadHeld({ c, k, kind: m, own, at: Date.now() });
        return;
      }
      case "saved": {   // manual: set an auto loop, press a pad to store; press again to delete; SHIFT + pad triggers
        const all = savedLoops(c), lp = all[k];
        const setSlot = (id: string | null) => setLoopPads((a) => a.map((x, i) => (i === c ? x.map((y, j) => (j === k ? id : y)) : x)));
        if (sh()) { used(); if (lp) { const on = d?.loop_active && Math.abs(d.loop_start_s * r - lp.frame) < r * 0.01; if (on) tr(c, { action: "loop_exit" }); else loopSet(c, lp.frame, lp.loop_end_frame!); } return; }
        if (!asset) return;
        if (lp) { setSlot(null); api.deleteCue(lp.id).then(() => loadDetail(c)).catch((e) => notify(errText(e), "err")); }
        else if (d?.loop_active) {
          const a = Math.round(d.loop_start_s * r), b = Math.round(d.loop_end_s * r);
          if (b <= a + 16) return;
          const dup = all.findIndex((q) => q && Math.abs(q.frame - a) <= r / 1000 && Math.abs((q.loop_end_frame ?? 0) - b) <= r / 1000);
          if (dup >= 0) { flash(c, "SAVED LOOP", `already in ${dup + 1}`); return; }
          api.addMemoryCue(asset, a, b).then((q) => { setSlot(q.id); loadDetail(c); }).catch((e) => notify(errText(e), "err"));
        }
        return;
      }
      case "transport": {
        if (k === 0) tr(c, d?.playing ? { action: "pause" } : { action: "play", quantize: false });
        else if (k === 1) { tr(c, { action: "cue_down" }); setPadHeld({ c, k, kind: m, at: Date.now() }); }
        else if (k === 2) { tr(c, { action: "sync", on: sh() ? false : !d?.sync }); if (sh()) used(); }
        else if (k === 3) tr(c, { action: "keylock", on: !d?.keylock });
        else if (k === 4 || k === 5) { tr(c, { action: "nudge", amount: k === 4 ? -0.04 : 0.04 }); setPadHeld({ c, k, kind: m, at: Date.now() }); }
        else if (k === 6) { const own = !d?.slip; if (own) tr(c, { action: "slip", on: true }); tr(c, { action: "reverse", on: true }); setPadHeld({ c, k, kind: m, own, at: Date.now() }); }
        else tr(c, { action: "reverse", on: !d?.reverse });
        return;
      }
      case "slicer": {
        const s = slices(c);
        if (!s) return;
        const a = s.start + k * s.per, b = a + s.per;
        if (b >= s.beats.length) return;
        const own = !d?.slip;
        if (own) tr(c, { action: "slip", on: true });
        loopSet(c, s.beats[a], s.beats[b]);
        setPadHeld({ c, k, kind: m, own, at: Date.now() });
        return;
      }
      case "sloop": {
        const s = slices(c);
        if (!s) return;
        const a = s.start + k * s.per, end = s.start + s.dom;
        if (end >= s.beats.length) return;
        if (!secLoop[c] || !d?.loop_active) { loopSet(c, s.beats[s.start], s.beats[end]); upd(setSecLoop, c, true); }
        tr(c, { action: "seek", frame: Math.round(s.beats[a]) });
        return;
      }
      default: return;
    }
  };
  function padUp(c: number, k: number) {
    if (!padHeld || padHeld.c !== c || padHeld.k !== k) return;
    const h = padHeld;
    if (h.kind === "roll" || h.kind === "slicer") { tr(c, { action: "loop_exit" }); if (h.own) tr(c, { action: "slip", on: false }); }
    if (h.kind === "transport") {
      if (k === 1) tr(c, { action: "cue_up" });
      if (k === 4 || k === 5) tr(c, { action: "nudge", amount: 0 });
      if (k === 6) { tr(c, { action: "reverse", on: false }); if (h.own) tr(c, { action: "slip", on: false }); }
    }
    setPadHeld(null);
  }
  const padState = (c: number, k: number): { col: string; lit?: boolean; off?: boolean; blink?: boolean; why?: string; note?: string } => {
    const d = dk(c), m = mode[c], isHeld = padHeld?.c === c && padHeld.k === k;
    if (MODE_NA[m]) return { col: "#8a8d93", off: true, why: MODE_NA[m] };
    switch (m) {
      case "cue": { const h = hot(c)[k]; return h ? { col: HOT[k], lit: true } : { col: HOT[k], off: true, note: `HOT CUE ${k + 1}: empty — press to set (SHIFT + pad deletes a set cue)` }; }
      case "pitch": {
        const hs = hot(c), slot = pitchCue[c] ?? hs.findIndex(Boolean), s = PITCH[pitchRange[c]][k];
        if (slot < 0 || !hs[slot]) return { col: "#7a6bff", off: true, note: "Pitch Play needs a hot cue (set one in HOT CUE mode)" };
        return { col: s === 0 ? "#f4f8fa" : "#7a6bff", lit: s === 0 || v("key_shift", c, 0) === s };
      }
      case "roll": return { col: "#46c6ff", lit: isHeld };
      case "saved": {
        const lp = savedLoops(c)[k];
        const on = !!lp && !!d?.loop_active && Math.abs(d.loop_start_s * sr(c) - lp.frame) < sr(c) * 0.01;
        return { col: "#3bff6a", lit: on || !!lp, off: !lp, blink: on, note: lp ? `SAVED LOOP ${k + 1}: press = delete, SHIFT + press = play` : `SAVED LOOP ${k + 1}: empty — set an auto loop, then press` };
      }
      case "transport": {
        const st = [!!d?.playing, isHeld, !!d?.sync, !!d?.keylock, isHeld, isHeld, isHeld, !!d?.reverse][k];
        return { col: ["#3bff6a", "#ffb23b", "#3b8bff", "#ff3b3b", "#f4f8fa", "#f4f8fa", "#ff8a1f", "#ff8a1f"][k], lit: st };
      }
      case "slicer": case "sloop": {
        const s = slices(c);
        return s ? { col: m === "sloop" ? "#ff8a1f" : "#ff4a4a", lit: isHeld || s.cur === k } : { col: "#ff4a4a", off: true, note: "Slicer needs a track with a beat grid" };
      }
      default: return { col: "#8a8d93", off: true };
    }
  };
  const param = (c: number, dir: -1 | 1) => {
    const m = mode[c], s = sh(), d = dk(c), r = sr(c);
    if (s) used();
    switch (m) {
      case "pitch":
        if (s) { notify(`PARAMETER 2 has no function in PITCH PLAY mode`, "warn"); return; }
        upd(setPitchRange, c, clampN(pitchRange[c] + dir, 0, 2)); flash(c, "PITCH PLAY", PITCH_RANGE[clampN(pitchRange[c] + dir, 0, 2)]); return;
      case "slicer": case "sloop": {
        if (s) { notify(`PARAMETER 2 has no function in ${MODE_NAME[m]} mode`, "warn"); return; }
        const i = clampN(domain[c] + dir, 0, DOMAINS.length - 1);
        upd(setDomain, c, i); flash(c, MODE_NAME[m], `${DOMAINS[i]} BEATS`);
        if (m === "sloop" && secLoop[c]) { tr(c, { action: "loop_exit" }); upd(setSecLoop, c, false); }
        return;
      }
      case "saved":
        if (d?.loop_active) { const a = d.loop_start_s * r, len = (d.loop_end_s - d.loop_start_s) * r; if (s) loopSet(c, a + dir * len, a + dir * len + len); else loopSet(c, a, a + len * (dir > 0 ? 2 : 0.5)); }
        return;
      default: return;
    }
  };
  const paramWhy = (c: number) => {
    const m = mode[c];
    if (!live(c)) return "channel not in use";
    if (m === "cue") return "Flip (DJ-software expansion) — the Flip play / record / loop / on-off parameters";
    if (m === "sampler") return "the software sampler (not built)";
    return MODE_NA[m];
  };
  const paramNote = (c: number) => ({ pitch: "PARAMETER 1 ◀ ▶: pitch range DOWN / MIDDLE / UP", slicer: "PARAMETER 1 ◀ ▶: slicer domain 2…32 beats", sloop: "PARAMETER 1 ◀ ▶: slicer domain 2…32 beats",
    saved: "PARAMETER 1 ◀ ▶: halve / double the active loop; PARAMETER 2 (SHIFT): move it back / forward", roll: "no PARAMETER function in LOOP ROLL mode (fixed 1/32 … 4 beats)",
    transport: "no PARAMETER function in TRANSPORT mode" } as Record<string, string>)[mode[c]];

  // ---- BROWSE / LOAD / BACK ----
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [sel, setSel] = useState(0);
  const fetchTracks = () => api.listTracks("").then((l) => setTracks(Array.isArray(l) ? l : [])).catch((e) => notify(errText(e), "err"));
  useEffect(() => { fetchTracks(); }, []);
  const [browsing, setBrowsing] = useState(false);
  // ---- SETUP UTILITY (manual p. 18; on the unit: power on while holding SHIFT + BACK). Here SHIFT + BACK opens it on the FX
  // displays: BROWSE turn = item, push = edit / confirm, turn while editing = value, BACK = leave. ----
  type UItem = { name: string; opts?: string[]; get?: () => number; put?: (i: number) => void; na?: string };
  const [ut, setUt] = useState({ open: false, item: 0, edit: false });
  const UTIL: UItem[] = [
    { name: "MASTER OUTPUT", opts: ["STEREO", "MONO"], get: () => (v("master_mono", 0, 0) > 0.5 ? 1 : 0), put: (i) => set("master_mono", 0, i) },
    { name: "MASTER LIMITER", opts: ATT_DB.map((a) => `${a} dB`), get: () => Math.max(0, ATT_DB.findIndex((a) => Math.abs(a - v("master_att", 0, 0)) < 0.5)), put: (i) => set("master_att", 0, ATT_DB[i]) },
    { name: "FADER SETTINGS", na: "fader cut-in (0.0–3.2 mm): the engine's faders have no cut-in setting" },
    { name: "FX FADER CONTROL", opts: ["SLOT 1", "SLOTS 1-3"], get: () => fxFader, put: (i) => { setFxFader(i); try { localStorage.setItem(FXF_KEY, String(i)); } catch { /* */ } } },
    { name: "USB OUT SETTINGS", na: "the unit's USB audio routing: SUBMOTIF uses its own audio outputs" },
    { name: "FILTER RESO", na: "the engine's single colour parameter is shared with BITCRUSH and WHITE NOISE" },
    { name: "TLKOVR L", na: "microphone talkover" }, { name: "ISO XOVR", na: "the channel-EQ crossovers are fixed by the active EQ profile" },
    { name: "SHIFT LOCK", na: "the on-screen SHIFT key already latches" }, { name: "VELOCITY SENS", na: "pads of the on-screen unit have no pressure" }, { name: "PAD SENS", na: "pads of the on-screen unit have no pressure" },
    { name: "MIC BTH", na: "microphone input" }, { name: "MIC LOW CUT", na: "microphone input" }, { name: "AUX GAIN COMP", na: "AUX input" },
    { name: "LED CHECK", na: "hardware LEDs" }, { name: "FACTORY RESET", na: "hardware settings memory" }, { name: "FW UPDATE", na: "hardware firmware" }, { name: "ABOUT", na: "hardware firmware" },
  ];
  const utStep = (d: number) => {
    if (!ut.edit) { setUt((q) => ({ ...q, item: clampN(q.item + d, 0, UTIL.length - 1) })); return; }
    const it = UTIL[ut.item];
    if (it.opts && it.get && it.put) it.put(clampN(it.get() + d, 0, it.opts.length - 1));
  };
  const utPress = () => {
    const it = UTIL[ut.item];
    if (!ut.edit && it.na) { notify(NA(it.na), "warn"); return; }
    setUt((q) => ({ ...q, edit: !q.edit }));
  };
  const browseTurn = (d: number) => {
    if (ut.open) { utStep(d); return; }
    const s = sh();
    if (s) used();
    const i = clampN(sel + d * (s ? 10 : 1), 0, Math.max(0, tracks.length - 1));
    setSel(i); setBrowsing(true);
    if (!tracks.length) fetchTracks();
  };
  const load = (c: number) => {
    if (sh()) { used(); notify(NA("FOCUS PC: a second computer on USB port B"), "warn"); return; }
    const tk = tracks[sel];
    if (!tk || !live(c)) { setBrowsing(true); return; }
    if (dk(c)?.playing) { notify(`Deck ${c + 1} is playing — pause it before loading`, "warn"); return; }
    api.loadDeck(c, tk.id).then(() => notify(`Loaded “${tk.title}” on deck ${c + 1}`, "ok")).catch((e) => notify(errText(e), "err"));
    setBrowsing(false);
  };
  const back = () => {
    if (sh()) { used(); setBrowsing(false); setOv([null, null]); setUt((q) => ({ open: !q.open, item: 0, edit: false })); return; }
    if (ut.open) { setUt((q) => (q.edit ? { ...q, edit: false } : { ...q, open: false })); return; }
    setBrowsing(false); setOv([null, null]);
  };

  // ---- rendering helpers ----
  const pk = (c: number) => (live(c) ? dk(c)?.peak ?? 0 : 0);
  const fxUnit = (c: number) => {
    const o = (p: number) => (c ? MP(p) : p), u = units[c];
    const fxKeys = [402, 492, 585];
    return (
      <g key={`fx${c}`} role="group" aria-label={`FX unit ${c + 1}`}>
        {fxKeys.map((px, k) => (
          <Btn key={k} x={X(px + (c ? 813 : 0)) - L(22)} y={Y(286)} w={L(44)} h={L(44)} col={CYAN} lines={["FX", `${k + 1}`]} size={2.7} aria={`FX unit ${c + 1} FX ${k + 1}`}
            lit={u.armed[k] || (selecting?.c === c && selecting.k === k)} blink={selecting?.c === c && selecting.k === k}
            note={`FX ${k + 1} (${FXN[u.types[k]]}): press to arm / disarm (Multi view: up to three slots at once; Advanced view: one), hold + turn BEATS (or long-press, then turn BEATS; push BEATS to finish) to choose the effect; SHIFT: ${["BANK A preset", "BANK B preset", "SAVE to BANK A"][k]}`}
            onDown={() => fxKeyDown(c, k)} onUp={() => fxKeyUp(c, k)} />
        ))}
        <SFader x={X(o(426)) - 0.8} y={Y(388)} w={1.6} h={L(108)} tickSide="none" capw={L(66)} caph={L(26)} capFill="url(#rel-fcap)" capLine="#e8eaec" slotFill="#050506"
          aria={`FX unit ${c + 1} level / depth`} value={u.depths[0]} min={0} max={1} def={0.5} format={(y) => `${Math.round(y * 100)}%${fxAll ? " (slots 1–3)" : " (slot 1)"}`}
          onChange={(y) => uUpd(c, (q) => ({ ...q, depths: q.depths.map((d, i) => (fxAll || i === 0 ? y : d)) }))} />
        <Encoder x={X(o(558))} y={Y(440)} r={L(30)} aria={`FX unit ${c + 1} beats`} text={`${fxTimeText(u.types[u.foc], u.beats[u.foc])} (FX ${u.foc + 1}) · ${fxBpm(c).toFixed(1)} BPM${mBpm[c] > 0 ? " (TAP)" : " (AUTO)"}`}
          onStep={(d) => beats(c, d)} onPress={() => { if (selecting?.c === c) { setSelecting(null); setOv((o) => o.map((x, i) => (i === c ? null : x))); return; } if (sh()) { used(); setBpmOf(c, 0); tapTimes.current[c] = []; flash(c, "FX BPM", "AUTO"); } }} />
        <Btn x={X(o(428)) - L(32)} y={Y(564)} w={L(64)} h={L(48)} col={CYAN} label="ON" size={3} lit={u.on}
          aria={`FX unit ${c + 1} on`} note="ON: FX unit on / off (every armed FX 1–3 sounds, chained in slot order); SHIFT + ON: MODE — Multi / Advanced view (Advanced = one effect)"
          onClick={() => { if (sh()) { used(); toggleView(c); return; } uUpd(c, (q) => ({ ...q, on: !q.on })); }} />
        <Btn x={X(o(556)) - L(32)} y={Y(564)} w={L(64)} h={L(48)} col={CYAN} label="HOLD" size={3} lit={u.hold}
          aria={`FX unit ${c + 1} hold`} note="HOLD: the FX unit is on while held; SHIFT + HOLD: TAP this FX unit's tempo"
          onDown={() => { if (sh()) { used(); tap(c); return; } uUpd(c, (q) => ({ ...q, hold: true })); }} onUp={() => uUpd(c, (q) => (q.hold ? { ...q, hold: false } : q))} />
        {/* loop section */}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const xs = [422, 450, 478, 506, 534, 562], L0 = LOOPS[loopIdx[c]], top = L0 >= 1, idx = top ? Math.round(Math.log2(L0)) : Math.round(-Math.log2(L0));
          const on = live(c) && idx === i, act = on && !!dk(c)?.loop_active;
          return <rect key={i} x={X(xs[i] + (c ? 816 : 0)) - L(11)} y={Y(654)} width={L(22)} height={L(8)} rx={0.9} fill={on ? "#ffd27a" : "#4a3f28"}
            style={act ? { filter: "drop-shadow(0 0 1px #ffd27a)" } : on ? undefined : undefined} opacity={on && !act ? 0.85 : 1} />;
        })}
        {(() => { const L0 = LOOPS[loopIdx[c]], up = L0 >= 1, dn = L0 <= 1; const xx = X(o(593)); return <g style={{ pointerEvents: "none" }}>
          <rect x={xx - 1.2} y={Y(648)} width={2.4} height={0.7} fill={up ? "#f4f6f8" : "#3c3d41"} /><rect x={xx - 1.2} y={Y(652)} width={2.4} height={0.7} fill={up ? "#f4f6f8" : "#3c3d41"} />
          <rect x={xx - 1.2} y={Y(662)} width={1} height={1} fill={dn ? "#f4f6f8" : "#3c3d41"} /><rect x={xx + 0.2} y={Y(662)} width={1} height={1} fill={dn ? "#f4f6f8" : "#3c3d41"} /></g>; })()}
        <Encoder x={X(o(428))} y={Y(737)} r={L(31)} aria={`Deck ${c + 1} loop size / set`}
          text={`${frac(LOOPS[loopIdx[c]])} beats${dk(c)?.loop_active ? " (loop on)" : ""}; key ${v("key_shift", c, 0) > 0 ? "+" : ""}${v("key_shift", c, 0)}`}
          onStep={(d) => live(c) && loopTurn(c, d)} onPress={() => live(c) && loopPress(c)} />
        <Btn x={X(o(557)) - L(32)} y={Y(714)} w={L(64)} h={L(46)} col={YEL} label="IN / OUT" size={2.6} lit={!!dk(c)?.loop_active || inPt[c] != null} blink={inPt[c] != null && !dk(c)?.loop_active}
          aria={`Deck ${c + 1} loop in / out`} note="IN/OUT: 1st press = loop in (blinks), 2nd = loop out (lit); with a loop: press = move the in point here, SHIFT + press = OUT (move the out point here)"
          onClick={() => inOut(c)} why={live(c) ? undefined : "channel not in use"} />
      </g>
    );
  };

  const strip = (c: number) => {
    const o = (p: number) => (c ? MP(p) : p), x = X(o(685));
    const by = (id: string) => profile.bands.find((b) => b.control === id);
    const bands = [by("eq_hi"), midBand(profile.bands), by("eq_lo")];
    const tw = twVal(c), tm = TW[twMode(c)];
    const ringR = L(53), ang = -135 + ((tw + 1) / 2) * 270;
    const arc = (a0: number, a1: number) => {
      const p0 = rad(Math.min(a0, a1)), p1 = rad(Math.max(a0, a1));
      return `M${x + ringR * Math.cos(p0)} ${Y(735) + ringR * Math.sin(p0)}A${ringR} ${ringR} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${x + ringR * Math.cos(p1)} ${Y(735) + ringR * Math.sin(p1)}`;
    };
    return (
      <g key={`ch${c}`} role="group" aria-label={`Channel ${c + 1}`}>
        <Switch x={X(o(c ? 770 : 755))} y={Y(158)} w={L(15)} h={L(54)} n={4} pos={0} aria={`Channel ${c + 1} source`} values={["USB A", "PHONO", "LINE", "USB B"]}
          why="input selector (USB A / PHONO / LINE / USB B): each channel plays its SUBMOTIF deck" />
        <EKnob x={x} y={Y(197)} r={L(31)} ring="#55585d" aria={`Channel ${c + 1} gain`} value={kp(v("trim", c, 0), -24, 12)} min={0} max={1} def={0.5}
          format={(p) => dbFmt(kc(p, -24, 12))} {...(live(c) ? { onChange: (p: number) => set("trim", c, kc(p, -24, 12)) } : na)} />
        {["HIGH", "MID", "LOW"].map((l, i) => {
          const y = Y([330, 468, 602][i]), b = bands[i];
          if (!b) return <EKnob key={l} x={x} y={y} r={L(31)} ring="#d8dbde" aria={`Channel ${c + 1} ${l}`} value={0.5} min={0} max={1} def={0.5} disabled title={NA("this EQ band in the active EQ profile")} />;
          const lo = b.kill ? -26 : b.min;
          return <EKnob key={l} x={x} y={y} r={L(31)} ring="#d8dbde" aria={`Channel ${c + 1} ${l === "LOW" ? "Low" : l === "HIGH" ? "High" : "Mid"}`} value={kp(v(b.control, c, 0), lo, b.max)} min={0} max={1} def={0.5}
            format={(p) => (b.kill && p <= 0.002 ? "kill" : dbFmt(kc(p, lo, b.max)))}
            {...(live(c) ? { onChange: (p: number) => set(b.control, c, b.kill && p <= 0.002 ? -80 : kc(p, lo, b.max)) } : na)} />;
        })}
        {/* TWEAK FX: white knob with the mode-coloured LED ring */}
        <path d={arc(-135, 135)} fill="none" stroke="#0c4a72" strokeWidth={1.6} style={{ pointerEvents: "none" }} />
        {Math.abs(tw) > 0.001 && <path d={arc(0, ang)} fill="none" stroke={tm.col} strokeWidth={1.6} style={{ pointerEvents: "none", filter: `drop-shadow(0 0 0.8px ${tm.col})` }} />}
        <circle cx={x} cy={Y(735) - ringR} r={0.6} fill={Math.abs(tw) < 0.001 ? tm.col : "#0d3550"} style={{ pointerEvents: "none" }} />
        <SKnob x={x} y={Y(735)} r={L(45)} skirt="#d9dcdf" ring="#9ea2a6" tick="none" face="url(#rel-white)" capFill="url(#rel-white)" capScale={0.95} pointer="#1a1b1d"
          aria={`Channel ${c + 1} TweakFX (${tm.name})`} value={tw} min={-1} max={1} def={0}
          format={(y) => (Math.abs(y) < 0.02 ? "off" : twMode(c) === 0 ? (y < 0 ? `LP ${Math.round(-y * 100)}%` : `HP ${Math.round(y * 100)}%`) : `${tm.name} ${Math.round(Math.abs(y) * 100)}%${twMode(c) === 3 ? (y < 0 ? " slow" : " fast") : ""}`)}
          {...(live(c) ? { onChange: (y: number) => setTw(c, y) } : na)} />
        <circle cx={x} cy={Y(735)} r={L(45) * 0.86} fill="none" stroke="#b3b7bb" strokeWidth={L(45) * 0.14} strokeDasharray=".5 .45" style={{ pointerEvents: "none" }} />
        <Btn x={X(o(795)) - L(33)} y={Y(713)} w={L(66)} h={L(46)} col="#f2f4f6" label="MODE" size={2.8} lit aria={`Channel ${c + 1} TweakFX mode`}
          note={`TweakFX MODE: ${tm.name} — press to cycle FILTER → BITCRUSH → WHITE NOISE → FLANGER (this channel only); SHIFT + MODE: INTERNAL`}
          onClick={() => tweakMode(c)} />
        <Btn x={X(o(798)) - L(23)} y={Y(286)} w={L(46)} h={L(46)} col={CYAN} lines={["SMP", "FX"]} size={2.6} aria={c ? "Unit 2 sampler FX" : "Unit 1 sampler FX"}
          why="the software sampler (not built); SHIFT = AUX FX needs the AUX input" />
        <Btn x={X(o(794)) - L(33)} y={Y(428)} w={L(66)} h={L(48)} col={RED} label={c ? "LOAD ▶" : "◀ LOAD"} size={2.8} aria={`Load deck ${c + 1}`}
          note={`LOAD: load the selected track on deck ${c + 1}; SHIFT: FOCUS PC ${c + 1} (not available)`} onClick={() => load(c)} />
        <SKnob x={X(o(796))} y={Y(557)} r={L(19)} skirt="#0a0a0b" ring="#030304" tick="none" face="url(#rel-knurl)" capFill="url(#rel-cap)" pointer="#e9ecee"
          {...(c ? { aria: "Cue mix", value: v("cue_mix", 0, 0), min: 0, max: 1, def: 0, format: (x: number) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}% master`), onChange: (x: number) => set("cue_mix", 0, x) }
            : { aria: "Cue volume", value: v("cue_db", 0, 0), min: -60, max: 6, def: 0, format: dbFmt, onChange: (x: number) => set("cue_db", 0, x) })} />
      </g>
    );
  };

  const display = (c: number) => {
    const u = units[c], o = ov[c], x0 = c ? MP(593) : 392;
    const arm = u.armed.indexOf(true), name = arm >= 0 ? FXN[u.types[arm]] : "—", running = (u.on || u.hold) && armedAny(u);
    const uit = UTIL[ut.item], uval = uit.opts && uit.get ? uit.opts[uit.get()] : "—";
    const S = { row: { display: "flex", justifyContent: "space-between", alignItems: "baseline", whiteSpace: "nowrap" } as const };
    const sel0 = tracks[sel];
    let body: ReactNode;
    if (o) body = <><div style={{ fontSize: 4.4, fontWeight: 700 }}>{o.a}</div><div style={{ fontSize: 4.4 }}>{o.b}</div></>;
    else if (ut.open) body = c === 0
      ? <><div style={{ ...S.row, fontSize: 2.6, color: "#9aa3a8" }}><span>SETUP {ut.item + 1}/{UTIL.length}</span><span>{ut.edit ? "EDIT" : ""}</span></div>
        <div style={{ fontSize: 3.6, fontWeight: 700, whiteSpace: "nowrap" }}>{uit.name}</div>
        <div style={{ fontSize: 3.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={uit.na ? NA(uit.na) : undefined}>{uit.na ? "n/a (hardware)" : `${ut.edit ? "◀ " : ""}${uval}${ut.edit ? " ▶" : ""}`}</div></>
      : <><div style={{ fontSize: 2.6, color: "#9aa3a8" }}>SETUP UTILITY</div><div style={{ fontSize: 2.6 }}>BROWSE: item · push: edit</div><div style={{ fontSize: 2.6 }}>BACK: leave</div></>;
    else if (browsing) body = <><div style={{ fontSize: 2.6, color: "#9aa3a8" }}>BROWSE {tracks.length ? `${sel + 1}/${tracks.length}` : ""}</div>
      <div style={{ fontSize: 3.6, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sel0?.title ?? "NO TRACKS"}</div>
      <div style={{ ...S.row, fontSize: 2.6 }}><span style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: "70%" }}>{sel0?.artist ?? ""}</span><span>{sel0?.bpm ? sel0.bpm.toFixed(1) : ""} {sel0?.camelot ?? ""}</span></div></>;
    else if (u.adv) body = <><div style={{ ...S.row, fontSize: 2.6, color: "#9aa3a8" }}><span>ADVANCED · FX {arm >= 0 ? arm + 1 : "–"}</span><span>{u.on || u.hold ? (running ? "ON" : "—") : "OFF"}</span></div>
      <div style={{ fontSize: 4.2, fontWeight: 700, whiteSpace: "nowrap" }}>{name}</div>
      <div style={{ ...S.row, fontSize: 3 }}><span>{fxBpm(c).toFixed(1)}{mBpm[c] > 0 ? "T" : ""}</span><span>{fxTimeText(u.types[u.foc], u.beats[u.foc])}</span></div></>;
    else body = <><div style={{ ...S.row, fontSize: 3.3, fontWeight: 700 }}>{u.types.map((ty, k) => <span key={k} style={{ padding: "0 0.4px", background: u.armed[k] ? "#e8ecef" : "transparent", color: u.armed[k] ? "#050506" : "#e8ecef" }}>{FXA[ty]}</span>)}</div>
      <div style={{ ...S.row, fontSize: 3 }}><span>{fxBpm(c).toFixed(1)}{mBpm[c] > 0 ? "T" : ""} BPM</span><span>{fxTimeText(u.types[u.foc], u.beats[u.foc])}</span></div>
      <div style={{ ...S.row, fontSize: 2.5, color: "#9aa3a8" }}><span>{MODE_NAME[mode[c]]}</span><span>{u.on || u.hold ? (running ? "FX ON" : "FX —") : `D ${Math.round(u.depths[0] * 100)}`}</span></div></>;
    return (
      <SScreen x={X(x0)} y={Y(128)} w={L(201)} h={L(112)}>
        <div role="status" aria-label={`FX unit ${c + 1} display`} style={{ width: "100%", height: "100%", boxSizing: "border-box", padding: "1.4px 1.8px", color: "#e8ecef", fontFamily: "'Courier New',ui-monospace,monospace",
          letterSpacing: 0.15, display: "flex", flexDirection: "column", justifyContent: "center", gap: 0.9, textAlign: o ? "center" : "left", position: "relative",
          background: "radial-gradient(circle at 0.4px 0.4px, rgba(255,255,255,0.035) 0.25px, transparent 0.3px) 0 0 / 0.8px 0.8px, #08090a" }}>
          {body}
          {shift && <div style={{ position: "absolute", right: 1.2, top: 0.6, fontSize: 2.2, color: "#9aa3a8" }}>SHIFT</div>}
        </div>
      </SScreen>
    );
  };

  const pads = (c: number) => {
    const xs = c ? [986, 1114, 1242, 1370] : [428, 556, 685, 813];
    return (
      <g key={`pads${c}`} role="group" aria-label={`Deck ${c + 1} pads, ${MODE_NAME[mode[c]]} mode`}>
        {xs.map((px, i) => [0, 1].map((r) => {
          const k = r * 4 + i, st = padState(c, k);
          return <Pad key={`${i}${r}`} x={X(px) - L(53)} y={Y([817, 945][r])} s={L(106)} col={st.col} lit={st.lit} off={st.off} blink={st.blink}
            aria={`Deck ${c + 1} pad ${k + 1}: ${padLabel(c, k)}`} why={live(c) ? st.why : "channel not in use"} note={st.note ?? `${MODE_NAME[mode[c]]}: ${padLabel(c, k)}`}
            onDown={() => padDown(c, k)} onUp={() => padUp(c, k)} />;
        }))}
        {xs.map((px, i) => {
          const g = GROUPS[i], m = mode[c], mine = g.includes(m);
          return <Btn key={i} x={X(px) - L(52)} y={Y(1102)} w={L(104)} h={L(36)} col={CYAN} label={MODE_KEYS[i]} size={3} lit={mine} blink={mine && m === g[1]}
            aria={`Deck ${c + 1} ${MODE_KEYS[i]} mode`} note={`${MODE_KEYS[i]}: press = ${MODE_NAME[g[0]]}, press again = ${MODE_NAME[g[1]]} (blinks), SHIFT + press = ${MODE_NAME[g[2]]}`}
            onClick={() => pickMode(c, i)} why={live(c) ? undefined : "channel not in use"} />;
        })}
        {(c ? [1340, 1404] : [397, 462]).map((px, k) => {
          const why = paramWhy(c);
          return <Btn key={k} x={X(px) - L(22)} y={Y(1168)} w={L(44)} h={L(36)} col={PINK} label={k === 0 ? "◀" : "▶"} size={3.2} aria={`Deck ${c + 1} parameter ${k === 0 ? "left" : "right"}`}
            why={why} note={paramNote(c)} onClick={() => param(c, k === 0 ? -1 : 1)} />;
        })}
      </g>
    );
  };

  const vu = (px: number, peak: number, label: string, blue: boolean) => {
    const db = 20 * Math.log10(Math.max(peak, 1e-6));
    return (
      <g role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, -60))}>
        {VU.map((th, i) => {
          const on = db >= th, col = i === 5 ? (blue ? "#86a5e0" : "#8aa8de") : i === 4 ? "#f1d983" : "#88c070";
          return <rect key={i} x={X(px) - 0.6} y={Y(1403 - i * 32) - 1.6} width={1.2} height={3.2} rx={0.2} fill={on ? col : mix(col, 0.25, [24, 24, 26])}
            style={on ? { filter: `drop-shadow(0 0 0.6px ${col})` } : undefined} />;
        })}
      </g>
    );
  };

  const xp = v("xf_pos", 0, 0), split = v("output_mode", 0, 0) === 3;
  const fc = v("fader_curve", 0, 0), fcPos = fc === 1 ? 0 : fc === 2 ? 1 : 0.5;
  const xc = v("xf_curve", 0, 0), xcPos = xc === 1 ? 0 : xc === 2 ? 0.5 : 1;
  const FCN = ["slow (soft start)", "linear", "fast (sharp cut-in)"], XCN = ["sharp (scratch / cut)", "constant power", "smooth (long mix)"];

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit">
      <g style={{ fontFamily: FONT }}>
        {display(0)}{display(1)}
        {fxUnit(0)}{fxUnit(1)}
        {strip(0)}{strip(1)}
        {/* master section */}
        <EKnob x={X(900)} y={Y(160)} r={L(31)} ring={BLUE} aria="Master volume" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
        <Switch x={X(873)} y={Y(226)} w={L(55)} h={L(32)} n={2} pos={v("booth_mono", 0, 0) > 0.5 ? 1 : 0} aria="Booth stereo / mono" values={["STEREO", "MONO"]}
          title={`Booth output mode: ${v("booth_mono", 0, 0) > 0.5 ? "MONO" : "STEREO"} — Booth output: interface outputs 5/6`} onPick={(i) => set("booth_mono", 0, i)} />
        <EKnob x={X(900)} y={Y(300)} r={L(31)} aria="Booth volume" value={v("booth_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("booth_db", 0, x)}
          title={`Booth volume: ${dbFmt(v("booth_db", 0, 0))} — Booth output: interface outputs 5/6`} />
        <Encoder x={X(900)} y={Y(452)} r={L(32)} aria="Browse" text={tracks[sel]?.title ?? "library empty"} onStep={browseTurn}
          onPress={() => { if (ut.open) { utPress(); return; } if (sh()) used(); go("library"); }} />
        <Btn x={X(900) - L(24)} y={Y(533)} w={L(48)} h={L(48)} col="#f2f4f6" lines={["⮌", "BACK"]} size={2.5} lit={browsing} aria="Back"
          note="BACK: leave the browse view / the setup utility; SHIFT + BACK: open the setup utility on the FX displays (on the unit it opens at power-on; BROWSE = item, push = edit)" onClick={back} />
        {/* cue channel select slider */}
        <SFader x={X(839)} y={Y(643)} w={L(121)} h={L(4)} horizontal tickSide="none" capw={L(44)} caph={L(63)} capFill="url(#rel-xcap)" capLine="#eceef0" slotFill="transparent"
          aria="Cue channel select" value={cuePos} min={-1} max={1} def={0} centerDetent
          format={(p) => (p < -1 / 3 ? "CH1" : p > 1 / 3 ? "CH2" : "CH1 + CH2")} onChange={setCuePos} />
        <Btn x={X(900) - L(24)} y={Y(713)} w={L(48)} h={L(46)} col="#f2f4f6" label="SHIFT" size={2.5} lit={shift} aria="Shift"
          note="SHIFT: press, then the next control uses its second (grey) function — or hold the computer's Shift key" onClick={() => setShift((s) => !s)} />
        {pads(0)}{pads(1)}
        {/* line faders */}
        {[0, 1].map((c) => (
          <SFader key={c} x={X(c ? MP(693) : 693) - L(3.4)} y={Y(1240)} w={L(6.8)} h={L(167)} tickSide="none" capw={L(81)} caph={L(38)} capFill="url(#rel-fcap)" capLine={BLUE}
            slotFill="#050506" aria={`Fader ${c + 1}${rev[c] ? " (reversed)" : ""}`} value={phys(c)} min={0} max={1} def={rev[c] ? 0 : 1}
            format={() => `${Math.round(v("fader", c, 1) * 100)}%`} onChange={live(c) ? (p) => setPhys(c, p) : undefined} />
        ))}
        {vu(851, pk(0), "Channel 1 level", false)}{vu(888, tel?.master_peak?.[0] ?? 0, "Master level left", true)}
        {vu(912, tel?.master_peak?.[1] ?? 0, "Master level right", true)}{vu(948, pk(1), "Channel 2 level", false)}
        <SFader x={X(814)} y={Y(1571) - 0.5} w={L(171)} h={1} horizontal tickSide="none" capw={L(35)} caph={L(81)} capFill="url(#rel-xcap)" capLine={BLUE} slotFill="transparent"
          aria={`Crossfader position${xfRev ? " (reversed)" : ""}`} value={xp} min={-1} max={1} def={0} centerDetent
          format={(y) => (Math.abs(y) < 0.01 ? "centre" : y < 0 ? `left ${Math.round(-y * 100)}%` : `right ${Math.round(y * 100)}%`)} onChange={(y) => set("xf_pos", 0, y)} />

        {/* ---- front band ---- */}
        <g role="group" aria-label="Front panel">
          {[["Mic volume", 205, 903], ["Mic high", 389, 903], ["Mic echo", 205, 1048], ["Mic low", 389, 1048]].map(([a, x, y]) => (
            <EKnob key={a as string} x={FX(x as number)} y={FY(y as number)} r={FL(45)} ring={a === "Mic volume" || a === "Mic echo" ? undefined : "#55575c"} aria={a as string}
              value={0.5} min={0} max={1} def={0.5} disabled title={NA("microphone input")} />
          ))}
          <Switch x={FX(263)} y={FY(1090)} w={FL(67)} h={FL(37)} n={3} pos={0} aria="Mic off / on / talkover" values={["OFF", "ON", "TLKOVR"]} why="microphone input" />
          {[0, 1].map((c) => (
            <g key={c}>
              <EKnob x={FX(c ? 1128 : 567)} y={FY(1048)} r={FL(45)} ring={BLUE} aria={`Line fader ${c + 1} curve`} value={fcPos} min={0} max={1} def={0.5}
                format={(p) => FCN[p < 1 / 3 ? 0 : p > 2 / 3 ? 2 : 1]} title={`Line fader ${c + 1} curve: ${FCN[fc === 1 ? 0 : fc === 2 ? 2 : 1]} — SUBMOTIF applies one line-fader curve to both channels`}
                onChange={(p) => set("fader_curve", 0, p < 1 / 3 ? 1 : p > 2 / 3 ? 2 : 0)} />
              <Switch x={FX(c ? 1240 : 682)} y={FY(1032)} w={FL(58)} h={FL(32)} n={2} pos={rev[c] ? 1 : 0} aria={`Line fader ${c + 1} reverse`} values={["OFF", "ON"]}
                onPick={live(c) ? () => toggleRev(c) : undefined} why={live(c) ? undefined : "channel not in use"} />
            </g>
          ))}
          <EKnob x={FX(849)} y={FY(1048)} r={FL(45)} ring={BLUE} aria="Crossfader curve" value={xcPos} min={0} max={1} def={0.5}
            format={(p) => XCN[p < 1 / 3 ? 0 : p > 2 / 3 ? 2 : 1]} onChange={(p) => set("xf_curve", 0, p < 1 / 3 ? 1 : p > 2 / 3 ? 0 : 2)} />
          <Switch x={FX(961)} y={FY(1032)} w={FL(58)} h={FL(32)} n={2} pos={xfRev ? 1 : 0} aria="Crossfader reverse" values={["OFF", "ON"]}
            title={`Crossfader reverse (swaps the crossfader sides of channel 1 and 2): ${xfRev ? "ON" : "OFF"}`}
            onPick={() => { set("xf_assign", 0, xfRev ? 1 : 2); set("xf_assign", 1, xfRev ? 2 : 1); }} />
          <EKnob x={FX(1401)} y={FY(903)} r={FL(45)} aria="Sampler volume" value={0.5} min={0} max={1} def={0.5} disabled title={NA("the software sampler (not built)")} />
          <EKnob x={FX(1401)} y={FY(1048)} r={FL(45)} aria="Aux volume" value={0.5} min={0} max={1} def={0.5} disabled title={NA("AUX input")} />
          <Switch x={FX(1530)} y={FY(868)} w={FL(66)} h={FL(37)} n={2} pos={split ? 1 : 0} aria="Headphones split" values={["OFF", "ON"]}
            title={`Headphones SPLIT: ${split ? "ON (cue left, master right)" : "OFF"}`} onPick={(i) => set("output_mode", 0, i ? 3 : 0)} />
        </g>
      </g>
    </Unit>
  );
}
