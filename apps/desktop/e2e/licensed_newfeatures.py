"""Real-app checks of the features added in ADR-065, driven through the licensed units' own controls.

Usage: python3 -I e2e/licensed_newfeatures.py <licensed-app-binary> <out.json>  (same prerequisites as licensed_controls.py)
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
try:
    # TRIM bottom stop = off (DJM-A9)
    mount("separate", mixer="lic-djma9")
    lab = act("Mixer", "slider", r"^Channel 1 trim$", None, "key", "Home", 1); time.sleep(0.5)
    ok("trim bottom stop is off", ctl("trim:0") <= -79.9, f"{lab!r} trim {ctl('trim:0')}")
    # MP2015: SUB routes channel 1 into the submix bus
    mount("separate", mixer="lic-mp2015")
    s0 = ctl("submix:0"); lab = press("Mixer", r"^Channel 1 to submix$"); time.sleep(0.5)
    ok("MP2015 SUB key", s0 < 0.5 and ctl("submix:0") > 0.5, f"{lab!r} {s0}->{ctl('submix:0')}")
    press("Mixer", r"^Channel 1 to submix$"); time.sleep(0.4)
    # X1850: WASH OUT sweep key and FX CUE
    mount("separate", mixer="lic-x1850")
    lab = press("Mixer", r"^Sweep FX WASH OUT$"); time.sleep(0.5)
    ok("X1850 WASH OUT", ctl("color_fx:0") == 6, f"{lab!r} color_fx {ctl('color_fx:0')}")
    c0 = ctl("beat_fx_cue:0"); lab = press("Mixer", r"^FX cue$"); time.sleep(0.5)
    ok("X1850 FX CUE", c0 < 0.5 and ctl("beat_fx_cue:0") > 0.5, f"{lab!r} {c0}->{ctl('beat_fx_cue:0')}")
    press("Mixer", r"^FX cue$")
    # CDJ-3000X: hot cue pressed during a loop stores a hot loop; USB STOP ejects the paused deck
    mount("separate", player="lic-cdj3000x")
    aid = deck(0)["asset_id"]
    inv("transport", {"deck": 0, "command": {"action": "play", "quantize": False}}); time.sleep(0.6)
    inv("transport", {"deck": 0, "command": {"action": "loop_set", "start": 96000, "end": 144000}}); time.sleep(0.6)
    lab = press("Deck 1", r"^Set hot cue A$"); time.sleep(1.0)
    hc = [c for c in inv("track_detail", {"id": aid})["cues"] if c.get("hotcue_slot") == 0]
    ok("CDJ-3000X hot loop stored", hc and abs((hc[0].get("loop_end_frame") or 0) - 144000) < 2, f"{lab!r} {[(c['frame'], c.get('loop_end_frame')) for c in hc]}")
    for c in hc: inv("delete_cue", {"cue_id": c["id"]})
    inv("transport", {"deck": 0, "command": {"action": "loop_exit"}}); inv("panic_stop"); time.sleep(1.0)
    lab = press("Deck 1", r"^USB 1 stop"); time.sleep(1.0)
    ok("CDJ-3000X USB STOP ejects", not deck(0)["has_track"], f"{lab!r} has_track {deck(0)['has_track']}")
    # ADR-066: PRIME GO+ per-channel Wash Out, XONE:96 booth MID, DJM-900NXS2 master balance
    mount("lic-primegoplus")
    lab = press("Controller", r"^Channel 1 sweep FX B \(wash out\)$"); time.sleep(0.5)
    ok("PRIME GO+ channel 1 Wash Out (per channel)", ctl("color_fx_ch:0") == 6 and ctl("color_fx_ch:1") != 6, f"{lab!r} ch1 {ctl('color_fx_ch:0')} ch2 {ctl('color_fx_ch:1')}")
    mount("separate", mixer="lic-xone96")
    b0 = ctl("booth_eq_mid:0"); lab = act("Mixer", "slider", r"^Booth MID$", None, "key", "ArrowUp", 8); time.sleep(0.5)
    ok("XONE:96 booth MID", abs(ctl("booth_eq_mid:0") - b0) > 0.1, f"{lab!r} {b0}->{ctl('booth_eq_mid:0')}")
    mount("separate", mixer="lic-djm900nxs2")
    lab = act("Mixer", "slider", r"^Master balance$", None, "key", "ArrowRight", 8); time.sleep(0.5)
    ok("DJM-900NXS2 master balance", ctl("master_balance:0") > 0.05, f"{lab!r} {ctl('master_balance:0')}")
    act("Mixer", "slider", r"^Master balance$", None, "key", "Home", 1)
    inv("set_control", {"id": "master_balance", "target": 0, "value": 0})
    errs = js("return (window.__errs||[]).slice(0,5);")
    ok("no JS errors", not errs, "; ".join(errs)[:300])
finally:
    try: inv("panic_stop"); load_decks()
    except Exception: pass
    req("DELETE", S)
    json.dump(res, open(OUT_NEW, "w"), indent=1)
    print(sum(1 for r in res if r[1]), "/", len(res))
