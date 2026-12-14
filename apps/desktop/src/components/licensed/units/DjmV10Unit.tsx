// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (437.6 × 452.7 mm) six-channel flagship club
// mixer top panel, laid out after the manufacturer's "Part names / Top panel" drawing and product photos. Every control
// behaves as the operating manual describes (behaviour table: scratchpad behaviour/lic-djmv10.md): LPF/HPF filter select
// (blinking) + per-channel/master FILTER knobs, SEND type keys (blinking, press again = off) with SIZE/FEEDBACK, TIME, TONE,
// MASTER MIX + level, COMP, per-channel and master BEAT FX ASSIGN (lit, blinking while BEAT FX is on), BEAT FX selector,
// BEAT ◀ ▶, TAP (tap tempo / hold = AUTO / TIME while held = BPM), FX FREQUENCY, TIME, LEVEL/DEPTH, ON/OFF, the touch
// display (AUTO/TAP, QUANTIZE, effect, beat/parameter, BPM, X-PAD, FADER CURVE SETTING and BPM SETTING pages, and the
// UTILITY (touch and hold ☰) / MY SETTINGS (touch ☰) screens: touch an item, touch a value, OK / CANCEL — items that have an
// engine equivalent only), MASTER ISOLATOR, booth (interface outputs 5/6), PRE EQ, LINK CUE (library preview). The REVERB
// X-PAD moves the engine's wet low-pass (beat_fx_lpf). Hardware the app lacks (mic, MIDI out, external FX / MULTI I/O,
// headphones B / CUE B), channels 5–6 (the engine has four channels) and the input selectors are drawn but disabled with
// the reason; the device-only settings (digital out, mic, MIDI, display, standby, lock, owner setting, USB save / load,
// stored beat FX setting) are not offered.
import { ReactNode, useEffect, useRef, useState } from "react";
import { Label, SFader, SKnob, SMeter, SPush, Unit } from "../../rig/Svg";
import { EqColumn, MixerProps, NA, dbFmt } from "./common";

const W = 437.6, H = 452.7;
const SX = (c: number) => 69.0 + c * 40.04;   // channel strip left edge
const LC = 35.2;                               // left column centre
const INK = "#f0f0f0", ORG = "#f2642c", LINE = "#cfcfd1";
const FY = 330, FH = 48;                       // channel fader slot top / length

// ---------- static panel artwork (mm) ----------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const tx = (x: number, y: number, s: number, t: string, a: "start" | "middle" | "end" = "middle", w = 700, f = INK) =>
  `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${Math.max(s, 2.3)}" fill="${f}" text-anchor="${a}" font-weight="${w}">${esc(t)}</text>`;
const ln = (x1: number, y1: number, x2: number, y2: number, w = 0.35, c = LINE) =>
  `<path d="M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}" stroke="${c}" stroke-width="${w}" fill="none"/>`;
const boxed = (x: number, y: number, s: number, t: string, wd: number) =>
  `<rect x="${(x - wd / 2).toFixed(2)}" y="${(y - s * 0.95).toFixed(2)}" width="${wd}" height="${(s * 1.25).toFixed(2)}" rx=".3" fill="none" stroke="${INK}" stroke-width=".28"/>${tx(x, y, s, t)}`;
const pol = (x: number, y: number, r: number, a: number) => [x + r * Math.sin((a * Math.PI) / 180), y - r * Math.cos((a * Math.PI) / 180)];
/** Knob scale: 11 marks over 270°; ends + centre as short lines, the rest dots (`grow` = dots growing clockwise). */
function scale(x: number, y: number, R: number, grow = false) {
  let s = "";
  for (let k = 0; k <= 10; k++) {
    const a = -135 + k * 27;
    if (k === 0 || (!grow && (k === 5 || k === 10))) {
      const [x1, y1] = pol(x, y, R - 0.5, a), [x2, y2] = pol(x, y, R + 1.1, a);
      s += ln(x1, y1, x2, y2, 0.4, INK);
    } else {
      const [cx, cy] = pol(x, y, R + 0.3, a);
      s += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${grow ? (0.28 + k * 0.085).toFixed(2) : 0.36}" fill="${INK}"/>`;
    }
  }
  return s;
}
const meterSlot = (x: number, y0: number, y1: number) => `<rect x="${x - 2.1}" y="${y0}" width="4.2" height="${y1 - y0}" rx="2.1" fill="#070707" stroke="#8a8a8c" stroke-width=".3"/>`;
const jack = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1d1d1f" stroke="#b9b9bb" stroke-width=".4"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="#050505" stroke="#6d6d70" stroke-width=".3"/>`;
const usbB = (x: number, y: number) => `<rect x="${x - 6.6}" y="${y - 9.6}" width="13.2" height="19.2" rx="1.2" fill="#0b0b0c" stroke="#a9a9ab" stroke-width=".4"/>
<rect x="${x - 4.6}" y="${y - 7.6}" width="9.2" height="13" rx=".8" fill="#020202" stroke="#555" stroke-width=".3"/><path d="M${x - 3} ${y + 2.4}q3 -2.6 6 0" stroke="#777" stroke-width=".35" fill="none"/>
<rect x="${x - 4.6}" y="${y + 6.6}" width="9.2" height="1.4" rx=".3" fill="#2a2a2c"/>`;
const laptop = (x: number, y: number) => `<rect x="${x - 1.6}" y="${y - 2.2}" width="3.2" height="2" rx=".2" fill="none" stroke="${INK}" stroke-width=".3"/><path d="M${x - 2.3} ${y + 0.2}h4.6" stroke="${INK}" stroke-width=".45"/>`;

const SEL_TOP = ["PHONO", "MULTI I/O", "PHONO", "PHONO", "MULTI I/O", "PHONO"];
function stripArt(c: number) {
  const x = SX(c);
  let s = "";
  // input selector legends
  s += tx(x + 10.2, 20.2, 2.2, "DIGITAL") + tx(x + 20.9, 20.2, 2.2, "LINE");
  s += SEL_TOP[c] === "PHONO" ? boxed(x + 32.3, 20.2, 2.2, "PHONO", 8.6) : tx(x + 32.6, 20.2, 2.2, "MULTI I/O");
  s += laptop(x + 3.6, 25.2) + tx(x + 7.4, 25.6, 2.3, "B", "start") + laptop(x + 3.6, 30.4) + tx(x + 7.4, 30.8, 2.3, "A", "start");
  s += tx(x + 29.2, 25.6, 2.2, "BUILT-IN", "start", 700, ORG);
  s += tx(x + 29.2, 30.8, 2.5, c === 5 ? "EXT 2" : "EXT 1", "start", 700, ORG);
  if (c === 0 || c === 5) s += ln(x + 28.6, 34, x + 28.6, 41.7, 0.3, ORG) + tx(x + 31.4, 35.9, 2, "BUILT-IN", "start", 700, ORG) + tx(x + 31.4, 38.7, 2, "EXT 1", "start", 700, ORG) + tx(x + 31.4, 41.5, 2, "EXT 2", "start", 700, ORG);
  else s += tx(x + 29.2, 36.1, 2.5, "EXT 2", "start", 700, ORG);
  for (const a of [-90, -45, 0, 45, 90]) { const [x1, y1] = pol(x + 20.9, 30.3, 6.1, a), [x2, y2] = pol(x + 20.9, 30.3, 7.2, a); s += ln(x1, y1, x2, y2, 0.35, INK); }
  // TRIM / COMP
  s += tx(x + 11.1, 44.4, 3, "TRIM") + scale(x + 11.1, 54.8, 7.6) + tx(x + 4.3, 64.6, 2.4, "−∞") + tx(x + 18.3, 64.6, 2.4, "+9");
  s += tx(x + 30.2, 56.6, 2.9, "COMP") + scale(x + 28.2, 65.8, 6.5, true);
  s += tx(x + 7.4, 78.4, 8.2, String(c + 1), "middle", 800);
  // EQ legends + scales
  const eqY = [85.3, 115.4, 145.9, 176.6];
  s += tx(x + 31.4, 80.4, 2.9, "EQ", "start") + tx(x + 31.4, 84.6, 2.8, "HI", "start");
  s += tx(x + 31.4, 110.2, 2.8, "HI", "start") + tx(x + 31.4, 113.4, 2.8, "MID", "start");
  s += tx(x + 31.4, 140.7, 2.8, "LOW", "start") + tx(x + 31.4, 143.9, 2.8, "MID", "start");
  s += tx(x + 31.4, 171.4, 2.8, "LOW", "start");
  eqY.forEach((y, i) => { s += scale(x + 20.9, y, 9.2) + tx(x + 13.2, y + 14.4, 2.4, i === 1 || i === 2 ? "−26" : "−∞") + tx(x + 28.4, y + 14.4, 2.4, "+6"); });
  // channel level meter
  s += meterSlot(x + 3.6, 82.0, 181.6);
  ["12", "9", "6", "3", "0", "-3", "-6", "-9", "-12", "-15", "-18", "-21", "-24", "-27", "-30"].forEach((l, i) => { s += tx(x + 6.4, 85.9 + i * 6.42, 1.9, l, "start", 600); });
  s += tx(x + 4.4, 185.4, 2, "dB", "middle", 600);
  // FILTER / BEAT FX ASSIGN / SEND rows
  s += tx(x + 1.4, 201.9, 2.9, "FILTER", "start") + scale(x + 18.5, 214.6, 9.6, true);
  s += tx(x + 1.4, 231.6, 2.5, "BEAT FX", "start") + tx(x + 1.4, 234.6, 2.5, "ASSIGN", "start");
  s += tx(x + 1.4, 256.3, 2.9, "SEND", "start") + scale(x + 18.4, 266.1, 7.8, true);
  // CUE row
  s += tx(x + 17.6, 286.4, 2.4, "A") + tx(x + 33.0, 286.4, 2.4, "B");
  // fader scale + number + crossfader assign legend
  s += tx(x + 9.2, 323.2, 6.4, String(c + 1), "middle", 800);
  for (let i = 0; i <= 10; i++) { const y = FY + (i / 10) * FH; s += ln(x + 9.4, y, x + 16.4, y, 0.3) + ln(x + 24.0, y, x + 27.6, y, 0.3) + tx(x + 7.6, y + 0.7, 1.9, String(10 - i), "end", 600); }
  s += tx(x + 9.7, 387.6, 2.2, "A", "start") + tx(x + 15.1, 387.6, 2.2, "THRU") + tx(x + 20.5, 387.6, 2.2, "B", "end");
  // separators
  if (c > 0) s += ln(x, 12.5, x, 194.2) + ln(x, 199.0, x, 225.4) + ln(x, 230.4, x, 248.4) + ln(x, 253.2, x, 278.2) + ln(x, 283.6, x, 298.6) + ln(x, 305.6, x, 395.6);
  return s;
}

function leftArt() {
  let s = "";
  // USB / MIDI
  s += tx(LC, 16.4, 3.3, "USB/MIDI") + tx(19.4, 22.6, 2.8, "A") + laptop(34.1, 21.6) + tx(48.7, 22.6, 2.8, "B");
  s += usbB(19.4, 36.0) + usbB(48.7, 36.0);
  s += tx(20.9, 56.2, 2.4, "ON") + tx(49.5, 56.2, 2.4, "START / STOP") + tx(LC, 63.6, 2.6, "MIDI") + ln(25.0, 62.7, 30.8, 62.7) + ln(39.6, 62.7, 45.4, 62.7);
  // MIC
  s += tx(LC, 78.7, 3.8, "MIC") + tx(LC, 84.3, 2.6, "LEVEL") + ln(21.9, 85.5, 21.9, 83.4) + ln(21.9, 83.4, 30.6, 83.4) + ln(39.8, 83.4, 47.7, 83.4) + ln(47.7, 83.4, 47.7, 85.5);
  s += tx(21.9, 88.9, 2.8, "MIC 1") + tx(47.7, 88.9, 2.8, "MIC 2");
  for (const x of [21.9, 47.7]) s += scale(x, 97.2, 7.0) + tx(x - 6.1, 107.0, 2.3, "−∞") + tx(x + 6.1, 107.0, 2.3, "0");
  s += tx(LC, 112.4, 2.6, "EQ") + ln(21.9, 113.4, 21.9, 111.3) + ln(21.9, 111.3, 31.6, 111.3) + ln(38.8, 111.3, 47.7, 111.3) + ln(47.7, 111.3, 47.7, 113.4);
  s += tx(21.9, 117.0, 2.8, "LOW") + tx(47.7, 117.0, 2.8, "HI");
  for (const x of [21.9, 47.7]) s += scale(x, 125.4, 7.0) + tx(x - 6.1, 135.2, 2.3, "−12") + tx(x + 6.6, 135.2, 2.3, "+12");
  s += `<circle cx="21.6" cy="145" r="1" fill="#3a3a3c" stroke="#888" stroke-width=".2"/>` + tx(29.2, 146.2, 2.2, "TALK", "start") + tx(29.2, 149.2, 2.2, "OVER", "start");
  s += tx(12.4, 150.4, 2.2, "OFF") + tx(21.2, 150.4, 2.2, "ON");
  s += tx(49.7, 145.5, 2.5, "BEAT FX") + tx(49.7, 148.5, 2.5, "ASSIGN");
  // FILTER
  s += tx(LC, 176.9, 3.8, "FILTER") + tx(LC, 202.0, 2.6, "RESONANCE") + scale(LC, 216.3, 7.4) + tx(LC - 7.2, 226.0, 2.2, "MIN") + tx(LC + 7.2, 226.0, 2.2, "MAX");
  // SEND
  s += tx(LC, 232.3, 3.6, "SEND") + tx(25.0, 252.9, 2.7, "BUILT-IN", "middle", 700, ORG) + tx(55.4, 252.9, 2.5, "EXTERNAL", "middle", 700, ORG);
  s += ln(18.6, 244.6, 21.4, 249.6) + ln(31.6, 244.6, 28.8, 249.6) + ln(18.6, 260.2, 21.4, 255.2) + ln(31.6, 260.2, 28.8, 255.2);
  s += boxed(LC, 277.2, 2.4, "MASTER MIX", 15.2);
  s += tx(19.9, 292.1, 2.6, "SIZE /") + tx(19.9, 295.2, 2.6, "FEEDBACK") + tx(50.2, 295.2, 2.6, "TIME");
  s += scale(19.9, 307.1, 7.2) + scale(50.2, 307.1, 7.2) + tx(13.4, 320.6, 2.2, "MIN") + tx(26.4, 320.6, 2.2, "MAX") + tx(43.7, 320.6, 2.2, "MIN") + tx(56.7, 320.6, 2.2, "MAX");
  s += tx(19.9, 327.6, 2.6, "TONE") + boxed(50.2, 327.6, 2.3, "MASTER MIX LEVEL", 22.4);
  s += scale(19.9, 338.5, 7.2) + scale(50.2, 338.5, 7.2) + tx(13.4, 351.0, 2.1, "LOW") + tx(26.4, 351.0, 2.1, "HI");
  // HEADPHONES A
  s += tx(LC, 358.6, 3.4, "HEADPHONES A") + tx(17.8, 364.0, 2.5, "LINK") + tx(35.5, 364.0, 2.5, "PRE EQ") + tx(52.9, 364.0, 2.5, "MONO SPLIT");
  s += tx(17.8, 382.6, 2.7, "MIX") + tx(52.9, 382.6, 2.7, "LEVEL") + scale(17.8, 393.5, 8.0) + scale(52.9, 393.5, 8.0);
  s += tx(10.6, 406.6, 2.2, "CUE") + tx(25.4, 406.6, 2.2, "MASTER") + tx(46.2, 406.6, 2.2, "−∞") + tx(59.6, 406.6, 2.2, "0");
  s += tx(LC, 424.0, 2.6, "PHONES A") + jack(26.1, 433.2, 4.0) + jack(44.3, 433.2, 3.0);
  // section lines
  s += ln(3.6, 71.6, 67.3, 71.6) + ln(3.6, 169.6, 67.3, 169.6) + ln(3.6, 226.9, 67.3, 226.9) + ln(3.6, 352.2, 67.3, 352.2);
  return s;
}

function rightArt() {
  let s = "";
  // rear-terminal legends on the top edge
  s += tx(315.6, 4.4, 2.4, "EXT 1") + tx(336.4, 4.4, 2.4, "EXT 2") + tx(357.6, 4.4, 2.4, "MULTI I/O");
  s += `<circle cx="406.5" cy="3.6" r="1.3" fill="none" stroke="${INK}" stroke-width=".35"/>` + ln(406.5, 1.8, 406.5, 3.4, 0.4, INK);
  // MASTER
  s += tx(346.4, 19.0, 4.4, "MASTER") + tx(329.2, 28.6, 3.4, "LEVEL") + scale(328.1, 51.2, 8.2) + tx(341.6, 44.0, 2.2, "0dB", "start");
  s += tx(320.4, 66.6, 2.4, "−∞") + tx(339.6, 66.6, 2.4, "+5dB");
  s += meterSlot(321.4, 81.6, 184.6) + meterSlot(336.5, 81.6, 184.6);
  ["9", "6", "3", "0", "-3", "-6", "-9", "-12", "-15", "-18", "-21", "-24", "-27", "-30", "-33"].forEach((l, i) => { s += tx(329.2, 86.6 + i * 6.6, 2.2, l, "middle", 600); });
  s += tx(321.4, 190.4, 2.4, "L") + tx(329.2, 190.4, 2.4, "dB") + tx(336.5, 190.4, 2.4, "R");
  // MASTER ISOLATOR
  s += tx(368.9, 28.6, 3.6, "ISOLATOR") + tx(368.9, 39.0, 2.6, "ON");
  [["HI", 76.3], ["MID", 121.2], ["LOW", 165.1]].forEach(([l, y]) => {
    s += tx(368.9, (y as number) - 17.6, 2.9, l as string) + scale(368.9, y as number, 16.0) + tx(356.4, (y as number) + 16.6, 2.6, "−∞") + tx(381.4, (y as number) + 16.6, 2.6, "+9");
  });
  // MULTI I/O
  s += tx(411.5, 15.0, 3.4, "MULTI I/O");
  s += `<rect x="400.6" y="17.6" width="21.8" height="25.4" rx="1.4" fill="#0b0b0c" stroke="#a9a9ab" stroke-width=".4"/><rect x="403.2" y="20.0" width="16.6" height="15.6" rx=".8" fill="#030303" stroke="#555" stroke-width=".3"/>
<path d="M406.8 31.6q4.7 -3.6 9.4 0" stroke="#666" fill="none" stroke-width=".35"/><rect x="404.6" y="37.0" width="13.8" height="2" rx=".4" fill="#c88a12"/>`;
  s += tx(411.5, 42.4, 1.9, "5V ⎓ 2.1A", "middle", 600);
  s += tx(411.5, 50.4, 2.9, "MODE");
  s += `<rect x="403" y="54.1" width="17" height="3.6" rx="1.8" fill="none" stroke="${INK}" stroke-width=".3"/><rect x="403" y="61.9" width="17" height="3.6" rx="1.8" fill="none" stroke="${INK}" stroke-width=".3"/>`;
  s += tx(411.5, 56.8, 2.1, "USB") + tx(411.5, 64.6, 2.0, "1/4\"JACK") + tx(398.6, 60.4, 2.0, "CH 2/CH 5") + tx(423.6, 60.4, 2.0, "INSERT") + ln(411.5, 66.2, 411.5, 70.4, 0.3);
  s += tx(411.5, 88.0, 2.9, "CH SELECT");
  [["1", 402.3, 100.6], ["2", 405.4, 95.6], ["3", 409.3, 93.2], ["4", 413.9, 93.2], ["5", 418.3, 95.6], ["6", 420.6, 100.6]].forEach(([l, x, y]) => { s += tx(x as number, y as number, 2.3, l as string); });
  s += tx(402.8, 104.8, 2.2, "MIC", "end") + tx(420.2, 104.8, 2.2, "MASTER", "start");
  s += tx(411.5, 125.6, 2.9, "LEVEL") + scale(411.5, 136.9, 7.0) + tx(403.0, 149.8, 2.2, "MIN") + tx(420.0, 149.8, 2.2, "MAX") + tx(411.5, 163.8, 2.9, "ON/OFF");
  // master channel (FILTER / BEAT FX ASSIGN / CUE)
  s += tx(311.6, 201.9, 2.9, "FILTER", "start") + scale(327.0, 214.6, 9.6, true);
  s += tx(311.6, 231.6, 2.5, "BEAT FX", "start") + tx(311.6, 234.6, 2.5, "ASSIGN", "start");
  s += `<rect x="311.4" y="249.8" width="36.6" height="19.0" rx="1.4" fill="none" stroke="${LINE}" stroke-width=".35"/>` + tx(327.2, 255.0, 2.4, "A") + tx(342.4, 255.0, 2.4, "B");
  // BOOTH
  s += tx(328.8, 274.6, 3.2, "BOOTH") + tx(328.8, 279.6, 2.6, "HI") + scale(328.8, 287.3, 6.1) + tx(322.6, 296.0, 2.1, "−12") + tx(335.2, 296.0, 2.1, "+6");
  s += tx(328.8, 299.6, 2.6, "LOW") + scale(328.8, 307.6, 6.1) + tx(322.6, 316.3, 2.1, "−12") + tx(335.2, 316.3, 2.1, "+6");
  s += ln(339.4, 285.4, 341.6, 285.4, 0.3) + ln(341.6, 285.4, 341.6, 309.6, 0.3) + ln(339.4, 309.6, 341.6, 309.6, 0.3) + tx(344.4, 298.6, 2.6, "EQ");
  s += tx(328.8, 321.8, 2.6, "LEVEL") + scale(328.8, 331.9, 7.8);
  // HEADPHONES B
  s += tx(329.2, 353.0, 2.8, "HEADPHONES B") + tx(329.2, 358.4, 2.5, "LINK") + tx(329.2, 377.0, 2.7, "MIX") + scale(329.2, 387.3, 8.0);
  s += tx(321.4, 403.8, 2.1, "CUE") + tx(337.4, 403.8, 2.1, "MASTER") + tx(329.2, 411.6, 2.7, "LEVEL") + scale(329.2, 422.8, 8.0) + tx(322.6, 436.0, 2.2, "−∞") + tx(336.0, 436.0, 2.2, "0");
  // BEAT FX section
  s += tx(351.0, 194.0, 3.8, "BEAT FX", "start") + tx(402.4, 193.8, 2.5, "MY SETTINGS / UTILITY");
  s += `<rect x="350.2" y="197.4" width="73.6" height="58.6" rx="1.8" fill="#070707" stroke="#77777a" stroke-width=".45"/>`;
  s += tx(387.1, 263.4, 2.6, "BEAT") + ln(368.0, 262.6, 381.6, 262.6, 0.3) + ln(392.6, 262.6, 406.4, 262.6, 0.3) + ln(368.0, 262.6, 368.0, 264.6, 0.3) + ln(406.4, 262.6, 406.4, 264.6, 0.3);
  s += tx(387.1, 291.4, 2.7, "FX FREQUENCY");
  const L = [["SHIMMER", 385.4, 314.8], ["REVERB", 383.8, 318.8], ["HELIX", 377.4, 322.8], ["SPIRAL", 376.2, 326.8], ["PING PONG", 376.2, 330.8], ["ECHO", 377.4, 334.8], ["DELAY", 380.4, 338.8]];
  const R = [["FLANGER", 387.8, 314.8], ["PHASER", 394.2, 318.8], ["FILTER", 397.4, 322.8], ["TRANS", 398.8, 326.8], ["ROLL", 398.8, 330.8], ["PITCH", 397.4, 334.8], ["VINYL BRAKE", 394.2, 338.8]];
  L.forEach(([l, x, y]) => { s += tx(x as number, y as number, 2.3, l as string, "end"); });
  R.forEach(([l, x, y]) => { s += tx(x as number, y as number, 2.3, l as string, "start"); });
  s += tx(387.1, 346.4, 2.8, "TIME") + tx(387.1, 382.0, 2.8, "LEVEL/DEPTH") + scale(387.1, 393.5, 7.8) + tx(379.4, 405.2, 2.2, "MIN") + tx(394.8, 405.2, 2.2, "MAX");
  s += tx(387.1, 411.4, 2.8, "ON/OFF");
  s += tx(346.6, 443.4, 2.6, "PROFESSIONAL MIXER", "start", 600) + tx(381.4, 443.8, 4.6, "DJM-V10", "start", 800);
  // section lines
  s += ln(309.6, 12.5, 309.6, 438.0) + ln(347.8, 22.0, 347.8, 194.2) + ln(388.6, 8.0, 388.6, 194.2) + ln(349.2, 196.6, 433.4, 196.6);
  s += ln(309.6, 196.6, 347.8, 196.6) + ln(309.6, 227.8, 347.8, 227.8) + ln(347.8, 196.6, 347.8, 438.0);
  s += ln(309.6, 340.8, 347.8, 340.8) + ln(309.6, 270.0, 347.8, 270.0);
  return s;
}

function channelArt() {
  let s = [0, 1, 2, 3, 4, 5].map(stripArt).join("");
  s += ln(67.3, 12.5, 67.3, 440.0) + ln(67.3, 196.6, 309.6, 196.6) + ln(67.3, 227.8, 309.6, 227.8) + ln(67.3, 250.8, 309.6, 250.8);
  s += `<rect x="69.4" y="281.0" width="238.8" height="19.8" rx="1.4" fill="#151517" stroke="${LINE}" stroke-width=".35"/>`;
  s += ln(67.3, 303.0, 309.6, 303.0) + ln(67.3, 398.4, 309.6, 398.4);
  s += tx(189.1, 406.6, 2.8, "CROSSFADER ASSIGN") + tx(149.6, 425.4, 3.6, "A") + tx(228.6, 425.4, 3.6, "B");
  return s;
}

const BG = `<defs>
<linearGradient id="v10-panel" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#18181a"/><stop offset=".5" stop-color="#131315"/><stop offset="1" stop-color="#0e0e10"/></linearGradient>
<radialGradient id="v10-cap" cx="38%" cy="30%" r="78%"><stop stop-color="#808085"/><stop offset=".5" stop-color="#55555a"/><stop offset="1" stop-color="#2e2e31"/></radialGradient>
<radialGradient id="v10-knurl" cx="50%" cy="50%" r="50%"><stop offset=".72" stop-color="#202022"/><stop offset="1" stop-color="#060607"/></radialGradient>
<linearGradient id="v10-chrome" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f4f4f5"/><stop offset=".42" stop-color="#9c9ea1"/><stop offset=".58" stop-color="#55575a"/><stop offset="1" stop-color="#dcdde0"/></linearGradient>
<linearGradient id="v10-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#47474b"/><stop offset=".45" stop-color="#18181a"/><stop offset="1" stop-color="#050506"/></linearGradient>
<linearGradient id="v10-lever" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#9a9a9d"/><stop offset=".5" stop-color="#e2e2e4"/><stop offset="1" stop-color="#7a7a7d"/></linearGradient>
</defs>
<style>
.v10-unit .dead{opacity:.78}
.v10-blink .s-face{animation:v10-blink 1s steps(2,start) infinite}
@keyframes v10-blink{50%{stroke:#2a2a2c}}
.v10-alt{animation:v10-alt 1.6s steps(2,start) infinite}
.v10-alt2{animation:v10-alt 1.6s steps(2,start) infinite reverse}
@keyframes v10-alt{50%{opacity:0}}
.v10-eq .s-knob>circle:nth-of-type(1){fill:url(#v10-knurl);stroke:#2a2a2d}
.v10-eq .s-knob>circle:nth-of-type(2){fill:url(#v10-cap)}
.v10-eq .s-knob>circle:nth-of-type(3){fill:url(#v10-cap);r:5.9px}
.v10-eq .s-knob>line,.v10-eq .s-knob>text{display:none}
.v10-eq .s-knob path{stroke:#f5f5f5}
</style>
<rect x="0" y="0" width="${W}" height="${H}" rx="3.5" fill="url(#v10-panel)" stroke="#3c3c3f" stroke-width=".8"/>
<rect x="1.8" y="1.6" width="${W - 3.6}" height="${H - 8.4}" rx="2.6" fill="none" stroke="#262628" stroke-width=".6"/>
<path d="M2 ${H - 6.4}H${W - 2}" stroke="#2c2c2f" stroke-width=".6"/>
${leftArt()}${channelArt()}${rightArt()}`;

// ---------- live controls ----------
type KP = Parameters<typeof SKnob>[0];
const KF = { tick: "none", skirt: "url(#v10-knurl)", ring: "#2a2a2d", face: "url(#v10-cap)", capFill: "url(#v10-cap)", pointer: "#f5f5f5", capScale: 1.45 };
/** Knurled black knob with grey top and white pointer (knurl drawn over the skirt, not hit-testable). */
function K({ finish, ...p }: KP & { finish?: Partial<KP> }) {
  const r = p.r ?? 11;
  return <>
    <SKnob {...KF} {...finish} {...p} />
    <circle cx={p.x} cy={p.y} r={r * 0.9} fill="none" stroke="#303033" strokeWidth={r * 0.15} strokeDasharray=".42 .42" pointerEvents="none" opacity={p.disabled ? 0.78 : 1} />
  </>;
}
const Dead = (p: { x: number; y: number; r: number; aria: string; why: string; finish?: Partial<KP> }) =>
  <K x={p.x} y={p.y} r={p.r} aria={p.aria} value={0.5} min={0} max={1} def={0.5} disabled title={NA(p.why)} finish={p.finish} />;
const FILTER_FINISH: Partial<KP> = { face: "url(#v10-chrome)", capFill: "#18181a", pointer: "#ececee" };

/** Round black panel button with white legend (optionally two lines). */
const two = (cx: number, a: string, b: string, s: number): ReactNode => <><tspan x={cx} dy={-s * 0.55}>{a}</tspan><tspan x={cx} dy={s * 1.12}>{b}</tspan></>;
const BTN = { fill: "#0e0e0f", ring: "#a2a2a5", ringWidth: 0.45, textColor: INK };
const RB = (p: { cx: number; cy: number; r: number; label: ReactNode; why: string; aria?: string; size?: number; lit?: boolean; color?: string }) =>
  <SPush {...BTN} cx={p.cx} cy={p.cy} r={p.r} label={p.label} size={p.size ?? 2.4} aria={p.aria} lit={p.lit} color={p.color ?? "#f4f4f4"} disabled title={NA(p.why)} />;
const CUE_A = { fill: "#2a1b06", ring: "#b5730f", ringWidth: 0.9, textColor: "#f3a41c", color: "#ffab1a", litText: "#1c1100" };
const CUE_B = { fill: "#141414", ring: "#8d8d90", ringWidth: 0.45, textColor: "#5e4c1a", color: "#ffbf1f", litText: "#fff3c4" };
const LED = "●";

/** Three-position slide switch (e.g. crossfader assign A / THRU / B); each position is a radio. */
function Slide3({ x, y, labels, values, value, onPick, aria, why }: { x: number; y: number; labels: string[]; values: number[]; value: number; onPick?: (v: number) => void; aria: string; why?: string }) {
  const i = Math.max(0, values.indexOf(value)), live = !!onPick, w = 10.8, seg = w / 3;
  return (
    <g role="radiogroup" aria-label={aria} className={live ? undefined : "dead"}>
      {!live && <title>{why ?? NA("channel not in use")}</title>}
      <rect x={x - w / 2} y={y - 2.2} width={w} height={4.4} rx={0.9} fill="#040405" stroke="#5c5c5f" strokeWidth={0.35} />
      <rect x={x - w / 2 + i * seg + 0.55} y={y - 1.75} width={seg - 1.1} height={3.5} rx={0.5} fill="url(#v10-lever)" stroke="#000" strokeWidth={0.2} />
      {labels.map((l, k) => (
        <rect key={k} x={x - w / 2 + k * seg} y={y - 3} width={seg} height={6} fill="transparent" role="radio" aria-checked={k === i} aria-label={`${aria}: ${l}`} aria-disabled={!live}
          tabIndex={live ? 0 : -1} style={{ cursor: live ? "pointer" : "not-allowed" }} onClick={live ? () => onPick!(values[k]) : undefined}
          onKeyDown={live ? (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick!(values[k]); } } : undefined} />
      ))}
    </g>
  );
}

/** Touch-display key with a drawn curve icon. */
function CurveKey({ x, y, lit, d, aria, onClick }: { x: number; y: number; lit: boolean; d: string; aria: string; onClick: () => void }) {
  return <>
    <SPush x={x} y={y} w={16} h={9} rx={1} label="" aria={aria} lit={lit} color="#e9eaec" fill="#1b1c1e" ring="#56575b" ringWidth={0.35} onClick={onClick} />
    <path d={d} transform={`translate(${x + 2.5} ${y + 1.6})`} fill="none" stroke={lit ? "#0b0b0c" : "#e9eaec"} strokeWidth={0.55} strokeLinejoin="round" pointerEvents="none" />
  </>;
}
// icons in an 11 × 5.8 box; engine fader_curve 0 linear, 1 slow start (steep near the top), 2 fast (rises early)
const CH_CURVES: [string, number, string][] = [
  ["steep near the top", 1, "M0 5.8Q10.4 5.8 11 0"], ["gradual", 2, "M0 5.8Q0.6 0 11 0"], ["linear", 0, "M0 5.8L11 0"]];
const XF_CURVES: [string, number, string][] = [
  ["CUT", 1, "M0 0H10.2L11 5.8M0 5.8L0.8 0H11"], ["MID", 2, "M0 0H6Q9 0 11 5.8M0 5.8Q2 0 5 0H11"], ["SMOOTH", 0, "M0 0L11 5.8M0 5.8L11 0"]];
// UTILITY / MY SETTINGS items that have an engine equivalent (manual "Utility settings" / "My Settings"); the value lists are the manual's
type MItem = { name: string; opts?: string[] };   // opts undefined = BALANCE (L128 … R127)
const ATT_STEPS = [-12, -9, -6, -3, 0];
const ATT_OPTS = ["−12dB", "−9dB", "−6dB", "−3dB", "0dB"];
const UTIL_ITEMS: MItem[] = [
  { name: "BALANCE" }, { name: "MASTER OUT PEAK LIMITER", opts: ["OFF", "ON"] }, { name: "MASTER OUT ATT.", opts: ATT_OPTS },
  { name: "MASTER OUT MONO/STEREO", opts: ["MONO", "STEREO"] }, { name: "BOOTH OUT ATT.", opts: ATT_OPTS }, { name: "BOOTH OUT MONO/STEREO", opts: ["MONO", "STEREO"] },
];
const MY_ITEMS: MItem[] = [
  { name: "CH FADER CURVE", opts: ["STEEP", "GRADUAL", "LINEAR"] }, { name: "HEADPHONES A PRE EQ", opts: ["POST EQ", "PRE EQ"] },
  { name: "HEADPHONES A MONO SPLIT", opts: ["STEREO", "MONO SPLIT"] }, { name: "BEAT FX QUANTIZE", opts: ["OFF", "ON"] },
];
const nearestIdx = (list: number[], x: number) => list.reduce((bi, y, k) => (Math.abs(y - x) < Math.abs(list[bi] - x) ? k : bi), 0);
const balLabel = (b: number) => (b < 0 ? `L${-b}` : b === 0 ? "0" : `R${b}`);
/** Small flat touch key on the display. */
const TKey = (p: { x: number; y: number; w: number; h: number; label: ReactNode; aria: string; lit?: boolean; onClick?: () => void; onDown?: () => void; onUp?: () => void; size?: number; disabled?: boolean; title?: string }) =>
  <SPush x={p.x} y={p.y} w={p.w} h={p.h} rx={0.8} label={p.label} aria={p.aria} lit={p.lit} color="#e9eaec" fill="#1b1c1e" ring="#56575b" ringWidth={0.3} textColor="#d6d8db"
    size={p.size ?? 2.4} onClick={p.onClick} onDown={p.onDown} onUp={p.onUp} disabled={p.disabled} title={p.title} />;

// ---------- BEAT FX model (manual "Beat FX types and settings") ----------
type Kind = "beat" | "level" | "pitch";
/** Selector order as printed around the switch (counter-clockwise end → clockwise end): engine beat_fx_type id, kind, TIME range (ms). */
const FX: { name: string; id: number; kind: Kind; ms: [number, number] }[] = [
  { name: "DELAY", id: 0, kind: "beat", ms: [1, 4000] }, { name: "ECHO", id: 1, kind: "beat", ms: [1, 4000] },
  { name: "PING PONG", id: 2, kind: "beat", ms: [10, 4000] }, { name: "SPIRAL", id: 3, kind: "beat", ms: [10, 4000] },
  { name: "HELIX", id: 15, kind: "beat", ms: [10, 4000] }, { name: "REVERB", id: 4, kind: "level", ms: [1, 100] },
  { name: "SHIMMER", id: 5, kind: "level", ms: [1, 100] }, { name: "FLANGER", id: 6, kind: "beat", ms: [10, 32000] },
  { name: "PHASER", id: 7, kind: "beat", ms: [10, 32000] }, { name: "FILTER", id: 8, kind: "beat", ms: [10, 32000] },
  { name: "TRANS", id: 10, kind: "beat", ms: [10, 16000] }, { name: "ROLL", id: 11, kind: "beat", ms: [10, 4000] },
  { name: "PITCH", id: 13, kind: "pitch", ms: [-50, 100] }, { name: "VINYL BRAKE", id: 14, kind: "beat", ms: [10, 4000] },
];
const BEATS: [string, number][] = [["1/16", 1 / 16], ["1/8", 1 / 8], ["1/4", 1 / 4], ["1/2", 1 / 2], ["3/4", 3 / 4], ["1", 1], ["2", 2], ["4", 4], ["8", 8], ["16", 16]];
/** FLANGER / PHASER / FILTER (TIME up to 32000 ms) also reach 32 and 64 beats. */
const BEATS_LONG: [string, number][] = [...BEATS, ["32", 32], ["64", 64]];
const LEVELS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const PITCHES = [-50, -25, 0, 25, 50, 75, 100];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const stepList = (list: number[], cur: number, dir: number) => {
  let i = list.reduce((bi, x, k) => (Math.abs(x - cur) < Math.abs(list[bi] - cur) ? k : bi), 0);
  if (Math.abs(list[i] - cur) > 1e-6 * Math.max(1, Math.abs(cur)) && Math.sign(list[i] - cur) === dir) return list[i];
  i = clamp(i + dir, 0, list.length - 1);
  return list[i];
};
// isolator knob: centre = 0 dB, clockwise to +9 dB, counter-clockwise to −∞
const isoDb = (p: number) => (p >= 0.5 ? (p - 0.5) * 18 : p < 0.004 ? -80 : Math.max(-80, 40 * Math.log10(p / 0.5)));
const isoPos = (db: number) => (db >= 0 ? 0.5 + db / 18 : db <= -79.5 ? 0 : 0.5 * Math.pow(10, db / 40));
// booth EQ: −12 dB … 0 (centre) … +6 dB
const bEqDb = (p: number) => (p >= 0.5 ? (p - 0.5) * 12 : (p - 0.5) * 24);
const bEqPos = (db: number) => (db >= 0 ? 0.5 + db / 12 : 0.5 + db / 24);
const dbOrKill = (db: number) => (db <= -79.5 ? "−∞" : dbFmt(db));

/** Selector knob with detented positions (drag = nearest position; arrow keys = one step). */
function Detent({ x, y, r, n, value, onPick, aria, names, finish }: { x: number; y: number; r: number; n: number; value: number; onPick: (i: number) => void; aria: string; names: string[]; finish?: Partial<KP> }) {
  return (
    <g onKeyDownCapture={(e) => {
      const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation(); onPick(clamp(value + d, 0, n - 1));
    }}>
      <K x={x} y={y} r={r} aria={aria} value={value} min={0} max={n - 1} def={value} format={(i) => names[Math.round(i)] ?? ""} finish={finish}
        onChange={(i) => { const k = clamp(Math.round(i), 0, n - 1); if (k !== value) onPick(k); }} />
    </g>
  );
}

export function DjmV10Unit({ n, v, set, t, profile }: MixerProps) {
  const live4 = Math.min(n, 4);
  const split = v("output_mode", 0, 0) === 3;
  const clip = Math.max(...(t?.master_peak ?? [0])) >= 0.999;
  const meterCol: [string, string, string] = ["#f79e0e", "#f4f4f2", "#f2142a"];
  const BOOTH = "Booth output: interface outputs 5/6";

  // ---- FILTER: LPF/HPF selects the filter for channels 1–6 and the master; the selected key blinks; FILTER knobs set the cut-off ----
  const [fLocal, setFLocal] = useState<"lpf" | "hpf" | null>(null);
  const [fPos, setFPos] = useState<number[]>([0, 0, 0, 0, 0]);          // knob positions (index 4 = master)
  const fEng = [...Array.from({ length: 4 }, (_, c) => (c < live4 ? v("color", c, 0) : 0)), v("master_color", 0, 0)];
  const fSel: "lpf" | "hpf" | null = fEng.some((x) => x < -1e-4) ? "lpf" : fEng.some((x) => x > 1e-4) ? "hpf" : fLocal;
  const fKnob = (i: number) => { const e = fEng[i]; return Math.abs(e) > 1e-4 ? Math.abs(e) : fPos[i]; };
  const fWrite = (i: number, sel: "lpf" | "hpf" | null, pos: number) => {
    const val = sel === "lpf" ? -pos : sel === "hpf" ? pos : 0;
    set("color_fx", 0, 0);
    if (i === 4) set("master_color", 0, val); else set("color", i, val);
  };
  const fTurn = (i: number, pos: number) => { setFPos((p) => p.map((x, k) => (k === i ? pos : x))); fWrite(i, fSel, pos); };
  const fPress = (which: "lpf" | "hpf") => {
    const next = fSel === which ? null : which;                       // pressing the blinking key turns the FILTER off
    const pos = [0, 1, 2, 3, 4].map(fKnob);
    setFPos(pos); setFLocal(next);
    for (let c = 0; c < live4; c++) fWrite(c, next, pos[c]);
    fWrite(4, next, pos[4]);
  };
  const fFmt = (x: number) => (!fSel ? "filter off (select LPF / HPF)" : `${fSel.toUpperCase()} ${Math.round(x * 100)}%`);

  // ---- SEND: one BUILT-IN type selected (blinks); pressing the blinking key turns SEND off; MASTER MIX routes it to the master ----
  const ret = v("send_return", 0, 0);
  const [sendOn, setSendOn] = useState(ret > 0);
  const [mmOn, setMmOn] = useState(ret > 0);
  const [mmLevel, setMmLevel] = useState(ret > 0 ? ret : 0.5);
  const sType = v("send_type", 0, 0);
  const applyReturn = (on: boolean, mm: boolean, lvl: number) => set("send_return", 0, on && mm ? Math.max(lvl, 0) : 0);
  const pressSend = (k: number) => {
    const on = !(sendOn && sType === k);
    if (on) set("send_type", 0, k);
    setSendOn(on); applyReturn(on, mmOn, mmLevel);
  };

  // ---- BEAT FX ----
  const fxId = v("beat_fx_type", 0, 1);
  const fxIdx = Math.max(0, FX.findIndex((f) => f.id === fxId));
  const fx = FX[fxIdx];
  const fxOn = v("beat_fx_on", 0, 0) > 0.5;
  const fxTime = v("beat_fx_time", 0, 0.5);
  const target = Math.round(v("beat_fx_target", 0, 64));
  const bands = Math.round(v("beat_fx_bands", 0, 7));
  const tapBpm = v("beat_fx_bpm", 0, 0);
  const masterDeck = t?.decks?.find((d) => d.is_master && d.has_track) ?? t?.decks?.find((d) => d.playing && d.has_track);
  const deckBpm = masterDeck?.bpm && masterDeck.bpm > 0 ? masterDeck.bpm : 0;
  const tapMode = tapBpm > 0;
  const [quantize, setQuantize] = useState(false);
  const bpm = tapMode ? tapBpm : deckBpm || 120;
  const bpmUnknown = !tapMode && !deckBpm;
  const toggleTarget = (bit: number) => set("beat_fx_target", 0, target ^ bit);
  const msOf = (beats: number) => (beats * 60000) / bpm;
  const beatList = fx.ms[1] >= 32000 ? BEATS_LONG : BEATS;
  const beatsOf = (ms: number) => clamp((ms * bpm) / 60000, 1 / 16, beatList[beatList.length - 1][1]);
  const pct = fx.kind === "level" ? clamp(Math.round(fxTime * 100), 1, 100) : Math.round(clamp(fxTime, -0.5, 1) * 100);
  const beatLabel = beatList.find(([, b]) => Math.abs(b - fxTime) < 0.02 * b)?.[0];
  const beatStep = (dir: number) => {
    if (fx.kind === "beat") set("beat_fx_time", 0, stepList(beatList.map((b) => b[1]), fxTime, dir));
    else if (fx.kind === "level") set("beat_fx_time", 0, stepList(LEVELS, pct, dir) / 100);
    else set("beat_fx_time", 0, stepList(PITCHES, pct, dir) / 100);
  };
  // TAP: >2 taps set the BPM from the mean interval and the beat to 1/1; press-and-hold = AUTO; TIME while held = manual BPM
  const taps = useRef<number[]>([]);
  const tapHold = useRef<{ at: number; turned: boolean } | null>(null);
  const [tapHeld, setTapHeld] = useState(false);
  const tapDown = () => {
    const now = performance.now();
    if (taps.current.length && now - taps.current[taps.current.length - 1] > 2000) taps.current = [];
    taps.current = [...taps.current, now].slice(-8);
    if (taps.current.length >= 3) {
      const ts = taps.current, avg = (ts[ts.length - 1] - ts[0]) / (ts.length - 1);
      set("beat_fx_bpm", 0, Math.round(clamp(60000 / avg, 40, 300) * 10) / 10);
      if (fx.kind === "beat") set("beat_fx_time", 0, 1);
      setQuantize(false);
    }
    tapHold.current = { at: now, turned: false }; setTapHeld(true);
  };
  const tapUp = () => {
    const h = tapHold.current;
    if (h && !h.turned && performance.now() - h.at >= 1000) { set("beat_fx_bpm", 0, 0); taps.current = []; }
    tapHold.current = null; setTapHeld(false);
  };
  // X-PAD: touching a position engages the effect at that value; releasing turns it off again. REVERB: the pad sets the
  // cut-off of the effect's filter = the engine's wet low-pass (beat_fx_lpf 0 off … 1 = 200 Hz); the manual does not say which
  // side is which, so left = low cut-off (dark), right = open; off again on release. SHIMMER: the pad sets the sparkle rate
  // (beat_fx_rate, left slow ×¼ … right fast ×4; default on release).
  const xpadRef = useRef<SVGRectElement>(null);
  const xpad = useRef<{ was: boolean } | null>(null);
  const xRev = fx.id === 4, xShim = fx.id === 5;
  const xCells: [string, number][] = fx.kind === "beat" ? beatList : fx.kind === "pitch" ? PITCHES.map((p) => [`${p > 0 ? "+" : ""}${p}`, p / 100]) : [];
  const xPick = (clientX: number) => {
    if (!xpadRef.current) return;
    const b = xpadRef.current.getBoundingClientRect();
    const f = clamp((clientX - b.left) / b.width, 0, 1);
    if (xRev) { set("beat_fx_lpf", 0, 1 - f); return; }
    if (xShim) { set("beat_fx_rate", 0, f); return; }
    if (!xCells.length) return;
    const k = clamp(Math.floor(f * xCells.length), 0, xCells.length - 1);
    set("beat_fx_time", 0, xCells[k][1]);
  };
  const xRelease = () => { if (xpad.current) { set("beat_fx_on", 0, 0); if (xRev) set("beat_fx_lpf", 0, 0); if (xShim) set("beat_fx_rate", 0, -1); } xpad.current = null; };
  // the V10 has no sub-parameter control: the engine's beat FX sub-parameter / wet low-pass stay at the type default (X-PAD excepted)
  useEffect(() => {
    if (v("beat_fx_param", 0, -1) !== -1) set("beat_fx_param", 0, -1);
    if (v("beat_fx_rate", 0, -1) !== -1) set("beat_fx_rate", 0, -1);
    if (v("beat_fx_lpf", 0, 0) !== 0) set("beat_fx_lpf", 0, 0);
  }, []);
  const [page, setPage] = useState<"main" | "curve" | "bpm" | "util" | "my">("main");
  const bpmHold = useRef<{ timer: number; used: boolean } | null>(null);

  // ---- UTILITY (touch and hold ☰) / MY SETTINGS (touch ☰): touch an item, touch a value, OK applies, CANCEL / × leaves it unchanged ----
  const [mItem, setMItem] = useState<number | null>(null);
  const [mPend, setMPend] = useState(0);
  const menuHold = useRef<{ timer: number; used: boolean } | null>(null);
  useEffect(() => () => { if (menuHold.current) window.clearTimeout(menuHold.current.timer); }, []);
  const mCur = (pg: "util" | "my", i: number): number => {
    if (pg === "util") {
      if (i === 0) return clamp(Math.round(v("master_balance", 0, 0) * 128), -128, 127);
      if (i === 1) return v("master_limiter", 0, 0) > 0.5 ? 1 : 0;
      if (i === 2) return nearestIdx(ATT_STEPS, v("master_att", 0, 0));
      if (i === 3) return v("master_mono", 0, 0) > 0.5 ? 0 : 1;
      if (i === 4) return nearestIdx(ATT_STEPS, v("booth_att", 0, 0));
      return v("booth_mono", 0, 0) > 0.5 ? 0 : 1;
    }
    if (i === 0) return Math.max(0, CH_CURVES.findIndex((c) => c[1] === v("fader_curve", 0, 0)));
    if (i === 1) return v("cue_pre_eq", 0, 0) > 0.5 ? 1 : 0;
    if (i === 2) return split ? 1 : 0;
    return quantize ? 1 : 0;
  };
  const mApply = (pg: "util" | "my", i: number, k: number) => {
    if (pg === "util") {
      if (i === 0) set("master_balance", 0, clamp(k / 128, -1, 1));
      else if (i === 1) set("master_limiter", 0, k);
      else if (i === 2) set("master_att", 0, ATT_STEPS[k]);
      else if (i === 3) set("master_mono", 0, k === 0 ? 1 : 0);
      else if (i === 4) set("booth_att", 0, ATT_STEPS[k]);
      else set("booth_mono", 0, k === 0 ? 1 : 0);
      return;
    }
    if (i === 0) set("fader_curve", 0, CH_CURVES[k][1]);
    else if (i === 1) set("cue_pre_eq", 0, k);
    else if (i === 2) set("output_mode", 0, k ? 3 : 0);
    else { setQuantize(k === 1); if (k === 1) set("beat_fx_bpm", 0, 0); }
  };
  const openMenu = (pg: "util" | "my") => { setMItem(null); setPage(pg); };

  // TIME knob: ms (log) for beat types, % for REVERB / SHIMMER / PITCH; while TAP is held it sets the BPM
  const timeKnob = tapHeld
    ? { value: bpm, min: 40, max: 300, def: 120, format: (x: number) => `${x.toFixed(1)} BPM`,
        onChange: (x: number) => { if (tapHold.current) tapHold.current.turned = true; set("beat_fx_bpm", 0, Math.round(x * 10) / 10); setQuantize(false); } }
    : fx.kind === "beat"
      ? { value: Math.log10(clamp(msOf(fxTime), fx.ms[0], fx.ms[1])), min: Math.log10(fx.ms[0]), max: Math.log10(fx.ms[1]), def: Math.log10(msOf(1)),
          format: (x: number) => `${Math.round(10 ** x)} ms`, onChange: (x: number) => set("beat_fx_time", 0, beatsOf(10 ** x)) }
      : { value: pct, min: fx.ms[0], max: fx.ms[1], def: fx.kind === "pitch" ? 0 : 50, format: (x: number) => `${Math.round(x)}%`,
          onChange: (x: number) => set("beat_fx_time", 0, (fx.kind === "level" ? clamp(x, 1, 100) : x) / 100) };

  const multiIo = "MULTI I/O external FX loop (send/return terminals or USB device — hardware the app does not have)";
  const bfxRing = (on: boolean) => (on ? "#ff2d48" : "#5a1a24");
  const assignKey = (cx: number, cy: number, bit: number, aria: string) => {
    const on = (target & bit) !== 0;
    return <g key={aria} className={on && fxOn ? "v10-blink" : undefined}>
      <SPush cx={cx} cy={cy} r={5.0} label="" aria={aria} lit={on} color="#0c0c0d" fill="#0c0c0d" ring={bfxRing(on)} ringWidth={1.0} onClick={() => toggleTarget(bit)} />
    </g>;
  };

  return (
    <Unit w={W} h={H} bg={BG} label="Mixer" className="lic-unit v10-unit">
      {/* ---- left column ---- */}
      <RB cx={20.9} cy={62.7} r={3.6} label="" aria="MIDI ON" why="MIDI output (the app has no MIDI out)" />
      <RB cx={49.5} cy={62.7} r={3.6} label="" aria="MIDI START / STOP" why="MIDI clock output (the app has no MIDI out)" />
      <Dead x={21.9} y={97.2} r={5.4} aria="MIC 1 level" why="microphone input" />
      <Dead x={47.7} y={97.2} r={5.4} aria="MIC 2 level" why="microphone input" />
      <Dead x={21.9} y={125.4} r={5.4} aria="MIC EQ low" why="microphone input" />
      <Dead x={47.7} y={125.4} r={5.4} aria="MIC EQ hi" why="microphone input" />
      <Slide3 x={20.4} y={157.6} labels={["OFF", "ON", "TALK OVER"]} values={[0, 1, 2]} value={0} aria="MIC switch" why={NA("microphone input")} />
      <SPush cx={49.7} cy={157.8} r={5.0} label="" aria="MIC beat FX assign" fill="#0c0c0d" ring="#5a1a24" ringWidth={1.0} disabled title={NA("microphone input")} />
      <SPush {...BTN} cx={20.9} cy={185.2} r={4.8} label="LPF" size={2.6} aria="Filter LPF" lit={fSel === "lpf"} blink={fSel === "lpf"} color="#f4f4f4" onClick={() => fPress("lpf")} />
      <SPush {...BTN} cx={49.7} cy={185.2} r={4.8} label="HPF" size={2.6} aria="Filter HPF" lit={fSel === "hpf"} blink={fSel === "hpf"} color="#f4f4f4" onClick={() => fPress("hpf")} />
      <K x={LC} y={216.3} r={5.6} aria="RESONANCE" value={v("color_res", 0, 0.3)} min={0} max={1} def={0.3} format={(x) => `${Math.round(x * 100)}%`}
        onChange={(x) => { set("color_fx", 0, 0); set("color_res", 0, x); }} />
      {([["SHORT", "DELAY", 15.0, 240.5, 0], ["LONG", "DELAY", 35.1, 240.5, 1], ["DUB", "ECHO", 15.0, 264.3, 2]] as const).map(([a, b, x, y, k]) =>
        <SPush key={a} {...BTN} cx={x} cy={y} r={4.8} label={two(x, a, b, 2.1)} size={2.1} aria={`SEND ${a} ${b}`} lit={sendOn && sType === k} blink={sendOn && sType === k}
          color="#f4f4f4" onClick={() => pressSend(k)} />)}
      <SPush {...BTN} cx={35.1} cy={264.3} r={4.8} label="REVERB" size={1.9} aria="SEND REVERB" lit={sendOn && sType === 3} blink={sendOn && sType === 3} color="#f4f4f4" onClick={() => pressSend(3)} />
      <RB cx={55.4} cy={240.5} r={4.8} label="EXT 1" size={2.4} aria="SEND EXT 1" why="external FX unit (EXT1 send/return terminals)" />
      <RB cx={55.4} cy={264.3} r={4.8} label="EXT 2" size={2.4} aria="SEND EXT 2" why="external FX unit (EXT2 send/return terminals)" />
      <SPush {...CUE_B} cx={LC} cy={285.4} r={3.2} label={LED} size={2.6} aria="MASTER MIX" lit={mmOn}
        onClick={() => { const on = !mmOn; setMmOn(on); applyReturn(sendOn, on, mmLevel); }} />
      <K x={19.9} y={307.1} r={5.4} aria="SEND SIZE / FEEDBACK" value={v("send_size", 0, 0.5)} min={0} max={1} def={0.5} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("send_size", 0, x)} />
      <K x={50.2} y={307.1} r={5.4} aria="SEND TIME" value={v("send_time", 0, 0.5)} min={0} max={1} def={0.5} format={(x) => `${Math.round(x * 100)}%`} onChange={(x) => set("send_time", 0, x)} />
      <K x={19.9} y={338.5} r={5.4} aria="SEND TONE" value={v("send_tone", 0, 0)} min={-1} max={1} def={0}
        format={(x) => (Math.abs(x) < 0.02 ? "flat" : x < 0 ? `LOW ${Math.round(-x * 100)}%` : `HI ${Math.round(x * 100)}%`)} onChange={(x) => set("send_tone", 0, Math.abs(x) < 0.02 ? 0 : x)} />
      <K x={50.2} y={338.5} r={5.4} aria="MASTER MIX LEVEL" value={mmLevel} min={0} max={1} def={0.5} format={(x) => `${Math.round(x * 100)}%`}
        onChange={(x) => { setMmLevel(x); applyReturn(sendOn, mmOn, x); }} />
      <SPush {...BTN} cx={17.8} cy={370.6} r={3.5} label="CUE" size={2.0} aria="Link cue" lit={v("preview_db", 0, 0) > -59.5} color="#ffab1a"
        title="LINK CUE: library track preview in the headphones" onClick={() => set("preview_db", 0, v("preview_db", 0, 0) > -59.5 ? -60 : 0)} />
      <SPush {...CUE_B} cx={35.5} cy={370.6} r={3.5} label={LED} size={2.6} aria="Pre EQ" lit={v("cue_pre_eq", 0, 0) > 0.5}
        onClick={() => set("cue_pre_eq", 0, v("cue_pre_eq", 0, 0) > 0.5 ? 0 : 1)} />
      <SPush {...CUE_B} cx={52.9} cy={370.6} r={3.5} label={LED} size={2.6} aria="Mono split" lit={split} onClick={() => set("output_mode", 0, split ? 0 : 3)} />
      <K x={17.8} y={393.5} r={6.0} aria="MIX" value={v("cue_mix", 0, 0)} min={0} max={1} def={0}
        format={(x) => (x < 0.02 ? "CUE" : x > 0.98 ? "MASTER" : `${Math.round(x * 100)}%`)} onChange={(x) => set("cue_mix", 0, x)} />
      <K x={52.9} y={393.5} r={6.0} aria="Headphone level" value={v("cue_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("cue_db", 0, x)} />

      {/* ---- channel strips ---- */}
      {[0, 1, 2, 3, 4, 5].map((c) => {
        const x = SX(c), live = c < n && c < 4;
        const why = c >= 4 ? "channels 5–6 (the engine mixes four channels)" : "channel not in use";
        const off = { disabled: true, title: NA(why) };
        return (
          <g key={c} role="group" aria-label={`Channel ${c + 1}`}>
            <Dead x={x + 20.9} y={30.3} r={5.4} aria={`Channel ${c + 1} input selector`} why="input selector — each channel plays its deck" />
            <K x={x + 11.1} y={54.8} r={6.0} aria={`Channel ${c + 1} trim`} value={v("trim", c, 0)} min={-24} max={12} def={0} format={dbFmt}
              {...(live ? { onChange: (val: number) => set("trim", c, val) } : off)} />
            <K x={x + 28.2} y={65.8} r={4.8} aria={`Channel ${c + 1} comp`} finish={{ pointer: "#f2d81c" }} value={v("comp", c, 0)} min={0} max={1} def={0}
              format={(val) => (val < 0.01 ? "off (original sound)" : `${Math.round(val * 100)}%`)} {...(live ? { onChange: (val: number) => set("comp", c, val) } : off)} />
            <g className="v10-eq">
              <EqColumn ch={c} x={x + 20.9} ys={[85.3, 115.4, 145.9, 176.6]} r={7.4} v={v} set={set} profile={profile} live={live} labels={["HI", "HI MID", "LOW MID", "LOW"]} />
            </g>
            {[85.3, 115.4, 145.9, 176.6].map((y) => <circle key={y} cx={x + 20.9} cy={y} r={6.66} fill="none" stroke="#303033" strokeWidth={1.1} strokeDasharray=".42 .42" pointerEvents="none" />)}
            <SMeter x={x + 2.2} y={83.0} w={2.8} h={97.6} n={15} dots off="#2b2627" colors={meterCol} peak={live ? t?.decks?.[c]?.peak ?? 0 : 0} label={`Channel ${c + 1} level`} />
            <K x={x + 18.5} y={214.6} r={7.4} finish={FILTER_FINISH} aria={`Channel ${c + 1} filter`} value={live ? fKnob(c) : 0} min={0} max={1} def={0} format={fFmt}
              {...(live ? { onChange: (val: number) => fTurn(c, val) } : off)} />
            {live ? assignKey(x + 20.9, 240.2, 1 << c, `Channel ${c + 1} beat FX assign`)
              : <SPush cx={x + 20.9} cy={240.2} r={5.0} label="" aria={`Channel ${c + 1} beat FX assign`} fill="#0c0c0d" ring="#5a1a24" ringWidth={1.0} disabled title={NA(why)} />}
            <K x={x + 18.4} y={266.1} r={5.6} aria={`Channel ${c + 1} send`} value={v("send", c, 0)} min={0} max={1} def={0} format={(val) => `${Math.round(val * 100)}%`}
              {...(live ? { onChange: (val: number) => set("send", c, val) } : off)} />
            <SPush {...CUE_A} cx={x + 10.6} cy={291.0} r={5.0} label="CUE" size={2.5} lit={v("cue", c, 0) > 0.5} aria={`Channel ${c + 1} cue`}
              {...(live ? { onClick: () => set("cue", c, v("cue", c, 0) > 0.5 ? 0 : 1) } : off)} />
            <SPush {...CUE_B} cx={x + 27.6} cy={291.4} r={3.5} label={LED} size={2.6} aria={`Channel ${c + 1} cue B`} disabled title={NA("second headphone output (PHONES B)")} />
            <SFader x={x + 18.9} y={FY} w={3.2} h={FH} aria={`Fader ${c + 1}`} value={v("fader", c, 1)} min={0} max={1} def={1} capw={18} caph={8.4}
              tickSide="none" capFill="url(#v10-fcap)" capLine="#ededee" slotFill="#030303"
              format={(val) => `${Math.round(val * 100)}%`} onChange={live ? (val) => set("fader", c, val) : undefined} />
            <Slide3 x={x + 15.1} y={392.2} labels={["A", "THRU", "B"]} values={[1, 0, 2]} value={v("xf_assign", c, 0)} aria={`Channel ${c + 1} crossfader assign`}
              onPick={live ? (val) => set("xf_assign", c, val) : undefined} why={NA(why)} />
          </g>
        );
      })}
      <SFader x={159.1} y={421.6} w={60} h={3.2} horizontal capw={9} caph={19} aria="Crossfader position" value={v("xf_pos", 0, 0)} min={-1} max={1} def={0} centerDetent tickSide="none"
        capFill="url(#v10-fcap)" capLine="#ededee" slotFill="#030303"
        format={(x) => (Math.abs(x) < 0.01 ? "centre" : x < 0 ? `A ${Math.round(-x * 100)}%` : `B ${Math.round(x * 100)}%`)} onChange={(x) => set("xf_pos", 0, x)} />

      {/* ---- master ---- */}
      <K x={328.1} y={51.2} r={6.4} aria="Master level" value={v("master_db", 0, 0)} min={-60} max={6} def={0} format={dbFmt} onChange={(x) => set("master_db", 0, x)} />
      <rect x={323.0} y={71.4} width={12.4} height={3.8} rx={0.6} fill={clip ? "#ff2a2a" : "#1a0d0d"} stroke="#c23434" strokeWidth={0.3} />
      <Label x={329.2} y={74.3} size={2.6} weight={800} fill={clip ? "#1a0000" : "#e04646"}>CLIP</Label>
      <SMeter x={320.0} y={83.4} w={2.8} h={99.2} n={15} dots off="#2b2627" colors={meterCol} peak={t?.master_peak?.[0] ?? 0} label="Master level" />
      <SMeter x={335.1} y={83.4} w={2.8} h={99.2} n={15} dots off="#2b2627" colors={meterCol} peak={t?.master_peak?.[1] ?? 0} label="Master level right" />
      {/* master isolator: ON lights when on */}
      <SPush cx={368.9} cy={47.7} r={3.6} label="" aria="Master isolator on" lit={v("master_iso_on", 0, 0) > 0.5} color="#0c0c0d" fill="#0c0c0d" ring="#8d8d90" ringWidth={0.5}
        onClick={() => set("master_iso_on", 0, v("master_iso_on", 0, 0) > 0.5 ? 0 : 1)} />
      <circle cx={368.9} cy={47.7} r={1.2} fill={v("master_iso_on", 0, 0) > 0.5 ? "#ff4258" : "#4a1c24"} pointerEvents="none" filter={v("master_iso_on", 0, 0) > 0.5 ? "url(#glow)" : undefined} />
      {([["HI", 76.3, "master_iso_hi"], ["MID", 121.2, "master_iso_mid"], ["LOW", 165.1, "master_iso_lo"]] as const).map(([l, y, id]) =>
        <K key={l} x={368.9} y={y} r={12.6} aria={`Master isolator ${l}`} value={isoPos(v(id, 0, 0))} min={0} max={1} def={0.5}
          format={(p) => dbOrKill(isoDb(p))} onChange={(p) => set(id, 0, Math.abs(p - 0.5) < 0.012 ? 0 : isoDb(p))} />)}
      {/* multi I/O */}
      <SPush {...BTN} cx={411.5} cy={74.6} r={3.6} label="" aria="MULTI I/O mode" disabled title={NA(multiIo)} />
      <circle cx={403.0} cy={55.9} r={0.9} fill="#5a4610" pointerEvents="none" /><circle cx={420.0} cy={55.9} r={0.9} fill="#5a4610" pointerEvents="none" />
      <circle cx={403.0} cy={63.7} r={0.9} fill="#5a4610" pointerEvents="none" /><circle cx={420.0} cy={63.7} r={0.9} fill="#5a4610" pointerEvents="none" />
      <Dead x={411.5} y={102.4} r={4.8} aria="MULTI I/O channel select" why={multiIo} />
      <Dead x={411.5} y={136.9} r={5.2} aria="MULTI I/O level" why={multiIo} />
      <SPush cx={411.5} cy={173.4} r={5.4} label="" aria="MULTI I/O on/off" fill="#0c0c0d" ring="#9a6a2c" ringWidth={1.0} disabled title={NA(multiIo)} />
      {/* master channel: FILTER, BEAT FX ASSIGN (master), CUE */}
      <K x={327.0} y={214.6} r={7.4} finish={FILTER_FINISH} aria="Master filter" value={fKnob(4)} min={0} max={1} def={0} format={fFmt} onChange={(val) => fTurn(4, val)} />
      {assignKey(329.8, 240.2, 64, "Master beat FX assign")}
      <SPush {...CUE_A} cx={319.4} cy={260.0} r={5.0} label="CUE" size={2.5} aria="Master cue" lit={v("master_cue", 0, 0) > 0.5}
        onClick={() => set("master_cue", 0, v("master_cue", 0, 0) > 0.5 ? 0 : 1)} title="Master CUE A: monitor the master output in headphones A" />
      <SPush {...CUE_B} cx={338.2} cy={260.6} r={3.5} label={LED} size={2.6} aria="Master cue B" disabled title={NA("second headphone output (PHONES B)")} />
      {/* booth (interface outputs 5/6) + headphones B */}
      <K x={328.8} y={287.3} r={4.4} aria="Booth HI" title={`${BOOTH}. HI: ${dbFmt(v("booth_eq_hi", 0, 0))}`} value={bEqPos(v("booth_eq_hi", 0, 0))} min={0} max={1} def={0.5}
        format={(p) => dbFmt(bEqDb(p))} onChange={(p) => set("booth_eq_hi", 0, Math.abs(p - 0.5) < 0.012 ? 0 : bEqDb(p))} />
      <K x={328.8} y={307.6} r={4.4} aria="Booth LOW" title={`${BOOTH}. LOW: ${dbFmt(v("booth_eq_lo", 0, 0))}`} value={bEqPos(v("booth_eq_lo", 0, 0))} min={0} max={1} def={0.5}
        format={(p) => dbFmt(bEqDb(p))} onChange={(p) => set("booth_eq_lo", 0, Math.abs(p - 0.5) < 0.012 ? 0 : bEqDb(p))} />
      <K x={328.8} y={331.9} r={5.8} aria="Booth level" title={`${BOOTH}. Level: ${dbFmt(v("booth_db", 0, -60))}`} value={v("booth_db", 0, -60)} min={-60} max={6} def={0} format={dbFmt}
        onChange={(x) => set("booth_db", 0, x)} />
      <SPush {...BTN} cx={329.2} cy={365.3} r={3.5} label="CUE" size={2.0} aria="Headphones B link cue" disabled title={NA("second headphone output (PHONES B)")} />
      <Dead x={329.2} y={387.3} r={6.0} aria="Headphones B mix" why="second headphone output (PHONES B)" />
      <Dead x={329.2} y={422.8} r={6.0} aria="Headphones B level" why="second headphone output (PHONES B)" />

      {/* ---- BEAT FX: touch display ---- */}
      <rect x={351.6} y={198.8} width={70.8} height={55.8} rx={0.8} fill="#000" stroke="#2a2a2c" strokeWidth={0.4} />
      {page === "main" && <>
        <TKey x={352.6} y={199.8} w={16} h={5.4} aria={`BPM mode: ${tapMode ? "TAP" : "AUTO"} (touch to switch, hold in TAP for BPM setting)`} size={2.3}
          label={<><tspan fill={!tapMode && !quantize ? "#ffffff" : "#6b6e73"}>AUTO</tspan><tspan fill="#6b6e73">/</tspan><tspan fill={tapMode ? "#ffffff" : "#6b6e73"}>TAP</tspan></>}
          onDown={() => { bpmHold.current = { used: false, timer: window.setTimeout(() => { if (bpmHold.current && tapMode) { bpmHold.current.used = true; setPage("bpm"); } }, 800) }; }}
          onUp={() => {
            const h = bpmHold.current; bpmHold.current = null;
            if (!h) return; window.clearTimeout(h.timer);
            if (h.used) return;
            setQuantize(false);
            set("beat_fx_bpm", 0, tapMode ? 0 : Math.round(bpm * 10) / 10);
          }} />
        <g className={quantize && !masterDeck?.grid_valid ? "v10-alt" : undefined}>
          <TKey x={369.6} y={199.8} w={17} h={5.4} label="QUANTIZE" size={2.3} aria="Quantize" lit={quantize}
            onClick={() => { const q = !quantize; setQuantize(q); if (q) set("beat_fx_bpm", 0, 0); }} />
        </g>
        {quantize && !masterDeck?.grid_valid && <g className="v10-alt2" pointerEvents="none"><rect x={369.6} y={199.8} width={17} height={5.4} rx={0.8} fill="#3a0b10" /><Label x={378.1} y={203.3} size={2.3} weight={800} fill="#ff5a66">NO GRID</Label></g>}
        <TKey x={402.8} y={199.8} w={8.4} h={5.4} label="" aria="Fader curve settings" onClick={() => setPage("curve")} />
        <path d="M404.6 204.2Q409.4 204.2 409.6 200.8" fill="none" stroke="#d6d8db" strokeWidth={0.4} pointerEvents="none" />
        <TKey x={412.4} y={199.8} w={9} h={5.4} label="☰" size={3} aria="UTILITY / MY SETTINGS" title="Touch = MY SETTINGS, touch and hold = UTILITY"
          onDown={() => { menuHold.current = { used: false, timer: window.setTimeout(() => { if (menuHold.current) { menuHold.current.used = true; openMenu("util"); } }, 800) }; }}
          onUp={() => { const h = menuHold.current; menuHold.current = null; if (!h) return; window.clearTimeout(h.timer); if (!h.used) openMenu("my"); }} />
        <Label x={354.0} y={212.6} size={4.0} weight={800} fill="#ffffff" anchor="start">{fx.name}</Label>
        <g className={bpmUnknown ? "v10-alt" : undefined}><Label x={420.6} y={212.0} size={4.2} weight={800} fill="#ffffff" anchor="end">{bpm.toFixed(1)}</Label></g>
        <Label x={420.6} y={215.4} size={2.3} fill="#9b9ea3" anchor="end">{quantize ? "QUANTIZE" : tapMode ? "TAP BPM" : bpmUnknown ? "AUTO BPM —" : "AUTO BPM"}</Label>
        <Label x={354.0} y={216.6} size={2.3} fill={fxOn ? "#ff5a66" : "#6b6e73"} anchor="start">{fxOn ? "● ON" : "OFF"}</Label>
        {fx.kind === "beat"
          ? beatList.map(([l], k) => { const cw = 68.8 / beatList.length; return <g key={l}>
              <rect x={352.6 + k * cw} y={218.6} width={cw - 0.48} height={5} rx={0.6} fill={beatLabel === l ? "#e9eaec" : "#141518"} />
              <Label x={352.6 + k * cw + cw / 2 - 0.24} y={222.0} size={beatList.length > 10 ? 2.0 : 2.3} weight={700} fill={beatLabel === l ? "#0b0b0c" : "#b7b9bd"}>{l}</Label></g>; })
          : <Label x={354.0} y={222.6} size={3} weight={700} fill="#e9eaec" anchor="start">{fx.kind === "level" ? `LEVEL ${pct}%` : `PITCH ${pct > 0 ? "+" : ""}${pct}%`}</Label>}
        <Label x={354.0} y={228.0} size={2.3} fill="#9b9ea3" anchor="start">{fx.kind === "beat" ? `TIME ${Math.round(msOf(fxTime))} ms` : "TIME"}</Label>
        <Label x={420.6} y={228.0} size={2.3} fill="#9b9ea3" anchor="end">{`FREQ ${["LOW", "MID", "HI"].filter((_, k) => bands & (1 << k)).join(" ")}`}</Label>
        <rect ref={xpadRef} x={352.6} y={230.0} width={68.8} height={23.4} rx={1} fill="#101820" stroke="#2f4a5c" strokeWidth={0.35} role="slider" tabIndex={0}
          aria-label="X-PAD" aria-valuetext={fxOn ? "touched" : "released"} style={{ cursor: "pointer", touchAction: "none" }}
          onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* */ } xpad.current = { was: fxOn }; xPick(e.clientX); set("beat_fx_on", 0, 1); }}
          onPointerMove={(e) => { if (xpad.current) xPick(e.clientX); }}
          onPointerUp={xRelease} onPointerCancel={xRelease}>
          <title>{xRev ? "X-PAD (REVERB): touch = on, position = filter cut-off (wet low-pass: left 200 Hz … right open; the manual does not give the direction), release = off"
            : xShim ? "X-PAD (SHIMMER): touch = on, position = sparkle rate (left slow, right fast), release = off" : "X-PAD: touch = on at that value, slide to change, release = off"}</title>
        </rect>
        {xCells.map(([l], k) => <Label key={l} x={352.6 + (k + 0.5) * (68.8 / xCells.length)} y={250.6} size={2.3} fill="#6f8ea3">{l}</Label>)}
        {xCells.map(([l], k) => k > 0 && <path key={`d${l}`} d={`M${352.6 + k * (68.8 / xCells.length)} 231v21.4`} stroke="#1f3040" strokeWidth={0.25} pointerEvents="none" />)}
        <Label x={387.0} y={242.4} size={3} weight={800} fill="#3f6178">X-PAD</Label>
      </>}
      {page === "curve" && <>
        <Label x={354.0} y={204.6} size={2.9} weight={800} fill="#e9eaec" anchor="start">FADER CURVE SETTING</Label>
        <TKey x={414.4} y={199.8} w={7} h={5.4} label="×" size={3.4} aria="Close fader curve settings" onClick={() => setPage("main")} />
        <path d="M352.6 206.6H421.4" stroke="#2c2d30" strokeWidth={0.3} />
        <Label x={354.0} y={211.4} size={2.6} fill="#b7b9bd" anchor="start">CH FADER CURVE</Label>
        <g role="radiogroup" aria-label="Channel fader curve">
          {CH_CURVES.map(([l, val, d], k) => <CurveKey key={l} x={360 + k * 19} y={213.0} d={d} lit={v("fader_curve", 0, 0) === val} aria={`Channel fader curve: ${l}`} onClick={() => set("fader_curve", 0, val)} />)}
        </g>
        <Label x={354.0} y={230.8} size={2.6} fill="#b7b9bd" anchor="start">CROSS FADER CURVE</Label>
        <g role="radiogroup" aria-label="Crossfader curve">
          {XF_CURVES.map(([l, val, d], k) => <CurveKey key={l} x={360 + k * 19} y={232.4} d={d} lit={v("xf_curve", 0, 0) === val} aria={`Crossfader curve: ${l}`} onClick={() => set("xf_curve", 0, val)} />)}
        </g>
        {XF_CURVES.map(([l], k) => <Label key={l} x={368 + k * 19} y={245.6} size={2.3} fill="#8d9095">{l}</Label>)}
      </>}
      {page === "bpm" && <>
        <Label x={354.0} y={204.6} size={2.9} weight={800} fill="#e9eaec" anchor="start">BPM SETTING</Label>
        <path d="M352.6 206.6H421.4" stroke="#2c2d30" strokeWidth={0.3} />
        <TKey x={356} y={214} w={12} h={10} label="◀" size={3.4} aria="BPM −0.1" onClick={() => set("beat_fx_bpm", 0, Math.max(40, Math.round((bpm - 0.1) * 10) / 10))} />
        <Label x={387.0} y={222.4} size={6} weight={800} fill="#ffffff">{bpm.toFixed(1)}</Label>
        <TKey x={406} y={214} w={12} h={10} label="▶" size={3.4} aria="BPM +0.1" onClick={() => set("beat_fx_bpm", 0, Math.min(300, Math.round((bpm + 0.1) * 10) / 10))} />
        <TKey x={378} y={240} w={18} h={8} label="OK" size={3} aria="Close BPM setting" onClick={() => setPage("main")} />
      </>}
      {(page === "util" || page === "my") && (() => {
        const items = page === "util" ? UTIL_ITEMS : MY_ITEMS, title = page === "util" ? "UTILITY" : "MY SETTINGS";
        const it = mItem != null ? items[mItem] : null, bal = page === "util" && mItem === 0;
        const valTxt = (i: number) => { const c = mCur(page, i); return items[i].opts ? items[i].opts![c] : balLabel(c); };
        return <>
          <Label x={354.0} y={204.6} size={2.9} weight={800} fill="#e9eaec" anchor="start">{it ? it.name : title}</Label>
          <TKey x={414.4} y={199.8} w={7} h={5.4} label="×" size={3.4} aria={`Close ${title.toLowerCase()} screen`} onClick={() => { setMItem(null); setPage("main"); }} />
          <path d="M352.6 206.6H421.4" stroke="#2c2d30" strokeWidth={0.3} />
          {!it && items.map((m, i) => <g key={m.name}>
            <TKey x={352.6} y={207.8 + i * 6.3} w={68.8} h={5.8} label="" aria={`${title} item: ${m.name}`} onClick={() => { setMPend(mCur(page, i)); setMItem(i); }} />
            <Label x={354.4} y={207.8 + i * 6.3 + 3.9} size={2.3} fill="#d6d8db" anchor="start">{m.name}</Label>
            <Label x={420.2} y={207.8 + i * 6.3 + 3.9} size={2.3} weight={800} fill="#f3a41c" anchor="end">{valTxt(i)}</Label>
          </g>)}
          {it && !bal && it.opts && it.opts.map((o, k) => { const n = it.opts!.length, gw = 68.8 / n; return (
            <TKey key={o} x={352.6 + k * gw + 0.5} y={212} w={gw - 1} h={8} label={o} size={2.4} aria={`${title} value: ${o}`} lit={mPend === k} onClick={() => setMPend(k)} />); })}
          {bal && <>
            <TKey x={353.6} y={212} w={11} h={8} label="◀◀" size={2.8} aria="Balance −16" onClick={() => setMPend((p) => clamp(p - 16, -128, 127))} />
            <TKey x={366.2} y={212} w={11} h={8} label="◀" size={2.8} aria="Balance −1" onClick={() => setMPend((p) => clamp(p - 1, -128, 127))} />
            <Label x={387.0} y={218.8} size={4.6} weight={800} fill="#ffffff">{balLabel(mPend)}</Label>
            <TKey x={396.8} y={212} w={11} h={8} label="▶" size={2.8} aria="Balance +1" onClick={() => setMPend((p) => clamp(p + 1, -128, 127))} />
            <TKey x={409.4} y={212} w={11} h={8} label="▶▶" size={2.8} aria="Balance +16" onClick={() => setMPend((p) => clamp(p + 16, -128, 127))} />
            <TKey x={376.5} y={223} w={21} h={6} label="CENTER" size={2.3} aria="Balance centre" onClick={() => setMPend(0)} />
          </>}
          {it && <>
            <TKey x={356} y={240} w={24} h={8} label="CANCEL" size={2.6} aria={`Cancel ${title.toLowerCase()} change`} onClick={() => setMItem(null)} />
            <TKey x={394} y={240} w={24} h={8} label="OK" size={3} aria={`Confirm ${title.toLowerCase()} change`} onClick={() => { mApply(page, mItem!, mPend); setMItem(null); }} />
          </>}
        </>;
      })()}
      <SPush {...BTN} cx={367.6} cy={275.5} r={4.8} label="◀" size={3} aria="Beat left" onClick={() => beatStep(-1)} />
      <SPush {...BTN} cx={387.1} cy={275.5} r={6.2} label="TAP" size={2.6} aria="Tap" onDown={tapDown} onUp={tapUp} />
      <circle cx={387.1} cy={275.5} r={7.4} fill="none" stroke="#a2a2a5" strokeWidth={0.35} pointerEvents="none" />
      <SPush {...BTN} cx={406.9} cy={275.5} r={4.8} label="▶" size={3} aria="Beat right" onClick={() => beatStep(1)} />
      {([["LOW", 367.6, 1], ["MID", 387.1, 2], ["HI", 406.9, 4]] as const).map(([l, x, bit]) =>
        <SPush key={l} {...BTN} cx={x} cy={300.1} r={4.8} label={l} size={2.4} aria={`FX frequency ${l}`} lit={(bands & bit) !== 0} color="#f4f4f4"
          onClick={() => { const nb = bands ^ bit; if (nb) set("beat_fx_bands", 0, nb); }} />)}
      <Detent x={387.1} y={326.7} r={5.0} n={FX.length} value={fxIdx} names={FX.map((f) => f.name)} aria="Beat FX select"
        onPick={(i) => {
          set("beat_fx_type", 0, FX[i].id); setPage("main"); setMItem(null); set("beat_fx_param", 0, -1); set("beat_fx_rate", 0, -1); set("beat_fx_lpf", 0, 0);
          if (FX[i].kind !== fx.kind) set("beat_fx_time", 0, FX[i].kind === "beat" ? 1 / 2 : FX[i].kind === "level" ? 0.5 : 0);
        }} />
      <K x={387.1} y={358.0} r={6.6} aria={tapHeld ? "Beat FX time (BPM while TAP is held)" : "Beat FX time"} finish={{ pointer: "none" }} {...timeKnob} />
      <K x={387.1} y={393.5} r={5.8} aria="Beat FX level/depth" value={v("beat_fx_depth", 0, 0.5)} min={0} max={1} def={0.5}
        format={(x) => (x < 0.01 ? "original sound" : `${Math.round(x * 100)}%`)} onChange={(x) => set("beat_fx_depth", 0, x)} />
      <g className={fxOn ? "v10-blink" : undefined}>
        <SPush cx={387.1} cy={422.4} r={7.0} label="" aria="Beat FX on/off" lit={fxOn} color="#0c0c0d" fill="#0c0c0d" ring={fxOn ? "#f4f4f4" : "#7c7c80"} ringWidth={1.3}
          onClick={() => set("beat_fx_on", 0, fxOn ? 0 : 1)} />
      </g>
      <circle cx={387.1} cy={422.4} r={9.0} fill="none" stroke="#8a8a8d" strokeWidth={0.4} pointerEvents="none" />
    </Unit>
  );
}
