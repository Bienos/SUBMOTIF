#!/usr/bin/env python3
"""End-to-end check of the first-run flow (ADR-068) in the real app via tauri-driver:
Home → starter pack → Quick set → accept → Play in Booth (set browser, "mixes next", load) → free catalogue.

Usage: python3 -I e2e/getmusic.py <app-binary> <out-dir> [--online]
Run on an empty app data directory. --online also searches and downloads one Creative Commons track
from the Internet Archive (needs network)."""
import base64, json, os, sys, time, urllib.error, urllib.request

APP, OUT = sys.argv[1], sys.argv[2]
ONLINE = "--online" in sys.argv
BASE = "http://127.0.0.1:4444"
os.makedirs(OUT, exist_ok=True)
results = []

def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=300) as f:
        return json.loads(f.read() or b"{}").get("value")

sid = req("POST", "/session", {"capabilities": {"alwaysMatch": {"tauri:options": {"application": APP}}}})["sessionId"]
S = f"/session/{sid}"
def js(script, *args): return req("POST", S + "/execute/sync", {"script": script, "args": list(args)})
def ajs(script, *args): return req("POST", S + "/execute/async", {"script": script, "args": list(args)})
def invoke(cmd, args=None):
    v = ajs("const cb = arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1]).then(r => cb({ok: r}), e => cb({err: e}));", cmd, args or {})
    if "err" in v: raise RuntimeError(f"{cmd}: {v['err']}")
    return v["ok"]
def find(xpath, timeout=30):
    t = time.time()
    while time.time() - t < timeout:
        try: return req("POST", S + "/element", {"using": "xpath", "value": xpath})
        except urllib.error.HTTPError: time.sleep(0.25)
    raise RuntimeError(f"not found: {xpath}")
def exists(xpath): return js("return !!document.evaluate(arguments[0], document, null, 9, null).singleNodeValue", xpath)
def click(xpath, timeout=30): req("POST", S + f"/element/{list(find(xpath, timeout).values())[0]}/click", {})
def shot(name): open(os.path.join(OUT, name + ".png"), "wb").write(base64.b64decode(req("GET", S + "/screenshot")))
def nav(label): click(f"//nav//button[normalize-space()='{label}']")
def check(name, cond, detail=""):
    results.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail else ""), flush=True)
def wait(fn, timeout=60, step=0.5):
    t = time.time()
    while time.time() - t < timeout:
        v = fn()
        if v: return v
        time.sleep(step)
    return None

try:
    js("window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', e => window.__errs.push(String(e.reason && e.reason.message || e.reason)));")
    find("//h1[normalize-space()='Plan it, hear it, play it.']")
    shot("g01-home-empty")
    click("//button[contains(., 'free starter pack')]")
    find("//section[@aria-label='Quick set']", 120)
    tracks = invoke("list_tracks", {"search": ""})
    check("starter pack installs 8 tracks into its crate", len(tracks) == 8 and any(c["name"] == "Starter pack" and len(c["members"]) == 8 for c in invoke("list_crates")), f"{len(tracks)} tracks")
    t0 = time.time()
    ready = wait(lambda: (lambda ts: ts if all(x["status"] == "ready" for x in ts) else None)(invoke("list_tracks", {"search": ""})), 300, 1)
    check("starter pack analyses", ready is not None, f"{time.time() - t0:.0f} s; " + ", ".join(f"{x['title']} {x['bpm']:.1f}" for x in (ready or [])))
    click("//button[@role='radio' and .//b[normalize-space()='Peak time']]")
    find("//button[normalize-space()='Make my set' and not(@disabled)]", 30)
    shot("g02-quickset")
    click("//button[normalize-space()='Make my set']")
    find("//h2[normalize-space()='Proposals']", 120)
    check("one click creates a project and proposes sets", exists("//button[starts-with(normalize-space(),'Option 1')]"))
    shot("g03-proposals")
    click("//button[normalize-space()='Accept this option']")
    find("//button[contains(normalize-space(),'Play in Booth') and not(@disabled)]", 30)
    shot("g04-accepted")
    click("//button[contains(normalize-space(),'Play in Booth')]")
    find("//section[@aria-label='Track browser']", 30)
    tel = wait(lambda: (lambda t: t if t["decks"][0]["has_track"] and t["decks"][1]["has_track"] else None)(invoke("telemetry")), 20)
    check("Play in Booth loads the first two tracks of the set", tel is not None, tel and f"{tel['decks'][0]['title']} / {tel['decks'][1]['title']}")
    check("Booth browser lists the set in order", exists("//section[@aria-label='Track browser']//button[@aria-pressed='true' and normalize-space()='Your set']") and exists("//section[@aria-label='Track browser']//td[normalize-space()='1']"))
    click("//section[@aria-label='Deck 1']//button[@aria-label='Play']")
    find("//aside[@aria-label='Mixes next']//li", 20)
    n_next = js("return document.querySelectorAll(\"aside[aria-label='Mixes next'] li\").length")
    check("'Mixes next' suggests tracks for the playing deck", n_next > 0, f"{n_next} suggestions")
    shot("g05-booth")
    invoke("transport", {"deck": 1, "command": {"action": "pause"}})
    first = js("return document.querySelector(\"aside[aria-label='Mixes next'] li b\").textContent")
    click("(//aside[@aria-label='Mixes next']//li//button)[1]")
    ok = wait(lambda: any(d["title"] == first for d in invoke("telemetry")["decks"][:2]), 15)
    check("one click loads a suggestion onto the free deck", ok, first)
    invoke("panic_stop")
    nav("Home")
    find("//section[@aria-label='Your library at a glance']", 20)
    shot("g06-home-library")
    nav("Get music")
    find("//h1[normalize-space()='Get music to mix']")
    shot("g07-getmusic")
    if ONLINE:
        click("//button[normalize-space()='Turn on online services']")
        click("//div[@aria-label='Genre']//button[normalize-space()='techno']")
        find("//div[contains(@class,'release-grid')]//article", 60)
        shot("g08-catalogue")
        click("(//div[contains(@class,'release-grid')]//article//button)[1]")
        find("//div[contains(@class,'release-detail')]//button[normalize-space()='Download']", 60)
        title = js("return document.querySelector('.release-detail td').textContent")
        click("(//div[contains(@class,'release-detail')]//button[normalize-space()='Download'])[1]")
        done = find("//div[contains(@class,'release-detail')]//span[contains(., 'in library')]", 240)
        crate = [c for c in invoke("list_crates") if c["name"] == "Free music (Internet Archive)"]
        note = [f for f in os.listdir(os.path.join(invoke("app_info")["data_dir"], "free-music")) if f.endswith(".licence.json")]
        check("free catalogue: search, open a release, download a CC track into the library with its licence", done and crate and note, f"{title}; {note[:1]}")
        shot("g09-downloaded")
    errs = js("return window.__errs")
    check("no uncaught UI errors", not errs, "; ".join(errs or []))
except Exception as e:
    check("scenario completed", False, repr(e))
    try:
        shot("g-fail"); print(js("return document.querySelector('main').innerText.slice(0, 1500)")); print("errors:", js("return window.__errs"))
    except Exception: pass
finally:
    try: req("DELETE", S)
    except Exception: pass
passed = sum(1 for r in results if r[1])
print(f"\n{passed}/{len(results)} passed")
with open(os.path.join(OUT, "getmusic_e2e.txt"), "w") as f:
    for n, ok, d in results: f.write(("PASS " if ok else "FAIL ") + n + (f"  [{d}]" if d else "") + "\n")
    f.write(f"{passed}/{len(results)} passed\n")
sys.exit(0 if passed == len(results) else 1)
