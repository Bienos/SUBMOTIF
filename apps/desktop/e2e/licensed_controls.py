"""Real-app check of every licensed replica unit (licensed build only, SUBMOTIF_LICENSED_SKINS=1).

Usage: python3 -I e2e/licensed_controls.py <licensed-app-binary> <out.json> [model,model,...] [--nosweep] [resume.json]
Needs tauri-driver on :4444, a display, and a library that already holds tracks titled Alpha/Beta/Gamma/Delta
(the fixtures e2e/smoke.py imports; run it first with the same XDG_DATA_HOME).
"""
# Real-app check of every licensed model, v2.
# Part 1: targeted checks of the main functions (play/pause, tempo, sync, hot cue, ch1 fader/EQ/trim/cue, xfader, master).
# Part 2: sweep — every enabled control of the unit is operated once; we record whether it changed the engine
#         (registry values, deck state, cues) or only the unit's own display/LEDs, or nothing at all.
import json, sys, time, urllib.request, re
APP, OUT = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3].split(",") if len(sys.argv) > 3 and sys.argv[3] else None
SWEEP = "--nosweep" not in sys.argv
BASE = "http://127.0.0.1:4444"
def req(m, p, b=None):
    r = urllib.request.Request(BASE + p, data=json.dumps(b).encode() if b is not None else None, method=m, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=120) as f: return json.loads(f.read() or b"{}").get("value")
sid = req("POST", "/session", {"capabilities": {"alwaysMatch": {"tauri:options": {"application": APP}}}})["sessionId"]
S = f"/session/{sid}"
def js(s, *a): return req("POST", S + "/execute/sync", {"script": s, "args": list(a)})
def inv(c, a=None):
    v = req("POST", S + "/execute/async", {"script": "const cb=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1]).then(r=>cb({ok:r}),e=>cb({err:String(e)}));", "args": [c, a or {}]})
    if "err" in v: raise RuntimeError(f"{c}: {v['err']}")
    return v["ok"]
def tel():
    t = inv("telemetry"); return t.get("view", t) if isinstance(t, dict) and "decks" not in t else t
DEFAULTS = {"xf_pos": 0.0, "master_db": 0.0, "eq_hi": 0.0, "trim": 0.0, "fader": 1.0, "cue": 0.0, "contour_hp": 0.0}
def ctl(k):
    v = (tel().get("controls") or {}).get(k)
    return v if v is not None else DEFAULTS.get(k.split(":")[0], 0.0)
def deck(i): return tel()["decks"][i]

PLAYERS = ["lic-cdj3000x","lic-cdj3000","lic-cdj2000nxs2","lic-sc6000","lic-sc6000m","lic-sl1200mk7","lic-sl1210mk7","lic-rp8000mk2"]
MIXERS = ["lic-djma9","lic-djmv10","lic-djm900nxs2","lic-djm750mk2","lic-djm450","lic-xone96","lic-xone92","lic-xonepx5","lic-xone43","lic-xone23","lic-model1","lic-x1850","lic-mp2015","lic-djms11","lic-djms7","lic-djms5","lic-rane72","lic-rane70","lic-reloopelite"]
CTRLS = ["lic-ddjflx4","lic-ddjflx10","lic-ddjrev7","lic-xdjrx3","lic-xdjxz","lic-opusquad","lic-prime4","lic-primegoplus","lic-mixstreamproplus","lic-raneone","lic-s4mk3"]

HELPERS = r"""
window.__errs = window.__errs || [];
if (!window.__hooked) { window.__hooked = 1; window.addEventListener('error', e => window.__errs.push(String(e.message)));
  const ce = console.error; console.error = (...a) => { window.__errs.push(a.map(String).join(' ').slice(0, 300)); ce(...a); }; }
window.__unit = (label) => { const all = [...document.querySelectorAll('section.svg-unit.lic-unit')]; return all.find(s => (s.getAttribute('aria-label')||'').startsWith(label)) || all[0]; };
window.__find = (label, role, re, not) => { const u = window.__unit(label); if (!u) return null; const R = new RegExp(re, 'i'), N = not ? new RegExp(not, 'i') : null;
  const els = [...u.querySelectorAll(`[role="${role}"]`)].filter(e => { const a = e.getAttribute('aria-label') || ''; return R.test(a) && !(N && N.test(a)) && e.getAttribute('aria-disabled') !== 'true'; });
  return els[0] || null; };
window.__press = (el) => { const r = el.getBoundingClientRect(); const o = {bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2};
  el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', {...o, buttons: 0})); el.dispatchEvent(new MouseEvent('click', {...o, buttons: 0})); };
window.__key = (el, k, n) => { el.focus && el.focus(); for (let i = 0; i < n; i++) { el.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true})); el.dispatchEvent(new KeyboardEvent('keyup', {key: k, bubbles: true, cancelable: true})); } };
"""
def act(label, role, rx, not_rx, how, k=None, n=1, mark=None):
    return js(HELPERS + """const e = arguments[7] ? document.querySelector('[data-rc="'+arguments[7]+'"]') || window.__find(arguments[0], arguments[1], arguments[2], arguments[3]) : window.__find(arguments[0], arguments[1], arguments[2], arguments[3]);
      if (!e) return null; if (arguments[7]) e.setAttribute('data-rc', arguments[7]);
      if (arguments[4] === 'press') window.__press(e); else window.__key(e, arguments[5], arguments[6]); return e.getAttribute('aria-label');""", label, role, rx, not_rx, how, k, n, mark)

def reset_controls():
    for t in range(4):
        for k, v in (("fader", 1.0), ("eq_hi", 0.0), ("trim", 0.0), ("cue", 0.0)):
            try: inv("set_control", {"id": k, "target": t, "value": v})
            except Exception: pass
    for d in range(4):
        for cmd in ({"action": "sync", "on": False}, {"action": "rate", "rate": 1.0}):
            try: inv("transport", {"deck": d, "command": cmd})
            except Exception: pass
    for k, v in (("xf_pos", 0.0), ("master_db", 0.0)):
        try: inv("set_control", {"id": k, "target": 0, "value": v})
        except Exception: pass

TRACKS = {}
def load_decks():
    for i, n in enumerate(["Alpha", "Beta", "Gamma", "Delta"]):
        if n in TRACKS: inv("load_deck", {"deck": i, "id": TRACKS[n]})
    time.sleep(1.0)

def mount(setup, player="sm-p3k", mixer="sm-a4"):
    inv("panic_stop"); reset_controls(); load_decks()
    for dk in tel()["decks"][:2]:  # start every unit with hot cue A/1 free (units read cues when they mount)
        if dk.get("asset_id"):
            for c in inv("track_detail", {"id": dk["asset_id"]})["cues"]:
                if c.get("hotcue_slot") == 0 and c.get("origin") == "user": inv("delete_cue", {"cue_id": c["id"]})
    js("localStorage.setItem('booth.setup', arguments[0]); localStorage.setItem('booth.player', arguments[1]); localStorage.setItem('booth.mixer', arguments[2]); localStorage.setItem('booth.decks','2');", setup, player, mixer)
    js("document.querySelectorAll('nav button').forEach(b => { if (b.textContent.trim() === 'Library') b.click(); })"); time.sleep(0.6)
    js("document.querySelectorAll('nav button').forEach(b => { if (b.textContent.trim() === 'Booth') b.click(); })")
    time.sleep(2.5)
    js(HELPERS + "window.__errs = []; document.querySelectorAll('[data-rc]').forEach(e => e.removeAttribute('data-rc'));")
    return js("const s=[...document.querySelectorAll('section.svg-unit.lic-unit')]; const err=document.querySelector('[data-unit-error]'); return {units: s.map(x=>x.getAttribute('aria-label')), err: err ? err.textContent : null};")

results = json.load(open(sys.argv[4])) if len(sys.argv) > 4 and sys.argv[4].endswith('.json') else {}
def rec(model, name, ok, detail=""):
    results.setdefault(model, {"checks": [], "sweep": {}})["checks"].append((name, ok, detail))

PLAY_RX = r"^(deck (1|a) )?(play|start)(?! ?list)\b"
def player_checks(model, label):
    p0 = deck(0)["playing"]
    lab = act(label, "button", PLAY_RX, r"play ?mode", "press", mark="play")
    time.sleep(1.2); p1 = deck(0)["playing"]
    rec(model, "PLAY starts deck", (not p0) and p1, f"{lab!r} {p0}->{p1}")
    r0 = deck(0)["rate"]
    lab = act(label, "slider", r"^(deck (1|a) )?(tempo|pitch)( fader| adjust| \(|$)", None, "key", "ArrowDown", 8)
    time.sleep(0.5); r1 = deck(0)["rate"]
    if abs(r1 - r0) < 1e-4: act(label, "slider", r"^(deck (1|a) )?(tempo|pitch)( fader| adjust| \(|$)", None, "key", "ArrowUp", 16); time.sleep(0.5); r1 = deck(0)["rate"]
    rec(model, "tempo fader changes rate", lab is not None and abs(r1 - r0) > 1e-4, f"{lab!r} {r0:.4f}->{r1:.4f}")
    s0 = deck(0)["sync"]
    lab = act(label, "button", r"^(deck (1|a) )?(beat )?sync\b", r"sync master", "press")
    time.sleep(0.6); s1 = deck(0)["sync"]
    if lab is None: rec(model, "SYNC toggles", None, "no sync button")
    else:
        rec(model, "SYNC toggles", s0 != s1, f"{lab!r} {s0}->{s1}")
        if s1 != s0: act(label, "button", r"^(deck (1|a) )?(beat )?sync\b", r"sync master", "press"); time.sleep(0.4)
    aid = deck(0)["asset_id"]
    for c in [c for c in inv("track_detail", {"id": aid})["cues"] if c.get("hotcue_slot") == 0]: inv("delete_cue", {"cue_id": c["id"]})
    time.sleep(0.3)
    lab = act(label, "button", r"hot ?cue (a|1)\b|pad 1\b|^a$|cue a$|pad a\b", r"^deck (2|b)|mode|call|delete|bank", "press")
    time.sleep(0.8)
    after = [c for c in inv("track_detail", {"id": aid})["cues"] if c.get("hotcue_slot") == 0]
    if lab is None: rec(model, "hot cue A stores a cue", None, "no hot cue pad")
    else: rec(model, "hot cue A stores a cue", len(after) == 1, f"{lab!r} cues {len(after)}")
    for c in after: inv("delete_cue", {"cue_id": c["id"]})
    lab = act(label, "button", PLAY_RX, r"play ?mode", "press", mark="play")
    time.sleep(3.5)
    rec(model, "PLAY again pauses/stops", not deck(0)["playing"], f"{lab!r} playing={deck(0)['playing']}")
    inv("panic_stop")

def slider_check(model, label, name, key, rx, not_rx=None, n=8):
    v0 = ctl(key)
    lab = act(label, "slider", rx, not_rx, "key", "ArrowDown", n); time.sleep(0.4); v1 = ctl(key)
    if lab is not None and abs(v1 - v0) < 1e-6: act(label, "slider", rx, not_rx, "key", "ArrowUp", 2 * n); time.sleep(0.4); v1 = ctl(key)
    if lab is None: rec(model, name, None, "no such control")
    else: rec(model, name, abs(v1 - v0) > 1e-6, f"{lab!r} {key} {v0:.3g}->{v1:.3g}")

def mixer_checks(model, label):
    slider_check(model, label, "ch1 fader", "fader:0", r"^(fader 1|channel (1|a) fader|ch ?1 fader)$")
    if model == "lic-model1": slider_check(model, label, "ch1 contour HP", "contour_hp:0", r"^channel 1 contour high-pass$")
    else: slider_check(model, label, "ch1 EQ high", "eq_hi:0", r"^(channel|ch) (1|a) (eq )?(hi|high|hf|treble)\b(?!-| mid)", r"mid")
    slider_check(model, label, "ch1 trim/gain", "trim:0", r"^(channel|ch) (1|a) (trim|gain|level|level \(trim\)|input 1 level)$")
    c0 = ctl("cue:0")
    lab = act(label, "button", r"^(channel|ch) (1|a) (cue|headphones? cue|headphone preview)", r"cue b$", "press")
    time.sleep(0.5); c1 = ctl("cue:0")
    if lab is not None:
        rec(model, "ch1 CUE toggles", c0 != c1, f"{lab!r} {c0}->{c1}")
        if c1 != c0: act(label, "button", r"^(channel|ch) (1|a) (cue|headphones? cue|headphone preview)", r"cue b$", "press"); time.sleep(0.3)
    else:
        b0 = (ctl("cue:0"), ctl("cue:1"))
        lab = act(label, "slider", r"cue (fader|select|channel select)", None, "key", "ArrowLeft", 12); time.sleep(0.4)
        b1 = (ctl("cue:0"), ctl("cue:1"))
        if b1 == b0: act(label, "slider", r"cue (fader|select|channel select)", None, "key", "ArrowRight", 24); time.sleep(0.4); b1 = (ctl("cue:0"), ctl("cue:1"))
        rec(model, "ch cue selector", lab is not None and b1 != b0, f"{lab!r} {b0}->{b1}")
    if model not in ("lic-model1", "lic-mp2015"):
        slider_check(model, label, "crossfader", "xf_pos:0", r"^crossfader( position)?( \(|$)", None, 10)
    slider_check(model, label, "master level", "master_db:0", r"^(master|main) (level|volume)$", None, 6)

# ---------------------------------------------------------------- sweep
SNAP_JS = r"""const u = [...document.querySelectorAll('section.svg-unit.lic-unit')];
  const t = u.map(x => x.innerHTML.replace(/data-(rc|sw)="[^"]*"/g, '')).join('\n'); let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return String(h >>> 0) + ':' + t.length;"""
ENGINE_JS = r"""const cb = arguments[arguments.length - 1]; const I = window.__TAURI_INTERNALS__.invoke;
  (async () => { let t = await I('telemetry', {}); if (t && t.view && !t.decks) t = t.view;
    const d = t.decks.map(x => { const o = {...x}; for (const k of ['position_s','position_frames','beat','peak','slip_position_s','keylock_latency_ms']) delete o[k]; return o; });
    const cues = await Promise.all(t.decks.slice(0, 4).map(x => x.asset_id ? I('track_detail', {id: x.asset_id}).then(r => r.cues.length, () => -1) : 0));
    const c = t.controls || {}; const ks = Object.keys(c).sort();
    cb(JSON.stringify([ks.map(k => k + '=' + c[k]), d, cues, t.output_mode])); })().catch(e => cb('err ' + e));"""
def engine_snap():
    return req("POST", S + "/execute/async", {"script": ENGINE_JS, "args": []})

RISKY = re.compile(r"eject|unload|power|panic|quit|link export|usb stop|standby", re.I)
GET_EL = """const [i, u, l, k] = arguments; let e = document.querySelector('[data-sw="' + i + '"]');
  if (!e) { const s = [...document.querySelectorAll('section.svg-unit.lic-unit')].find(x => x.getAttribute('aria-label') === u);
    if (s) { e = [...s.querySelectorAll('[role]')].filter(x => (x.getAttribute('aria-label') || '') === l)[k] || null; if (e) e.setAttribute('data-sw', String(i)); } }"""
def back_to_booth():
    if js("return document.querySelectorAll('section.svg-unit.lic-unit').length;") == 0:
        js("document.querySelectorAll('nav button').forEach(b => { if (b.textContent.trim() === 'Booth') b.click(); })"); time.sleep(2.5)
        return True
    return False
def sweep(model):
    els = js("""const u = [...document.querySelectorAll('section.svg-unit.lic-unit')]; let i = 0, out = [];
      for (const s of u) { const seen = {}; for (const e of s.querySelectorAll('[role="button"],[role="slider"],[role="switch"],[role="radio"],[role="checkbox"]')) {
        if (e.getAttribute('aria-disabled') === 'true') continue; const l = e.getAttribute('aria-label') || ''; seen[l] = (seen[l] || 0) + 1;
        e.setAttribute('data-sw', String(i)); out.push([i++, e.getAttribute('role'), l, s.getAttribute('aria-label'), seen[l] - 1]); } }
      return out;""")
    res = {}; navs = []
    a = js(SNAP_JS); time.sleep(0.5); b = js(SNAP_JS); dom_stable = a == b
    for i, role, lab, unit, k in els:
        key = f"{unit} | {lab}" + (f" #{k + 1}" if k else "")
        if RISKY.search(lab): res[key] = "skipped"; continue
        back_to_booth()
        e0 = engine_snap(); d0 = js(SNAP_JS)
        if role == "slider":
            ok = js(HELPERS + GET_EL + "if (!e) return false; window.__key(e, 'ArrowUp', 4); return true;", str(i), unit, lab, k)
            if not ok: res[key] = "gone"; continue
            time.sleep(0.25); e1 = engine_snap(); d1 = js(SNAP_JS)
            if e1 == e0 and d1 == d0:
                js(HELPERS + GET_EL + "if (e) window.__key(e, 'ArrowDown', 8);", str(i), unit, lab, k); time.sleep(0.25)
                e1 = engine_snap(); d1 = js(SNAP_JS)
        else:
            ok = js(HELPERS + GET_EL + "if (!e) return false; window.__press(e); return true;", str(i), unit, lab, k)
            if not ok: res[key] = "gone"; continue
            time.sleep(0.3)
            e1 = engine_snap(); d1 = js(SNAP_JS)
        if back_to_booth(): res[key] = "navigates"; navs.append(lab); continue
        res[key] = "engine" if e1 != e0 else ("visual" if d1 != d0 and dom_stable else ("visual?" if d1 != d0 else "none"))
        t = tel()
        if any(x["playing"] for x in t["decks"]): inv("panic_stop")
        if any(not x["has_track"] for x in t["decks"][:2]): load_decks()
    results[model]["sweep"] = res
    results[model]["dom_stable"] = dom_stable

time.sleep(3)
TRACKS.update({t["title"]: t["id"] for t in inv("list_tracks", {"search": ""})})
try:
    for m in PLAYERS + MIXERS + CTRLS:
        if ONLY and m not in ONLY: continue
        if m in results and results[m].get('sweep'): continue
        try:
            if m in PLAYERS:
                info = mount("separate", player=m); rec(m, "renders", bool(info["units"]) and not info["err"], json.dumps(info)[:200])
                player_checks(m, "Deck 1")
            elif m in MIXERS:
                info = mount("separate", mixer=m); rec(m, "renders", bool(info["units"]) and not info["err"], json.dumps(info)[:200])
                mixer_checks(m, "Mixer")
            else:
                info = mount(m); rec(m, "renders", bool(info["units"]) and not info["err"], json.dumps(info)[:200])
                player_checks(m, "Controller")
                mixer_checks(m, "Controller")
            if SWEEP:
                inv("panic_stop"); reset_controls(); load_decks()
                sweep(m)
            errs = js("return (window.__errs||[]).slice(0,5);")
            rec(m, "no JS errors", not errs, "; ".join(errs)[:300])
        except Exception as e:
            rec(m, "check ran", False, repr(e)[:300])
        json.dump(results, open(OUT, "w"), indent=1)
        sys.stdout.write(m + " "); sys.stdout.flush()
finally:
    try: inv("panic_stop")
    except Exception: pass
    req("DELETE", S)
    json.dump(results, open(OUT, "w"), indent=1)
    print()
    for m, r in results.items():
        bad = [f"{n}: {d}" for n, ok, d in r["checks"] if ok is False]
        sw = r.get("sweep", {}); none = sum(1 for v in sw.values() if v == "none")
        print(f"{m:22s} {'OK ' if not bad else 'FAIL'} {sum(1 for _, ok, _ in r['checks'] if ok)}/{len(r['checks'])}  sweep: {len(sw)} controls, {none} no effect")
        for b in bad: print("      -", b[:220])
