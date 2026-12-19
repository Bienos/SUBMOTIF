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
    find("//h1[contains(normalize-space(),'into a set that')]")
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
    invoke("transport", {"deck": 0, "command": {"action": "play", "quantize": False}})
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
    # playlist → shopping list (pasted list; works offline)
    click("//button[@role='tab' and starts-with(normalize-space(),'Paste a list')]")
    js("""const t = document.querySelector("textarea[aria-label='Track list']"); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, arguments[0]); t.dispatchEvent(new Event('input', {bubbles: true}));""".replace("arguments[0]", json.dumps("SUBMOTIF Starter - Night Bus\nSUBMOTIF Starter - Night Bus (Dub Mix)\nBicep - Glue")))
    click("//button[normalize-space()='Check my library']")
    find("//div[contains(@class,'shopping')]", 30)
    rep = invoke("playlist_report", {"id": invoke("playlists")[0]["id"]})
    check("pasted playlist becomes a shopping list (have / other version / to get)", [l["status"] for l in rep["lines"]] == ["have", "other_version", "missing"],
          "; ".join(f"{l['entry']['title']}: {l['status']}" for l in rep["lines"]))
    shot("g08-shopping")
    click("//button[@role='tab' and normalize-space()='Spotify']")
    find("//input[@aria-label='Spotify client id'] | //button[normalize-space()='Turn on online services']", 10)
    try:
        invoke("spotify_begin"); sp = False
    except RuntimeError as e:
        sp = "online services are off" in str(e) or "client id" in str(e)
    check("Spotify sign-in refuses without online services and a client id", sp)
    # track designer: compose, preview the drop, keep
    nav("Track designer")
    find("//h1[normalize-space()='Track designer']")
    click("//button[@role='radio' and .//b[normalize-space()='Techno']]")
    click("//button[contains(normalize-space(),'Hear the drop')]")
    find("//div[@aria-label='Arrangement']//em[normalize-space()='drop']", 60)
    playing = wait(lambda: invoke("telemetry").get("preview_playing"), 10)
    check("designer composes and previews from the drop", playing)
    shot("g10-designer")
    n0 = len(invoke("list_tracks", {"search": ""}))
    click("//button[starts-with(normalize-space(),'Keep it')]")
    ok = wait(lambda: any(c["name"] == "My tracks" for c in invoke("list_crates")) and len(invoke("list_tracks", {"search": ""})) == n0 + 1, 60)
    t_new = wait(lambda: (lambda ts: ts if ts and ts[0]["status"] == "ready" else None)([t for t in invoke("list_tracks", {"search": ""}) if t["artist"] == "My Studio"]), 120, 1)
    check("kept design is imported, analysed and in “My tracks”", ok and t_new, t_new and f"{t_new[0]['title']} {t_new[0]['bpm']:.1f} BPM")
    invoke("audition_stop")
    if ONLINE:
        nav("Get music")
        click("//button[normalize-space()='Turn on online services']")
        find("//div[contains(@class,'track-grid')]//article", 60)
        shot("g11-ccmixter")
        n_cc = js("return document.querySelectorAll('.track-grid article').length")
        bpms = js("return [...document.querySelectorAll('.track-grid article .release-art b')].map(b => +b.textContent)")
        check("ccMixter: browse free CC tracks by genre and tempo (download happens on ccMixter's site)", n_cc > 0 and all(115 <= b <= 130 for b in bpms) and
              js("return [...document.querySelectorAll('.track-grid button')].some(b => b.textContent.includes('Download on ccMixter'))"), f"{n_cc} tracks, tempos {sorted(set(bpms))}")
        try:
            invoke("free_download", {"source": "ccmixter", "id": "14582"}); refused = False
        except RuntimeError as e:
            refused = "website" in str(e) or "online services" in str(e) or "not permitted" in str(e).lower() or "off" in str(e)
        check("in-app ccMixter download is refused (site does not allow app downloads)", refused)
        click("//button[@role='tab' and normalize-space()='Internet Archive']")
        click("//div[@aria-label='Genre']//button[normalize-space()='techno']")
        find("//div[contains(@class,'release-grid')]//article", 60)
        click("(//div[contains(@class,'release-grid')]//article//button)[1]")
        find("//div[contains(@class,'release-detail')]//button[normalize-space()='Download']", 60)
        title = js("return document.querySelector('.release-detail td').textContent")
        click("(//div[contains(@class,'release-detail')]//button[normalize-space()='Download'])[1]")
        done = find("//div[contains(@class,'release-detail')]//span[contains(., 'in library')]", 240)
        note = [f for f in os.listdir(os.path.join(invoke("app_info")["data_dir"], "free-music")) if f.endswith(".licence.json")]
        check("Internet Archive: open a release, download a CC track with its licence note", done and len(note) >= 1, f"{title}; {len(note)} licence note(s)")
        shot("g12-archive")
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
