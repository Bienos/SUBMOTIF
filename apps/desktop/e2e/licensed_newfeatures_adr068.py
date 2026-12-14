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
#AGENT_SNIPPETS
    errs = js("return (window.__errs||[]).slice(0,5);")
    ok("no JS errors", not errs, "; ".join(errs)[:300])
finally:
    try: inv("panic_stop"); load_decks()
    except Exception: pass
    json.dump([{"name": n, "ok": o, "detail": d} for n, o, d in res], open(OUT_NEW, "w"), indent=1)
    print(f"{sum(1 for r in res if r[1])}/{len(res)} passed")
    try: req("DELETE", S)
    except Exception: pass
