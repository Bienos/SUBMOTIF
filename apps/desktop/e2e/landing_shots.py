#!/usr/bin/env python3
"""Captures the four product screenshots used on the landing page (site/assets/screens) from the real app.

Usage: python3 -I e2e/landing_shots.py <app-binary> <fixture-dir> <out-dir>
Same requirements as e2e/smoke.py (tauri-driver on :4444, WebKitWebDriver, an X display) and the same
generated fixture tracks (`Fixture - Alpha` ... see VALIDATION/RESULTS/landing_page.md). Nothing here is staged:
each image is a plain window screenshot taken after transient notices have expired.
"""
import base64, json, os, sys, time, urllib.error, urllib.request

APP, FIX, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
BASE = "http://127.0.0.1:4444"
os.makedirs(OUT, exist_ok=True)

def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=180) as f:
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
def eid(e): return list(e.values())[0]
def click(xpath, timeout=30): req("POST", S + f"/element/{eid(find(xpath, timeout))}/click", {})
def set_value(xpath, value):
    js("""const el = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue;
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, arguments[1]);
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles: true}));""", xpath, str(value))
def nav(label): click(f"//nav//button[normalize-space()='{label}']")
def wait(fn, timeout=60, step=0.5):
    t = time.time()
    while time.time() - t < timeout:
        v = fn()
        if v: return v
        time.sleep(step)
    return None
def shot(name):
    # let transient notices expire so the capture shows the screen, not a toast
    wait(lambda: js("return document.querySelectorAll('.notice').length === 0"), 20, 0.5)
    time.sleep(0.4)
    open(os.path.join(OUT, name + ".png"), "wb").write(base64.b64decode(req("GET", S + "/screenshot")))
    print("captured", name, flush=True)

try:
    find("//h1[normalize-space()='Library']")
    invoke("import_folder", {"path": FIX})
    tracks = wait(lambda: (lambda ts: ts if ts and all(x["status"] == "ready" for x in ts) else None)(invoke("list_tracks", {"search": ""})), 300, 1)
    ids = {t["title"]: t["id"] for t in tracks}
    find("//td[normalize-space()='Alpha']")

    click("//td[normalize-space()='Alpha']")
    find("//div[contains(@class,'inspector-title') and normalize-space()='Alpha']")
    time.sleep(1.0)
    shot("library")

    nav("Transition lab")
    find(f"//label[contains(.,'Incoming')]//select/option[@value='{ids['Beta']}']")
    set_value("//label[contains(.,'Outgoing')]//select", ids["Alpha"])
    set_value("//label[contains(.,'Incoming')]//select", ids["Beta"])
    click("//button[normalize-space()='Propose']")
    find("//table//td[normalize-space()='Bass exchange']", 60)
    click("(//table[contains(@class,'data')]//td[normalize-space()='Bass exchange'])[1]")
    find("//button[normalize-space()='▶ Play from lead-in']", 120)
    shot("transition-lab")

    nav("Set")
    set_value("//input[@aria-label='New project name']", "Warm-up set")
    click("//button[normalize-space()='Create']")
    find("//h1[normalize-space()='Warm-up set']")
    set_value("//label[contains(.,'Length (min)')]//input", 10)
    set_value("//label[contains(.,'± tolerance (min)')]//input", 2)
    find(f"//label[contains(.,'Opening track')]//select/option[@value='{ids['Alpha']}']")
    set_value("//label[contains(.,'Opening track')]//select", ids["Alpha"])
    click("//button[normalize-space()='Generate']")
    find("//h2[normalize-space()='Proposals']", 60)
    click("//button[normalize-space()='Accept this option']")
    find("//*[@aria-label='Accepted set timeline']", 30)
    find("//figure//*[name()='svg' and contains(@aria-label,'Set development')]", 30)
    time.sleep(1.0)
    shot("set")

    for deck, title in ((1, "Gamma"), (2, "Beta")):
        nav("Library")
        click(f"//td[normalize-space()='{title}']")
        click(f"//button[@aria-label='Load deck {deck}']")
    nav("Booth")
    find("//section[@aria-label='Deck 2']//*[contains(., 'Beta')]", 30)
    click("//section[@aria-label='Deck 1']//button[@aria-label='Play']")
    time.sleep(4)
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    time.sleep(0.5)
    shot("booth")
finally:
    try: req("DELETE", S)
    except Exception: pass
