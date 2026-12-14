"""Real-app checks of the features added in ADR-068 (Beat FX 32-42, eight chainable FX units, per-unit tempo, wet LPF,
TIME GATER, unit wiring), driven through the host IPC and the licensed units' own controls.

Usage: python3 -I e2e/licensed_newfeatures_adr068.py <licensed-app-binary> <out.json>  (same prerequisites as licensed_controls.py)
"""
import json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, "licensed_controls.py")).read()
OUT_NEW = sys.argv[2]
sys.argv = [sys.argv[0], sys.argv[1], "/dev/null", "", "--nosweep"]
exec(src.split("time.sleep(3)\nTRACKS.update")[0])
time.sleep(3)
TRACKS.update({t["title"]: t["id"] for t in inv("list_tracks", {"search": ""})})
res = []
def ok(name, cond, detail): res.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name, detail, flush=True)
def press(unit, rx): return act(unit, "button", rx, None, "press")
def setc(i, t, v): return inv("set_control", {"id": i, "target": t, "value": v})
def rejected(i, t, v):
    try: setc(i, t, v); return False
    except RuntimeError: return True
# e2e snippets, group E (CDJ-3000, XDJ-XZ, XDJ-RX3, SC6000, SC6000M, CDJ-2000NXS2). Written for the style of apps/desktop/e2e/licensed_newfeatures.py:
# paste the helper block ONCE before `try:`, and the checks inside the `try:` block (they use mount / press / act / ctl / ok / inv / deck / js / TRACKS / time from that file).
# NOT RUN by me (no real app here); aria labels were copied from the code of the six units and the tsc check passed.
#
# --- helpers (before `try:`) ---------------------------------------------------------------------------------------------------------------
import base64
def e_hold(unit, rx, secs=1.2, role="slider"):
    """press-and-hold on a role=slider/button found by aria regex: pointerdown, wait, pointerup (the unit's own 1 s hold timers fire in between)"""
    lab = js(HELPERS + """const e = window.__find(arguments[0], arguments[1], arguments[2], null); if (!e) return null; const r = e.getBoundingClientRect();
      e.setAttribute('data-hold', '1'); e.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2}));
      return e.getAttribute('aria-label');""", unit, role, rx)
    time.sleep(secs)
    js("const e = document.querySelector('[data-hold=\"1\"]'); if (e) { const r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2})); e.removeAttribute('data-hold'); }")
    return lab
def shift_enter(unit, rx="^Rotary selector$"):
    """Encoder second function (hold >= 0.8 s) via the keyboard: Shift+Enter on the Rotary selector (XDJ-XZ / XDJ-RX3 Encoder)"""
    return js(HELPERS + "const e = window.__find(arguments[0], 'slider', arguments[1], null); if (!e) return null; e.focus && e.focus(); e.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', shiftKey: true, bubbles: true, cancelable: true})); return e.getAttribute('aria-label');", unit, rx)
def click_text(sel, text):
    """click the first element matching sel whose trimmed text equals `text` (screen menu items / screen buttons carry no aria-label)"""
    return js("const e = [...document.querySelectorAll(arguments[0])].find(x => x.textContent.trim() === arguments[1]); if (!e) return null; e.click(); return e.textContent.trim();", sel, text)
def n_el(sel): return js("return document.querySelectorAll(arguments[0]).length;", sel)
def grid_of(aid): return inv("track_detail", {"id": aid})["grid"]
def grid_wait(aid, old_id, secs=10.0):   # the grid commit is debounced (0.7 s) and then a host call: poll for the new revision
    t0 = time.time()
    while time.time() - t0 < secs:
        g = grid_of(aid)
        if g["id"] != old_id: return g
        time.sleep(0.3)
    return grid_of(aid)
def mk_loop(aid, a=96000, b=144000, active=False):
    c = inv("add_memory_cue", {"id": aid, "frame": a, "loop_end": b})
    if active: inv("set_cue_active", {"cue_id": c["id"], "on": True})
    return c
def rm_loops(aid):
    for c in inv("track_detail", {"id": aid})["cues"]:
        if c.get("loop_end_frame") is not None and c.get("hotcue_slot") is None: inv("delete_cue", {"cue_id": c["id"]})
#
# Group F — DJM-V10, DJM-A9, DJM-900NXS2, DJM-750MK2, DDJ-FLX4 (new wiring from the NA review).
# Style of apps/desktop/e2e/licensed_newfeatures.py: paste inside its `try:` block (after mount/ok/press/act exist).
# Everything is "implemented, not fully verified" until this has run in the real app. Nothing below has been run.
#
# Helpers needed for press-and-hold / sliding on the X-PAD (press() = pointerdown+up at once, so it cannot hold):
def setc(i, t, v): return inv("set_control", {"id": i, "target": t, "value": v})
def hold_down(unit, role, rx, fx=0.5, fy=0.5):
    return js(HELPERS + """const e = window.__find(arguments[0], arguments[1], arguments[2], null); if (!e) return null;
      const r = e.getBoundingClientRect(); window.__held = e;
      e.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, pointerId: 7, button: 0, buttons: 1, clientX: r.x + r.width * arguments[3], clientY: r.y + r.height * arguments[4]}));
      return e.getAttribute('aria-label');""", unit, role, rx, fx, fy)
def hold_move(fx, fy=0.5):
    return js("const e = window.__held; if (!e) return null; const r = e.getBoundingClientRect();"
              "e.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, cancelable: true, pointerId: 7, button: 0, buttons: 1, clientX: r.x + r.width * arguments[0], clientY: r.y + r.height * arguments[1]})); return true;", fx, fy)
def hold_up():
    return js("const e = window.__held; if (!e) return null; const r = e.getBoundingClientRect();"
              "e.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, cancelable: true, pointerId: 7, button: 0, buttons: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2})); window.__held = null; return true;")
def long_press(unit, rx, secs):   # hold a button for `secs` (UTILITY keys), then release
    lab = hold_down(unit, "button", rx); time.sleep(secs); hold_up(); time.sleep(0.5); return lab
def near(a, b, tol=0.02): return abs(a - b) <= tol
def reset_group_f():
    for i, t, v in (("master_att", 0, 0), ("booth_att", 0, 0), ("master_limiter", 0, 0), ("master_mono", 0, 0), ("booth_mono", 0, 0), ("master_balance", 0, 0),
                    ("output_mode", 0, 0), ("cue_pre_eq", 0, 0), ("fader_curve", 0, 0), ("beat_fx_on", 0, 0), ("beat_fx_lpf", 0, 0), ("beat_fx_type", 0, 1), ("beat_fx_time", 0, 0.5)):
        try: setc(i, t, v)
        except Exception: pass

try:
    # ---- host registry (IPC): eight FX units, new ids and ranges ------------------------------------------------------
    mount("separate", mixer="lic-djms11")
    ok("FX unit 7 accepts type 42", setc("beat_fx_type", 7, 42) == 42, "beat_fx_type:7")
    ok("FX unit 8 is rejected", rejected("beat_fx_type", 8, 1), "target 8")
    ok("type 43 is clamped to 42", setc("beat_fx_type", 0, 43) == 42, "clamp")
    setc("beat_fx_type", 0, 1)
    ok("beat_fx_time accepts -64..64", setc("beat_fx_time", 0, -64) == -64 and setc("beat_fx_time", 0, 64) == 64, "range")
    setc("beat_fx_time", 0, 1)
    ok("beat_fx_scale 11", setc("beat_fx_scale", 3, 11) == 11, "scale")
    ok("beat_fx_unit_bpm / tempo_deck / focus / lpf / fine", setc("beat_fx_unit_bpm", 2, 90) == 90 and setc("beat_fx_tempo_deck", 2, 1) == 1 and
       abs(setc("beat_fx_focus", 2, 0.25) - 0.25) < 1e-9 and abs(setc("beat_fx_lpf", 2, 0.5) - 0.5) < 1e-9 and abs(setc("beat_fx_fine", 2, 0.5) - 0.5) < 1e-9, "new ids")
    ok("colour FX 9 (TIME GATER) accepted", setc("color_fx", 0, 9) == 9 and setc("color_fx_ch", 0, 9) == 9, "color_fx")
    for i, v in (("beat_fx_unit_bpm", 0), ("beat_fx_tempo_deck", -1), ("beat_fx_scale", 0), ("beat_fx_lpf", 0), ("beat_fx_fine", -1), ("color_fx", 0), ("color_fx_ch", -1)):
        setc(i, 2 if i.startswith("beat") else 0, v)
    # ---- unit wiring (agent snippets below) -----------------------------------------------------------------------------
    # ======================= group A: DJM-S11, DJM-S7, DDJ-REV7, DDJ-FLX10 (ADR-068 unit wiring) =======================
    # Insert at #AGENT_SNIPPETS (4-space indent, inside the try block). Uses ok / press / setc and the helpers of licensed_controls.py
    # (act, ctl, js, mount, HELPERS). Settings that the real unit reads at mount time (FX SELECT assignment, stored sub parameters)
    # are seeded through localStorage before mount(), because the touch-screen / OLED menus are not ARIA-addressable.
    def A_seed(k, o): js("localStorage.setItem(arguments[0], arguments[1]);", k, json.dumps(o))
    def A_attr(label, role, rx, name):
        return js(HELPERS + "const e = window.__find(arguments[0], arguments[1], arguments[2], null); return e ? e.getAttribute(arguments[3]) : null;", label, role, rx, name)
    def A_shift_click(label, role, rx):
        return js(HELPERS + "const e = window.__find(arguments[0], arguments[1], arguments[2], null); if (!e) return null; const r = e.getBoundingClientRect();"
                  " e.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, shiftKey: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2})); return e.getAttribute('aria-label');", label, role, rx)
    def A_close(a, b): return abs(a - b) < 1e-6
    def A_sel(unit, rx, ty):                      # press an FX SELECT key; a key that is already selected stays (a second press would deselect it)
        if A_attr(unit, "button", rx, "aria-pressed") == "true" and round(ctl("beat_fx_type:0")) == ty: return "(already selected) " + rx
        for _ in range(2):
            lab = press(unit, rx); time.sleep(0.8)
            if round(ctl("beat_fx_type:0")) == ty: return lab
        return lab
    def A_n(unit, rx, n):                          # press a key n times
        for _ in range(n): press(unit, rx); time.sleep(0.25)
        time.sleep(0.4)
    def A_lever(unit, rx):                         # ArrowUp on an effect lever = LOCK ON toggle
        lab = act(unit, "slider", rx, None, "key", "ArrowUp", 1); time.sleep(0.6); return lab
    for t in range(2): setc("beat_fx_on", t, 0)

    # ---- DJM-S11: ONE-SHOT SPIN / ONE-SHOT BRAKE / KILL / FADER PITCH / FADER SYNTH SAW / HP FILTER through the unit's own keys ----
    setc("beat_fx_type", 0, 1)
    A_seed("s11.beatfx_slots", ["ONE-SHOT SPIN", "ONE-SHOT BRAKE", "KILL", "FADER PITCH", "FADER SYNTH SAW", "HP FILTER"])
    A_seed("s11.beatfx_sub", {"ONE-SHOT SPIN": 9, "ONE-SHOT BRAKE": 1, "KILL": 9, "FADER PITCH": 4, "FADER SYNTH SAW": 5, "HP FILTER": 5})
    mount("separate", mixer="lic-djms11")
    for nm, ty, tm, cid, cv in (("ONE-SHOT SPIN", 34, 2.0, "beat_fx_param", 1.0), ("ONE-SHOT BRAKE", 35, 2.0, "beat_fx_param", 0.0), ("KILL", 36, 2.0, "beat_fx_param", 1.0),
                                ("FADER PITCH", 37, 2.0, "beat_fx_scale", 3.0), ("FADER SYNTH SAW", 24, 1.0, "beat_fx_scale", 7.0), ("HP FILTER", 22, 2.0, "beat_fx_fine", 0.5)):
        lab = A_sel("Mixer", rf"^Beat FX select {nm}$", ty)
        t0 = ctl("beat_fx_time:0")
        press("Mixer", r"^Beat FX beat right$"); time.sleep(0.6)
        ok(f"S11 {nm}: type {ty}, BEAT right, sub parameter -> {cid}", round(ctl("beat_fx_type:0")) == ty and A_close(ctl("beat_fx_time:0"), tm) and A_close(ctl(f"{cid}:0"), cv),
           f"{lab!r} type {ctl('beat_fx_type:0')} time {t0}->{ctl('beat_fx_time:0')} {cid} {ctl(cid + ':0')} (want {cv})")
    lab = A_sel("Mixer", r"^Beat FX select FADER SYNTH SAW$", 24)
    ok("S11 FADER SYNTH SAW: beat_fx_shape 0.5", A_close(ctl("beat_fx_shape:0"), 0.5), f"{lab!r} shape {ctl('beat_fx_shape:0')}")
    lab = A_lever("Mixer", r"^Channel 1 FX paddle$")
    vt = A_attr("Mixer", "slider", r"^Fader 1$", "aria-valuetext") or ""
    ok("S11 FADER SYNTH engaged on CH 1: channel target only, fader says it plays the synth (not the volume)", ctl("beat_fx_on:0") > 0.5 and int(ctl("beat_fx_target:0")) == 1 and "not the volume" in vt,
       f"{lab!r} on {ctl('beat_fx_on:0')} target {ctl('beat_fx_target:0')} valuetext {vt!r}")
    A_lever("Mixer", r"^Channel 1 FX paddle$")
    ok("S11 FADER SYNTH released", ctl("beat_fx_on:0") < 0.5, f"on {ctl('beat_fx_on:0')}")
    # HP FILTER sub parameter untouched sends nothing (no fine fluctuation); the manual gives no off state
    A_seed("s11.beatfx_sub", {}); setc("beat_fx_type", 0, 1); setc("beat_fx_fine", 0, 0.5)
    mount("separate", mixer="lic-djms11")
    lab = A_sel("Mixer", r"^Beat FX select HP FILTER$", 22)
    ok("S11 HP FILTER untouched: beat_fx_fine stays -1", A_close(ctl("beat_fx_fine:0"), -1.0), f"{lab!r} fine {ctl('beat_fx_fine:0')}")
    setc("beat_fx_on", 0, 0)

    # ---- DJM-S7: same effects through the OLED keys; SHIFT + BEAT = sub parameter; old stored 'FADER SYNTH' becomes the SAW voice ----
    setc("beat_fx_type", 0, 1)
    A7 = ["ONE-SHOT SPIN", "KILL", "FADER PITCH", "FADER SYNTH", "HP FILTER", "ONE-SHOT BRAKE"]
    A_seed("s7.fx", {"slots": A7, "filter": 0, "banks": [{"slots": A7, "filter": 0}, {"slots": A7, "filter": 0}], "fstart": False, "led": 1, "bank": 0, "subs": {}})
    mount("separate", mixer="lic-djms7")
    KEYS7 = ["ECHO", "BACK SPIN", "FLANGER", "REVERB", "VINYL BRAKE", "PHASER"]
    # (key, expected type, BEAT right presses, expected time, SHIFT+BEAT right presses, control, expected value)
    for k, ty, nr, tm, ns, cid, cv in ((0, 34, 1, 0.75, 1, "beat_fx_param", 0.625), (1, 36, 1, 0.75, 4, "beat_fx_param", 1.0), (2, 37, 1, 2.0, 2, "beat_fx_scale", 2.0),
                                       (3, 24, 1, 1.0, 2, "beat_fx_scale", 3.0), (4, 22, 1, 0.75, 1, "beat_fx_fine", 0.125), (5, 35, 1, 0.75, 1, "beat_fx_param", 0.625)):
        lab = A_sel("Mixer", rf"^FX select {KEYS7[k]}$", ty)
        A_n("Mixer", r"^Beat right$", nr)
        for _ in range(ns):
            press("Mixer", r"^Shift$"); time.sleep(0.2); press("Mixer", r"^Beat right$"); time.sleep(0.3)
        time.sleep(0.5)
        ok(f"S7 {A7[k]}: type {ty}, BEAT, SHIFT+BEAT sub parameter -> {cid}", round(ctl("beat_fx_type:0")) == ty and A_close(ctl("beat_fx_time:0"), tm) and A_close(ctl(f"{cid}:0"), cv),
           f"{lab!r} type {ctl('beat_fx_type:0')} time {ctl('beat_fx_time:0')} (want {tm}) {cid} {ctl(cid + ':0')} (want {cv})")
    lab = A_sel("Mixer", r"^FX select REVERB$", 24)
    ok("S7 stored 'FADER SYNTH' migrates to FADER SYNTH SAW (beat_fx_shape 0.5)", A_close(ctl("beat_fx_shape:0"), 0.5), f"{lab!r} shape {ctl('beat_fx_shape:0')}")
    lab = A_lever("Mixer", r"^Channel 1 FX lever$")
    vt = A_attr("Mixer", "slider", r"^Fader 1$", "aria-valuetext") or ""
    ok("S7 FADER SYNTH on CH 1: channel target only, fader says it plays the synth (not the volume)", ctl("beat_fx_on:0") > 0.5 and int(ctl("beat_fx_target:0")) == 1 and "not the volume" in vt,
       f"{lab!r} on {ctl('beat_fx_on:0')} target {ctl('beat_fx_target:0')} valuetext {vt!r}")
    A_lever("Mixer", r"^Channel 1 FX lever$")
    setc("beat_fx_on", 0, 0)

    # ---- DDJ-REV7: SPIN / BRAKE = ONE-SHOT SPIN / BRAKE (stored old names migrate), DUCK DOWN = engine type 41 (+ R), FADER SYNTH, HP / LP FINE ----
    setc("beat_fx_type", 0, 1)
    A_seed("rev7.cfg", {"slots": ["ECHO", "SPIN", "FLANGER", "FADER SYNTH", "BRAKE", "DUCK DOWN"], "banks": [["ECHO", "SPIN", "FLANGER", "REVERB", "BRAKE", "DUCK DOWN"], ["ECHO", "SPIN", "FLANGER", "REVERB", "BRAKE", "DUCK DOWN"]]})
    mount("lic-ddjrev7")
    # (FX SELECT key 1..6, expected type, BEAT right presses, expected time, SHIFT+BEAT right presses, control, expected value)
    for k, nm, ty, nr, tm, ns, cid, cv in ((2, "ONE-SHOT SPIN", 34, 1, 0.75, 1, "beat_fx_param", 0.625), (5, "ONE-SHOT BRAKE", 35, 1, 0.75, 1, "beat_fx_param", 0.625),
                                           (4, "FADER SYNTH SAW", 24, 1, 1.0, 2, "beat_fx_scale", 3.0), (6, "DUCK DOWN", 41, 1, 0.75, 1, "beat_fx_param", 0.625)):
        lab = A_sel("Controller", rf"^FX select {k}: {nm}$", ty)
        A_n("Controller", r"^Beat ▶", nr)
        for _ in range(ns):
            press("Controller", r"^Shift$"); time.sleep(0.2); press("Controller", r"^Beat ▶"); time.sleep(0.3)
        time.sleep(0.5)
        ok(f"REV7 {nm}: type {ty}, BEAT, SHIFT+BEAT sub parameter -> {cid}", round(ctl("beat_fx_type:0")) == ty and A_close(ctl("beat_fx_time:0"), tm) and A_close(ctl(f"{cid}:0"), cv),
           f"{lab!r} type {ctl('beat_fx_type:0')} time {ctl('beat_fx_time:0')} (want {tm}) {cid} {ctl(cid + ':0')} (want {cv})")
    lab = A_sel("Controller", r"^FX select 4: FADER SYNTH SAW$", 24)
    ok("REV7 FADER SYNTH SAW (migrated from the old 'FADER SYNTH'): beat_fx_shape 0.5", A_close(ctl("beat_fx_shape:0"), 0.5), f"{lab!r} shape {ctl('beat_fx_shape:0')}")
    lab = A_lever("Controller", r"^Channel 1 effect lever$")
    vt = A_attr("Controller", "slider", r"^Channel 1 fader$", "aria-valuetext") or ""
    ok("REV7 FADER SYNTH on CH 1: channel target, fader says it plays the synth (not the volume)", ctl("beat_fx_on:0") > 0.5 and int(ctl("beat_fx_target:0")) == 1 and "not the volume" in vt,
       f"{lab!r} on {ctl('beat_fx_on:0')} target {ctl('beat_fx_target:0')} valuetext {vt!r}")
    A_lever("Controller", r"^Channel 1 effect lever$")
    setc("beat_fx_on", 0, 0)
    lab = A_sel("Controller", r"^FX select 6: DUCK DOWN$", 41)
    A_n("Controller", r"^Beat ▶", 3)             # 3/4 (set above) -> 1 -> 2 -> R
    disp = js(HELPERS + "const u = window.__unit('Controller'); return u ? u.textContent : null;") or ""
    ok("REV7 DUCK DOWN BEAT list ends with R: the display shows R and a random length from 1/16..2 beats is sent", round(ctl("beat_fx_type:0")) == 41 and "◀ R ▶" in disp
       and any(A_close(ctl("beat_fx_time:0"), x) for x in (1/16, 1/8, 1/4, 1/2, 3/4, 1, 2)), f"{lab!r} time {ctl('beat_fx_time:0')} display has R: {'◀ R ▶' in disp}")
    setc("beat_fx_type", 0, 1); setc("beat_fx_fine", 0, 0.5)
    A_seed("rev7.cfg", {"slots": ["HP FILTER", "LP FILTER", "FLANGER", "REVERB", "ECHO", "DUCK DOWN"]})
    mount("lic-ddjrev7")
    lab = A_sel("Controller", r"^FX select 1: HP FILTER$", 22)
    ok("REV7 HP FILTER untouched: beat_fx_fine stays -1", A_close(ctl("beat_fx_fine:0"), -1.0), f"{lab!r} fine {ctl('beat_fx_fine:0')}")
    press("Controller", r"^Shift$"); time.sleep(0.2); press("Controller", r"^Beat ▶"); time.sleep(0.6)
    ok("REV7 HP FILTER SHIFT+BEAT right: sub 2 -> beat_fx_fine 0.125", A_close(ctl("beat_fx_fine:0"), 0.125), f"fine {ctl('beat_fx_fine:0')}")
    lab = A_sel("Controller", r"^FX select 2: LP FILTER$", 23)
    ok("REV7 LP FILTER: type 23", round(ctl("beat_fx_type:0")) == 23, f"{lab!r} type {ctl('beat_fx_type:0')}")
    setc("beat_fx_on", 0, 0); setc("beat_fx_fine", 0, -1)

    # ---- DDJ-FLX10: MOBIUS takes negative beats as the signed beat_fx_time; RELEASE FX = ONE-SHOT BRAKE (35) ----
    setc("beat_fx_type", 0, 1)
    mount("lic-ddjflx10")
    act("Controller", "slider", r"^Beat FX select$", None, "key", "ArrowRight", 12); time.sleep(0.8)      # position 13 = MOBIUS (SAW)
    ok("FLX10 MOBIUS (SAW): type 16, beat_fx_shape 0, starts at +1 beat", round(ctl("beat_fx_type:0")) == 16 and A_close(ctl("beat_fx_shape:0"), 0.0) and A_close(ctl("beat_fx_time:0"), 1.0),
       f"type {ctl('beat_fx_type:0')} shape {ctl('beat_fx_shape:0')} time {ctl('beat_fx_time:0')}")
    A_n("Controller", r"^Beat FX beat down", 6)          # +1, 3/4, 1/2, 1/4, 1/8, 1/16, then -1/16
    disp = js(HELPERS + "const g = window.__unit('Controller').querySelector('g[aria-label=\"Effects section display\"]'); return g ? g.textContent : null;") or ""
    ok("FLX10 MOBIUS beat down past +1/16 gives -1/16: signed beat_fx_time (falling) and the display shows the minus", A_close(ctl("beat_fx_time:0"), -1 / 16) and "−1/16" in disp,
       f"time {ctl('beat_fx_time:0')} display {disp!r}")
    A_n("Controller", r"^Beat FX beat down", 11)         # down to -64
    ok("FLX10 MOBIUS reaches -64 beats", A_close(ctl("beat_fx_time:0"), -64.0), f"time {ctl('beat_fx_time:0')}")
    A_n("Controller", r"^Beat FX beat up", 23)           # back up past +1/16 to +64 (24-entry signed list)
    ok("FLX10 MOBIUS positive end is +64", A_close(ctl("beat_fx_time:0"), 64.0), f"time {ctl('beat_fx_time:0')}")
    act("Controller", "slider", r"^Beat FX select$", None, "key", "ArrowRight", 1); time.sleep(0.8)      # MOBIUS (TRI)
    ok("FLX10 MOBIUS (TRI): beat_fx_shape 0.5", round(ctl("beat_fx_type:0")) == 16 and A_close(ctl("beat_fx_shape:0"), 0.5), f"type {ctl('beat_fx_type:0')} shape {ctl('beat_fx_shape:0')}")
    act("Controller", "slider", r"^Beat FX select$", None, "key", "ArrowLeft", 7); time.sleep(0.6)      # MOBIUS (TRI) 13 -> ENIGMA JET 6: sign stays in the shape, time = |beats|
    ok("FLX10 ENIGMA JET: type 27", round(ctl("beat_fx_type:0")) == 27, f"type {ctl('beat_fx_type:0')}")
    A_n("Controller", r"^Beat FX beat down", 6)          # +1 -> ... -> +1/16 -> -1/16 (falling)
    ok("FLX10 ENIGMA JET falling: time = |beats| (positive), beat_fx_shape 1", ctl("beat_fx_time:0") > 0 and A_close(ctl("beat_fx_shape:0"), 1.0), f"time {ctl('beat_fx_time:0')} shape {ctl('beat_fx_shape:0')}")
    lab = A_shift_click("Controller", "button", r"^Beat FX on/off"); time.sleep(0.7)
    ok("FLX10 SHIFT+ON/OFF = RELEASE FX is ONE-SHOT BRAKE (35), 1 beat, on", round(ctl("beat_fx_type:0")) == 35 and A_close(ctl("beat_fx_time:0"), 1.0) and ctl("beat_fx_on:0") > 0.5,
       f"{lab!r} type {ctl('beat_fx_type:0')} time {ctl('beat_fx_time:0')} on {ctl('beat_fx_on:0')}")
    A_shift_click("Controller", "button", r"^Beat FX on/off"); time.sleep(0.7)
    ok("FLX10 second SHIFT+ON/OFF restores the previous effect (type 27, off)", round(ctl("beat_fx_type:0")) == 27 and ctl("beat_fx_on:0") < 0.5, f"type {ctl('beat_fx_type:0')} on {ctl('beat_fx_on:0')}")
    setc("beat_fx_on", 0, 0)
    # ---- group B: X1850 PRIME / XONE:PX5 / KONTROL S4 MK3 / OPUS-QUAD (ADR-068 wiring) ---------------------------------------
    # Not run by the author (no app available in the authoring session): lines follow the aria labels in the unit code.
    def stepn(unit, rx, key, n, pause=0.3):   # one key event at a time so each re-render sees the previous step
        for _ in range(n): act(unit, "slider", rx, None, "key", key, 1); time.sleep(pause)
    def hold(unit, rx, down):                  # pointerdown / pointerup on a button without a click (long presses, FX SELECT held)
        return js(HELPERS + """const e = window.__find(arguments[0], 'button', arguments[1], null); if (!e) return null; const r = e.getBoundingClientRect();
          const o = {bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: arguments[2] ? 1 : 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2};
          e.dispatchEvent(new PointerEvent(arguments[2] ? 'pointerdown' : 'pointerup', o)); return e.getAttribute('aria-label');""", unit, rx, down)
    def b_reset_fx():
        for i, t, v_ in (("beat_fx_on", 0, 0), ("beat_fx_freeze", 0, 0), ("beat_fx_type", 0, 1), ("beat_fx_param", 0, -1), ("beat_fx_time", 0, 1), ("beat_fx_bpm", 0, 0),
                         ("beat_fx_unit_bpm", 0, 0), ("beat_fx_tempo_deck", 0, -1), ("beat_fx_hpf", 0, 0), ("beat_fx_lpf", 0, 0), ("beat_fx_focus", 0, 0.5),
                         ("beat_fx_pitch", 0, 0), ("beat_fx_depth", 0, 0.5), ("beat_fx_target", 0, 64), ("color_fx", 0, 0)):
            try: setc(i, t, v_)
            except Exception: pass
    # ---- X1850: SCRATCH / PUMPER / ECHO HOLD (FX SELECT steps ECHO, DELAY, HALL ECHO, PING PONG, TRANS, FLANGER, FILTER, PHASER, BIT CRUSH,
    #      REVERB, ROLL, REVROLL, BEATBREAK, SCRATCH(13), PUMPER(14), ECHO HOLD(15)) ------------------------------------------------------------
    b_reset_fx(); mount("separate", mixer="lic-x1850")
    stepn("Mixer", r"^FX select$", "ArrowUp", 13); time.sleep(0.4)
    ok("X1850 SCRATCH = engine type 32, 1-beat cell", ctl("beat_fx_type:0") == 32 and abs(ctl("beat_fx_time:0") - 1) < 1e-6, f"type {ctl('beat_fx_type:0')} time {ctl('beat_fx_time:0')}")
    stepn("Mixer", r"^FX select$", "ArrowUp", 1); time.sleep(0.4)
    ok("X1850 PUMPER = type 33 with the first guide offset -1/16", ctl("beat_fx_type:0") == 33 and abs(ctl("beat_fx_time:0") + 1 / 16) < 1e-6, f"type {ctl('beat_fx_type:0')} time {ctl('beat_fx_time:0')}")
    act("Mixer", "slider", r"^FX time / parameter$", None, "key", "ArrowUp", 1); time.sleep(0.4)
    ok("X1850 PUMPER OFFSET turn = next guide value -1/8", abs(ctl("beat_fx_time:0") + 1 / 8) < 1e-6, f"time {ctl('beat_fx_time:0')}")
    act("Mixer", "slider", r"^FX time / parameter$", None, "press"); time.sleep(0.4)          # press = DUCK
    stepn("Mixer", r"^FX time / parameter$", "ArrowUp", 2)
    time.sleep(0.4)
    ok("X1850 PUMPER DUCK 2 steps = -13 dB (beat_fx_param 11/18)", abs(ctl("beat_fx_param:0") - 11 / 18) < 0.01 and abs(ctl("beat_fx_time:0") + 1 / 8) < 1e-6, f"param {ctl('beat_fx_param:0')} time {ctl('beat_fx_time:0')}")
    stepn("Mixer", r"^FX select$", "ArrowUp", 1); time.sleep(0.5)                              # ECHO HOLD
    ok("X1850 ECHO HOLD = engine ECHO (type 1), no hold yet", ctl("beat_fx_type:0") == 1 and ctl("beat_fx_freeze:0") < 0.5, f"type {ctl('beat_fx_type:0')} freeze {ctl('beat_fx_freeze:0')}")
    press("Mixer", r"^BPM FX on/off$"); time.sleep(0.5)
    act("Mixer", "slider", r"^FX amount$", None, "key", "End", 1); time.sleep(0.7)            # past the centre
    ok("X1850 ECHO HOLD past centre = beat_fx_freeze 1 + beat_fx_param 1.0", ctl("beat_fx_freeze:0") > 0.5 and abs(ctl("beat_fx_param:0") - 1) < 1e-6 and ctl("beat_fx_type:0") == 1,
       f"freeze {ctl('beat_fx_freeze:0')} param {ctl('beat_fx_param:0')} type {ctl('beat_fx_type:0')}")
    act("Mixer", "slider", r"^FX amount$", None, "key", "Home", 1); time.sleep(0.7)           # back below the centre
    ok("X1850 ECHO HOLD released below centre", ctl("beat_fx_freeze:0") < 0.5, f"freeze {ctl('beat_fx_freeze:0')}")
    act("Mixer", "slider", r"^FX amount$", None, "key", "End", 1); time.sleep(0.7)
    press("Mixer", r"^BPM FX on/off$"); time.sleep(0.6)                                        # BPM FX off
    ok("X1850 ECHO HOLD released when the BPM FX goes off", ctl("beat_fx_freeze:0") < 0.5 and ctl("beat_fx_on:0") < 0.5, f"freeze {ctl('beat_fx_freeze:0')} on {ctl('beat_fx_on:0')}")
    press("Mixer", r"^BPM FX on/off$"); time.sleep(0.5)                                        # on again: held again (knob still past centre)
    stepn("Mixer", r"^FX select$", "ArrowDown", 1); time.sleep(0.6)                           # leave ECHO HOLD for PUMPER
    ok("X1850 leaving ECHO HOLD releases the hold", ctl("beat_fx_freeze:0") < 0.5 and ctl("beat_fx_type:0") == 33, f"freeze {ctl('beat_fx_freeze:0')} type {ctl('beat_fx_type:0')}")
    press("Mixer", r"^BPM FX on/off$")
    # ---- X1850: Sweep GATE = TIME GATER ---------------------------------------------------------------------------------------------
    lab = press("Mixer", r"^Sweep FX GATE$"); time.sleep(0.5)
    ok("X1850 Sweep GATE = colour FX 9 (TIME GATER)", ctl("color_fx:0") == 9, f"{lab!r} color_fx {ctl('color_fx:0')}")
    press("Mixer", r"^Sweep FX GATE$"); time.sleep(0.3)
    # ---- X1850: BEATBREAK + Utility > FX > Beat Break Edit with the guide's three examples as presets ----------------------------------
    b_reset_fx(); mount("separate", mixer="lic-x1850")
    stepn("Mixer", r"^FX select$", "ArrowUp", 12); time.sleep(0.4)
    ok("X1850 BEATBREAK = engine type 31", ctl("beat_fx_type:0") == 31, f"type {ctl('beat_fx_type:0')}")
    hold("Mixer", r"^Quantize / utility$", True); time.sleep(1.3); hold("Mixer", r"^Quantize / utility$", False); time.sleep(0.5)   # hold 1 s = Utility menu
    stepn("Mixer", r"^FX select$", "ArrowUp", 4)                                               # EQ, FILTER, HEADPHONE, MICROPHONE -> FX
    act("Mixer", "slider", r"^FX select$", None, "key", "Enter", 1); time.sleep(0.3)
    stepn("Mixer", r"^FX select$", "ArrowUp", 1)                                               # FX RETURN -> BEAT BREAK EDIT
    act("Mixer", "slider", r"^FX select$", None, "key", "Enter", 1); time.sleep(0.3)          # pattern list
    act("Mixer", "slider", r"^FX select$", None, "key", "Enter", 1); time.sleep(0.3)          # step editor (12 steps, then 3 presets)
    stepn("Mixer", r"^FX select$", "ArrowUp", 14, 0.2)                                         # last entry = EVERY 16TH example
    act("Mixer", "slider", r"^FX select$", None, "key", "Enter", 1); time.sleep(0.7)
    ok("X1850 Beat Break Edit preset EVERY 16TH -> beat_fx_pattern 0xFFFF", ctl("beat_fx_pattern:0") == 65535, f"pattern {ctl('beat_fx_pattern:0')}")
    ls = js("return localStorage.getItem('submotif.lic.x1850.beatbreak.v2');")
    ok("X1850 patterns stored under the v2 key", bool(ls) and "65535" in ls, str(ls)[:120])
    for _ in range(4): press("Mixer", r"^Back$"); time.sleep(0.2)
    # ---- X1850: per-FX-CHANNEL-ASSIGN tempo (TAP / AUTO) -------------------------------------------------------------------------------
    b_reset_fx(); mount("separate", mixer="lic-x1850")
    for _ in range(4): press("Mixer", r"^Tap / auto$"); time.sleep(0.5)
    tapped = ctl("beat_fx_unit_bpm:0")
    ok("X1850 TAP sets the unit's own tempo beat_fx_unit_bpm (shared beat_fx_bpm untouched)", 40 <= tapped <= 300 and ctl("beat_fx_bpm:0") == 0, f"unit_bpm {tapped} shared {ctl('beat_fx_bpm:0')}")
    act("Mixer", "slider", r"^FX channel assign$", None, "key", "Home", 1); time.sleep(0.7)   # CHANNEL 1: its own tempo (none set)
    ok("X1850 other FX CHANNEL ASSIGN position keeps its own tempo (none)", ctl("beat_fx_target:0") == 1 and ctl("beat_fx_unit_bpm:0") == 0, f"target {ctl('beat_fx_target:0')} unit_bpm {ctl('beat_fx_unit_bpm:0')}")
    hold("Mixer", r"^Tap / auto$", True); time.sleep(1.3); hold("Mixer", r"^Tap / auto$", False); time.sleep(0.6)   # hold 1 s = AUTO from the channel's deck
    ok("X1850 AUTO on CHANNEL 1 follows deck 0 (beat_fx_tempo_deck 0)", ctl("beat_fx_tempo_deck:0") == 0 and ctl("beat_fx_unit_bpm:0") == 0, f"tempo_deck {ctl('beat_fx_tempo_deck:0')} unit_bpm {ctl('beat_fx_unit_bpm:0')}")
    act("Mixer", "slider", r"^FX channel assign$", None, "key", "End", 1); time.sleep(0.7)    # MASTER again: the tapped tempo returns
    ok("X1850 MASTER position re-applies its tapped tempo", ctl("beat_fx_target:0") == 64 and abs(ctl("beat_fx_unit_bpm:0") - tapped) < 0.11 and ctl("beat_fx_tempo_deck:0") == -1,
       f"target {ctl('beat_fx_target:0')} unit_bpm {ctl('beat_fx_unit_bpm:0')} tempo_deck {ctl('beat_fx_tempo_deck:0')}")
    b_reset_fx()
    # ---- XONE:PX5: RESO GATE (38) / PITCH VERB (39) / DISTORTION (40) -----------------------------------------------------------------
    b_reset_fx(); mount("separate", mixer="lic-xonepx5")
    def px5_pick(i, cur):   # open the FX menu, scroll from entry `cur` to `i`, select it
        act("Mixer", "slider", r"^FX select$", None, "press"); time.sleep(0.3)
        stepn("Mixer", r"^FX select$", "ArrowUp" if i > cur else "ArrowDown", abs(i - cur), 0.2)
        act("Mixer", "slider", r"^FX select$", None, "press"); time.sleep(0.7)
    px5_pick(11, 0)                                                                            # RESO GATE
    press("Mixer", r"^FX on$"); time.sleep(0.6)
    ok("PX5 RESO GATE = engine type 38, FX on", ctl("beat_fx_type:0") == 38 and ctl("beat_fx_on:0") > 0.5, f"type {ctl('beat_fx_type:0')} on {ctl('beat_fx_on:0')}")
    act("Mixer", "slider", r"^FX focus$", None, "key", "End", 1); time.sleep(0.6)
    ok("PX5 RESO GATE FOCUS fully clockwise -> beat_fx_focus 1.0", abs(ctl("beat_fx_focus:0") - 1) < 1e-6, f"focus {ctl('beat_fx_focus:0')}")
    act("Mixer", "slider", r"^FX decay$", None, "key", "End", 1); time.sleep(0.6)
    ok("PX5 RESO GATE DECAY (release) -> beat_fx_param", abs(ctl("beat_fx_param:0") - 1) < 1e-6, f"param {ctl('beat_fx_param:0')}")
    act("Mixer", "slider", r"^FX focus$", None, "key", "Home", 1); time.sleep(0.6)
    ok("PX5 RESO GATE FOCUS fully anticlockwise -> beat_fx_focus 0", abs(ctl("beat_fx_focus:0")) < 1e-6, f"focus {ctl('beat_fx_focus:0')}")
    px5_pick(13, 11)                                                                           # PITCH VERB
    ok("PX5 PITCH VERB = engine type 39", ctl("beat_fx_type:0") == 39, f"type {ctl('beat_fx_type:0')}")
    act("Mixer", "slider", r"^FX interval$", None, "key", "End", 1); time.sleep(0.6)
    ok("PX5 PITCH VERB INTERVAL (HF slope) -> beat_fx_param 1.0", abs(ctl("beat_fx_param:0") - 1) < 1e-6, f"param {ctl('beat_fx_param:0')}")
    act("Mixer", "slider", r"^FX decay$", None, "key", "Home", 1); time.sleep(0.6)
    ok("PX5 PITCH VERB DECAY = reverb decay (beat_fx_time, min 0.02)", abs(ctl("beat_fx_time:0") - 0.02) < 1e-6, f"time {ctl('beat_fx_time:0')}")
    act("Mixer", "slider", r"^FX focus$", None, "key", "End", 1); time.sleep(0.6)
    ok("PX5 PITCH VERB FOCUS fully clockwise -> beat_fx_pitch +12", ctl("beat_fx_pitch:0") == 12, f"pitch {ctl('beat_fx_pitch:0')}")
    px5_pick(15, 13)                                                                           # DISTORTION
    ok("PX5 DISTORTION = engine type 40 (not the channel drive)", ctl("beat_fx_type:0") == 40 and ctl("drive:0") == 0 and ctl("beat_fx_on:0") > 0.5, f"type {ctl('beat_fx_type:0')} drive {ctl('drive:0')} on {ctl('beat_fx_on:0')}")
    act("Mixer", "slider", r"^FX decay$", None, "key", "End", 1); time.sleep(0.6)
    ok("PX5 DISTORTION DECAY = drive -> beat_fx_param 1.0", abs(ctl("beat_fx_param:0") - 1) < 1e-6, f"param {ctl('beat_fx_param:0')}")
    act("Mixer", "slider", r"^FX focus$", None, "key", "Home", 1); time.sleep(0.6)
    ok("PX5 DISTORTION FOCUS fully anticlockwise -> beat_fx_lpf 1 (200 Hz)", abs(ctl("beat_fx_lpf:0") - 1) < 1e-6, f"lpf {ctl('beat_fx_lpf:0')}")
    act("Mixer", "slider", r"^FX focus$", None, "key", "End", 1); time.sleep(0.6)
    ok("PX5 DISTORTION FOCUS fully clockwise -> beat_fx_lpf 0 (open)", abs(ctl("beat_fx_lpf:0")) < 1e-6, f"lpf {ctl('beat_fx_lpf:0')}")
    b_reset_fx()
    # ---- KONTROL S4 MK3: FX SELECT 4 = TIME GATER (colour FX 9) -------------------------------------------------------------------------
    b_reset_fx(); mount("lic-s4mk3")
    lab = press("KONTROL S4", r"^FX SELECT 4: TIME GATER$"); time.sleep(0.5)
    ok("S4 FX SELECT 4 = TIME GATER (color_fx 9)", ctl("color_fx:0") == 9, f"{lab!r} color_fx {ctl('color_fx:0')}")
    # (MIXER FX ON is on by default on the S4 unit; pressing it would switch the channel effect off)
    act("KONTROL S4", "slider", r"^Channel A MIXER FX amount$", None, "key", "End", 1); time.sleep(0.6)
    ok("S4 Mixer FX amount (HPF side) drives color with the TIME GATER selected", abs(ctl("color:0") - 1) < 1e-6 and ctl("color_fx:0") == 9, f"color {ctl('color:0')} color_fx {ctl('color_fx:0')}")
    press("KONTROL S4", r"^FX SELECT 1: "); time.sleep(0.4)
    hold("KONTROL S4", r"^FX SELECT 4: TIME GATER$", True); press("KONTROL S4", r"^Channel B MIXER FX ON$"); hold("KONTROL S4", r"^FX SELECT 4: TIME GATER$", False); time.sleep(0.6)
    ok("S4 FX SELECT 4 held + channel B ON = TIME GATER on that channel only", ctl("color_fx_ch:1") == 9 and ctl("color_fx:0") == 4 and ctl("color_fx_ch:0") == -1,
       f"color_fx_ch B {ctl('color_fx_ch:1')} A {ctl('color_fx_ch:0')} color_fx {ctl('color_fx:0')}")
    b_reset_fx()
    # ---- OPUS-QUAD: Beat FX XY-PAD lower half = wet low-pass, upper half = wet high-pass (ECHO is a wet-filter type) ---------------------
    b_reset_fx(); mount("lic-opusquad")
    press("OPUS", r"^Beat FX screen$"); time.sleep(0.8)
    def pad(kind, y):
        return js(HELPERS + """const p = window.__unit('OPUS').querySelector('[aria-label="Beat FX XY-PAD"]'); if (!p) return null; const r = p.getBoundingClientRect();
          const o = {bubbles: true, cancelable: true, pointerId: 5, button: 0, buttons: arguments[0] === 'pointerup' ? 0 : 1, clientX: r.x + r.width * 0.4, clientY: r.y + r.height * arguments[1]};
          p.dispatchEvent(new PointerEvent(arguments[0], o)); return p.getAttribute('aria-valuetext');""", kind, y)
    vt = pad("pointerdown", 0.9); time.sleep(0.7)
    ok("OPUS XY-PAD lower half = wet LPF (beat_fx_lpf), HPF 0", ctl("beat_fx_lpf:0") > 0.6 and abs(ctl("beat_fx_hpf:0")) < 1e-6 and ctl("beat_fx_on:0") > 0.5, f"{vt!r} lpf {ctl('beat_fx_lpf:0')} hpf {ctl('beat_fx_hpf:0')} on {ctl('beat_fx_on:0')}")
    vt = pad("pointermove", 0.1); time.sleep(0.7)
    ok("OPUS XY-PAD upper half = wet HPF (beat_fx_hpf), LPF back to 0", ctl("beat_fx_hpf:0") > 0.6 and abs(ctl("beat_fx_lpf:0")) < 1e-6, f"{vt!r} lpf {ctl('beat_fx_lpf:0')} hpf {ctl('beat_fx_hpf:0')}")
    pad("pointerup", 0.1); time.sleep(0.7)
    ok("OPUS XY-PAD release restores the filters and turns the FX off", abs(ctl("beat_fx_lpf:0")) < 1e-6 and abs(ctl("beat_fx_hpf:0")) < 1e-6 and ctl("beat_fx_on:0") < 0.5, f"lpf {ctl('beat_fx_lpf:0')} hpf {ctl('beat_fx_hpf:0')} on {ctl('beat_fx_on:0')}")
    b_reset_fx()
    # ======================= group C: SEVENTY-TWO (lic-rane72), SEVENTY (lic-rane70), RANE ONE (lic-raneone) =======================
    # Paste at #AGENT_SNIPPETS in e2e/licensed_newfeatures_adr068.py (needs setc / press / mount / act / ctl / ok / js / HELPERS from the wrapper).
    # NOT RUN by the author (needs the licensed binary): the aria labels were copied from the code, the expected values from the engine code.
    def c_hold(unit, role, rx, down=True):
        # pointerdown (down=True) or pointerup (down=False) only: a key / pad HELD, as opposed to press() which clicks
        return js(HELPERS + """const e = window.__find(arguments[0], arguments[1], arguments[2], null); if (!e) return null;
          const r = e.getBoundingClientRect(); const dn = arguments[3];
          const o = {bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: dn ? 1 : 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2};
          e.dispatchEvent(new PointerEvent(dn ? 'pointerdown' : 'pointerup', o)); return e.getAttribute('aria-label');""", unit, role, rx, down)
    def c_clear():
        for u in range(8):
            for i, v in (("beat_fx_on", 0), ("beat_fx_unit_bpm", 0), ("beat_fx_tempo_deck", -1), ("beat_fx_freeze", 0), ("beat_fx_target", 0)): setc(i, u, v)
        time.sleep(0.3)
    def c_fx(u): return (ctl(f"beat_fx_on:{u}") > 0.5, int(ctl(f"beat_fx_type:{u}")), int(ctl(f"beat_fx_target:{u}")))
    def c_param(unit, name, k, n=1): return act(unit, "slider", rf"^{name}$", None, "key", k, n)

    # ---- SEVENTY-TWO: bank A = engine units 0-3 -> deck 1, bank B = units 4-7 -> deck 2 (default routing) ----
    mount("separate", mixer="lic-rane72"); c_clear()
    press("Mixer", r"^FX 1 bank A$"); press("Mixer", r"^FLEX FX bank A$"); press("Mixer", r"^FX 2 bank B$")
    act("Mixer", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); time.sleep(0.6)
    ok("72 bank A FX 1 + FLEX FX on units 0 / 3 for deck 1 (target 1), bank B (deck 2 not engaged) off",
       c_fx(0) == (True, 1, 1) and c_fx(3)[0] and c_fx(3)[2] == 1 and not c_fx(5)[0], f"u0 {c_fx(0)} u3 {c_fx(3)} u5 {c_fx(5)}")
    act("Mixer", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); time.sleep(0.6)
    ok("72 deck 2 paddle engages bank B on unit 5 (FX 2, target 2) and its tempo follows deck 2",
       c_fx(5)[0] and c_fx(5)[2] == 2 and ctl("beat_fx_tempo_deck:5") == 1, f"u5 {c_fx(5)} tempo_deck {ctl('beat_fx_tempo_deck:5')}")
    # routing chip: bank A also to deck 2 -> unit 0 target = both channels
    lab = press("Mixer", r"^Bank A routed to deck 2$"); time.sleep(0.6)
    ok("72 routing chip bank A -> deck 2", c_fx(0)[2] == 3, f"{lab!r} u0 {c_fx(0)}")
    lab = act("Mixer", "button", r"^Bank A routed to sampler$", None, "press")
    ok("72 sampler routing chip stays disabled", lab is None, f"{lab!r}")
    act("Mixer", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); act("Mixer", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); c_clear()

    # ---- SEVENTY-TWO: eight effects at once, everything routed to both decks ----
    mount("separate", mixer="lic-rane72"); c_clear()
    for bn in "AB":
        for s in ("FX 1", "FX 2", "FX 3", "FLEX FX"): press("Mixer", rf"^{s} bank {bn}$")
    press("Mixer", r"^Bank A routed to deck 2$"); press("Mixer", r"^Bank B routed to deck 1$")
    act("Mixer", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); act("Mixer", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); time.sleep(0.9)
    ok("72 eight chained effects (units 0-7 on, target = both channels)", all(c_fx(u)[0] and c_fx(u)[2] == 3 for u in range(8)), str([c_fx(u) for u in range(8)]))
    act("Mixer", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); act("Mixer", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); c_clear()

    # ---- SEVENTY-TWO: FX tempo per deck (SHIFT + EFFECTS/TAP taps the deck in focus; AUTO = follow that deck) ----
    mount("separate", mixer="lic-rane72"); c_clear()
    press("Mixer", r"^FX 1 bank B$"); act("Mixer", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); time.sleep(0.6)
    ok("72 AUTO tempo: unit 4 follows deck 2", ctl("beat_fx_tempo_deck:4") == 1 and ctl("beat_fx_unit_bpm:4") < 0.5, f"tempo_deck {ctl('beat_fx_tempo_deck:4')} unit_bpm {ctl('beat_fx_unit_bpm:4')}")
    press("Mixer", r"^Deck 2 FX tempo$"); press("Mixer", r"^Shift$")
    for _ in range(5): press("Mixer", r"^Effects / tap$"); time.sleep(0.5)
    time.sleep(0.5)
    ok("72 tapped tempo is deck 2's own (beat_fx_unit_bpm, tempo_deck -1), no shared beat_fx_bpm", ctl("beat_fx_tempo_deck:4") == -1 and 60 < ctl("beat_fx_unit_bpm:4") < 300,
       f"tempo_deck {ctl('beat_fx_tempo_deck:4')} unit_bpm {ctl('beat_fx_unit_bpm:4')}")
    press("Mixer", r"^Shift$"); press("Mixer", r"^Deck 2 FX tempo$"); time.sleep(0.6)   # focused deck clicked again = back to AUTO
    ok("72 deck 2 tempo back to AUTO", ctl("beat_fx_tempo_deck:4") == 1 and ctl("beat_fx_unit_bpm:4") < 0.5, f"tempo_deck {ctl('beat_fx_tempo_deck:4')} unit_bpm {ctl('beat_fx_unit_bpm:4')}")
    act("Mixer", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); c_clear()

    # ---- SEVENTY-TWO: BEAT BREAKER pattern list + editor ----
    js("localStorage.removeItem('submotif.lic.rane72.beatbreaker')")
    mount("separate", mixer="lic-rane72"); c_clear()
    press("Mixer", r"^FX 1 bank A$")
    c_param("Mixer", "Bank A parameter", "Enter")                 # FX select mode
    c_param("Mixer", "Bank A parameter", "ArrowUp", 30)           # ECHO (1) + 30 = BEAT BREAK (31)
    c_param("Mixer", "Bank A parameter", "Enter")                 # leave FX select
    c_param("Mixer", "Bank A parameter", "ArrowUp", 2)            # Time parameter = pattern 3 (the guide publishes no patterns: every pattern starts at the 0x1111 default)
    act("Mixer", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); time.sleep(0.7)
    ok("72 BEAT BREAK pattern 3 = default 0x1111 (beat_fx_type 31, beat_fx_pattern 4369)", c_fx(0)[:2] == (True, 31) and ctl("beat_fx_pattern:0") == 4369,
       f"u0 {c_fx(0)} pattern {ctl('beat_fx_pattern:0')}")
    press("Mixer", r"^Shift$"); c_param("Mixer", "Bank A parameter", "Enter")     # SHIFT + press = pattern editor
    lab = press("Mixer", r"^Pattern 3 block 2$"); time.sleep(0.6)                 # block 2 raised: 0x1111 | 0x0002 = 0x1113
    ok("72 editor: raising block 2 of pattern 3 -> 4371 (0x1113)", ctl("beat_fx_pattern:0") == 4371, f"{lab!r} pattern {ctl('beat_fx_pattern:0')}")
    lab = press("Mixer", r"^Pattern 3 block 1$"); time.sleep(0.4)                 # main beat: fixed, the engine always strikes it
    ok("72 editor: main-beat block 1 cannot be lowered", ctl("beat_fx_pattern:0") == 4371, f"{lab!r} pattern {ctl('beat_fx_pattern:0')}")
    press("Mixer", r"^Shift$"); c_param("Mixer", "Bank A parameter", "Enter")     # SHIFT + press again: leave the editor
    st = js("return localStorage.getItem('submotif.lic.rane72.beatbreaker');")
    ok("72 pattern 3 (1-10) is NOT persisted", "4371" not in str(st), f"stored {st!r}")
    c_param("Mixer", "Bank A parameter", "ArrowUp", 8)                            # pattern 11 (11-16 persist)
    press("Mixer", r"^Shift$"); c_param("Mixer", "Bank A parameter", "Enter")
    lab = press("Mixer", r"^Pattern 11 block 2$"); time.sleep(0.6)                # 0x1111 with block 2 raised = 0x1113
    st = js("return localStorage.getItem('submotif.lic.rane72.beatbreaker');")
    ok("72 pattern 11 edit is persisted (11-16 only)", ctl("beat_fx_pattern:0") == 4371 and st and json.loads(st).get("saved", [0])[0] == 4371, f"{lab!r} pattern {ctl('beat_fx_pattern:0')} stored {st!r}")
    press("Mixer", r"^Shift$"); c_param("Mixer", "Bank A parameter", "Enter")
    act("Mixer", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); c_clear()
    js("localStorage.removeItem('submotif.lic.rane72.beatbreaker')")

    # ---- SEVENTY-TWO: Pad FX (VINYL BRAKE = 35 one-shot, BACKSPIN = 42 fade-out, ECHO combinable with one other) ----
    mount("separate", mixer="lic-rane72"); c_clear()
    press("Mixer", r"^Deck 1 pad mode ROLL / PAD FX$"); press("Mixer", r"^Deck 1 pad mode ROLL / PAD FX$"); time.sleep(0.3)   # 1st press ROLL, 2nd PAD FX
    press("Mixer", r"^Deck 1 pad 1: VINYL BRAKE$")
    lab = c_hold("Mixer", "button", r"^Deck 1 pad 5: SIZE 1$"); time.sleep(0.7)
    ok("72 Pad FX VINYL BRAKE -> engine one-shot brake 35 (time 1 beat, channel 1)", c_fx(7)[:3] == (True, 35, 1) and ctl("beat_fx_time:7") == 1, f"{lab!r} u7 {c_fx(7)} time {ctl('beat_fx_time:7')}")
    c_hold("Mixer", "button", r"^Deck 1 pad 5: SIZE 1$", False); time.sleep(0.6)
    ok("72 Pad FX released -> unit off", not c_fx(7)[0], f"u7 {c_fx(7)}")
    press("Mixer", r"^Deck 1 pad 2: BACKSPIN$")
    lab = c_hold("Mixer", "button", r"^Deck 1 pad 6: SIZE 2$"); time.sleep(0.7)
    ok("72 Pad FX BACKSPIN -> engine BACK SPIN fade-out 42 (2 beats)", c_fx(7)[:2] == (True, 42) and ctl("beat_fx_time:7") == 2, f"{lab!r} u7 {c_fx(7)} time {ctl('beat_fx_time:7')}")
    press("Mixer", r"^Deck 1 pad 4: ECHO$")                                       # ECHO selected while BACKSPIN is still held
    c_hold("Mixer", "button", r"^Deck 1 pad 5: SIZE 1$"); time.sleep(0.7)
    ok("72 ECHO combines with BACKSPIN (echo newest on unit 7, backspin moves to unit 6)", c_fx(7)[:2] == (True, 1) and c_fx(6)[:2] == (True, 42), f"u7 {c_fx(7)} u6 {c_fx(6)}")
    c_hold("Mixer", "button", r"^Deck 1 pad 5: SIZE 1$", False); c_hold("Mixer", "button", r"^Deck 1 pad 6: SIZE 2$", False); time.sleep(0.6)
    ok("72 Pad FX all released", not c_fx(6)[0] and not c_fx(7)[0], f"u6 {c_fx(6)} u7 {c_fx(7)}")
    c_clear()

    # ---- SEVENTY: Software FX mode, MULTI FX on -> up to three effects per deck (deck 1 units 0-2, deck 2 units 3-5) ----
    mount("separate", mixer="lic-rane70"); c_clear()
    press("Mixer", r"^FX mode: Flex FX$")                                                   # -> software effects
    press("Mixer", r"^Shift$"); press("Mixer", r"^Tap$")                                    # SHIFT + TAP = main menu
    c_param("Mixer", "FX parameter", "ArrowUp", 3); c_param("Mixer", "FX parameter", "Enter")   # SOFTWARE FX page
    c_param("Mixer", "FX parameter", "ArrowUp", 1)                                          # MULTI FX ON
    press("Mixer", r"^FX joystick left$"); press("Mixer", r"^FX joystick left$")           # back to the FX page
    for rx in (r"^FX 1: ECHO$", r"^FX 2: REVERB$", r"^FX 3: FLANGER$", r"^FX 4: PHASER$", r"^FX 5: DELAY$"): press("Mixer", rx)
    act("Mixer", "slider", r"^Lock FX toggle deck 1$", None, "key", "ArrowUp", 1); act("Mixer", "slider", r"^Lock FX toggle deck 2$", None, "key", "ArrowUp", 1); time.sleep(0.9)
    ok("70 deck 1: three stacked software effects on units 0-2 (ECHO, REVERB, FLANGER; target 1)", c_fx(0) == (True, 1, 1) and c_fx(1) == (True, 4, 1) and c_fx(2) == (True, 6, 1), f"{c_fx(0)} {c_fx(1)} {c_fx(2)}")
    ok("70 deck 2: two software effects on units 3-4 (target 2), unit 5 off, tempo follows deck 2", c_fx(3)[0] and c_fx(3)[2] == 2 and c_fx(4)[0] and c_fx(4)[2] == 2 and not c_fx(5)[0] and ctl("beat_fx_tempo_deck:3") == 1,
       f"{c_fx(3)} {c_fx(4)} {c_fx(5)} tempo_deck {ctl('beat_fx_tempo_deck:3')}")
    act("Mixer", "slider", r"^Lock FX toggle deck 1$", None, "key", "ArrowUp", 1); act("Mixer", "slider", r"^Lock FX toggle deck 2$", None, "key", "ArrowUp", 1); c_clear()

    # ---- SEVENTY: Flex FX ECHO HOLD (SHIFT + FX 1 -> TYPE HOLD, FEEDBACK 100 %) is infinite: beat_fx_freeze 1 + beat_fx_param 1.0 ----
    mount("separate", mixer="lic-rane70"); c_clear()
    press("Mixer", r"^FX 1: ECHO$"); press("Mixer", r"^Shift$"); press("Mixer", r"^FX 1: ECHO$")     # selected, then its secondary page
    c_param("Mixer", "FX parameter", "ArrowUp", 2)                                          # TYPE: SIMPLE -> DUCK -> HOLD
    press("Mixer", r"^FX joystick down$"); press("Mixer", r"^FX joystick down$")           # row FEEDBACK
    c_param("Mixer", "FX parameter", "ArrowUp", 12)                                         # 55 % ... 100 % (clamped)
    press("Mixer", r"^FX joystick left$")
    act("Mixer", "slider", r"^Lock FX toggle deck 1$", None, "key", "ArrowUp", 1); time.sleep(0.8)
    ok("70 ECHO HOLD 100 %: type 1, beat_fx_freeze 1, beat_fx_param 1.0 on deck 1's Flex unit 6", c_fx(6) == (True, 1, 1) and ctl("beat_fx_freeze:6") > 0.5 and ctl("beat_fx_param:6") > 0.999,
       f"u6 {c_fx(6)} freeze {ctl('beat_fx_freeze:6')} param {ctl('beat_fx_param:6')}")
    # per-deck FX tempo: Flex FX is one effect on both decks, each deck has its own unit (6 / 7) and tempo
    act("Mixer", "slider", r"^Lock FX toggle deck 2$", None, "key", "ArrowUp", 1); time.sleep(0.6)
    ok("70 deck 2 Flex unit 7 follows deck 2 (AUTO)", c_fx(7)[0] and c_fx(7)[2] == 2 and ctl("beat_fx_tempo_deck:7") == 1, f"u7 {c_fx(7)} tempo_deck {ctl('beat_fx_tempo_deck:7')}")
    press("Mixer", r"^FX joystick right$")                                                  # focus deck 2
    for _ in range(5): press("Mixer", r"^Tap$"); time.sleep(0.5)
    time.sleep(0.5)
    ok("70 deck 2 tapped tempo only on unit 7 (beat_fx_unit_bpm, tempo_deck -1); deck 1 unit 6 untouched",
       ctl("beat_fx_tempo_deck:7") == -1 and 60 < ctl("beat_fx_unit_bpm:7") < 300 and ctl("beat_fx_unit_bpm:6") < 0.5, f"u7 bpm {ctl('beat_fx_unit_bpm:7')} td {ctl('beat_fx_tempo_deck:7')}; u6 bpm {ctl('beat_fx_unit_bpm:6')}")
    c_hold("Mixer", "button", r"^Tap$"); time.sleep(3.4); c_hold("Mixer", "button", r"^Tap$", False); time.sleep(0.6)   # hold 3 s = back to AUTO
    ok("70 TAP held 3 s -> deck 2 AUTO", ctl("beat_fx_tempo_deck:7") == 1 and ctl("beat_fx_unit_bpm:7") < 0.5, f"td {ctl('beat_fx_tempo_deck:7')} bpm {ctl('beat_fx_unit_bpm:7')}")
    act("Mixer", "slider", r"^Lock FX toggle deck 1$", None, "key", "ArrowUp", 1); act("Mixer", "slider", r"^Lock FX toggle deck 2$", None, "key", "ArrowUp", 1); c_clear()

    # ---- SEVENTY: Flex BRAKE = engine one-shot brake 35 (length = DEPTH, wet stays 1) ----
    mount("separate", mixer="lic-rane70"); c_clear()
    press("Mixer", r"^FX 3: BRAKE$"); act("Mixer", "slider", r"^Lock FX toggle deck 1$", None, "key", "ArrowUp", 1); time.sleep(0.7)
    ok("70 Flex BRAKE -> type 35, depth 1 on unit 6", c_fx(6) == (True, 35, 1) and ctl("beat_fx_depth:6") > 0.99, f"u6 {c_fx(6)} depth {ctl('beat_fx_depth:6')}")
    act("Mixer", "slider", r"^Lock FX toggle deck 1$", None, "key", "ArrowUp", 1); c_clear()

    # ---- RANE ONE: FX 1-3 (deck 1) / FX 4-6 (deck 2): press-and-hold adds effects (up to 3 per unit), DEPTH on all, TAP per channel ----
    mount("lic-raneone"); c_clear()
    for rx in (r"^FX 1 ECHO$", r"^FX 2 REVERB$"):
        c_hold("Controller", "button", rx); time.sleep(0.7); c_hold("Controller", "button", rx, False)         # held >= 0.45 s adds to the selection
    act("Controller", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); time.sleep(0.8)
    ok("ONE deck 1: ECHO + REVERB on units 0 / 1 (target 1), unit 2 off", c_fx(0) == (True, 1, 1) and c_fx(1) == (True, 4, 1) and not c_fx(2)[0], f"{c_fx(0)} {c_fx(1)} {c_fx(2)}")
    act("Controller", "slider", r"^FX depth$", None, "key", "ArrowUp", 8); time.sleep(0.6)
    ok("ONE FX depth applies to every active unit", ctl("beat_fx_depth:0") > 0.55 and abs(ctl("beat_fx_depth:0") - ctl("beat_fx_depth:1")) < 1e-6, f"u0 {ctl('beat_fx_depth:0')} u1 {ctl('beat_fx_depth:1')}")
    press("Controller", r"^FX 4 ")                                                                                 # plain press = only this effect
    act("Controller", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); time.sleep(0.7)
    ok("ONE deck 2: FX 4 on unit 3 (target 2), tempo follows deck 2", c_fx(3)[0] and c_fx(3)[2] == 2 and ctl("beat_fx_tempo_deck:3") == 1, f"{c_fx(3)} tempo_deck {ctl('beat_fx_tempo_deck:3')}")
    for _ in range(5): press("Controller", r"^FX tap"); time.sleep(0.5)                                            # TAP works on the deck whose paddle was used last (deck 2)
    time.sleep(0.5)
    ok("ONE TAP per channel: deck 2's unit 3 gets its own tempo, deck 1's unit 0 stays AUTO", ctl("beat_fx_tempo_deck:3") == -1 and 60 < ctl("beat_fx_unit_bpm:3") < 300 and ctl("beat_fx_unit_bpm:0") < 0.5,
       f"u3 bpm {ctl('beat_fx_unit_bpm:3')} td {ctl('beat_fx_tempo_deck:3')}; u0 bpm {ctl('beat_fx_unit_bpm:0')}")
    c_hold("Controller", "button", r"^FX tap"); time.sleep(1.4); c_hold("Controller", "button", r"^FX tap", False); time.sleep(0.6)   # hold 1 s = AUTO
    ok("ONE TAP held 1 s -> AUTO", ctl("beat_fx_tempo_deck:3") == 1 and ctl("beat_fx_unit_bpm:3") < 0.5, f"td {ctl('beat_fx_tempo_deck:3')} bpm {ctl('beat_fx_unit_bpm:3')}")
    act("Controller", "slider", r"^Effects paddle deck 1$", None, "key", "ArrowUp", 1); act("Controller", "slider", r"^Effects paddle deck 2$", None, "key", "ArrowUp", 1); c_clear()
    # ======================= end group C =======================
    # ---- group D (agent D): ELITE / DJM-S5 multi FX, per-unit tempo, setup utility; PRIME 4+ / PRIME GO+ HOLD ECHO + FLANGER (—); MIXSTREAM Fader Echo
    # Paste at #AGENT_SNIPPETS (4-space indent, inside the try block). NOT RUN: written against the aria labels in the unit sources only.
    # Notes: React flushes each dispatched key event, but telemetry-backed values (v(...)) refresh on the poll, so steps that read the engine
    # back (FX select on PRIME) sleep between presses. Native <button> elements have no role attribute: those are clicked with js().

    # ---- ELITE: Serato multi mode, FX unit c slot k -> engine unit 3c+k, target bit c ----------------------------------------------------
    mount("separate", mixer="lic-reloopelite")
    for k in (1, 2):
        press("Mixer", rf"^FX unit 1 FX {k}$"); time.sleep(0.3)
    press("Mixer", r"^FX unit 1 on$"); time.sleep(0.8)
    ok("ELITE multi FX: FX unit 1 slots 1+2 on engine units 0 and 1, slot 3 off",
       ctl("beat_fx_on:0") == 1 and ctl("beat_fx_on:1") == 1 and ctl("beat_fx_on:2") == 0, f"on {[ctl(f'beat_fx_on:{u}') for u in range(3)]}")
    ok("ELITE multi FX: both slots carry channel 1 (target 1) and their own types (ECHO 1, REVERB 4)",
       ctl("beat_fx_target:0") == 1 and ctl("beat_fx_target:1") == 1 and ctl("beat_fx_type:0") == 1 and ctl("beat_fx_type:1") == 4,
       f"target {ctl('beat_fx_target:0')}/{ctl('beat_fx_target:1')} type {ctl('beat_fx_type:0')}/{ctl('beat_fx_type:1')}")
    press("Mixer", r"^FX unit 1 FX 3$"); time.sleep(0.6)
    ok("ELITE multi FX: third slot on engine unit 2 (FLANGER 6)", ctl("beat_fx_on:2") == 1 and ctl("beat_fx_type:2") == 6, f"on {ctl('beat_fx_on:2')} type {ctl('beat_fx_type:2')}")
    ok("ELITE FX unit 1 does not touch engine units 3..5", all(ctl(f"beat_fx_on:{u}") == 0 for u in (3, 4, 5)), f"{[ctl(f'beat_fx_on:{u}') for u in (3, 4, 5)]}")
    # FX unit 2 (deck 2): engine units 3..5, target bit 2
    press("Mixer", r"^FX unit 2 FX 1$"); time.sleep(0.3); press("Mixer", r"^FX unit 2 on$"); time.sleep(0.8)
    ok("ELITE FX unit 2 slot 1 on engine unit 3 with target 2", ctl("beat_fx_on:3") == 1 and ctl("beat_fx_target:3") == 2, f"on {ctl('beat_fx_on:3')} target {ctl('beat_fx_target:3')}")
    # per-unit tempo: AUTO = follow the unit's deck, TAP = own tempo on that unit's slots only
    ok("ELITE AUTO tempo follows the unit's deck (tempo_deck 0 for unit 1, 1 for unit 2)", ctl("beat_fx_tempo_deck:0") == 0 and ctl("beat_fx_tempo_deck:3") == 1 and ctl("beat_fx_unit_bpm:0") == 0,
       f"deck {ctl('beat_fx_tempo_deck:0')}/{ctl('beat_fx_tempo_deck:3')} bpm {ctl('beat_fx_unit_bpm:0')}")
    for _ in range(2):
        press("Mixer", r"^Shift$"); time.sleep(0.2); press("Mixer", r"^FX unit 1 hold$"); time.sleep(0.5)
    time.sleep(0.5)
    ok("ELITE SHIFT+HOLD TAP sets FX unit 1's own tempo only", 40 <= ctl("beat_fx_unit_bpm:0") <= 300 and ctl("beat_fx_unit_bpm:1") == ctl("beat_fx_unit_bpm:0") and ctl("beat_fx_unit_bpm:3") == 0,
       f"unit1 {ctl('beat_fx_unit_bpm:0')} {ctl('beat_fx_unit_bpm:1')} unit2 {ctl('beat_fx_unit_bpm:3')}")
    press("Mixer", r"^Shift$"); time.sleep(0.2); act("Mixer", "slider", r"^FX unit 1 beats$", None, "key", "Enter", 1); time.sleep(0.8)
    ok("ELITE SHIFT+push BEATS returns FX unit 1 to AUTO tempo", ctl("beat_fx_unit_bpm:0") == 0 and ctl("beat_fx_tempo_deck:0") == 0, f"bpm {ctl('beat_fx_unit_bpm:0')} deck {ctl('beat_fx_tempo_deck:0')}")
    # SHIFT + ON = MODE: Advanced view keeps one effect (the last-used slot, FX 3), then one slot at a time
    press("Mixer", r"^Shift$"); time.sleep(0.2); press("Mixer", r"^FX unit 1 on$"); time.sleep(0.8)
    ok("ELITE Advanced view keeps only the last-used slot (engine unit 2)", ctl("beat_fx_on:0") == 0 and ctl("beat_fx_on:1") == 0 and ctl("beat_fx_on:2") == 1,
       f"on {[ctl(f'beat_fx_on:{u}') for u in range(3)]}")
    press("Mixer", r"^FX unit 1 FX 1$"); time.sleep(0.8)
    ok("ELITE Advanced view: arming FX 1 disarms FX 3", ctl("beat_fx_on:0") == 1 and ctl("beat_fx_on:2") == 0, f"on {[ctl(f'beat_fx_on:{u}') for u in range(3)]}")
    press("Mixer", r"^Shift$"); time.sleep(0.2); press("Mixer", r"^FX unit 1 on$"); time.sleep(0.4)   # back to Multi view
    press("Mixer", r"^FX unit 1 on$"); press("Mixer", r"^FX unit 2 on$"); time.sleep(0.8)                # ON off for both units
    ok("ELITE FX unit ON off silences all engine units 0..5", all(ctl(f"beat_fx_on:{u}") == 0 for u in range(6)), f"{[ctl(f'beat_fx_on:{u}') for u in range(6)]}")
    # setup utility (SHIFT + BACK): MASTER OUTPUT, MASTER LIMITER, FX FADER CONTROL
    press("Mixer", r"^Shift$"); time.sleep(0.2); press("Mixer", r"^Back$"); time.sleep(0.4)
    act("Mixer", "slider", r"^Browse$", None, "key", "Enter", 1); time.sleep(0.3)                          # edit MASTER OUTPUT
    act("Mixer", "slider", r"^Browse$", None, "key", "ArrowRight", 1); time.sleep(0.6)                     # STEREO -> MONO
    ok("ELITE setup utility MASTER OUTPUT = MONO sets master_mono", ctl("master_mono:0") == 1, f"master_mono {ctl('master_mono:0')}")
    press("Mixer", r"^Back$"); time.sleep(0.3)                                                             # leave edit
    act("Mixer", "slider", r"^Browse$", None, "key", "ArrowRight", 1); time.sleep(0.3)                     # item 2: MASTER LIMITER
    act("Mixer", "slider", r"^Browse$", None, "key", "Enter", 1); time.sleep(0.3)
    act("Mixer", "slider", r"^Browse$", None, "key", "ArrowRight", 1); time.sleep(0.6)                     # 0 dB -> -3 dB
    ok("ELITE setup utility MASTER LIMITER -3 dB sets master_att", abs(ctl("master_att:0") + 3) < 0.01, f"master_att {ctl('master_att:0')}")
    press("Mixer", r"^Back$"); time.sleep(0.3); press("Mixer", r"^Back$"); time.sleep(0.3)                 # leave edit, leave utility
    setc("master_mono", 0, 0); setc("master_att", 0, 0)

    # ---- DJM-S5: Serato FX 1 keys 1..3 -> engine units 0..2, Serato FX 2 keys 4..6 -> units 3..5 ------------------------------------------
    mount("separate", mixer="lic-djms5")
    for lab in (r"^Serato FX 1 FX1/CUT1$", r"^Serato FX 1 FX2/CUT2$"):
        press("Mixer", lab); time.sleep(0.3)
    act("Mixer", "slider", r"^Channel 1 effect lever$", None, "key", "ArrowUp", 1); time.sleep(0.8)        # LOCK ON
    ok("DJM-S5 multi FX: Serato FX 1 keys 1+2 on engine units 0 and 1 (ECHO 1, REVERB 4), key 3 off",
       ctl("beat_fx_on:0") == 1 and ctl("beat_fx_on:1") == 1 and ctl("beat_fx_on:2") == 0 and ctl("beat_fx_type:0") == 1 and ctl("beat_fx_type:1") == 4,
       f"on {[ctl(f'beat_fx_on:{u}') for u in range(3)]} type {ctl('beat_fx_type:0')}/{ctl('beat_fx_type:1')}")
    ok("DJM-S5 multi FX: both units carry channel 1 (target 1) and the shared depth", ctl("beat_fx_target:0") == 1 and ctl("beat_fx_target:1") == 1 and abs(ctl("beat_fx_depth:0") - ctl("beat_fx_depth:1")) < 1e-6,
       f"target {ctl('beat_fx_target:0')}/{ctl('beat_fx_target:1')} depth {ctl('beat_fx_depth:0')}/{ctl('beat_fx_depth:1')}")
    press("Mixer", r"^Serato FX 1 FX3/CUT3$"); time.sleep(0.6)
    ok("DJM-S5 multi FX: third key on engine unit 2 (FLANGER 6)", ctl("beat_fx_on:2") == 1 and ctl("beat_fx_type:2") == 6, f"on {ctl('beat_fx_on:2')} type {ctl('beat_fx_type:2')}")
    press("Mixer", r"^Serato FX 2 FX1/CUT4$"); time.sleep(0.3); press("Mixer", r"^Serato FX 2 FX2/CUT5$"); time.sleep(0.3)
    act("Mixer", "slider", r"^Channel 2 effect lever$", None, "key", "ArrowUp", 1); time.sleep(0.8)
    ok("DJM-S5 multi FX: Serato FX 2 keys 4+5 on engine units 3 and 4 (DELAY 0, PHASER 7) with target 2",
       ctl("beat_fx_on:3") == 1 and ctl("beat_fx_on:4") == 1 and ctl("beat_fx_on:5") == 0 and ctl("beat_fx_target:3") == 2 and ctl("beat_fx_target:4") == 2 and ctl("beat_fx_type:3") == 0 and ctl("beat_fx_type:4") == 7,
       f"on {[ctl(f'beat_fx_on:{u}') for u in range(3, 6)]} target {ctl('beat_fx_target:3')}/{ctl('beat_fx_target:4')}")
    press("Mixer", r"^Serato FX 1 FX2/CUT2$"); time.sleep(0.6)                                             # deselect key 2: only that engine unit stops
    ok("DJM-S5 deselecting one key stops only its engine unit", ctl("beat_fx_on:0") == 1 and ctl("beat_fx_on:1") == 0 and ctl("beat_fx_on:2") == 1, f"on {[ctl(f'beat_fx_on:{u}') for u in range(3)]}")
    act("Mixer", "slider", r"^Channel 1 effect lever$", None, "key", "ArrowUp", 1); act("Mixer", "slider", r"^Channel 2 effect lever$", None, "key", "ArrowUp", 1); time.sleep(0.8)   # levers off
    ok("DJM-S5 levers off silence all six engine units", all(ctl(f"beat_fx_on:{u}") == 0 for u in range(6)), f"{[ctl(f'beat_fx_on:{u}') for u in range(6)]}")

    # ---- PRIME GO+: HOLD ECHO (ECHO + beat_fx_freeze) and FLANGER (—) (FLANGER + beat_fx_polarity) ----------------------------------------
    mount("lic-primegoplus")
    setc("beat_fx_type", 0, 1); setc("beat_fx_freeze", 0, 0); setc("beat_fx_polarity", 0, 0); time.sleep(1.0)   # start from plain ECHO (list entry 1)
    for _ in range(2):                                                                                       # list entry 1 ECHO -> 2 ECHO OUT -> 3 HOLD ECHO
        act("Controller", "slider", r"^FX select$", None, "key", "ArrowRight", 1); time.sleep(0.6)
    ok("PRIME GO+ FX select HOLD ECHO = echo with beat_fx_freeze 1", ctl("beat_fx_type:0") == 1 and ctl("beat_fx_freeze:0") == 1 and ctl("beat_fx_polarity:0") == 0,
       f"type {ctl('beat_fx_type:0')} freeze {ctl('beat_fx_freeze:0')} pol {ctl('beat_fx_polarity:0')}")
    act("Controller", "slider", r"^FX amount \(hold echo\)$", None, "key", "End", 1); time.sleep(0.5)       # Amount 100 %: fully wet, feedback 1.0 (no decay)
    ok("PRIME GO+ HOLD ECHO Amount 100 % = depth 1 and feedback sub-parameter 1", abs(ctl("beat_fx_depth:0") - 1) < 1e-6 and abs(ctl("beat_fx_param:0") - 1) < 1e-6, f"depth {ctl('beat_fx_depth:0')} param {ctl('beat_fx_param:0')}")
    act("Controller", "slider", r"^FX amount \(hold echo\)$", None, "key", "Enter", 1); time.sleep(0.5)     # Amount 50 %: fully wet, base feedback
    ok("PRIME GO+ HOLD ECHO Amount 50 % = fully wet, feedback sub-parameter 0", abs(ctl("beat_fx_depth:0") - 1) < 1e-6 and abs(ctl("beat_fx_param:0")) < 1e-6, f"depth {ctl('beat_fx_depth:0')} param {ctl('beat_fx_param:0')}")
    act("Controller", "slider", r"^FX amount \(hold echo\)$", None, "key", "Home", 1); time.sleep(0.5)      # Amount 0 %: not heard
    ok("PRIME GO+ HOLD ECHO Amount 0 % = depth 0", abs(ctl("beat_fx_depth:0")) < 1e-6, f"depth {ctl('beat_fx_depth:0')}")
    for _ in range(5):                                                                                       # 3 HOLD ECHO -> ... -> 8 FLANGER (—) (DELAY, PING PONG, REVERB, FLANGER, FLANGER (—))
        act("Controller", "slider", r"^FX select$", None, "key", "ArrowRight", 1); time.sleep(0.6)
    ok("PRIME GO+ FX select FLANGER (—) = flanger with beat_fx_polarity 1, HOLD cleared", ctl("beat_fx_type:0") == 6 and ctl("beat_fx_polarity:0") == 1 and ctl("beat_fx_freeze:0") == 0,
       f"type {ctl('beat_fx_type:0')} pol {ctl('beat_fx_polarity:0')} freeze {ctl('beat_fx_freeze:0')}")
    act("Controller", "slider", r"^FX select$", None, "key", "ArrowLeft", 1); time.sleep(0.6)               # back to plain FLANGER
    ok("PRIME GO+ plain FLANGER clears beat_fx_polarity", ctl("beat_fx_type:0") == 6 and ctl("beat_fx_polarity:0") == 0, f"pol {ctl('beat_fx_polarity:0')}")

    # ---- PRIME 4+: same two effects on FX 1 (engine unit 0); PAGE UP = +5 detents of the select knob (span 16 / 40 * 5 = 2 entries) ----------
    mount("lic-prime4")
    setc("beat_fx_type", 0, 1); setc("beat_fx_freeze", 0, 0); setc("beat_fx_polarity", 0, 0); time.sleep(1.0)   # start from plain ECHO (list entry 1)
    act("Controller", "slider", r"^FX 1 select$", None, "key", "PageUp", 1); time.sleep(0.6)               # list entry 1 ECHO -> 3 HOLD ECHO
    ok("PRIME 4+ FX 1 select HOLD ECHO = echo with beat_fx_freeze 1", ctl("beat_fx_type:0") == 1 and ctl("beat_fx_freeze:0") == 1, f"type {ctl('beat_fx_type:0')} freeze {ctl('beat_fx_freeze:0')}")
    act("Controller", "slider", r"^FX 1 amount \(hold echo\)$", None, "key", "End", 1); time.sleep(0.5)
    ok("PRIME 4+ FX 1 HOLD ECHO Amount 100 % = depth 1, feedback sub-parameter 1", abs(ctl("beat_fx_depth:0") - 1) < 1e-6 and abs(ctl("beat_fx_param:0") - 1) < 1e-6, f"depth {ctl('beat_fx_depth:0')} param {ctl('beat_fx_param:0')}")
    setc("beat_fx_type", 1, 6); setc("beat_fx_polarity", 1, 1); time.sleep(1.0)                              # FX 2 as FLANGER (—) from the engine side: the knob must read it back
    vt = js("const e = window.__find('Controller', 'slider', '^FX 2 select$', null); return e ? e.getAttribute('aria-valuetext') : null;")
    ok("PRIME 4+ FX 2 select reads FLANGER (—) back from type 6 + polarity 1", vt == "FLANGER (—)", f"valuetext {vt!r}")
    act("Controller", "slider", r"^FX 2 select$", None, "key", "PageDown", 1); time.sleep(0.6)             # PAGE DOWN -> an entry below: switching away clears polarity
    ok("PRIME 4+ FX 2 select away from FLANGER (—) clears beat_fx_polarity", ctl("beat_fx_polarity:1") == 0, f"pol {ctl('beat_fx_polarity:1')}")
    inv("set_control", {"id": "beat_fx_type", "target": 1, "value": 1})
    setc("beat_fx_freeze", 0, 0); setc("beat_fx_polarity", 0, 0); setc("beat_fx_polarity", 1, 0)

    # ---- MIXSTREAM PRO+: Fader Echo on its own engine unit 2, running together with a latched Touch FX on unit 1 ---------------------------
    mount("lic-mixstreamproplus")
    js("[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Touch FX')?.click();"); time.sleep(0.6)   # Touch FX screen
    act("Controller", "slider", r"^Touch FX pad", None, "key", "Enter", 1); time.sleep(0.8)                  # Enter on the pad = LATCH
    ok("MIXSTREAM latched Touch FX runs on engine unit 1", ctl("beat_fx_on:1") == 1, f"on {ctl('beat_fx_on:1')}")
    js("[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Fader echo')?.click();"); time.sleep(0.4)   # arm Fader Echo
    for _ in range(40):                                                                                      # close channel 1's fader below 0.25 (0.02 a step, telemetry-backed)
        act("Controller", "slider", r"^Channel 1 fader$", None, "key", "ArrowDown", 1); time.sleep(0.06)
    time.sleep(0.8)
    ok("MIXSTREAM Fader Echo on engine unit 2 while Touch FX stays on unit 1", ctl("beat_fx_on:2") == 1 and ctl("beat_fx_target:2") & 1 and ctl("beat_fx_on:1") == 1,
       f"on1 {ctl('beat_fx_on:1')} on2 {ctl('beat_fx_on:2')} target2 {ctl('beat_fx_target:2')}")
    act("Controller", "slider", r"^Channel 1 fader$", None, "key", "Home", 1)
    setc("fader", 0, 1.0)
    for u in (1, 2): setc("beat_fx_on", u, 0)
# --- checks (inside `try:`) ------------------------------------------------------------------------------------------------------------------
    aid = TRACKS["Alpha"]; rm_loops(aid)

    # ===== SC6000 / SC6000M: active loop flag set through the unit (PARAMETER left, then a saved-loop pad), stripes + loop shading on the screen =====
    for model in ("lic-sc6000", "lic-sc6000m"):
        rm_loops(aid); cue = mk_loop(aid)
        mount("separate", player=model)
        press("Deck 1", r"^Loop pad mode")                       # HOT CUE -> MANUAL LOOP
        lab1 = press("Deck 1", r"^Parameter left \(then a saved-loop pad")  # arms the active-loop toggle
        lab2 = press("Deck 1", r"^Saved loop 1\b"); time.sleep(1.2)
        flag = [c for c in inv("track_detail", {"id": aid})["cues"] if c["id"] == cue["id"]][0].get("active")
        ok(f"{model} PARAMETER left + saved-loop pad sets the library active flag", flag is True, f"{lab1!r} {lab2!r} active={flag}")
        ok(f"{model} active loop is striped in the track waveform (not in the overview)", n_el("[data-active-loop-stripes]") == 1, f"stripes {n_el('[data-active-loop-stripes]')}")
        ok(f"{model} active loop is armed in the engine", deck(0).get("loop_armed") is True, f"loop_armed {deck(0).get('loop_armed')}")
        ok(f"{model} saved-loop pad label says active", act("Deck 1", "button", r"^Saved loop 1 \(active\)", None, "press") is not None, "")  # (this press re-selects the loop: it starts looping at the same time)
        time.sleep(0.8)
        inv("transport", {"deck": 0, "command": {"action": "play", "quantize": False}}); time.sleep(0.4)
        inv("transport", {"deck": 0, "command": {"action": "loop_set", "start": 96000, "end": 144000}}); time.sleep(0.8)
        ok(f"{model} playing loop is shaded in waveform and overview", n_el("[data-loop-region]") >= 2, f"regions {n_el('[data-loop-region]')}")
        inv("transport", {"deck": 0, "command": {"action": "loop_exit"}}); time.sleep(0.4)
        ok(f"{model} no shaded region after loop exit", n_el("[data-loop-region]") == 0, f"regions {n_el('[data-loop-region]')}")
        press("Deck 1", r"^Parameter left \(then a saved-loop pad"); press("Deck 1", r"^Saved loop 1\b"); time.sleep(1.0)     # toggle the flag off again
        flag = [c for c in inv("track_detail", {"id": aid})["cues"] if c["id"] == cue["id"]][0].get("active")
        ok(f"{model} second toggle clears the flag", not flag and n_el("[data-active-loop-stripes]") == 0, f"active={flag} stripes {n_el('[data-active-loop-stripes]')}")
        inv("panic_stop"); rm_loops(aid)

    # ===== XDJ-XZ: active-loop marker (red line + triangle) on the overall waveform; grid RESET / SHIFT GRID menu; WIDE -100 % stops =====
    cue = mk_loop(aid, active=True)
    mount("lic-xdjxz")
    ok("XDJ-XZ active loop marker on the overall waveform", n_el("[data-active-loop-mark]") == 1, f"marks {n_el('[data-active-loop-mark]')}")
    ok("XDJ-XZ active loop armed in the engine", deck(0).get("loop_armed") is True, f"loop_armed {deck(0).get('loop_armed')}")
    inv("set_cue_active", {"cue_id": cue["id"], "on": False}); rm_loops(aid)
    g0 = grid_of(aid); sr = inv("track_detail", {"id": aid})["sample_rate"]; step = round(sr / 1000)
    shift_enter("Controller")                                  # rotary selector hold: ZOOM -> GRID ADJUST
    lab = act("Controller", "slider", r"^Rotary selector$", None, "key", "ArrowRight", 10)   # +10 ms, committed 0.7 s after the last step
    g1 = grid_wait(aid, g0["id"])
    ok("XDJ-XZ grid adjust shifts the grid by 10 ms", abs(abs(g1["beats"][0] - g0["beats"][0]) - 10 * step) <= 2 and g1["id"] != g0["id"], f"{lab!r} first beat {g0['beats'][0]}->{g1['beats'][0]} (+/-{10 * step})")
    press("Controller", r"^Menu / utility$"); time.sleep(0.5)
    ok("XDJ-XZ GRID ADJUST menu lists RESET / SHIFT GRID", n_el("[role=menuitem]") == 4, js("return [...document.querySelectorAll('[role=menuitem]')].map(x => x.textContent.trim());"))
    click_text("[role=menuitem]", "RESET")
    g2 = grid_wait(aid, g1["id"])
    ok("XDJ-XZ RESET restores the original grid as a new revision", abs(g2["beats"][0] - g0["beats"][0]) <= 1 and g2["id"] not in (g0["id"], g1["id"]), f"first beat {g0['beats'][0]}->{g1['beats'][0]}->{g2['beats'][0]}")
    shift_enter("Controller")                                  # back to ZOOM
    inv("transport", {"deck": 0, "command": {"action": "play", "quantize": False}}); time.sleep(0.6)
    press("Controller", r"^Tempo range"); press("Controller", r"^Tempo range")      # +/-10 -> 16 -> WIDE
    act("Controller", "slider", r"^Deck 1 tempo$", None, "key", "ArrowUp", 30); time.sleep(0.6)   # inverted slider: ArrowUp = slower, clamps at -100 %
    ok("XDJ-XZ WIDE -100 % stops the deck", deck(0)["playing"] is False, f"playing {deck(0)['playing']} rate {deck(0)['rate']}")
    inv("panic_stop")

    # ===== XDJ-RX3: grid RESET / SHIFT GRID buttons on the GRID ADJUST panel; WIDE -100 % stops =====
    mount("lic-xdjrx3")
    g0 = grid_of(aid)
    shift_enter("Controller")                                  # rotary selector hold on the waveform screen: GRID ADJUST panel
    time.sleep(0.4)
    names = js("return [...document.querySelectorAll('[role=button]')].map(x => x.textContent.trim()).filter(t => ['<1/2', '1/2>', 'SNAP GRID(CUE)', 'SHIFT GRID', 'RESET'].includes(t));")
    ok("XDJ-RX3 GRID ADJUST panel shows <1/2, 1/2>, SNAP GRID(CUE), SHIFT GRID, RESET", len(names) == 5, f"{names}")
    click_text("[role=button]", "<1/2")                                                       # shifts the grid by 1/2 beat
    time.sleep(1.5); g1 = grid_of(aid)
    ok("XDJ-RX3 <1/2 shifts the grid by half a beat", g1["id"] != g0["id"] and abs(abs(g1["beats"][0] - g0["beats"][0]) - g0["frames_per_beat"] / 2) <= 2, f"first beat {g0['beats'][0]}->{g1['beats'][0]}")
    click_text("[role=button]", "RESET"); time.sleep(1.5); g2 = grid_of(aid)
    ok("XDJ-RX3 RESET restores the original grid as a new revision", abs(g2["beats"][0] - g0["beats"][0]) <= 1 and g2["id"] not in (g0["id"], g1["id"]), f"first beat {g0['beats'][0]}->{g1['beats'][0]}->{g2['beats'][0]}")
    ok("XDJ-RX3 SHIFT GRID without a sync master only reports (no new revision)", click_text("[role=button]", "SHIFT GRID") is not None and grid_of(aid)["id"] == g2["id"], "")
    shift_enter("Controller")
    inv("transport", {"deck": 0, "command": {"action": "play", "quantize": False}}); time.sleep(0.6)
    press("Controller", r"^Tempo range"); press("Controller", r"^Tempo range")
    act("Controller", "slider", r"^Deck 1 tempo$", None, "key", "ArrowUp", 30); time.sleep(0.6)
    ok("XDJ-RX3 WIDE -100 % stops the deck", deck(0)["playing"] is False, f"playing {deck(0)['playing']} rate {deck(0)['rate']}")
    inv("panic_stop")

    # ===== CDJ-2000NXS2: active loop (new: arming + marker); GRID ADJUST by rotary hold + MENU buttons =====
    cue = mk_loop(aid, active=True)
    mount("separate", player="lic-cdj2000nxs2")
    ok("NXS2 active loop marker on the overall waveform", n_el("[data-active-loop-mark]") == 1, f"marks {n_el('[data-active-loop-mark]')}")
    ok("NXS2 active loop armed in the engine", deck(0).get("loop_armed") is True, f"loop_armed {deck(0).get('loop_armed')}")
    inv("transport", {"deck": 0, "command": {"action": "seek", "frame": 0}}); inv("transport", {"deck": 0, "command": {"action": "play", "quantize": False}}); time.sleep(3.6)
    ok("NXS2 loop starts by itself when the playhead reaches the active loop", deck(0)["loop_active"] is True, f"loop_active {deck(0)['loop_active']} pos {deck(0).get('position_s')}")
    inv("transport", {"deck": 0, "command": {"action": "loop_exit"}}); inv("panic_stop")
    inv("set_cue_active", {"cue_id": cue["id"], "on": False}); rm_loops(aid)
    g0 = grid_of(aid)
    lab = e_hold("Deck 1", r"^Rotary selector \(waveform zoom; press 1 s: grid adjust\)", 1.3)     # ZOOM -> GRID ADJUST
    ok("NXS2 rotary hold switches to GRID ADJUST", act("Deck 1", "slider", r"^Rotary selector \(grid adjust, 1 ms per step", None, "key", "ArrowRight", 10) is not None, f"{lab!r}")
    g1 = grid_wait(aid, g0["id"])
    ok("NXS2 grid adjust shifts the grid by 10 ms", g1["id"] != g0["id"] and abs(abs(g1["beats"][0] - g0["beats"][0]) - 10 * round(sr / 1000)) <= 2, f"first beat {g0['beats'][0]}->{g1['beats'][0]}")
    press("Deck 1", r"^Menu \(previous tracks"); time.sleep(0.5)
    js("const b = document.querySelector('button[aria-label=\"Grid adjust: reset the adjusted beat grid\"]'); if (b) b.click();"); g2 = grid_wait(aid, g1["id"])
    ok("NXS2 RESET restores the original grid as a new revision", abs(g2["beats"][0] - g0["beats"][0]) <= 1 and g2["id"] not in (g0["id"], g1["id"]), f"first beat {g0['beats'][0]}->{g1['beats'][0]}->{g2['beats'][0]}")

    # ===== CDJ-3000: AUTO CUE LEVEL dB values in UTILITY (persisted setting + indicator colour) =====
    js("localStorage.removeItem('submotif.lic-cdj3000.settings')")
    mount("separate", player="lic-cdj3000")
    e_hold("Deck 1", r"^Menu / utility \(hold: Utility\)", 0.9, role="button")                      # UTILITY page (600 ms hold)
    for _ in range(10):                                                                           # the row cycles MEMORY -> -78 -> ... -> -36 -> MEMORY
        row = js("const e = [...document.querySelectorAll('[role=option]')].find(x => /AUTO CUE LEVEL/.test(x.textContent)); return e ? e.textContent : null;")
        if row and row.strip().endswith("-48dB"): break
        click_text("[role=option]", js("const e = [...document.querySelectorAll('[role=option]')].find(x => /AUTO CUE LEVEL/.test(x.textContent)); return e ? e.textContent.trim() : null;"))
        time.sleep(0.15)
    st = js("return JSON.parse(localStorage.getItem('submotif.lic-cdj3000.settings') || '{}');")
    ok("CDJ-3000 AUTO CUE LEVEL offers -48 dB", st.get("autoCueLevel") == -48, f"row {row!r} saved {st.get('autoCueLevel')!r}")
    press("Deck 1", r"^Back"); time.sleep(0.4)                                                  # leave UTILITY (if the BACK key's aria differs, adjust)
    col = js("const e = document.querySelector('[title^=\"AUTO CUE: white\"]'); return e ? getComputedStyle(e).borderTopColor : null;")
    ok("CDJ-3000 AUTO CUE indicator is not white for a dB level", col is not None and col != "rgb(244, 246, 248)", f"border {col!r}")
    # effect: reload the track; the auto cue sits one 150-Hz bin before the first peak byte above the level (weak check when the track has no silent intro: cue 0 either way)
    inv("load_deck", {"deck": 0, "id": TRACKS["Beta"]}); time.sleep(1.2)                          # another track first: Auto Cue runs once per loaded track
    inv("load_deck", {"deck": 0, "id": aid}); time.sleep(1.8)
    wf = inv("track_detail", {"id": aid})["waveform"]
    pk = base64.b64decode(wf["peak"]); thr = max(0.5, 255 * 10 ** (-48 / 20)); first = next((i for i, b in enumerate(pk) if b > thr), None)
    exp = None if first is None else max(0, first - 1) * wf["frames_per_bin"]
    ok("CDJ-3000 AUTO CUE LEVEL -48 dB places the cue at the first sound", exp is not None and abs(deck(0)["cue_s"] * sr - exp) <= 2, f"cue {deck(0)['cue_s'] * sr:.0f} expected {exp}")
    js("localStorage.removeItem('submotif.lic-cdj3000.settings')")
    # ---------- DJM-V10 ----------
    mount("separate", mixer="lic-djmv10"); reset_group_f()
    # REVERB X-PAD: wet low-pass (beat_fx_lpf). Left of the pad = 200 Hz (lpf 1), right = open (lpf 0); released = 0. Direction is the unit's choice (manual silent).
    setc("beat_fx_type", 0, 4); time.sleep(0.5)
    lab = hold_down("Mixer", "slider", r"^X-PAD$", 0.25); time.sleep(0.6)
    on_, lpf = ctl("beat_fx_on:0"), ctl("beat_fx_lpf:0")
    ok("V10 REVERB X-PAD sets beat_fx_lpf (left quarter ~0.75) and turns the effect on", lab is not None and on_ > 0.5 and near(lpf, 0.75, 0.05), f"{lab!r} on {on_} lpf {lpf}")
    hold_move(0.9); time.sleep(0.4)
    ok("V10 REVERB X-PAD slide to the right opens the filter", ctl("beat_fx_lpf:0") < 0.2, f"lpf {ctl('beat_fx_lpf:0')}")
    hold_up(); time.sleep(0.6)
    ok("V10 REVERB X-PAD release: effect off, lpf back to 0", ctl("beat_fx_on:0") < 0.5 and ctl("beat_fx_lpf:0") < 0.01, f"on {ctl('beat_fx_on:0')} lpf {ctl('beat_fx_lpf:0')}")
    # UTILITY screen = touch and hold the menu key; item -> value -> OK
    lab = long_press("Mixer", r"^UTILITY / MY SETTINGS$", 1.2)
    press("Mixer", r"^UTILITY item: MASTER OUT ATT\.$"); time.sleep(0.4)
    press("Mixer", r"^UTILITY value: .6dB$"); time.sleep(0.3)           # "−6dB" (U+2212)
    press("Mixer", r"^Confirm utility change$"); time.sleep(0.6)
    ok("V10 UTILITY MASTER OUT ATT. -6 dB -> master_att", near(ctl("master_att:0"), -6.0, 0.05), f"{lab!r} master_att {ctl('master_att:0')}")
    press("Mixer", r"^UTILITY item: MASTER OUT PEAK LIMITER$"); time.sleep(0.4)
    press("Mixer", r"^UTILITY value: ON$"); press("Mixer", r"^Confirm utility change$"); time.sleep(0.6)
    ok("V10 UTILITY PEAK LIMITER ON -> master_limiter", ctl("master_limiter:0") > 0.5, f"master_limiter {ctl('master_limiter:0')}")
    press("Mixer", r"^UTILITY item: MASTER OUT MONO/STEREO$"); time.sleep(0.4)
    press("Mixer", r"^UTILITY value: MONO$"); press("Mixer", r"^Confirm utility change$"); time.sleep(0.6)
    ok("V10 UTILITY MASTER OUT MONO -> master_mono", ctl("master_mono:0") > 0.5, f"master_mono {ctl('master_mono:0')}")
    press("Mixer", r"^UTILITY item: BOOTH OUT ATT\.$"); time.sleep(0.4)
    press("Mixer", r"^UTILITY value: .12dB$"); press("Mixer", r"^Confirm utility change$"); time.sleep(0.6)
    ok("V10 UTILITY BOOTH OUT ATT. -12 dB -> booth_att", near(ctl("booth_att:0"), -12.0, 0.05), f"booth_att {ctl('booth_att:0')}")
    press("Mixer", r"^UTILITY item: BOOTH OUT MONO/STEREO$"); time.sleep(0.4)
    press("Mixer", r"^UTILITY value: MONO$"); press("Mixer", r"^Confirm utility change$"); time.sleep(0.6)
    ok("V10 UTILITY BOOTH OUT MONO -> booth_mono", ctl("booth_mono:0") > 0.5, f"booth_mono {ctl('booth_mono:0')}")
    press("Mixer", r"^UTILITY item: BALANCE$"); time.sleep(0.4)
    press("Mixer", r"^Balance \+16$"); press("Mixer", r"^Balance \+16$"); press("Mixer", r"^Confirm utility change$"); time.sleep(0.6)   # +32 -> R32 -> 32/128
    ok("V10 UTILITY BALANCE R32 -> master_balance 0.25", near(ctl("master_balance:0"), 0.25, 0.01), f"master_balance {ctl('master_balance:0')}")
    # cancel leaves the value unchanged
    press("Mixer", r"^UTILITY item: MASTER OUT ATT\.$"); time.sleep(0.3); press("Mixer", r"^UTILITY value: .12dB$"); press("Mixer", r"^Cancel utility change$"); time.sleep(0.5)
    ok("V10 UTILITY CANCEL leaves master_att unchanged", near(ctl("master_att:0"), -6.0, 0.05), f"master_att {ctl('master_att:0')}")
    press("Mixer", r"^Close utility screen$"); time.sleep(0.3)
    # MY SETTINGS = a short touch on the same key
    press("Mixer", r"^UTILITY / MY SETTINGS$"); time.sleep(0.4)
    press("Mixer", r"^MY SETTINGS item: HEADPHONES A MONO SPLIT$"); time.sleep(0.3)
    press("Mixer", r"^MY SETTINGS value: MONO SPLIT$"); press("Mixer", r"^Confirm my settings change$"); time.sleep(0.6)
    ok("V10 MY SETTINGS HEADPHONES A MONO SPLIT -> output_mode 3", ctl("output_mode:0") == 3, f"output_mode {ctl('output_mode:0')}")
    press("Mixer", r"^MY SETTINGS item: HEADPHONES A PRE EQ$"); time.sleep(0.3)
    press("Mixer", r"^MY SETTINGS value: PRE EQ$"); press("Mixer", r"^Confirm my settings change$"); time.sleep(0.6)
    ok("V10 MY SETTINGS HEADPHONES A PRE EQ -> cue_pre_eq", ctl("cue_pre_eq:0") > 0.5, f"cue_pre_eq {ctl('cue_pre_eq:0')}")
    press("Mixer", r"^MY SETTINGS item: CH FADER CURVE$"); time.sleep(0.3)
    press("Mixer", r"^MY SETTINGS value: GRADUAL$"); press("Mixer", r"^Confirm my settings change$"); time.sleep(0.6)
    ok("V10 MY SETTINGS CH FADER CURVE GRADUAL -> fader_curve 2", ctl("fader_curve:0") == 2, f"fader_curve {ctl('fader_curve:0')}")
    press("Mixer", r"^Close my settings screen$"); time.sleep(0.3)
    reset_group_f()

    # ---------- DJM-A9 ----------
    mount("separate", mixer="lic-djma9"); reset_group_f()
    # MOBIUS negative beats / times (ADR-066: beat_fx_time < 0 = falling). TIME knob: Home = far left = -32000 ms side.
    setc("beat_fx_type", 0, 16); time.sleep(0.5)
    lab = act("Mixer", "slider", r"^Beat FX time$", None, "key", "Home", 1); time.sleep(0.6)
    t0 = ctl("beat_fx_time:0")
    ok("A9 MOBIUS TIME knob left stop -> negative beat_fx_time", lab is not None and t0 < -1.0, f"{lab!r} beat_fx_time {t0}")
    act("Mixer", "slider", r"^Beat FX time$", None, "key", "End", 1); time.sleep(0.6)
    ok("A9 MOBIUS TIME knob right stop -> positive beat_fx_time", ctl("beat_fx_time:0") > 1.0, f"beat_fx_time {ctl('beat_fx_time:0')}")
    setc("beat_fx_time", 0, -1.0); time.sleep(0.4)
    lab = press("Mixer", r"^Beat FX beat left$"); time.sleep(0.5)
    ok("A9 MOBIUS BEAT left from -1 -> -2 (negative list)", near(ctl("beat_fx_time:0"), -2.0, 0.01), f"{lab!r} beat_fx_time {ctl('beat_fx_time:0')}")
    for _ in range(3): press("Mixer", r"^Beat FX beat right$"); time.sleep(0.4)   # -2 -> -1 -> -1/2 -> -1/4
    ok("A9 MOBIUS BEAT right walks back towards -1/16", near(ctl("beat_fx_time:0"), -0.25, 0.01), f"beat_fx_time {ctl('beat_fx_time:0')}")
    # REVERB X-PAD -> wet low-pass
    setc("beat_fx_type", 0, 4); setc("beat_fx_time", 0, 0.5); time.sleep(0.5)
    lab = hold_down("Mixer", "slider", r"^X-PAD$", 0.25); time.sleep(0.6)
    ok("A9 REVERB X-PAD sets beat_fx_lpf (~0.75) and turns the effect on", ctl("beat_fx_on:0") > 0.5 and near(ctl("beat_fx_lpf:0"), 0.75, 0.05), f"{lab!r} on {ctl('beat_fx_on:0')} lpf {ctl('beat_fx_lpf:0')}")
    hold_up(); time.sleep(0.6)
    ok("A9 REVERB X-PAD release: off, lpf 0", ctl("beat_fx_on:0") < 0.5 and ctl("beat_fx_lpf:0") < 0.01, f"on {ctl('beat_fx_on:0')} lpf {ctl('beat_fx_lpf:0')}")
    # UTILITY: hold QUANTIZE; TAP enters, BEAT right selects, TAP confirms, QUANTIZE closes
    lab = long_press("Mixer", r"^Beat FX quantize$", 1.1)
    ok("A9 UTILITY opens on QUANTIZE hold", js("return !!document.querySelector('section.svg-unit.lic-unit [role=\"status\"][aria-label^=\"UTILITY\"]')"), f"{lab!r}")
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.3)                                  # menu -> MIXER SETTINGS items (BALANCE selected)
    for _ in range(2): press("Mixer", r"^Beat FX beat right$"); time.sleep(0.3)        # -> MASTER OUT ATT.
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.3)                                  # enter value (0 dB = last)
    for _ in range(2): press("Mixer", r"^Beat FX beat left$"); time.sleep(0.3)         # 0 -> -3 -> -6
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.6)                                  # confirm
    ok("A9 UTILITY MASTER OUT ATT. -6 dB -> master_att", near(ctl("master_att:0"), -6.0, 0.05), f"master_att {ctl('master_att:0')}")
    press("Mixer", r"^Beat FX beat left$"); time.sleep(0.3)                            # -> PEAK LIMITER
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.3); press("Mixer", r"^Beat FX beat right$"); time.sleep(0.3); press("Mixer", r"^Beat FX tap$"); time.sleep(0.6)
    ok("A9 UTILITY PEAK LIMITER ON -> master_limiter", ctl("master_limiter:0") > 0.5, f"master_limiter {ctl('master_limiter:0')}")
    press("Mixer", r"^Beat FX auto/tap$"); time.sleep(0.3)                             # AUTO/TAP goes back to the menu level (does not touch the BPM mode while UTILITY is open)
    press("Mixer", r"^Beat FX quantize$"); time.sleep(0.4)                              # QUANTIZE closes UTILITY
    ok("A9 UTILITY closes on QUANTIZE", not js("return !!document.querySelector('section.svg-unit.lic-unit [role=\"status\"][aria-label^=\"UTILITY\"]')"), "")
    reset_group_f()

    # ---------- DJM-900NXS2 ----------
    mount("separate", mixer="lic-djm900nxs2"); reset_group_f()
    # REVERB X-PAD zones 1..8 (top row 1-4, bottom row 5-8) -> beat_fx_lpf = 1 - k/7
    setc("beat_fx_type", 0, 4); time.sleep(0.5)
    lab = hold_down("Mixer", "slider", r"^X-PAD$", 0.1, 0.25); time.sleep(0.6)          # zone 1
    ok("900 REVERB X-PAD zone 1 -> beat_fx_lpf 1 (200 Hz), effect on", ctl("beat_fx_on:0") > 0.5 and near(ctl("beat_fx_lpf:0"), 1.0, 0.02), f"{lab!r} on {ctl('beat_fx_on:0')} lpf {ctl('beat_fx_lpf:0')}")
    hold_move(0.9, 0.75); time.sleep(0.4)                                                # zone 8
    ok("900 REVERB X-PAD zone 8 -> beat_fx_lpf 0 (open)", ctl("beat_fx_lpf:0") < 0.02, f"lpf {ctl('beat_fx_lpf:0')}")
    hold_up(); time.sleep(0.6)
    ok("900 REVERB X-PAD release: off, lpf 0", ctl("beat_fx_on:0") < 0.5 and ctl("beat_fx_lpf:0") < 0.01, f"on {ctl('beat_fx_on:0')} lpf {ctl('beat_fx_lpf:0')}")
    # UTILITY (hold QUANTIZE > 1 s): MASTER OUT -> PEAK LIMITER -> ON
    lab = long_press("Mixer", r"^Beat FX quantize$", 1.3)
    ok("900 UTILITY opens on QUANTIZE hold", js("return !!document.querySelector('section.svg-unit.lic-unit [role=\"status\"][aria-label^=\"UTILITY\"]')"), f"{lab!r}")
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.3)                                    # MASTER OUT items
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.3)                                    # PEAK LIMITER value (OFF)
    press("Mixer", r"^Beat right$"); time.sleep(0.3)                                     # ON
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.6)                                    # confirm
    ok("900 UTILITY PEAK LIMITER ON -> master_limiter", ctl("master_limiter:0") > 0.5, f"master_limiter {ctl('master_limiter:0')}")
    press("Mixer", r"^Beat right$"); time.sleep(0.3)                                     # ATT.
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.3)
    for _ in range(3): press("Mixer", r"^Beat left$"); time.sleep(0.3)                   # 0 -> -3 -> -6 -> -9
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.6)
    ok("900 UTILITY MASTER OUT ATT. -9 dB -> master_att", near(ctl("master_att:0"), -9.0, 0.05), f"master_att {ctl('master_att:0')}")
    press("Mixer", r"^Beat FX quantize$"); time.sleep(0.4)                               # closes UTILITY
    reset_group_f()

    # ---------- DJM-750MK2 (ATT steps corrected to the manual: 0 / -6 / -12 dB) ----------
    mount("separate", mixer="lic-djm750mk2"); reset_group_f()
    lab = long_press("Mixer", r"^Utility \(wake up\)$", 1.2)
    for _ in range(3): press("Mixer", r"^Beat right$"); time.sleep(0.3)                  # item 3 = MASTER ATT.
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.3)                                    # value (0 dB)
    for _ in range(2): press("Mixer", r"^Beat right$"); time.sleep(0.3)                  # 0 -> -6 -> -12
    press("Mixer", r"^Beat FX tap$"); time.sleep(0.6)
    ok("750 UTILITY MASTER ATT. third step = -12 dB (not -6)", near(ctl("master_att:0"), -12.0, 0.05), f"{lab!r} master_att {ctl('master_att:0')}")
    press("Mixer", r"^Utility \(wake up\)$"); time.sleep(0.4)                            # closes UTILITY
    reset_group_f()

    # ---------- DDJ-FLX4 (Pad FX on dedicated engine FX units: deck 1 -> unit 1, deck 2 -> unit 2) ----------
    mount("lic-ddjflx4"); reset_group_f()
    for u in (1, 2, 3, 4):
        setc("beat_fx_on", u, 0)
    press("Controller", r"^Deck 1 PAD FX1 mode"); time.sleep(0.4)
    lab = hold_down("Controller", "button", r"^Deck 1 pad 1: Pad FX ECHO 1/4"); time.sleep(0.6)
    ok("FLX4 pad FX deck 1 runs on unit 1 (ECHO 1/4 on channel 1)", ctl("beat_fx_on:1") > 0.5 and ctl("beat_fx_type:1") == 1 and near(ctl("beat_fx_time:1"), 0.25, 0.01) and ctl("beat_fx_target:1") == 1,
       f"{lab!r} on {ctl('beat_fx_on:1')} type {ctl('beat_fx_type:1')} time {ctl('beat_fx_time:1')} target {ctl('beat_fx_target:1')}")
    ok("FLX4 pad FX does not borrow the BEAT FX unit 0 (stays off, type unchanged)", ctl("beat_fx_on:0") < 0.5 and ctl("beat_fx_type:0") == 1, f"unit0 on {ctl('beat_fx_on:0')} type {ctl('beat_fx_type:0')}")
    hold_up(); time.sleep(0.6)
    ok("FLX4 pad FX release: unit 1 off and un-routed", ctl("beat_fx_on:1") < 0.5 and ctl("beat_fx_target:1") == 0, f"on {ctl('beat_fx_on:1')} target {ctl('beat_fx_target:1')}")
    press("Controller", r"^Deck 2 PAD FX1 mode"); time.sleep(0.4)
    hold_down("Controller", "button", r"^Deck 2 pad 1: Pad FX ECHO 1/4"); time.sleep(0.6)
    ok("FLX4 pad FX deck 2 runs on unit 2 (channel 2)", ctl("beat_fx_on:2") > 0.5 and ctl("beat_fx_target:2") == 2, f"on {ctl('beat_fx_on:2')} target {ctl('beat_fx_target:2')}")
    hold_up(); time.sleep(0.5)
    # BEAT FX ON (unit 0) and a pad FX can sound together
    press("Controller", r"^Beat FX (on|off) \(SHIFT: release FX\)$"); time.sleep(0.4)
    hold_down("Controller", "button", r"^Deck 1 pad 1: Pad FX ECHO 1/4"); time.sleep(0.5)
    ok("FLX4 BEAT FX (unit 0) and pad FX (unit 1) on together", ctl("beat_fx_on:0") > 0.5 and ctl("beat_fx_on:1") > 0.5, f"u0 {ctl('beat_fx_on:0')} u1 {ctl('beat_fx_on:1')}")
    hold_up(); press("Controller", r"^Beat FX (on|off) \(SHIFT: release FX\)$"); time.sleep(0.4)
    # not covered: SHIFT+ON/OFF (Release FX -> unit 3) and the Smart Fader edge echo (unit 4) need Shift held / a loaded 2-deck setup;
    # check by hand: unit 3 type 14 on for 2 beats then off, unit 4 type 1 on for 4 beats after the crossfader reaches an edge.
    for u in (1, 2, 3, 4):
        setc("beat_fx_on", u, 0); setc("beat_fx_target", u, 0)
    reset_group_f()
# Group G (XONE:96 / Xone:23 / Xone:43 / Xone:92 / MODEL 1 / MP2015 / SL-1200MK7 / SL-1210MK7): snippets for
# apps/desktop/e2e/licensed_newfeatures.py (paste inside its `try:` block, before the "no JS errors" check).
# NOT RUN: written against the unit code only (no licensed app binary in this session) - implemented, not fully verified.
# Only controls reachable through the unit's own UI are used.

    # G: SPLIT CUE overrides CUE/MST (CUE/ADD MIX): while split is on the engine cue_mix is held at 0, the knob position is
    # kept and written back when split goes off (XONE:96, XONE:92, XONE:43)
    mount("separate", mixer="lic-xone96")
    lab = act("Mixer", "slider", r"^Cue/master mix$", None, "key", "ArrowUp", 20); time.sleep(0.5)
    m0 = ctl("cue_mix:0")
    lab2 = press("Mixer", r"^Split cue$"); time.sleep(0.6)
    ok("XONE:96 SPLIT CUE holds engine cue_mix at 0", m0 > 0.05 and ctl("output_mode:0") == 3 and ctl("cue_mix:0") < 0.01,
       f"{lab!r} {lab2!r} cue_mix {m0}->{ctl('cue_mix:0')} output_mode {ctl('output_mode:0')}")
    press("Mixer", r"^Split cue$"); time.sleep(0.6)
    ok("XONE:96 CUE/MST position restored when SPLIT CUE goes off", ctl("output_mode:0") == 0 and abs(ctl("cue_mix:0") - m0) < 0.02,
       f"cue_mix {ctl('cue_mix:0')} (was {m0}) output_mode {ctl('output_mode:0')}")
    inv("set_control", {"id": "cue_mix", "target": 0, "value": 0})

    mount("separate", mixer="lic-xone92")
    press("Mixer", r"^Channel 1 cue$"); time.sleep(0.4)
    act("Mixer", "slider", r"^Cue/master mix$", None, "key", "ArrowUp", 20); time.sleep(0.5)
    m0 = ctl("cue_mix:0")
    lab = press("Mixer", r"^Split cue$"); time.sleep(0.6)
    ok("XONE:92 SPLIT CUE overrides CUE/ADD MIX", m0 > 0.05 and ctl("output_mode:0") == 3 and ctl("cue_mix:0") < 0.01,
       f"{lab!r} cue_mix {m0}->{ctl('cue_mix:0')} output_mode {ctl('output_mode:0')}")
    press("Mixer", r"^Split cue$"); time.sleep(0.6)
    ok("XONE:92 CUE/ADD MIX applies again when SPLIT CUE goes off", ctl("output_mode:0") == 0 and abs(ctl("cue_mix:0") - m0) < 0.02,
       f"cue_mix {ctl('cue_mix:0')} (was {m0})")
    press("Mixer", r"^Channel 1 cue$"); time.sleep(0.3)
    inv("set_control", {"id": "cue_mix", "target": 0, "value": 0})

    mount("separate", mixer="lic-xone43")
    press("Mixer", r"^Channel 1 cue$"); time.sleep(0.4)
    act("Mixer", "slider", r"^Cue/mix$", None, "key", "ArrowUp", 20); time.sleep(0.5)
    m0 = ctl("cue_mix:0")
    lab = act("Mixer", "radio", r"^Split cue: ON$", None, "press"); time.sleep(0.6)
    ok("Xone:43 SPLIT overrides CUE/MIX", m0 > 0.05 and ctl("output_mode:0") == 3 and ctl("cue_mix:0") < 0.01,
       f"{lab!r} cue_mix {m0}->{ctl('cue_mix:0')} output_mode {ctl('output_mode:0')}")
    act("Mixer", "radio", r"^Split cue: OFF$", None, "press"); time.sleep(0.6)
    ok("Xone:43 CUE/MIX applies again when split goes off", ctl("output_mode:0") == 0 and abs(ctl("cue_mix:0") - m0) < 0.02,
       f"cue_mix {ctl('cue_mix:0')} (was {m0})")
    press("Mixer", r"^Channel 1 cue$"); time.sleep(0.3)
    inv("set_control", {"id": "cue_mix", "target": 0, "value": 0})

    # G: MODEL 1 forces post-EQ cue when its face is shown (manual: CUE A = pre-fader, post-EQ); another face may leave pre-EQ on
    inv("set_control", {"id": "cue_pre_eq", "target": 0, "value": 1})
    mount("separate", mixer="lic-model1"); time.sleep(0.8)
    ok("MODEL 1 forces post-EQ cue on mount", ctl("cue_pre_eq:0") < 0.5, f"cue_pre_eq {ctl('cue_pre_eq:0')}")

    # G: XONE:96 monitor meter shows the cue bus (telemetry cue_bus_peak, before CUE/MST blend and headphone level) - smoke only, level reading is timing dependent
    mount("separate", mixer="lic-xone96")
    inv("set_control", {"id": "cue_mix", "target": 0, "value": 0})
    press("Mixer", r"^Channel 1 cue$"); time.sleep(0.3)
    inv("transport", {"deck": 0, "command": {"action": "play", "quantize": False}}); time.sleep(1.2)
    lvl = js("const m=[...document.querySelectorAll('section.svg-unit.lic-unit [role=meter]')].find(e=>/^Master level$/i.test(e.getAttribute('aria-label'))); return m ? Number(m.getAttribute('aria-valuenow')) : null;")
    ok("XONE:96 monitor meter reads the cue while a CUE is on", lvl is not None and lvl > -60, f"aria-valuenow {lvl} dBFS (telemetry cue_bus_peak {tel().get('cue_bus_peak')}, mix_peak {tel().get('mix_peak')})")
    inv("transport", {"deck": 0, "command": {"action": "pause"}}); press("Mixer", r"^Channel 1 cue$"); time.sleep(0.3)
    inv("set_control", {"id": "output_mode", "target": 0, "value": 0})
    errs = js("return (window.__errs||[]).slice(0,5);")
    ok("no JS errors", not errs, "; ".join(errs)[:300])
finally:
    try: inv("panic_stop"); load_decks()
    except Exception: pass
    json.dump([{"name": n, "ok": o, "detail": d} for n, o, d in res], open(OUT_NEW, "w"), indent=1)
    print(f"{sum(1 for r in res if r[1])}/{len(res)} passed")
    try: req("DELETE", S)
    except Exception: pass
