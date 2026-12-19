#!/usr/bin/env python3
# Writes the DJ booth section (ADR-109) into site/index.html and site/pl/index.html between <!-- gen:booth --> markers.
# Usage: python3 -I tools/landing_booth.py   (run from the repository root)
import sys
T = {
 "en": dict(kicker="DJ booth · runs in your browser", h="Two decks of hard techno. <em>Mix them.</em>",
   intro="Thirty-two original tracks, synthesised live in four styles of today&rsquo;s fast techno: hard groove, rave, dark raw and hypnotic. Load one on each deck, press play, line them up with <strong>Sync</strong> and blend with the EQ, the filter and the faders. Or press <strong>Auto-mix</strong> and watch a bass swap happen on the controls.",
   nojs="The DJ booth needs JavaScript and sound in your browser.",
   view="View", vjam="Loop maker", vbooth="DJ booth", new="new", deck="Deck", hot="Hot cues: jump to a section on deck", secs=["Intro","Build","Main","Break","Drop","Outro"], remain="elapsed", play="Play", cue="Cue: back to the start", sync="Sync", loop="Loop (beats)", tempo="Tempo",
   trim="Trim", hi="Hi", mid="Mid", low="Low", filter="Filter", kill="Kill", fader="channel fader", level="Master", fx="Beat FX",
   fxs=["Echo","Reverb","Flanger","Roll","Trans","Crush"], depth="Depth", on="FX on", src="FX source", beat="FX length in beats", master="M",
   xf="Crossfader", curve="Crossfader curve", power="Smooth", smooth="Club", cut="Cut", auto="Auto-mix", phase="Phase",
   crate="Crate", cfl="Show style", cfall="All", ttl="Title", sty="Style", bpm="BPM", key="Key", load="Load", ovl="Track overview: click to jump to that phrase",
   styles=dict(groove="Hard groove", rave="Rave", raw="Dark raw", hypnotic="Hypnotic"),
   fine="Made with your browser&rsquo;s own sound engine (Web Audio): every sound is synthesised live, nothing is downloaded, and the tracks and patterns are original. The styles were studied from production interviews and tutorials about hard techno; no artist&rsquo;s track is copied. It is not SUBMOTIF&rsquo;s audio engine. Start with your volume low.",
   aria=dict(eq="{d} {b} EQ", killa="Kill deck {d} {b}", trima="Deck {d} trim", filta="Deck {d} filter: left low-pass, right high-pass", fadera="Deck {d} channel fader", tempoa="Deck {d} tempo", wave="Deck {d} waveform", lvl="Master level", dep="Beat FX depth", loadd="Load {t} on deck {d}")),
 "pl": dict(kicker="Kabina DJ · działa w przeglądarce", h="Dwa decki hard techno. <em>Zmiksuj je.</em>",
   intro="Trzydzieści dwa autorskie utwory syntezowane na żywo w czterech stylach dzisiejszego szybkiego techno: hard groove, rave, mroczny raw i hipnotyczny. Załaduj po jednym na każdy deck, naciśnij odtwarzanie, zgraj je przyciskiem <strong>Sync</strong> i połącz korektorem, filtrem i suwakami. Albo naciśnij <strong>Auto-mix</strong> i zobacz zamianę basu na kontrolkach.",
   nojs="Kabina DJ wymaga JavaScriptu i dźwięku w przeglądarce.",
   view="Widok", vjam="Pętle", vbooth="Kabina DJ", new="nowość", deck="Deck", hot="Hot cue: skok do sekcji na decku", secs=["Intro","Wejście","Główna","Przerwa","Drop","Outro"], remain="upłynęło", play="Odtwórz", cue="Cue: powrót na początek", sync="Sync", loop="Pętla (bity)", tempo="Tempo",
   trim="Gain", hi="Góra", mid="Środek", low="Dół", filter="Filtr", kill="Wytnij", fader="suwak kanału", level="Master", fx="Efekty",
   fxs=["Echo","Pogłos","Flanger","Roll","Trans","Crush"], depth="Głębia", on="Efekt wł.", src="Źródło efektu", beat="Długość efektu w bitach", master="M",
   xf="Crossfader", curve="Krzywa crossfadera", power="Łagodna", smooth="Klub", cut="Ostra", auto="Auto-mix", phase="Faza",
   crate="Skrzynka", cfl="Pokaż styl", cfall="Wszystkie", ttl="Tytuł", sty="Styl", bpm="BPM", key="Tonacja", load="Załaduj", ovl="Podgląd utworu: kliknij, aby przeskoczyć do frazy",
   styles=dict(groove="Hard groove", rave="Rave", raw="Mroczny raw", hypnotic="Hipnotyczny"),
   fine="Zrobione na silniku dźwięku przeglądarki (Web Audio): każdy dźwięk jest syntezowany na żywo, nic nie jest pobierane, a utwory i wzory są autorskie. Style opracowano na podstawie wywiadów i poradników produkcji hard techno; żaden utwór artysty nie jest kopiowany. To nie jest silnik dźwięku SUBMOTIF. Zacznij od niskiej głośności.",
   aria=dict(eq="Deck {d}: korektor, {b}", killa="Wytnij {b} na decku {d}", trima="Deck {d}: gain", filta="Deck {d}: filtr, w lewo dolnoprzepustowy, w prawo górnoprzepustowy", fadera="Deck {d}: suwak kanału", tempoa="Deck {d}: tempo", wave="Deck {d}: przebieg", lvl="Głośność master", dep="Głębia efektu", loadd="Załaduj {t} na deck {d}")),
}
TRACKS = [("t1","Pressure Valve","groove",146,"8A"),("t2","Back Room Ritual","groove",148,"9A"),("t9","Sweat Lodge Loop","groove",147,"7A"),("t10","Copper Shuffle","groove",145,"6A"),
          ("t17","Tin Roof Tribal","groove",147,"10A"),("t18","Dust Machine","groove",148,"4A"),
          ("t25","Brass Knuckle Swing","groove",146,"12A"),("t26","Factory Bongo","groove",145,"3A"),
          ("t3","Siren Cell","rave",142,"6A"),("t4","Night Shift Signal","rave",144,"7A"),("t11","Pirate Frequency","rave",143,"5A"),("t12","Strobe Ritual","rave",145,"11A"),
          ("t19","Hoover Season","rave",144,"8A"),("t20","Last Train Rave","rave",145,"9A"),
          ("t27","Warehouse Sirens","rave",143,"10A"),("t28","Bleep Assembly","rave",142,"2A"),
          ("t5","Concrete Mass","raw",145,"4A"),("t6","Iron Lung","raw",147,"5A"),("t13","Pressure Chamber","raw",146,"3A"),("t14","Black Asphalt","raw",148,"1A"),
          ("t21","Undercroft","raw",148,"7A"),("t22","Static Pulse","raw",146,"6A"),
          ("t29","Ground Zero Hum","raw",147,"9A"),("t30","Rivet Gun","raw",145,"8A"),
          ("t7","Slow Orbit","hypnotic",140,"10A"),("t8","Glass Corridor","hypnotic",142,"8A"),("t15","Deep Field","hypnotic",141,"12A"),("t16","Night Swim","hypnotic",143,"2A"),
          ("t23","Long Exposure","hypnotic",139,"9A"),("t24","Tidal Lock","hypnotic",142,"11A"),
          ("t31","Satellite Drift","hypnotic",141,"5A"),("t32","Quiet Engine","hypnotic",143,"1A")]
def knob(w, d, k, label, aria, val=500):
    return f'<label class="kn"><input type="range" min="0" max="1000" value="{val}" data-ch="{d}" data-k="{k}" aria-label="{aria}"><span class="kn-f" aria-hidden="true"></span><small>{label}</small></label>'
def strip(w, d):
    a = w["aria"]; out = [f'<div class="bx-ch" data-deck="{d}"><b class="bx-chl" aria-hidden="true">{d}</b>']
    out.append(knob(w, d, "trim", w["trim"], a["trima"].format(d=d)))
    for k in ("hi", "mid", "low"):
        out.append(f'<div class="bx-eq">{knob(w, d, k, w[k], a["eq"].format(d=d, b=w[k].lower()))}<button type="button" class="kill" data-ch="{d}" data-k="{k}" aria-pressed="false" aria-label="{a["killa"].format(d=d, b=w[k].lower())}">{w["kill"]}</button></div>')
    out.append(knob(w, d, "filter", w["filter"], a["filta"].format(d=d)).replace('class="kn"', 'class="kn kn-filter"'))
    out.append(f'<div class="bx-fd"><span class="bx-meter" data-ch="{d}" aria-hidden="true"></span><span class="bx-fdw"><input type="range" class="bx-fader" min="0" max="1000" value="850" data-ch="{d}" data-k="fader" aria-label="{a["fadera"].format(d=d)}"></span></div></div>')
    return "".join(out)
def deck(w, d):
    a = w["aria"]
    return (f'<div class="bx-deck" data-deck="{d}"><div class="bx-dh"><b class="bx-badge" aria-hidden="true">{d}</b><div class="bx-meta"><p class="bx-title">&nbsp;</p><p class="bx-sub"><span class="bx-style"></span> · <span class="bx-key"></span></p></div>'
            f'<div class="bx-tempo"><b class="bx-bpm">0</b><small>BPM <span class="bx-pct">+0.0%</span></small></div></div>'
            f'<div class="bx-where"><span class="bx-pos">1.1</span><span class="bx-sec"></span><span class="bx-beats" aria-hidden="true"><i></i><i></i><i></i><i></i></span></div>'
            f'<div class="bx-ovw"><canvas class="bx-ov" data-deck="{d}" title="{w["ovl"]}" aria-hidden="true"></canvas><span class="bx-ovp" aria-hidden="true"></span></div>'
            f'<div class="bx-jog" aria-hidden="true"><b><span class="bx-jt">0:00</span><small>{w["remain"]}</small></b></div>'
            f'<div class="bx-tr"><button type="button" class="bx-cue" data-deck="{d}" aria-label="{w["cue"]} {d}">CUE</button><button type="button" class="bx-play" data-deck="{d}" aria-pressed="false" aria-label="{w["play"]} {d}"><span aria-hidden="true"></span></button><button type="button" class="bx-sync" data-deck="{d}" aria-pressed="false">{w["sync"]}</button></div>'
            f'<div class="bx-loop" data-deck="{d}" role="group" aria-label="{w["loop"]} {d}">' + "".join(f'<button type="button" data-beats="{b}" aria-pressed="false">{b}</button>' for b in (1, 4, 8, 16)) + '</div>'
            f'<div class="bx-hc" role="group" aria-label="{w["hot"]} {d}">' + "".join(f'<button type="button" data-sec="{i}"><i aria-hidden="true">{chr(65 + i)}</i>{nm}</button>' for i, nm in enumerate(w["secs"])) + '</div>'
            f'<label class="bx-pt"><small>{w["tempo"]}</small><input type="range" class="bx-pitch" data-deck="{d}" min="-160" max="160" value="0" aria-label="{a["tempoa"].format(d=d)}"></label></div>')
def section(lang):
    w = T[lang]; a = w["aria"]
    fx_types = "".join(f'<button type="button" data-fx="{k}" aria-pressed="false">{n}</button>' for k, n in zip(["echo","reverb","flanger","roll","trans","crush"], w["fxs"]))
    beats = "".join(f'<button type="button" data-beat="{v}" aria-pressed="false">{n}</button>' for v, n in [(0.25,"¼"),(0.5,"½"),(0.75,"¾"),(1,"1"),(2,"2")])
    tg = "".join(f'<button type="button" data-tgt="{k}" aria-pressed="false">{n}</button>' for k, n in [("A","A"),("M",w["master"]),("B","B")])
    cf = '<button type="button" data-cf="all" aria-pressed="true">' + w["cfall"] + '</button>' + "".join(f'<button type="button" data-cf="{k}" aria-pressed="false">{v}</button>' for k, v in w["styles"].items())
    rows = "".join(f'<tr data-track="{i}" data-style="{s}"><th scope="row">{t}</th><td class="bx-tstyle">{w["styles"][s]}</td><td>{b}</td><td>{k}</td><td class="bx-ld"><button type="button" class="bx-load" data-deck="A" aria-pressed="false" aria-label="{a["loadd"].format(t=t, d="A")}">A</button><button type="button" class="bx-load" data-deck="B" aria-pressed="false" aria-label="{a["loadd"].format(t=t, d="B")}">B</button></td></tr>' for i, t, s, b, k in TRACKS)
    return f'''<div class="booth-view" id="booth" role="region" aria-labelledby="booth-h" hidden>
    <p class="kicker">{w["kicker"]}</p>
    <h3 class="bv-h" id="booth-h">{w["h"]}</h3>
    <p class="intro">{w["intro"]}</p>
    <p class="booth-nojs">{w["nojs"]}</p>
    <div class="bx" id="booth-box" hidden>
      <div class="bx-waves">
        <div class="bx-wv" data-deck="A"><b aria-hidden="true">A</b><canvas class="bx-wave" data-deck="A" role="img" aria-label="{a["wave"].format(d="A")}"></canvas></div>
        <div class="bx-phase" aria-hidden="true"><small>{w["phase"]}</small><span><i class="pa"></i><i class="pb"></i></span></div>
        <div class="bx-wv" data-deck="B"><b aria-hidden="true">B</b><canvas class="bx-wave" data-deck="B" role="img" aria-label="{a["wave"].format(d="B")}"></canvas></div>
      </div>
      <div class="bx-main">
        {deck(w, "A")}
        <div class="bx-mixer">
          <div class="bx-chs">{strip(w, "A")}
            <div class="bx-mid">
              <label class="kn kn-lg"><input type="range" class="bx-level" min="0" max="1000" value="750" aria-label="{a["lvl"]}"><span class="kn-f" aria-hidden="true"></span><small>{w["level"]}</small></label>
              <div class="bx-mm" aria-hidden="true"><span class="bx-meter" data-ch="L"></span><span class="bx-meter" data-ch="R"></span></div>
              <div class="bx-fx"><p class="bx-fxt">{w["fx"]}</p>
                <div class="bx-fx-type" role="group" aria-label="{w["fx"]}">{fx_types}</div>
                <div class="bx-fx-beat" role="group" aria-label="{w["beat"]}">{beats}</div>
                <div class="bx-fx-row"><div class="bx-fx-tgt" role="group" aria-label="{w["src"]}">{tg}</div>
                  <label class="kn kn-sm"><input type="range" class="bx-fx-depth" min="0" max="1000" value="500" aria-label="{a["dep"]}"><span class="kn-f" aria-hidden="true"></span><small>{w["depth"]}</small></label></div>
                <button type="button" class="bx-fx-on" aria-pressed="false">{w["on"]}</button>
              </div>
            </div>
            {strip(w, "B")}
          </div>
          <div class="bx-xfw"><span aria-hidden="true">A</span><input type="range" class="bx-xf" min="0" max="1000" value="500" aria-label="{w["xf"]}"><span aria-hidden="true">B</span></div>
          <div class="bx-foot"><div class="bx-curve" role="group" aria-label="{w["curve"]}"><button type="button" data-curve="power" aria-pressed="false">{w["power"]}</button><button type="button" data-curve="smooth" aria-pressed="true">{w["smooth"]}</button><button type="button" data-curve="cut" aria-pressed="false">{w["cut"]}</button></div>
            <button type="button" class="bx-auto" aria-pressed="false"><span class="bx-auto-l">{w["auto"]}</span></button></div>
        </div>
        {deck(w, "B")}
      </div>
      <p class="bx-cap" aria-live="polite"></p>
      <div class="bx-crate"><div class="bx-cf" role="group" aria-label="{w["cfl"]}">{cf}</div><table><caption>{w["crate"]}</caption><thead><tr><th scope="col">{w["ttl"]}</th><th scope="col">{w["sty"]}</th><th scope="col">{w["bpm"]}</th><th scope="col">{w["key"]}</th><th scope="col">{w["load"]}</th></tr></thead><tbody>{rows}</tbody></table></div>
    </div>
    <p class="fine">{w["fine"]}</p>
    </div>
'''
def switch(lang):
    w = T[lang]
    return f'<div class="sv" role="group" aria-label="{w["view"]}" hidden><button type="button" data-sv="jam" aria-pressed="true">{w["vjam"]}</button><button type="button" data-sv="booth" aria-pressed="false">{w["vbooth"]}<small>{w["new"]}</small></button></div>\n'
import re
def put(s, name, block, anchor, after):
    full = f"<!-- gen:{name} -->\n" + block + f"<!-- /gen:{name} -->\n"
    if f"<!-- gen:{name} -->" in s: return re.sub(rf"<!-- gen:{name} -->.*?<!-- /gen:{name} -->\n", lambda m: full, s, flags=re.S)
    i = s.index(anchor) + (len(anchor) if after else 0); return s[:i] + full + s[i:]
for lang, path in (("en", "site/index.html"), ("pl", "site/pl/index.html")):
    s = open(path, encoding="utf-8").read()
    jam = s.index('<section class="section" id="jam"'); end = s.index("</section>", jam)
    head = s.index('<div class="wrap">\n', jam) + len('<div class="wrap">\n')
    fine = s.rindex('    <p class="fine">', jam, end); fine_end = s.index("</p>\n", fine) + len("</p>\n")
    s = s[:fine_end] + put(s[fine_end:end], "booth", section(lang), "", False) + s[end:] if "<!-- gen:booth -->" not in s[jam:] else put(s, "booth", section(lang), "", False)
    s = put(s, "booth-switch", switch(lang), "", False) if "<!-- gen:booth-switch -->" in s else s[:head] + put(s[head:], "booth-switch", switch(lang), "", False)
    open(path, "w", encoding="utf-8").write(s)
    print(lang, "ok")
