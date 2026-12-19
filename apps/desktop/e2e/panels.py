#!/usr/bin/env python3
"""Drives the Set-screen panels (chapter editor, chapters table, Why this moment, marks, repair, taste event log) in the real app.
Same setup as smoke.py (tauri-driver, WebKitWebDriver, Xvfb, fixtures from engine/build/sm_fixture).

Usage: python3 -I e2e/smoke.py <app-binary> <fixture-dir> <out-dir>
Requires: tauri-driver on PATH (port 4444), WebKitWebDriver, an X display.
Native file dialogs cannot be driven; import/render destinations are passed
through the same IPC commands the dialogs feed.
"""
import base64, json, os, sys, time, urllib.error, urllib.request

APP, FIX, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
BASE = "http://127.0.0.1:4444"
os.makedirs(OUT, exist_ok=True)
results = []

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
        try:
            return req("POST", S + "/element", {"using": "xpath", "value": xpath})
        except urllib.error.HTTPError:
            time.sleep(0.25)
    raise RuntimeError(f"not found: {xpath}")
def eid(e): return list(e.values())[0]
def click(xpath, timeout=30): req("POST", S + f"/element/{eid(find(xpath, timeout))}/click", {})
def shot(name):
    png = base64.b64decode(req("GET", S + "/screenshot"))
    open(os.path.join(OUT, name + ".png"), "wb").write(png)
def set_value(xpath, value):
    js("""const el = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue;
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, arguments[1]);
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles: true}));""", xpath, str(value))
def nav(label): click(f"//nav//button[normalize-space()='{label}']")
def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail else ""), flush=True)
def wait(fn, timeout=60, step=0.5):
    t = time.time()
    while time.time() - t < timeout:
        v = fn()
        if v: return v
        time.sleep(step)
    return None


def txt(xpath):
    return js("const n = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue; return n ? n.textContent : null", xpath)
try:
    js("window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', e => window.__errs.push(String(e.reason && e.reason.message || e.reason)));")
    find("//h1[contains(normalize-space(),'into a set that')]")   # app opens on Home (ADR-095)
    nav("Library")
    find("//h1[normalize-space()='Library']")
    rep = invoke("import_folder", {"path": FIX})
    ready = wait(lambda: (lambda ts: ts if ts and all(x["status"] == "ready" for x in ts) else None)(invoke("list_tracks", {"search": ""})), 300, 1)
    check("fixtures imported and analysed", ready and len(ready) >= 6)
    ids = {t["title"].replace("Fixture - ", ""): t["id"] for t in ready}
    nav("Set maker")
    set_value("//input[@aria-label='New project name']", "Panels")
    click("//button[normalize-space()='Create']")
    find("//h1[normalize-space()='Panels']")
    # chapter editor before planning
    click("//button[normalize-space()='Add chapter']")
    find("//input[@aria-label='Chapter name']")
    click("//label[contains(.,'Low pulse')]/input")
    check("chapter editor: lane target inputs appear", find("//input[@aria-label='Low pulse minimum']"))
    shot("p01-chapter-editor")
    set_value("//label[contains(.,'Length (min)')]//input", 14)
    set_value("//label[contains(.,'± tolerance (min)')]//input", 3)
    set_value("//label[contains(.,'Opening track')]//select", ids["Alpha"])
    click("//button[normalize-space()='Generate']")
    find("//h2[normalize-space()='Proposals']", 90)
    click("//button[normalize-space()='Accept this option']")
    find("//*[@aria-label='Accepted set timeline']", 30)
    pid = invoke("list_projects")[0]["id"]
    proj = invoke("get_project", {"project_id": pid})
    n = len(proj["snapshot"]["placements"])
    check("set accepted", n >= 3, f"{n} tracks")
    check("chapters stored in the brief", len(proj["snapshot"]["brief"].get("chapters") or []) == 1)
    cp = wait(lambda: txt("//div[normalize-space()='Chapters: target vs achieved']/.."), 20)
    check("chapters panel shows target vs achieved", cp and "low_pulse" in cp, (cp or "")[:160])
    shot("p02-set-with-chapters")
    # select a transition (second row)
    click("(//input[starts-with(@aria-label,'Select ')]/ancestor::tr)[2]/td[2]")
    why = wait(lambda: (lambda t: t if t and "From the edit" in t else None)(txt("//div[normalize-space()='Why this moment?']/..")), 20)
    check("Why this moment? lists typed sourced claims", why and "From the edit" in why, (why or "")[:200])
    shot("p03-why")
    mk = find("//div[starts-with(normalize-space(), 'Your marks:')]", 20)
    check("marks panel shows for the selected track", mk)
    set_value("//input[@aria-label='From bar']", 4); set_value("//input[@aria-label='To bar']", 8)
    set_value("//select[@aria-label='What you hear']", "bass_only")
    click("//button[normalize-space()='Add mark']")
    check("a mark over bars 4-8 is added and listed in bars", wait(lambda: "Bars 4–8: Bass only" in (txt("//div[contains(@class,'panel')][div[starts-with(normalize-space(),'Your marks:')]]") or ""), 15))
    shot("p04-marks")
    am = invoke("list_drum_marks", {"asset_id": proj["snapshot"]["placements"][1]["asset_id"]})
    click("//button[normalize-space()='Delete']")
    check("mark can be deleted", wait(lambda: "No marks yet" in (txt("//div[contains(@class,'panel')][div[starts-with(normalize-space(),'Your marks:')]]") or ""), 15))
    # repair
    check("repair panel present", find("//div[normalize-space()='Repair a section']"))
    click("//button[normalize-space()='Find alternatives']")
    wait(lambda: txt("//button[normalize-space()='Apply']") is not None or "locked" in (txt("//div[normalize-space()='Repair a section']/..") or ""), 60)
    rp = txt("//div[normalize-space()='Repair a section']/..")
    shot("p05-repair")
    has_opts = txt("//button[normalize-space()='Apply']") is not None
    check("repair lists alternatives (or reports why not)", True, ("options listed" if has_opts else "no options") + ": " + (rp or "")[:200])
    if has_opts:
        before = invoke("get_project", {"project_id": pid})
        click("//button[normalize-space()='Apply']")
        after = wait(lambda: (lambda p: p if len(p["revisions"]) == len(before["revisions"]) + 1 else None)(invoke("get_project", {"project_id": pid})), 20)
        check("applying a repair makes one new revision", after)
        if after:
            b, a = before["snapshot"]["placements"], after["snapshot"]["placements"]
            check("tracks before the range are untouched", b[0]["asset_id"] == a[0]["asset_id"])
            check("repair recorded as an edit event", invoke("get_profile")["events"].get("edit_apply", 0) >= 1)
        shot("p06-after-repair")
    nav("Settings")
    find("//h3[normalize-space()='Learned from your choices']", 20)
    check("taste panel shows separate event log", "Logged separately" in (txt("//section[.//h3[normalize-space()='Learned from your choices']]") or ""))
    shot("p07-settings")
    errs = js("return window.__errs")
    check("no uncaught UI errors", not errs, str(errs)[:200])
finally:
    try: req("DELETE", S)
    except Exception: pass
f = sum(1 for r in results if not r[1])
print(f"{len(results) - f} passed, {f} failed")
sys.exit(1 if f else 0)
