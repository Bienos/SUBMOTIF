#!/usr/bin/env python3
"""Generates the data-driven graphics on the landing page into the `<!-- gen:NAME -->` regions of site/index.html (English)
and site/pl/index.html (Polish; the app's own names stay English, the explanations are translated):

  explorer  the handover explorer: for each transition recipe, how loud track A and track B are in the low, mid
            and high band over the overlap. The curves are drawn from the recipe automation in
            host/src/transitions.rs (`apply`), simplified to three bands; names, overlaps and the journey
            presets are read from host/src/transitions.rs, host/src/planner.rs and the Set screen at build time,
            so a rename or a changed preset in the app fails this tool instead of drifting on the page.
  journey   the energy-journey and lock demo (the corridors are the planner's presets).

These are illustrations of how the app behaves, not measurements and not audio.

  python3 -I tools/landing_graphics.py            # write the regions
  python3 -I tools/landing_graphics.py --check    # exit 1 if the page is out of step with the Rust sources
"""
import html, json, math, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = {"en": ROOT / "site" / "index.html", "pl": ROOT / "site" / "pl" / "index.html"}
HR = 0.92            # fader headroom the app computes per pair (0.707 to 1.0); one fixed value for the drawing
LOW_HZ, MID_HZ, HIGH_HZ = 100.0, 700.0, 5000.0   # band centres used only for the filter-assisted drawing


def die(msg):
    print("landing_graphics:", msg, file=sys.stderr)
    sys.exit(2)


# ----------------------------------------------------------------------------------------- read the app's sources
def parse_recipes():
    src = (ROOT / "host/src/transitions.rs").read_text(encoding="utf-8")
    out = {}
    for m in re.finditer(r'Recipe::(\w+) => RecipeInfo \{ id: r, name: "([^"]+)", summary: "([^"]+)", overlaps: &\[([0-9, ]+)\] \}', src):
        out[m[1]] = {"name": m[2], "summary": m[3], "overlaps": [int(x) for x in m[4].split(",")]}
    if set(out) != {"Blend", "BassSwap", "PercussionFirst", "FilterOut", "Breakdown"}:
        die(f"transitions.rs: expected five recipes in info(), found {sorted(out)}")
    return out


def parse_journeys():
    src = (ROOT / "host/src/planner.rs").read_text(encoding="utf-8")
    body = re.search(r"pub fn journey_preset.*?\n\}\n", src, re.S)
    if not body:
        die("planner.rs: journey_preset not found")
    pre = {}
    for m in re.finditer(r'"(\w+)" => vec!\[(.*?)\],', body[0]):
        pre[m[1]] = [[float(x) for x in t] for t in re.findall(r"\(([\d.]+), ([\d.]+), ([\d.]+)\)", m[2])]
    ui = (ROOT / "apps/desktop/src/screens/SetScreen.tsx").read_text(encoding="utf-8")
    labels = re.search(r"const JOURNEYS: \[string, string\]\[\] = \[(.*?)\];", ui, re.S)
    if not labels:
        die("SetScreen.tsx: JOURNEYS not found")
    order = re.findall(r'\["(\w+)", "([^"]+)"\]', labels[1])
    want = ["warm_up", "peak_time", "wave", "hypnotic", "open"]
    if [k for k, _ in order] != want or any(k not in pre for k in want[:-1]):
        die(f"journeys changed: UI {[k for k, _ in order]}, presets {sorted(pre)}")
    pre["open"] = [[0.0, 0.0, 1.0], [1.0, 0.0, 1.0]]      # planner.rs: the `_` arm
    return order, pre


# ------------------------------------------------------------------------------------------------- automation model
def shape(curve, x):
    return {"lin": x, "epi": math.sin(x * math.pi / 2), "epo": 1 - math.cos(x * math.pi / 2)}[curve]


class Chan:
    """Piecewise automation of one control, evaluated like the schedule: hold, ramp, hold."""
    def __init__(self, init, *segs):
        self.init, self.segs = init, sorted(segs, key=lambda s: s[0])

    def at(self, t):
        v = self.init
        for t0, t1, v0, v1, c in self.segs:
            if t < t0:
                break
            if t >= t1:
                v = 10 ** (v1 / 20) if c == "db" else v1
                continue
            x = (t - t0) / (t1 - t0)
            if c == "db":     # EQ ramp written in dB, drawn as amplitude
                v = 10 ** ((v0 + (v1 - v0) * x) / 20)
            elif c == "epo":  # Curve::EqualPowerOut = v1 + (v0 - v1) * cos
                v = v1 + (v0 - v1) * math.cos(x * math.pi / 2)
            else:
                v = v0 + (v1 - v0) * shape(c, x)
            break
        return v

    def breaks(self):
        return [t for s in self.segs for t in s[:2]]


def S(t0, t1, v0, v1, c="lin"):
    return (t0, t1, v0, v1, c)


ONE = Chan(1.0)


def hp(fc, f):
    """Gentle two-pole high-pass magnitude, used only to draw the filter-assisted recipe."""
    return 1 / math.sqrt(1 + (fc / f) ** 4)


def build(key, n):
    """channels[(deck, band)] -> callable t -> level in 0..1 for one recipe at n bars of overlap."""
    beat = 1 / (4 * n)
    hr = HR
    A = dict(f=ONE, lo=ONE, mid=ONE, hi=ONE)
    B = dict(f=ONE, lo=ONE, mid=ONE, hi=ONE)
    filt = None
    if key == "Blend":
        B["f"] = Chan(0, S(0, .5, 0, hr, "epi"), S(.75, 1, hr, 1))
        A["f"] = Chan(1, S(.25, .5, 1, hr), S(.75, 1, hr, 0, "epo"))
        B["lo"] = Chan(0, S(.5, 1, 0, 1)); A["lo"] = Chan(1, S(.5, 1, 1, 0))
    elif key == "BassSwap":
        B["f"] = Chan(0, S(0, .5, 0, hr, "epi"), S(.75, 1, hr, 1))
        A["f"] = Chan(1, S(.25, .5, 1, hr), S(.75, 1, hr, 0, "epo"))
        B["lo"] = Chan(0, S(.5, .5 + beat, 0, 1)); A["lo"] = Chan(1, S(.5, .5 + beat, 1, 0))
    elif key == "PercussionFirst":
        B["f"] = Chan(0, S(0, .25, 0, 1, "epi"))
        A["f"] = Chan(1, S(.75, 1, 1, 0, "epo"))
        B["lo"] = Chan(0, S(.75, .75 + beat, 0, 1)); A["lo"] = Chan(1, S(.75, .75 + beat, 1, 0))
        B["mid"] = Chan(10 ** (-12 / 20), S(.75, 1, -12, 0, "db"))
    elif key == "FilterOut":
        B["f"] = Chan(0, S(0, .5, 0, hr, "epi"), S(.75, 1, hr, 1))
        A["f"] = Chan(1, S(.25, .5, 1, hr), S(.75, 1, hr, 0, "epo"))
        B["lo"] = Chan(0, S(.5, .75, 0, 1))
        filt = lambda t: 20.0 if t <= .5 else 20.0 * 60.0 ** ((t - .5) / .5)   # 20 Hz -> 1200 Hz, exponential
    elif key == "Breakdown":
        B["f"] = Chan(1)
        B["lo"] = Chan(0, S(.5, .5 + beat, 0, 1))
        A["lo"] = Chan(1, S(0, .5, 1, 0))
        A["f"] = Chan(1, S(0, 1, 1, 0, "epo"))
    elif key == "Crossfade":
        B["f"] = Chan(0, S(0, 1, 0, 1, "epi")); A["f"] = Chan(1, S(0, 1, 1, 0, "epo"))
    else:
        die(f"unknown recipe {key}")

    def mk(d, ch, band, hz):
        def f(t):
            v = ch["f"].at(t) * ch[band].at(t)
            if d == "A" and filt:
                v *= hp(filt(t), hz)
            return v
        return f
    out = {}
    for d, ch in (("A", A), ("B", B)):
        out[(d, "lo")] = mk(d, ch, "lo", LOW_HZ)
        out[(d, "mid")] = mk(d, ch, "mid", MID_HZ)
        out[(d, "hi")] = mk(d, ch, "hi", HIGH_HZ)
    brk = sorted({0.0, 1.0} | {t for ch in (A, B) for c in ch.values() for t in c.breaks()})
    return out, brk


# ------------------------------------------------------------------------------------------------------- geometry
def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x0, y0), (x1, y1) = pts[a], pts[b]
        dx, dy = x1 - x0, y1 - y0
        norm = math.hypot(dx, dy) or 1e-12
        far, idx = 0.0, None
        for i in range(a + 1, b):
            d = abs(dy * (pts[i][0] - x0) - dx * (pts[i][1] - y0)) / norm
            if d > far:
                far, idx = d, i
        if idx is not None and far > eps:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


def sample(fn, brk, steps=480):
    ts = sorted({i / steps for i in range(steps + 1)} | set(brk) | {min(1, b + 1e-6) for b in brk})
    return rdp([(t, max(0.0, min(1.0, fn(t)))) for t in ts], 0.0025)


W, H, PAD = 1000, 100, 5
X = lambda t: t * W
Y = lambda v: H - PAD - v * (H - 2 * PAD)


def line(pts):
    return "M" + " L".join(f"{X(t):.1f},{Y(v):.1f}" for t, v in pts)


def area(pts):
    return line(pts) + f" L{W},{H - PAD} L0,{H - PAD} Z"


def band_svg(label, a_pts, b_pts, shared_pts):
    shared = f'<path class="shared" d="{area(shared_pts)}"/>' if shared_pts else ""
    return (f'<svg class="band" viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
            f'<line class="half" x1="0" x2="{W}" y1="{Y(.5):.1f}" y2="{Y(.5):.1f}"/>'
            f'<path class="a-fill" d="{area(a_pts)}"/><path class="b-fill" d="{area(b_pts)}"/>{shared}'
            f'<path class="a-line" d="{line(a_pts)}"/><path class="b-line" d="{line(b_pts)}"/></svg>')


# --------------------------------------------------------------------------------------------------- the explorer
COPY = {
    "BassSwap": ("B comes in with its bass cut. Halfway through, the two basslines trade places within a single beat. "
                 "A then fades out over the last quarter.",
                 "In the low row, A's bass leaves in the very beat that B's arrives, so the two basses are never together for more than an instant."),
    "Blend": ("The long, gradual one. B fades in with its lows held back, then the low end crossfades slowly over the second half.",
              "Through the second half both basses sound at once, a little each. The red area is that shared low end."),
    "PercussionFirst": ("B enters as a thin rhythmic layer, its bass removed and its mids pulled back. "
                        "Three quarters of the way through, the bass swaps and B's mids return.",
                        "Look at the mid row: B starts quiet there and only opens up after the swap."),
    "FilterOut": ("A runs through a high-pass filter that rises in the second half, so its lows and then its mids leave "
                  "while B takes the bass. The filter is reset afterwards.",
                  "A's low row falls away before its mid row. B's bass is already arriving while A's is still being filtered, so the two overlap briefly. The filter is drawn as a gentle curve; the app's own may differ."),
    "Breakdown": ("A short handover. A ends a phrase into its breakdown or outro while B starts from its intro. "
                  "B's bass returns halfway through.",
                  "B is at full level from the first bar, with only its bass held back until the middle."),
    "Crossfade": ("Not an app recipe, drawn for comparison. Both tracks fade across with every frequency intact.",
                  "In the middle both basslines sound at the same level. The red area is the muddy low end the recipes avoid."),
}
COPY_PL = {
    "BassSwap": ("B wchodzi bez basu. W połowie oba basy zamieniają się miejscami w ciągu jednego beatu. "
                 "Potem A wycisza się przez ostatnią ćwiartkę.",
                 "W dolnym rzędzie bas A znika w tym samym beacie, w którym pojawia się bas B, więc oba basy nigdy nie grają razem dłużej niż chwilę."),
    "Blend": ("Ten długi i płynny. B wchodzi powoli, z przytrzymanym dołem, a potem niskie pasmo przenika się wolno przez drugą połowę.",
              "W drugiej połowie oba basy brzmią naraz, każdy trochę. Czerwone pole to ten wspólny dół."),
    "PercussionFirst": ("B wchodzi jako cienka warstwa rytmiczna: bez basu i z wycofanymi środkami. "
                        "Po trzech czwartych bas się zamienia i środek B wraca.",
                        "Spójrz na rząd środkowy: B zaczyna tam cicho i otwiera się dopiero po zamianie."),
    "FilterOut": ("A przechodzi przez filtr górnoprzepustowy, który podnosi się w drugiej połowie, więc jego dół, a potem środek odchodzą, "
                  "gdy B przejmuje bas. Potem filtr wraca do zera.",
                  "Dół A opada przed jego środkiem. Bas B już wchodzi, gdy bas A jest jeszcze filtrowany, więc na chwilę się nakładają. "
                  "Filtr narysowano jako łagodną krzywą; ten w aplikacji może się różnić."),
    "Breakdown": ("Krótkie przejście. A kończy frazę w breakdownie lub outro, a B startuje od intra. Bas B wraca w połowie.",
                  "B ma pełny poziom od pierwszego taktu; tylko jego bas czeka do połowy."),
    "Crossfade": ("To nie jest przepis z aplikacji, narysowany dla porównania. Oba utwory przenikają się ze wszystkimi częstotliwościami.",
                  "W środku oba basy brzmią z tą samą głośnością. Czerwone pole to ten błotnisty dół, którego przepisy unikają."),
}
G = {
    "en": {"names": {"Crossfade": "Plain crossfade"}, "bars": lambda n: f"{n} bars", "cmp": "comparison", "bands": ("High", "Mid", "Low"), "axis": "Bar",
           "ov": lambda n, app, offered: f"Drawn over {n} bars. The app offers {offered}.", "ov_cmp": lambda n: f"Drawn over {n} bars, for comparison only.",
           "or": " or ", "notice": "Notice", "copy": COPY,
           "aria": lambda n, name, notice: f"How loud track A and track B are in the low, mid and high bands over {n} bars of {name}. {notice}",
           "legend": ("Track A, leaving", "Track B, arriving", "Both basses at once"), "play": "Play", "pos": "Position in the handover",
           "jr_aria": "Energy journey", "jr_y": ("High", "Low"), "regen": "Regenerate after locks", "unlock": "Unlock all", "jr_labels": None},
    "pl": {"names": {"BassSwap": "Wymiana basu", "Blend": "Długi blend", "PercussionFirst": "Najpierw perkusja", "FilterOut": "Z filtrem",
                     "Breakdown": "Przejście przez breakdown", "Crossfade": "Zwykły crossfade"},
           "bars": lambda n: f"{n} taktów", "cmp": "porównanie", "bands": ("Wysokie", "Średnie", "Niskie"), "axis": "Takt",
           "ov": lambda n, app, offered: f"Rysunek na {n} taktów. W aplikacji „{app}”, długość do wyboru: {offered}.",
           "ov_cmp": lambda n: f"Rysunek na {n} taktów, tylko dla porównania.",
           "or": " lub ", "notice": "Zwróć uwagę", "copy": COPY_PL,
           "aria": lambda n, name, notice: f"Jak głośne są utwory A i B w pasmach niskim, średnim i wysokim przez {n} taktów: {name}. {notice}",
           "legend": ("Utwór A, schodzi", "Utwór B, wchodzi", "Oba basy naraz"), "play": "Odtwórz", "pos": "Położenie w przejściu",
           "jr_aria": "Przebieg energii", "jr_y": ("Wysoka", "Niska"), "regen": "Wygeneruj ponownie po blokadach", "unlock": "Odblokuj wszystkie",
           "jr_labels": {"warm_up": "Rozgrzewka (rosnąca)", "peak_time": "Szczyt (wysoka, plateau)", "wave": "Fale (wzrost, spadek, wzrost)",
                         "hypnotic": "Hipnotyczny (stała, powolna zmiana)", "open": "Otwarty (bez celu energii)"}},
}
ORDER = ["BassSwap", "Blend", "PercussionFirst", "FilterOut", "Breakdown", "Crossfade"]
DRAW_BARS = {"BassSwap": 16, "Blend": 32, "PercussionFirst": 16, "FilterOut": 16, "Breakdown": 8, "Crossfade": 16}
SLUG = {"BassSwap": "bass_swap", "Blend": "blend", "PercussionFirst": "percussion_first", "FilterOut": "filter_out",
        "Breakdown": "breakdown", "Crossfade": "crossfade"}


def r_explorer(loc):
    info = parse_recipes()
    g = G[loc]
    radios, tabs, panels = [], [], []
    for i, key in enumerate(ORDER):
        slug, n = SLUG[key], DRAW_BARS[key]
        app = info[key]["name"] if key in info else None
        name = g["names"].get(key) or app
        if key in info:
            ov = info[key]["overlaps"]
            offered = ", ".join(map(str, ov[:-1])) + f"{g['or']}{ov[-1]}" if len(ov) > 1 else str(ov[0])
            ovtxt = g["ov"](n, app, offered)
            short = g["bars"](n)
        else:
            ovtxt = g["ov_cmp"](n)
            short = g["cmp"]
        ch, brk = build(key, n)
        pts = {k: sample(f, brk) for k, f in ch.items()}
        shared = sample(lambda t: min(ch[("A", "lo")](t), ch[("B", "lo")](t)), brk)
        has_shared = max(v for _, v in shared) > 0.02
        rows = list(zip(("hi", "mid", "lo"), g["bands"]))
        bands = "".join(band_svg(lab, pts[("A", b)], pts[("B", b)], shared if (b == "lo" and has_shared) else None) for b, lab in rows)
        data = {d: {b: [[round(t, 4), round(v, 3)] for t, v in pts[(d, b)]] for b, _ in rows} for d in "AB"}
        cols = n // 4
        axis = "".join(f"<span>{1 + 4 * k}</span>" for k in range(cols))
        what, notice = g["copy"][key]
        checked = " checked" if i == 0 else ""
        radios.append(f'<input type="radio" name="recipe" id="rc-{slug}" value="{slug}"{checked}>')
        mini = (f'<svg class="mini" viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
                + (f'<path class="shared" d="{area(shared)}"/>' if has_shared else "")
                + f'<path class="a-line" d="{line(pts[("A", "lo")])}"/><path class="b-line" d="{line(pts[("B", "lo")])}"/></svg>')
        sep = ' class="sep"' if key == "Crossfade" else ""
        tabs.append(f'<label for="rc-{slug}"{sep}>{mini}<span class="nm">{html.escape(name)}</span><span class="sub">{short}</span></label>')
        panels.append(
            f'<section class="ex-panel" data-recipe="{slug}" aria-labelledby="exh-{slug}">'
            f'<header><h3 id="exh-{slug}">{html.escape(name)}</h3><p class="ov">{ovtxt}</p></header>'
            f'<div class="stage" data-bars="{n}" data-axis="{g["axis"]}" data-curves="{html.escape(json.dumps(data, separators=(",", ":")))}" '
            f'role="img" aria-label="{html.escape(g["aria"](n, name, notice))}">'
            f'<div class="labels" aria-hidden="true">' + "".join(f"<span>{b}</span>" for b in g["bands"]) + '</div>'
            f'<div class="plot bars-{n}">{bands}<div class="unplayed"></div><div class="playhead"></div></div>'
            f'<div class="axis cols-{cols}" aria-hidden="true">{axis}</div></div>'
            f'<p class="what">{html.escape(what)}</p><p class="notice"><strong>{g["notice"]}</strong> {html.escape(notice)}</p></section>')
    la, lb, lx = g["legend"]
    legend = f'<ul class="legend"><li><i class="sw a"></i>{la}</li><li><i class="sw b"></i>{lb}</li><li><i class="sw x"></i>{lx}</li></ul>'
    controls = (f'<div class="ex-controls" hidden><button type="button" class="ex-play">{g["play"]}</button>'
                f'<label class="ex-scrub-l"><span class="sr">{g["pos"]}</span><input class="ex-scrub" type="range" min="0" max="1000" value="1000"></label>'
                '<p class="ex-readout" aria-hidden="true"></p></div>')
    return ("".join(radios) + '<div class="ex-tabs">' + "".join(tabs) + "</div>"
            + '<div class="ex-stages">' + legend + "".join(panels) + controls + "</div>")


# ---------------------------------------------------------------------------------------------------- the journey demo
def r_journey(loc):
    order, pre = parse_journeys()
    g = G[loc]
    if g["jr_labels"]:
        order = [(k, g["jr_labels"][k]) for k, _ in order]
    data = {k: pre[k] for k, _ in order}
    btns = "".join(f'<button type="button" role="radio" aria-checked="{"true" if i == 0 else "false"}" data-journey="{k}">{html.escape(lab)}</button>'
                   for i, (k, lab) in enumerate(order))
    return (f'<div class="journey" data-journeys="{html.escape(json.dumps(data, separators=(",", ":")))}" hidden>'
            f'<div class="jr-bar"><div class="jr-pick" role="radiogroup" aria-label="{g["jr_aria"]}">{btns}</div></div>'
            f'<div class="jr-main"><div class="jr-y" aria-hidden="true"><span>{g["jr_y"][0]}</span><span>{g["jr_y"][1]}</span></div>'
            '<svg class="jr-plot" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" focusable="false"></svg>'
            '<div class="jr-locks"></div></div>'
            '<div class="jr-foot"><p class="jr-status" role="status"></p><div class="jr-actions">'
            f'<button type="button" class="jr-regen">{g["regen"]}</button>'
            f'<button type="button" class="jr-unlock">{g["unlock"]}</button></div></div></div>')


REGIONS = {"explorer": r_explorer, "journey": r_journey}


def parity():
    """The two pages must have the same structure: same ids, same number of sections, headings, figures, list items and so on."""
    pages = {loc: p.read_text(encoding="utf-8") for loc, p in PAGES.items()}
    problems = []
    ids = {loc: re.findall(r'\sid="([^"]+)"', txt) for loc, txt in pages.items()}
    if ids["en"] != ids["pl"]:
        problems.append("ids differ: " + ", ".join(sorted(set(ids["en"]) ^ set(ids["pl"]))) if set(ids["en"]) != set(ids["pl"]) else "ids are in a different order")
    for tag in ("section", "article", "details", "h1", "h2", "h3", "h4", "figure", "figcaption", "img", "li", "p", "button", "svg", "noscript", "dt", "a"):
        n = {loc: len(re.findall(rf"<{tag}[\s>]", txt)) for loc, txt in pages.items()}
        if n["en"] != n["pl"]:
            problems.append(f"<{tag}>: {n['en']} in English, {n['pl']} in Polish")
    return problems


def main():
    check = "--check" in sys.argv[1:]
    stale = []
    for loc, page in PAGES.items():
        if not page.exists():
            die(f"missing page: {page}")
        text = page.read_text(encoding="utf-8")
        new = text
        for name, fn in REGIONS.items():
            pat = re.compile(rf"(<!-- gen:{name} -->).*?(<!-- /gen:{name} -->)", re.S)
            if not pat.search(new):
                die(f"region {name} not found in {page}")
            body = fn(loc)
            new = pat.sub(lambda m: f"{m.group(1)}\n{body}\n{m.group(2)}", new)
        if check:
            if new != text:
                stale.append(str(page.relative_to(ROOT)))
        else:
            page.write_text(new, encoding="utf-8")
            print(f"regenerated {', '.join(REGIONS)} in {page} ({len(new) / 1024:.0f} KiB)")
    if check:
        if stale:
            print("CHECK FAILED: graphics out of step with host/src (run tools/landing_graphics.py):", ", ".join(stale))
            sys.exit(1)
        print("graphics regions agree with host/src in", ", ".join(PAGES), ":", ", ".join(REGIONS))
    bad = parity()
    if bad:
        print("PARITY FAILED: the English and Polish pages differ in structure:\n  " + "\n  ".join(bad))
        if check:
            sys.exit(1)
    elif check:
        print("English and Polish pages have the same structure")


main()
