#!/usr/bin/env python3
"""Generates site/assets/transition.svg: the schematic on the landing page (two tracks on a beat grid, a
bass-exchange transition, a playhead that sweeps once). It is an illustration, not a measurement: the
amplitudes are a synthetic four-on-the-floor pattern with seeded jitter, so output is reproducible.

Usage: python3 -I tools/landing_transition_svg.py [out.svg [en|pl]]
"""
import math, random, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "site/assets/transition.svg"
LANG = sys.argv[2] if len(sys.argv) > 2 else "en"     # "en" or "pl": the words inside the picture
TXT = {"en": {"label": "Schematic of a bass exchange: track A in blue gives way to track B in amber on a shared beat grid while a playhead moves across.",
              "title": "Schematic of a bass exchange", "a": "Track A", "b": "Track B", "bpm": "128.0 BPM", "bar": "bar", "swap": "bass exchange"},
       "pl": {"label": "Schemat wymiany basu: niebieski utwór A ustępuje bursztynowemu utworowi B na wspólnej siatce beatów, a znacznik odtwarzania przesuwa się w prawo.",
              "title": "Schemat wymiany basu", "a": "Utwór A", "b": "Utwór B", "bpm": "128,0 BPM", "bar": "takt", "swap": "wymiana basu"}}[LANG]
W, H = 1600, 380
X0, X1 = 120, 1560            # lane area (the left gutter holds the track names)
BEAT = 24                     # px per beat -> 60 beats = 15 bars
STEP = BEAT / 4               # one 16th note
BARS = round((X1 - X0) / (BEAT * 4))
WIN0, WIN1 = X0 + 7 * 4 * BEAT, X0 + 11 * 4 * BEAT   # transition window: bars 8-12
SWAP = (WIN0 + WIN1) / 2
LANE_A, LANE_B = 112, 270     # lane centre lines
HALF = 52                     # max half-height of a lane
CA, CB = "#9ebeff", "#ffcb78"  # deck colours used by the app
INK, MUTED, LINE = "#e9ebe4", "#858b82", "#343834"

def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)

def amp(i, rnd):
    """Synthetic techno energy per 16th: kick on the beat, quiet tail, off-beat bass/hat."""
    s = i % 4
    base = (1.0, 0.34, 0.58, 0.30)[s]
    swell = 0.86 + 0.14 * math.sin(i / 17.0)
    return min(1.0, base * swell * (0.92 + 0.16 * rnd.random()))

def lane(cy, colour, gain, seed):
    rnd = random.Random(seed)
    out = []
    n = int((X1 - X0) / STEP)
    for i in range(n):
        x = X0 + i * STEP
        g = gain(x + STEP / 2)
        if g <= 0.015:
            continue
        h = max(1.2, amp(i, rnd) * g * HALF)
        out.append(f'<rect x="{x + 0.6:.2f}" y="{cy - h:.2f}" width="{STEP - 1.4:.2f}" height="{2 * h:.2f}" rx="1.1"/>')
    return f'<g fill="{colour}">' + "".join(out) + "</g>"

# Track A holds until the swap, then leaves; Track B arrives with the swap and takes over.
gain_a = lambda x: 1.0 if x < WIN0 else 1.0 - smooth((x - WIN0) / (WIN1 - WIN0))
gain_b = lambda x: 0.0 if x < WIN0 else smooth((x - WIN0) / (WIN1 - WIN0)) if x < WIN1 else 1.0

grid = []
for b in range(0, int((X1 - X0) / BEAT) + 1):
    x = X0 + b * BEAT
    strong = b % 4 == 0
    grid.append(f'<line x1="{x}" x2="{x}" y1="22" y2="{H - 46}" stroke="{"#4b504b" if strong else LINE}" '
                f'stroke-width="{1.4 if strong else 1}" opacity="{0.9 if strong else 0.5}"/>')
bars = []
for k in range(0, BARS + 1, 2):
    x = X0 + k * 4 * BEAT
    bars.append(f'<text x="{x}" y="{H - 18}" text-anchor="middle">{k + 1}</text>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="{TXT["label"]}">
<title>{TXT["title"]}</title>
<style>
  text{{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:15px;fill:{MUTED}}}
  .name{{fill:{INK};font-size:17px;font-weight:700}}
  .num{{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:14px;fill:{MUTED}}}
  .swap{{fill:{INK};font-size:15px;font-weight:600}}
  #unplayed,#head{{animation:sweep 9s cubic-bezier(.45,.05,.35,1) .6s both}}
  @keyframes sweep{{from{{transform:translateX(0)}}to{{transform:translateX({SWAP - X0:.0f}px)}}}}
  @media (prefers-reduced-motion:reduce){{#unplayed,#head{{animation:none;transform:translateX({SWAP - X0:.0f}px)}}}}
</style>
<rect width="{W}" height="{H}" fill="#101110"/>
<rect x="{WIN0}" y="22" width="{WIN1 - WIN0}" height="{H - 68}" fill="#1b1d1b"/>
{"".join(grid)}
<text class="name" x="16" y="{LANE_A - 4}">{TXT["a"]}</text><text class="num" x="16" y="{LANE_A + 18}">{TXT["bpm"]}</text>
<text class="name" x="16" y="{LANE_B - 4}">{TXT["b"]}</text><text class="num" x="16" y="{LANE_B + 18}">{TXT["bpm"]}</text>
<line x1="{X0}" x2="{X1}" y1="{LANE_A}" y2="{LANE_A}" stroke="{LINE}"/><line x1="{X0}" x2="{X1}" y1="{LANE_B}" y2="{LANE_B}" stroke="{LINE}"/>
{lane(LANE_A, CA, gain_a, 7)}
{lane(LANE_B, CB, gain_b, 11)}
<line x1="{SWAP}" x2="{SWAP}" y1="22" y2="{H - 46}" stroke="{INK}" stroke-width="1.4" stroke-dasharray="5 6" opacity=".75"/>
<g class="num" text-anchor="middle">{"".join(bars)}</g>
<text class="num" x="16" y="{H - 18}">{TXT["bar"]}</text>
<rect id="unplayed" x="{X0}" y="0" width="{X1 - X0 + 40}" height="{H - 46}" fill="#101110" opacity=".62"/>
<rect id="head" x="{X0 - 1}" y="14" width="2.5" height="{H - 58}" fill="{INK}"/>
<text class="swap" x="{SWAP + 10}" y="42">{TXT["swap"]}</text>
</svg>
'''
open(OUT, "w", encoding="utf-8").write(svg)
print(f"wrote {OUT} ({len(svg) / 1024:.1f} KiB), {BARS} bars, window bars 8-12")
