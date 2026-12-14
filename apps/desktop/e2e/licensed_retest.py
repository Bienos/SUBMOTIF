"""Re-test controls that licensed_controls.py's sweep saw without effect: one fresh mount per model and state
(decks paused, then playing), buttons read while held and after release, sliders moved both ways.

Usage: python3 -I e2e/licensed_retest.py <licensed-app-binary> <todo.json {model: ["unit | label", ...]}> <out.json>
"""
# Re-test controls the sweep saw as "no effect": fresh mount per control, decks paused then playing,
# buttons snapshotted while held and after release; sliders moved both ways.
import json, sys, time, re
import os
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, "licensed_controls.py")).read()
sys.argv = [sys.argv[0], sys.argv[1], "/dev/null", "", "--nosweep"] + sys.argv[2:]
exec(src.split("time.sleep(3)\nTRACKS.update")[0])
todo = json.load(open(sys.argv[5]))  # {model: [unit | label, ...]}
TRACKS.update({t["title"]: t["id"] for t in inv("list_tracks", {"search": ""})})
out = {}
def mount_model(m):
    js("localStorage.clear();")
    if m in PLAYERS: return mount("separate", player=m)
    if m in MIXERS: return mount("separate", mixer=m)
    return mount(m)
FIND = """const [u, l] = arguments[0].split(' | '); const s = [...document.querySelectorAll('section.svg-unit.lic-unit')].find(x => x.getAttribute('aria-label') === u);
  if (!s) return null; const e = [...s.querySelectorAll('[role]')].find(x => (x.getAttribute('aria-label')||'') === l); if (!e) return null;"""
def test_one(lab, playing):
    role = js(HELPERS + FIND + "return [e.getAttribute('role'), e.getAttribute('aria-disabled')];", lab)
    if not role: return "missing"
    if role[1] == "true": return "disabled"
    e0, d0 = engine_snap(), js(SNAP_JS)
    if role[0] == "slider":
        js(HELPERS + FIND + "window.__key(e, 'ArrowUp', 6);", lab); time.sleep(0.4)
        e1, d1 = engine_snap(), js(SNAP_JS)
        if (e1, d1) == (e0, d0): js(HELPERS + FIND + "window.__key(e, 'ArrowDown', 12);", lab); time.sleep(0.4); e1, d1 = engine_snap(), js(SNAP_JS)
        eh = dh = None
    else:
        js(HELPERS + FIND + "const r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: r.x + r.width/2, clientY: r.y + r.height/2}));", lab)
        time.sleep(0.5); eh, dh = engine_snap(), js(SNAP_JS)
        js(HELPERS + FIND + "const r = e.getBoundingClientRect(); const o = {bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 0, clientX: r.x + r.width/2, clientY: r.y + r.height/2}; e.dispatchEvent(new PointerEvent('pointerup', o)); e.dispatchEvent(new MouseEvent('click', o));", lab)
        time.sleep(0.4); e1, d1 = engine_snap(), js(SNAP_JS)
    if js("return document.querySelectorAll('section.svg-unit.lic-unit').length;") == 0: return "navigates"
    eng = e1 != e0 or (eh is not None and eh != e0); vis = d1 != d0 or (dh is not None and dh != d0)
    return ("engine" if eng else "visual" if vis else "none") + ("/playing" if playing else "/paused")
def fresh(m, playing):
    mount_model(m)
    if playing:
        for dk in (0, 1): inv("transport", {"deck": dk, "command": {"action": "play", "quantize": False}})
        time.sleep(0.8)
try:
    for m, labels in todo.items():
        for playing in (False, True):
            pending = [l for l in labels if not out.get(m, {}).get(l) or out[m][l][-1].startswith("none")]
            if not pending: break
            fresh(m, playing); dirty = False
            for lab in pending:
                if dirty: fresh(m, playing); dirty = False
                v = test_one(lab, playing)
                out.setdefault(m, {}).setdefault(lab, []).append(v)
                if not v.startswith("none"): dirty = True
                print(m, "|", lab, out[m][lab], flush=True)
            inv("panic_stop")
finally:
    req("DELETE", S); json.dump(out, open(sys.argv[6] if len(sys.argv) > 6 else "retest.json", "w"), indent=1)
