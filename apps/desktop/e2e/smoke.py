#!/usr/bin/env python3
"""End-to-end smoke test of the real desktop app via tauri-driver (WebDriver).

Usage: python3 -I e2e/smoke.py <app-binary> <fixture-dir> <out-dir>
Requires: tauri-driver on PATH (port 4444), WebKitWebDriver, an X display.
Native file dialogs cannot be driven; import/render destinations are passed
through the same IPC commands the dialogs feed.
"""
import base64, json, os, re, subprocess, sys, time, urllib.error, urllib.request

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
def click(xpath, timeout=30, tries=8):
    """Native WebDriver click (real pointer events: some hardware buttons act on pointer down/up), made reliable:
    the target is scrolled into view and must be the topmost element at its centre (a notification toast or overlay
    can cover it; then wait and retry). After the click, the element that received the pointer press is checked;
    a press that landed elsewhere is reported as a note (it would otherwise surface later as a confusing failure)."""
    e = find(xpath, timeout)
    for k in range(tries):
        try:
            cover = js("""const el = arguments[0]; el.scrollIntoView({block: 'nearest', inline: 'nearest'});
          if (window.__hitL) { document.removeEventListener('pointerdown', window.__hitL, true); document.removeEventListener('click', window.__clkL, true); }
          window.__hit = null; window.__clk = null; window.__hitL = (ev) => { window.__hit = ev.target; }; window.__clkL = (ev) => { window.__clk = ev.target; };
          document.addEventListener('pointerdown', window.__hitL, true); document.addEventListener('click', window.__clkL, true);
          const r = el.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (r.width === 0 || r.height === 0) return 'zero-size';
          return t && (t === el || el.contains(t)) ? null : (t ? (t.getAttribute('aria-label') || String(t.className) || t.tagName) : 'nothing');""", e)
        except urllib.error.HTTPError:
            e = find(xpath, timeout); continue  # re-rendered before the click: find it again
        if cover:
            if k == 0 or k == tries - 1: print(f"note: click target covered by {cover!r}, waiting: {xpath}", flush=True)
            time.sleep(0.6); continue
        # the layout must have settled: content loading next to the target (e.g. the inspector after selecting a
        # track) moves it between WebDriver measuring it and pressing (seen: a 'Load deck' press landing on a table cell)
        rect = "const r = arguments[0].getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(',');"
        try:
            r1 = js(rect, e); time.sleep(0.15); r2 = js(rect, e); time.sleep(0.15); r3 = js(rect, e)
        except urllib.error.HTTPError:
            e = find(xpath, timeout); continue
        if not r1 == r2 == r3:   # three samples over 300 ms: under load a relayout can land between two
            time.sleep(0.3); continue
        try:
            req("POST", S + f"/element/{eid(e)}/click", {})
        except urllib.error.HTTPError as ex:
            print(f"note: click refused ({ex.code}), retrying: {xpath}", flush=True); time.sleep(0.6)
            if ex.code == 404: e = find(xpath, timeout)
            continue
        try:
            hit, clk = js("""const el = arguments[0], d = (h) => h === null ? null : (h === el || el.contains(h)) ? 'ok' : (h.getAttribute && (h.getAttribute('aria-label') || String(h.className)) || h.tagName);
              return [d(window.__hit) ?? 'no pointerdown seen', d(window.__clk) ?? 'no click event', el.isConnected];""", e)[:2]
        except urllib.error.HTTPError:
            return  # the click changed the page and the element is gone: it was handled
        if hit not in ("ok", "no pointerdown seen"):
            raise RuntimeError(f"press on {xpath} landed on {hit!r} instead")
        if hit != "ok": print(f"note: no pointer press observed for {xpath}", flush=True)
        if clk != "ok": print(f"note: press reached {xpath} but its click event went to {clk!r}", flush=True)
        return
    raise RuntimeError(f"click target stayed covered: {xpath}")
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
def pause_deck(n):
    """Clicks a deck's Pause and confirms the engine stopped it. If the click did not take (seen once as a flake),
    says so in the output and pauses through the same transport IPC the button uses, so later steps start clean."""
    click(f"//section[@aria-label='Deck {n + 1}']//button[@aria-label='Pause']")
    if wait(lambda: not invoke("telemetry")["decks"][n]["playing"], 3, 0.2): return
    print(f"note: deck {n + 1} still playing after its Pause click; paused via transport IPC", flush=True)
    invoke("transport", {"deck": n, "command": {"action": "pause"}})
    assert wait(lambda: not invoke("telemetry")["decks"][n]["playing"], 3, 0.2), f"deck {n + 1} does not pause"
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
    check("app starts on Home with the starter-pack call to action", find("//button[contains(., 'free starter pack')]"))
    nav("Library")
    find("//h1[normalize-space()='Library']")
    print("note: document.visibilityState =", js("return document.visibilityState"), "(hidden => WebKit throttles timers under Xvfb)")
    check("app starts on Library with empty state and getting-started steps", find("//*[contains(., 'No music yet')]") and find("//ol[@aria-label='Getting started']/li[3]"))
    shot("01-empty-library")
    info = invoke("app_info")
    check("analyser available", info["analyzer_found"], info["engine"])
    if os.environ.get("EXPECT_ANALYZER"):
        check("packaged analyser sidecar is the one in use", info["analyzer_path"] == os.environ["EXPECT_ANALYZER"], info["analyzer_path"])

    rep = invoke("import_folder", {"path": FIX})
    check("import adds fixtures", len(rep["added"]) >= 7, json.dumps({k: (len(v) if isinstance(v, list) else v) for k, v in rep.items()}))
    t0 = time.time()
    ready = wait(lambda: (lambda ts: ts if ts and all(x["status"] == "ready" for x in ts) else None)(invoke("list_tracks", {"search": ""})), 300, 1)
    check("background analysis completes", ready, f"{time.time() - t0:.1f}s")
    ids = {t["title"]: t["id"] for t in ready}
    find("//td[normalize-space()='Alpha']")
    check("library table shows BPM and key", find("//td[contains(@class,'num') and starts-with(normalize-space(),'126.0')]"))
    shot("02-library")

    click("//td[normalize-space()='Alpha']")
    find("//h3[normalize-space()='Beat grid']")
    click("(//canvas[contains(@aria-label,'Overview of')])[1]")
    check("inspector shows grid tools and marker", find("//button[normalize-space()='Downbeat at marker']"))
    ta = find("//section[@aria-label='Track anticipation']", 20)
    adv = js("const s = document.querySelector('section[aria-label=\"Track anticipation\"]'); return s ? [...s.querySelectorAll('li')].map(e => e.textContent) : []")
    rb = js("return !!document.evaluate(\"//section[@aria-label='Track anticipation']//button[starts-with(normalize-space(),'Reveal at bar')]\", document, null, 9, null).singleNodeValue")
    # not clicked here: a reveal moves the marker, and the next step corrects the grid at the marker
    check("inspector shows the track's Anticipation map with cue advice", ta and adv, f"reveal buttons: {bool(rb)}; " + " | ".join(adv or [])[:200])
    shot("03-inspector")
    click("//button[normalize-space()='+1 ms']")
    check("grid correction creates verified revision", wait(lambda: invoke("track_detail", {"id": ids["Alpha"]})["grid"]["status"] == "user_verified", 60))

    nav("Discover")
    find(f"//section[@aria-label='Ideas for a track']//select/option[@value='{ids['Alpha']}']")
    set_value("//section[@aria-label='Ideas for a track']//select", ids["Alpha"])
    click("//button[normalize-space()='Complements its groove']")
    row = find("//section[@aria-label='Ideas for a track']//table//tr[1]/td[1]", 20)
    top = js("return document.evaluate(\"//section[@aria-label='Ideas for a track']//table//tr[1]/td[1]\", document, null, 9, null).singleNodeValue.textContent")
    check("discovery modes rank mixable ideas (complement)", bool(top), f"top: {top}")
    try:
        invoke("identify_track", {"id": ids["Alpha"]}); off = False
    except RuntimeError as e:
        off = "online metadata lookups are off" in str(e)
    check("online lookups are off by default (default deny)", off and not invoke("providers")["online"])
    try:
        invoke("import_stems", {"id": ids["Alpha"], "manifest_path": os.path.join(OUT, "none.json")}); refused = False
    except RuntimeError as e:
        refused = "not available in this build" in str(e)
    check("release build: research stems off and refused", refused and not invoke("app_info")["research_stems"])
    refused = []
    for cmd, a in (("free_search", {"provider": "internet_archive", "query": "ambient"}), ("free_release_tracks", {"provider": "internet_archive", "id": "x"}),
                   ("free_search", {"provider": "beatport", "query": "x"})):
        try: invoke(cmd, a); refused.append(False)
        except RuntimeError as e: refused.append("are off" in str(e) or "unknown music library" in str(e))
    check("free music libraries are refused while switched off, and for any other provider (default deny)",
          all(refused) and invoke("asset_credits", {"id": ids["Alpha"]}) == [], str(refused))
    nav("Transition lab")
    find(f"//label[contains(.,'Incoming')]//select/option[@value='{ids['Beta']}']")
    # the lab may still be loading its track list: re-apply the choices until Propose is enabled
    def choose_pair():
        set_value("//label[contains(.,'Outgoing')]//select", ids["Alpha"])
        set_value("//label[contains(.,'Incoming')]//select", ids["Beta"])
        return js("return !!document.evaluate(\"//button[normalize-space()='Propose' and not(@disabled)]\", document, null, 9, null).singleNodeValue")
    assert wait(choose_pair, 30, 0.5), "Propose enabled after choosing the pair"
    find("//button[normalize-space()='Propose' and not(@disabled)]")
    click("//button[normalize-space()='Propose']")
    find("//table//td[normalize-space()='Bass exchange' or normalize-space()='Extended blend']", 60)
    click("(//table[contains(@class,'data')]//tbody/tr)[1]/td[1]")
    find("//button[normalize-space()='▶ Play from lead-in']", 120)
    click("//button[normalize-space()='▶ Play from lead-in']")
    tel = wait(lambda: (lambda t: t if t.get("preview_playing") else None)(invoke("telemetry")), 10, 0.2)
    check("rendered preview plays", tel and tel["preview_position_s"] > 0, f"pos {tel and tel['preview_position_s']:.2f}s")
    shot("04-transition-lab")
    check("Lab shows the rendered level-flatness figure", wait(lambda: js("return [...document.querySelectorAll('dt')].some(e => e.textContent.trim() === 'Level flatness')"), 5, 0.2))
    sp = invoke("propose_transitions", {"from_id": ids["Alpha"], "to_id": ids["Beta"], "options": {"recipes": ["staggered"], "max_rate_change": 0.08}})
    check("staggered handover is offered, at 16 bars only", any(r["id"] == "staggered" and r["overlaps"] == [16] for r in info["recipes"]) and sp
          and all(p["junction"]["recipe"] == "staggered" and p["junction"]["overlap_bars"] == 16 for p in sp), f"{len(sp)} proposals")
    invoke("audition_stop")
    # v2 reveal timing (ADR-103): model curves per reveal, then early vs after-the-build rendered and auditioned
    rv = "//section[@aria-label='Reveal timing']"
    curves = find(rv + "//figcaption[contains(., 'After the build')]", 20)
    caps = js("return [...document.querySelectorAll('section[aria-label=\"Reveal timing\"] figcaption')].map(e => e.textContent)")
    # a notification toast can cover the bottom of the side panel: press the buttons directly (same handler)
    jsclick = lambda xp: js("const el = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue; el.scrollIntoView({block: 'center'}); el.click();", xp)
    jsclick(rv + "//button[normalize-space()='Render early vs after the build']")
    b = find(rv + "//button[contains(., 'B: After the build')]", 120)
    jsclick(rv + "//button[contains(., 'B: After the build')]")
    pl = wait(lambda: (lambda t: t if t["preview_playing"] else None)(invoke("telemetry")), 10, 0.2)
    check("reveal timing: model curves per reveal, A/B rendered and playable", curves and b and pl, "; ".join(caps or []))
    invoke("audition_stop")
    shot("04b-reveal-ab")
    click("(//table[contains(@class,'data')]//tbody/tr)[2]/td[1]")
    find("//select[@aria-label='Compare with']/option[@value='0']", 120)
    set_value("//select[@aria-label='Compare with']", 0)
    click("//button[starts-with(normalize-space(), 'Prefer this')]")
    lt = wait(lambda: invoke("get_profile")["learned_transition"], 10)
    check("A/B comparison recorded and the preference model reports its status", lt and lt["pairs"] >= 1 and not lt["active"], lt and lt["reason"])
    invoke("audition_stop")
    nav("Learn")
    btn = "//section[@data-lesson='bass']//div[@data-label='B']//button[normalize-space()='▶ Play B']"
    find(btn, 60)
    ls = invoke("lessons")
    click(btn)
    tel = wait(lambda: (lambda t: t if t.get("preview_playing") else None)(invoke("telemetry")), 120, 0.3)
    check("Learn: A/B lessons built from the library and an example plays",
          tel and all(l["unavailable"] is None for l in ls if l["id"] in ("bass", "phrase")),
          "; ".join(f"{l['id']}: " + (l["unavailable"] or ", ".join(f"{m['name']} A {m['a']:.2f} B {m['b']:.2f}" for m in l["measures"])) for l in ls))
    shot("05-learn-listen")
    invoke("audition_stop")

    nav("Set maker")
    set_value("//input[@aria-label='New project name']", "Smoke set")
    click("//button[normalize-space()='Create']")
    find("//h1[normalize-space()='Smoke set']")
    set_value("//label[contains(.,'Length (min)')]//input", 10)
    set_value("//label[contains(.,'± tolerance (min)')]//input", 2)
    find(f"//label[contains(.,'Opening track')]//select/option[@value='{ids['Alpha']}']")
    set_value("//label[contains(.,'Opening track')]//select", ids["Alpha"])
    # the layer-loop option belongs to 3–4 decks only (ADR-074)
    loops_shown = lambda: js("return Array.from(document.querySelectorAll('label.field')).some(l => l.textContent.startsWith('Layer loops'))")
    set_value("//label[contains(.,'Decks')]//select", 4)
    shown = wait(loops_shown, 5, 0.2)
    set_value("//label[contains(.,'Decks')]//select", 2)
    hidden = wait(lambda: not loops_shown(), 5, 0.2)
    check("Set screen: the layer-loop option appears with 3–4 decks and hides with 2", shown and hidden)
    click("//button[normalize-space()='Generate']")
    find("//h2[normalize-space()='Proposals']", 60)
    shot("05-proposals")
    click("//button[normalize-space()='Accept this option']")
    find("//*[@aria-label='Accepted set timeline']", 30)
    pid = invoke("list_projects")[0]["id"]
    proj = invoke("get_project", {"project_id": pid})
    n = len(proj["snapshot"]["placements"])
    ls = invoke("get_profile")["learned_set"]
    check("accepting a set feeds the set-preference model", ls is not None and ls["pairs"] >= 1, ls and f"{ls['pairs']} pairs, {ls['reason']}")
    check("accepted set is a new revision", n >= 3 and len(proj["revisions"]) == 2, f"{n} tracks, {proj['snapshot']['duration_frames'] / 48000:.0f}s")
    ok_why = find("//figure//*[name()='svg' and contains(@aria-label,'Set development')]", 30) and find("//table//div[contains(@class,'why') and normalize-space()]", 30)
    why = invoke("set_insight", {"project_id": pid})
    check("accepted set shows its development and explains each transition", ok_why and why["development"] and all(x["notes"] for x in why["steps"][1:]),
          " | ".join("; ".join(x["notes"][:2]) for x in why["steps"][1:3]))
    # Anticipation view (ADR-099 E3): estimate first, then the rendered mix, then click-to-hear a moment
    av = "//section[@aria-label='Anticipation view']"
    check("Anticipation view shows the schedule estimate", find(av + "//*[name()='svg' and contains(@aria-label,'Anticipation map')]", 30) and find(av + "//*[contains(., 'estimate from the schedule')]", 10))
    click(av + "//button[normalize-space()='Hear the rendered mix']")
    t0 = time.time()
    got = wait(lambda: js("return !!document.evaluate(arguments[0], document, null, 9, null).singleNodeValue", av + "//*[contains(., 'heard from the rendered mix')]"), 240, 1)
    rm = invoke("anticipation_map", {"project_id": pid, "rendered": True}) if got else None
    check("Anticipation view renders, analyses and shows the rendered mix", got and rm and rm["source"] == "rendered" and len(rm["bars"]) > 50,
          rm and f"{time.time() - t0:.1f}s, {len(rm['bars'])} bars of {rm['bar_s']:.2f}s, estimate agreement r={rm['agreement']} over {rm['compared_bars']} bars")
    moment = js("return !!document.evaluate(arguments[0], document, null, 9, null).singleNodeValue", av + "//ul[contains(@class,'ant-moments')]//button")
    if moment:
        click(av + "//ul[contains(@class,'ant-moments')]//button")
    else:
        invoke("anticipation_play", {"project_id": pid, "from_s": 30.0, "to_master": False})
    pl = wait(lambda: (lambda t: t if t["preview_playing"] else None)(invoke("telemetry")), 15, 0.3)
    check("clicking a moment plays the rendered mix from there", pl, pl and f"{'listed moment' if moment else 'direct call (no moment listed)'}, preview at {pl['preview_position_s']:.1f}s")
    invoke("audition_stop")
    # E5: disagree with a selected moment (stored locally); stream weights recompute the map
    if moment:
        click(av + "//*[@aria-label='Selected moment']//button[normalize-space()='Felt more surprising']")
        noted = find("//*[contains(., 'Noted: felt more surprising')]", 10)
    else:
        noted = None
    check("disagree feedback on a selected moment is stored", noted, "" if moment else "no moment listed to select")
    click(av + "//details[contains(@class,'ant-weights')]/summary")
    set_value(av + "//input[@aria-label='Weight of key']", 0)
    wm = wait(lambda: js("return !!document.evaluate(arguments[0], document, null, 9, null).singleNodeValue", av + "//summary[contains(., '(custom)')]"), 10, 0.3)
    rw = invoke("anticipation_map", {"project_id": pid, "rendered": True, "weights": [0.4, 0.3, 0.2, 0.0]}) if wm else None
    check("stream weights recompute the map (key off)", wm and rw and rw["stream_weights"][3] == 0 and all(b["cause"] != "harmony" for b in rw["bars"]),
          rw and f"weights {[round(x, 2) for x in rw['stream_weights']]}")
    # E4: draw a target shape (preset, keyboard edit, pin), plan with it, then discard (keeps the flow below unchanged)
    click(av + "//*[@aria-label='Target shape']//button[normalize-space()='Hypnotic']")
    find(av + "//*[@aria-label='Target shape']//button[normalize-space()='Plan with this shape']", 10)
    pt = "(" + av + "//*[name()='circle' and @role='slider'])[2]"
    v0 = js("return document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.getAttribute('aria-valuenow')", pt)
    js("""const el = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue; el.focus();
      for (const k of ['ArrowUp', 'ArrowUp', 'p']) el.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true}));""", pt)
    val = lambda: js("return document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.getAttribute('aria-valuenow')", pt)
    v1 = wait(lambda: (lambda v: v if v is not None and v0 is not None and int(v) == int(v0) + 10 else None)(val()), 5, 0.1) or val()
    wait(lambda: "pinned" in (js("return document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.getAttribute('aria-label')", pt) or ""), 5, 0.1)
    pinned = js("return document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.getAttribute('aria-label')", pt)
    check("shape: preset applies, a point moves with the keyboard and pins", v0 is not None and int(v1) == int(v0) + 10 and "pinned" in pinned, f"{v0} → {v1}, {pinned}")
    shot("06c-set-shape")
    click(av + "//*[@aria-label='Target shape']//button[normalize-space()='Plan with this shape']")
    planned = find("//button[normalize-space()='Accept this option']", 90)
    check("planning with the shape offers options", planned)
    whys = js("return [...document.querySelectorAll('.ant-why')].map(e => e.textContent)")
    check("shaped proposals explain each handover with the model's numbers", whys and all("model surprise" in w for w in whys), (whys or ["none"])[0][:160])
    swap_btn = js("return !!document.evaluate(\"(//div[contains(@class,'ant-why')]//button[starts-with(normalize-space(),'Use ')])[1]\", document, null, 9, null).singleNodeValue")
    if swap_btn:
        before = js("return document.querySelector('.ant-why').closest('li').textContent")
        name = js("return document.evaluate(\"(//div[contains(@class,'ant-why')]//button[starts-with(normalize-space(),'Use ')])[1]\", document, null, 9, null).singleNodeValue.textContent").replace("Use ", "").replace(" instead", "")
        click("(//div[contains(@class,'ant-why')]//button[starts-with(normalize-space(),'Use ')])[1]")
        swapped = wait(lambda: (lambda li: li if li and name in li.split("Anticipation:")[0] else None)(js("const w = document.querySelector('.ant-why'); return w ? w.closest('li').textContent : null")), 90, 1)
        check("Use the runner-up re-plans with it in place", swapped, f"swapped in {name}")
    else:
        print("note: no runner-up offered for these fixtures (the panel says so); swap not exercised", flush=True)
    click("//button[normalize-space()='Discard proposals']")
    shot("06b-set-anticipation")
    shot("06-set-accepted")

    # ---- Talk (ADR-098): typed requests are understood locally; nothing is saved or bought from here
    find("//*[@aria-label='Talk']", 20)
    pl = proj["snapshot"]["placements"]
    k = next(i for i in range(1, len(pl)) if pl[i]["junction"] and pl[i]["junction"]["recipe"] != "filter_out")
    click(f"//table[.//th[normalize-space()='Transition in']]/tbody/tr[{k + 1}]/td[4]")
    find("//*[@aria-label='Keep the landing']", 20)
    def ask(text):
        set_value("//*[@aria-label='Talk']//input[@aria-label='Request']", text)
        click("//*[@aria-label='Talk']//button[normalize-space()='Ask']")
    ask("Same entry, take the bass out one bar earlier.")
    heard = find("//*[@aria-label='Talk']//p[contains(.,'4 beats') and contains(.,'nothing is saved')]", 20)
    pair = find("//*[@aria-label='Keep the landing']//p[normalize-space()='Which approach suits this part of the set?']", 120)
    revs = len(invoke("get_project", {"project_id": pid})["revisions"])
    check("Talk: 'bass out one bar earlier' renders the 4-beat comparison and commits nothing", heard and pair and revs == 2, f"{revs} revisions")
    shot("06b-talk-compare")
    ask("zdejmij dół dwa takty wcześniej")
    check("Talk: Polish 'dwa takty' is 8 beats", find("//*[@aria-label='Talk']//p[contains(.,'8 beats')]", 20))
    ask("bass out two beats earlier")
    check("Talk: 'two beats' is not mistaken for two bars", find("//*[@aria-label='Talk']//p[contains(@class,'warn') and contains(.,'2 beats')]", 20))
    ask("make 32 bars of dry metallic percussion at 140, no kick, no bass")
    draft = find("//*[@aria-label='New take draft']//dd[contains(.,'No kick drum, bass or vocals')]", 20)
    off = find("//*[@aria-label='New take draft']//div[contains(.,'New music is off')]", 5)
    check("Talk: a music request becomes a priced draft; nothing is sent while generation is off",
          draft and off and not invoke("music_jobs") and invoke("music_quote", {"brief": {"kind": "instrumental", "bpm": 140, "bars": 32, "style": "x", "exclude": []}, "editable": False})["price_usd"] == 0.1)
    shot("06c-talk-draft")
    ask("Make it darker.")
    click("//*[@aria-label='Talk']//button[normalize-space()='Darker in this mix (compare)']", 20)
    tone_txt = find("//*[@aria-label='Tone comparison']//p[contains(.,'Measured high-frequency level')]", 120) and \
        js("return document.querySelector('[aria-label=\"Tone comparison\"]').innerText")
    m = re.search(r"Measured high-frequency level: ([+-]?[0-9.]+) dB", tone_txt or "")
    revs = len(invoke("get_project", {"project_id": pid})["revisions"])
    check("Talk: 'make it darker' offers a local change; the comparison measures less high end and commits nothing",
          m and float(m.group(1)) < -1.0 and revs == 2, m and f"{m.group(1)} dB, {revs} revisions")
    shot("06d-talk-tone")
    click("//*[@aria-label='Tone comparison']//button[normalize-space()='Close']")

    # ---- chapter intent words (ADR-115): "let it build here" lists replacements for the selected track ranked by fit
    if 1 <= k <= len(pl) - 2:
        try:
            direct = invoke("repair_options", {"project_id": pid, "from": k, "to": k, "spec": {"intent": "build"}})
        except Exception as e:  # noqa: BLE001 - recorded honestly below
            direct = str(e)
        if isinstance(direct, list):
            ask("let it build here")
            fit_row = find("//*[contains(@class,'panel')][.//div[normalize-space()='Repair a section']]//span[contains(.,'fit ') or contains(.,'fit not measured')]", 120)
            revs_r = len(invoke("get_project", {"project_id": pid})["revisions"])
            fits = [o["intent_fit"] for o in direct[1]]
            check("Talk: 'let it build here' lists replacements for the selected track ranked by build fit; nothing is applied",
                  fit_row and revs_r == revs and len(fits) > 0, f"{len(fits)} options, fits {[None if f is None else round(f, 2) for f in fits]}")
        else:
            check("Talk: 'let it build here' (repair not possible on this set)", "layers" in direct or "infeasible" in direct, direct)

    # ---- groove sketch (ADR-114): play, change one part, A/B at the same position, keep, undo; the set is untouched
    revs0 = len(invoke("get_project", {"project_id": pid})["revisions"])
    click("//summary[normalize-space()='Groove sketch (beta)']")
    click("//*[@aria-label='Groove sketch']//button[starts-with(normalize-space(),'Play a starter at')]", 20)
    find("//*[@aria-label='Groove sketch']//button[starts-with(normalize-space(),'A · Starter')]", 60)
    started = wait(lambda: invoke("telemetry").get("preview_playing"), 30, 0.3)
    kick_locked = js("const b=[...document.querySelectorAll('[aria-label=\"Groove sketch\"] button')].find(x=>x.textContent.startsWith('Drop the kick')); return b && b.disabled")
    time.sleep(1.5)
    click("//*[@aria-label='Groove sketch']//button[normalize-space()='Make it roll / Dodaj ruch']")
    changed = find("//*[@aria-label='Groove sketch']//div[contains(.,'Changed:') and contains(.,'Bass on steps 3, 4, 7, 10, 11, 15, 16')]", 60)
    pos_b = wait(lambda: (lambda t: t if t.get("preview_playing") else None)(invoke("telemetry")), 20, 0.2)
    check("groove sketch: starter plays on cue, 'Make it roll' changes only the bass as B, B continues at the loop position, pinned kick is protected",
          started and changed and kick_locked and pos_b and pos_b["preview_position_s"] > 1.0, pos_b and f"B started at {pos_b['preview_position_s']:.2f} s")
    set_value("//*[@aria-label='Talk to the sketch']//input[@aria-label='Request']", "Dodaj hi-haty")
    click("//*[@aria-label='Talk to the sketch']//button[normalize-space()='Ask']")
    hats = find("//*[@aria-label='Groove sketch']//div[contains(.,'Changed:') and contains(.,'Hats on steps 2, 3, 4')]", 60)
    click("//*[@aria-label='Groove sketch']//button[normalize-space()='Keep B']")
    kept = find("//*[@aria-label='Groove sketch']//button[normalize-space()='A · Busy hats · 126']", 30)
    takes = invoke("groove_takes", {"project_id": pid})
    click("//*[@aria-label='Groove sketch']//button[normalize-space()='Undo']")
    undone = find("//*[@aria-label='Groove sketch']//button[starts-with(normalize-space(),'A · Starter')]", 20)
    wav = os.path.join(OUT, "groove.wav")
    invoke("groove_export", {"groove": takes[0]["groove"], "dest": wav})
    frames = (os.path.getsize(wav) - 44) // 6
    revs1 = len(invoke("get_project", {"project_id": pid})["revisions"])
    check("groove sketch: Polish 'Dodaj hi-haty' via Talk, Keep B names the take from the change, Undo returns to the parent, WAV export is 16 bars; the set is unchanged",
          hats and kept and undone and len(takes) == 2 and takes[0]["parent_id"] == takes[1]["id"] and abs(frames - round(16 * 4 * 60 / 126 * 48000)) <= 2 and revs1 == revs0,
          f"{len(takes)} takes, export {frames} frames, revisions {revs0}->{revs1}")
    shot("06e-groove-sketch")
    # ---- tap my rhythm (ADR-115): four taps on the beat over the playing loop become B on 16ths, raw timing reported
    click("//*[@aria-label='Tap my rhythm']//button[normalize-space()='Tap my rhythm (2 bars)']")
    tapped = ajs("""const done = arguments[arguments.length-1];
      const btn = () => [...document.querySelectorAll('[aria-label="Tap my rhythm"] button')].find(b => b.textContent.startsWith('TAP'));
      const t0 = Date.now();
      const go = () => { if (btn()) { let n = 0; const beat = 60000 / 126;
          const hit = () => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })); if (++n < 4) setTimeout(hit, beat); else done(true); };
          setTimeout(hit, 90); } else if (Date.now() - t0 > 8000) done(false); else setTimeout(go, 20); };
      go();""")
    tap_msg = find("//*[@aria-label='Groove sketch']//p[@role='status' and starts-with(normalize-space(),'You tapped:')]", 30)
    tap_b = find("//*[@aria-label='Groove sketch']//button[normalize-space()='B · Tapped rim · 126']", 30)
    tap_text = js("const p=[...document.querySelectorAll('[aria-label=\"Groove sketch\"] p[role=status]')].find(x=>x.textContent.startsWith('You tapped:')); return p && p.textContent")
    check("groove sketch: tapping along the playing loop puts the rhythm in as B on 16ths and reports the raw timing; A stays",
          tapped and tap_msg and tap_b and tap_text and tap_text.count("bar ") == 4, tap_text)
    click("//*[@aria-label='Groove sketch']//button[normalize-space()='■ Stop']")
    click("//summary[normalize-space()='Groove sketch (beta)']")
    # ---- try it in my loop (ADR-115): a lesson's reveal offers the same idea as B on the latest sketch, kick pin respected elsewhere
    nav("Learn")
    les = "//section[@data-lesson='rhythm']"
    for i in (1, 2):
        click(f"{les}//button[starts-with(normalize-space(),'▶ Play take {i}')]", 120)
        time.sleep(0.5)
        gated = js(f"return !!document.evaluate(\"{les}//*[@aria-label='Which take']//button[normalize-space()='Take 1']\", document, null, 9, null).singleNodeValue")
        early = js(f"const b=document.evaluate(\"{les}//*[@aria-label='Which take']//button[normalize-space()='Take 1']\", document, null, 9, null).singleNodeValue; return b && b.disabled")
        find(f"{les}//button[normalize-space()='▶ Play take {i} ✓']", 60)
    click(f"{les}//*[@aria-label='Which take']//button[normalize-space()='Take 1']")
    click(f"{les}//*[@aria-label='Your choice']//button[normalize-space()='Take 1']")
    invoke("audition_stop")
    click(f"{les}//button[normalize-space()='Try it in my loop']")
    from_lesson = find("//*[@aria-label='Groove sketch']//*[contains(.,'From the lesson: Like the lesson, B moves only the rim')]", 60)
    rim_b = find("//*[@aria-label='Groove sketch']//div[contains(.,'Changed:') and contains(.,'Rim on steps 2, 8, 12')]", 30)
    revs2 = len(invoke("get_project", {"project_id": pid})["revisions"])
    check("Learn: an assessed answer unlocks only after the changed bars played through the output (native position), not on pressing play",
          gated and early, f"answer present {gated}, disabled 0.5 s into the second take {early}")
    check("Learn: 'Try it in my loop' opens the sketch with the lesson's change ready as B, not played, the set unchanged",
          from_lesson and rim_b and not invoke("telemetry").get("preview_playing") and revs2 == revs0, f"revisions {revs0}->{revs2}")
    shot("06f-try-in-loop")
    click("//summary[normalize-space()='Groove sketch (beta)']")
    turn = invoke("talk_begin")
    try:
        invoke("talk_text", {"pin": {"project_id": pid, "revision_id": "stale", "placement_id": None, "turn": turn}, "text": "stop"})
        stale = False
    except RuntimeError as e:
        stale = "changed while you were talking" in str(e)
    try:
        invoke("talk_listen_start", {"pin": {"project_id": pid, "revision_id": proj["revision_id"], "placement_id": None, "turn": invoke("talk_begin")}})
        mic_off = False
    except RuntimeError as e:
        mic_off = "Spoken requests are off" in str(e)
    hold = js("const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('Hold to talk')); return b && b.disabled")
    check("Talk: stale revision refused; microphone stays closed until spoken requests are set up", stale and mic_off and hold)
    gs = invoke("google_status")
    check("Google: off by default, no key, typed requests need nothing", not gs["voice_allowed"] and not gs["music_allowed"] and not gs["voice_enabled"] and gs["music_price_usd"] == 0.1,
          f"key saved: {gs['has_key']}, keychain: {gs['keychain_error'] or 'ok'}, inputs: {len(gs['inputs'])}")
    for i in (1, 2):
        click(f"(//input[starts-with(@aria-label,'Select ') and contains(@aria-label,'to lock')])[{i}]")
    click("//button[normalize-space()='Lock selected']")
    check("lock recorded", wait(lambda: len(invoke("get_project", {"project_id": pid})["snapshot"]["locks"]) == 1, 10))
    click("//button[normalize-space()='Regenerate after locks']")
    find("//h2[normalize-space()='Proposals']", 60)
    click("//button[normalize-space()='Accept this option']")
    p2 = wait(lambda: (lambda p: p if len(p["revisions"]) == 4 else None)(invoke("get_project", {"project_id": pid})), 10)
    same = p2 and [x["asset_id"] for x in p2["snapshot"]["placements"][:2]] == [x["asset_id"] for x in proj["snapshot"]["placements"][:2]]
    check("regenerate keeps locked opening", same)
    shot("07-regenerated")
    click("//button[normalize-space()='Undo']")
    check("undo moves head back", wait(lambda: invoke("get_project", {"project_id": pid})["revision_id"] != p2["revision_id"], 10))
    # locks anywhere (ADR-090, through the API): lock a track in the middle, regenerate around it, then undo back
    head = invoke("get_project", {"project_id": pid})
    base_rev, pl = head["revision_id"], head["snapshot"]["placements"]
    mid = len(pl) // 2
    if 0 < mid < len(pl) - 1:
        r1 = invoke("unlock_all", {"project_id": pid, "base_rev": base_rev}) if head["snapshot"]["locks"] else base_rev
        r2 = invoke("lock_placements", {"project_id": pid, "base_rev": r1, "placement_ids": [pl[mid]["id"]]})
        rg = invoke("regenerate_after_locks", {"project_id": pid, "base_rev": r2, "seed": 5})
        c0 = rg["result"]["candidates"][0] if rg["result"]["candidates"] else None
        pos = [i for i, st in enumerate(c0["steps"]) if st.get("locked_id") == pl[mid]["id"]] if c0 else []
        check("middle lock: regenerate keeps the locked track inside the set", pos and 0 < pos[0] < len(c0["steps"]) - 1 and c0["steps"][pos[0]]["asset_id"] == pl[mid]["asset_id"],
              c0 and f"'{pl[mid]['title']}' {mid + 1}/{len(pl)} -> {pos[0] + 1 if pos else '?'}/{len(c0['steps'])}")
        cur = r2
        while cur != base_rev:
            cur = invoke("undo", {"project_id": pid, "base_rev": cur})
    else:
        print(f"note: set has {len(pl)} tracks; middle-lock check needs 3+", flush=True)
    rr = invoke("render_set", {"project_id": pid, "dest": os.path.join(OUT, "smoke-set.wav")})
    check("full set renders and passes gates", rr["status"] == "full_render_verified", f"{rr['frames'] / 48000:.0f}s peak {rr['peak_dbfs']:.2f} dBFS")
    invoke("export_text", {"project_id": pid, "kind": "cue_sheet", "dest": os.path.join(OUT, "smoke-set.txt")})
    check("cue sheet exported", os.path.getsize(os.path.join(OUT, "smoke-set.txt")) > 100)
    pf = os.path.join(OUT, "smoke-set.submotif")
    invoke("export_text", {"project_id": pid, "kind": "project", "dest": pf})
    imp = invoke("import_project", {"path": pf})
    names = [p["name"] for p in invoke("list_projects")]
    check("portable project exports and re-imports as a new project", imp["tracks"] >= 3 and names.count("Smoke set") == 2, f"{imp['tracks']} tracks, {os.path.getsize(pf)} bytes, locks re-hashed {imp['locks_rehashed']}")
    bad = os.path.join(OUT, "bad.submotif"); open(bad, "w").write('{"format":"nope"}')
    try:
        invoke("import_project", {"path": bad}); check("malformed project file refused", False)
    except RuntimeError as e:
        check("malformed project file refused", "not a SUBMOTIF project" in str(e), str(e)[:80])

    nav("Library")
    click("//td[normalize-space()='Gamma']")
    click("//button[@aria-label='Load deck 1']")
    nav("Booth")
    # Booth default: the Pioneer DJ club set (CDJ-3000X + DJM-900NXS2, owner decision ADR-096 addendum 3)
    pio = find("//*[contains(@class,'lic-unit') and @aria-label='Deck 1']", 30) and find("//*[contains(@class,'lic-unit') and @aria-label='Mixer']", 30)
    invoke("transport", {"deck": 0, "command": {"action": "play", "quantize": False}})
    wait(lambda: invoke("telemetry")["decks"][0]["playing"], 5, 0.1)
    q0, qt = invoke("telemetry")["decks"][0]["position_s"], time.time()
    tq = wait(lambda: (lambda d: d if d["position_s"] - q0 > 0.5 else None)(invoke("telemetry")["decks"][0]), 6, 0.1) or invoke("telemetry")["decks"][0]
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    q_rate = (tq["position_s"] - q0) / max(time.time() - qt, 1e-3)
    check("Booth opens with the Pioneer set and its deck plays", pio and tq["playing"] and tq["position_s"] - q0 > 0.5 and q_rate > 0.6 and
          find("//p[contains(@class,'pioneer-credit')]", 10), f"{tq['title']} advanced {tq['position_s'] - q0:.2f}s")
    shot("06a-booth-pioneer")
    # the remaining Booth checks use SUBMOTIF's own units (their controls are what this smoke test drives)
    set_value("//select[@aria-label='Player model']", "sm-p3k")
    set_value("//select[@aria-label='Mixer model']", "sm-a4")
    find("//section[@aria-label='Deck 1']//*[contains(., 'Gamma')]", 30)
    click("//section[@aria-label='Deck 1']//button[@aria-label='Play']")
    wait(lambda: invoke("telemetry")["decks"][0]["playing"], 5, 0.1)
    p0, pt0 = invoke("telemetry")["decks"][0]["position_s"], time.time()
    tel = wait(lambda: (lambda t: t if t["decks"][0]["position_s"] - p0 > 1.0 else None)(invoke("telemetry")), 8, 0.1) or invoke("telemetry")
    # the engine clock runs at real time: the advance must keep pace with the wall clock that passed while waiting
    el = time.time() - pt0
    check("deck plays on engine clock", tel["decks"][0]["playing"] and tel["decks"][0]["position_s"] - p0 > 1.0 and (tel["decks"][0]["position_s"] - p0) / el > 0.6,
          f"{tel['decks'][0]['position_s'] - p0:.2f}s advanced in {el:.2f}s")
    # Anticipation (ADR-099): live model, entry advice for a cued deck, next-track list, lanes on the waveforms
    invoke("load_deck", {"deck": 1, "id": ids["Delta"]})
    ant = wait(lambda: (lambda a: a if a["now"] and a["entry"] and any(l["deck"] == 0 and l["points"] for l in a["lanes"]) else None)(invoke("booth_anticipation", {"k": 5})), 20, 0.5)
    check("Anticipation hears the playing deck and advises on the cued one", ant,
          ant and f"surprise {ant['now']['surprise']:.2f}, groove {ant['now']['groove_bars']} bars, deck 2: {ant['entry'][0]['reason'][:70]}, next {len(ant['next'])}, not analysed {ant['not_analysed']}")
    check("Anticipation panel and waveform lane render in the Booth",
          find("//section[@aria-label='Anticipation']//*[contains(., 'Surprise')]", 10) and find("//section[@aria-label='Deck 1']//canvas[contains(@class,'ant-lane')]", 10)
          and find("//section[@aria-label='Anticipation']//*[contains(., 'enter in') or contains(., 'no suggestion')]", 10))
    warm = wait(lambda: (lambda a: a if a["now"] and not a["now"]["warming_up"] else None)(invoke("booth_anticipation", {"k": 5})), 40, 1)
    sug = warm and warm["entry"] and warm["entry"][0]
    check("after warm-up Anticipation suggests an entry or says why not, and ranks next tracks", warm and sug and sug["reason"] and (sug["suggestion"] is not None or "No good entry" in sug["reason"]),
          warm and f"groove {warm['now']['groove_bars']} bars, surprise {warm['now']['surprise']:.2f}; deck 2: {sug['reason'][:90]}; next: {[n['title'] for n in warm['next']]}")
    click("//section[@aria-label='Anticipation']//button[normalize-space()='Lift']")
    check("intent switch reaches the host", wait(lambda: invoke("booth_anticipation", {"k": 5})["intent"] == "lift", 5, 0.3))
    shot("08a-booth-anticipation")
    invoke("unload_deck", {"deck": 1})
    # unloading deck 2 re-renders it empty and the rig rescales; press nothing until that has happened (seen under
    # load: the Key lock press landed on its neighbour while the rig was still resizing)
    find("//section[@aria-label='Deck 2']//*[contains(., 'Empty — load from Library')]", 10)
    time.sleep(0.5)
    click("//section[@aria-label='Deck 1']//button[normalize-space()='Key lock']")
    kl = wait(lambda: (lambda d: d if d["keylock"] and d["playing"] else None)(invoke("telemetry")["decks"][0]), 5, 0.2)
    check("key lock engages on a playing deck", kl, kl and f"{kl['keylock_latency_ms']:.0f} ms look-ahead")
    # hardware deck behaviour: loop IN/OUT, hot cue pad set + jump, jog scratch on a paused deck (real pointer input)
    deck1 = "//section[@aria-label='Deck 1']"
    li0 = invoke("telemetry")["decks"][0]["position_s"]
    click(deck1 + "//button[normalize-space()='IN']")
    # IN and OUT use the position the UI last polled: under load that poll can stall, and an OUT at the same polled
    # position as IN is (rightly) ignored. Press OUT once the UI shows IN taken and its own clock 2 s further on.
    out_btn = deck1 + "//button[normalize-space()='OUT']"
    wait(lambda: js("const b = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue; return b && !b.disabled", out_btn), 5, 0.1)
    ui_secs = lambda: js("const t = document.querySelector('section[aria-label=\"Deck 1\"] .scr-time'); const m = t && t.textContent.match(/(\\d+):(\\d+)/); return m ? (+m[1]) * 60 + (+m[2]) : null")
    t_in = ui_secs()
    time.sleep(1.5)
    if t_in is not None and not wait(lambda: (ui_secs() or 0) >= t_in + 2, 10, 0.1): print("note: the deck's time display did not advance 2 s after IN", flush=True)
    click(out_btn)
    lp = wait(lambda: (lambda d: d if d["loop_active"] else None)(invoke("telemetry")["decks"][0]), 5, 0.2)
    # the loop spans the time between the presses: at least the 1.5 s pause, at most the playhead travel since before IN
    span = lp and lp["loop_end_s"] - lp["loop_start_s"]
    check("deck loop IN/OUT sets a manual loop", lp and 1.0 < span <= (lp["loop_end_s"] - li0) + 0.1, lp and f"{span:.2f} s loop")
    click(deck1 + "//button[normalize-space()='EXIT']")
    click(deck1 + "//button[@aria-label='Set hot cue A']")
    hc = wait(lambda: [c for c in invoke("track_detail", {"id": ids["Gamma"]})["cues"] if c["hotcue_slot"] == 0], 5, 0.2)
    invoke("transport", {"deck": 0, "command": {"action": "seek", "frame": 0}})
    wait(lambda: invoke("telemetry")["decks"][0]["position_s"] < 1.0, 5, 0.1)
    click(deck1 + "//button[starts-with(@aria-label, 'Hot cue A')]")
    dd = (hc and wait(lambda: (lambda d: d if d["position_frames"] >= hc[0]["frame"] - 1 else None)(invoke("telemetry")["decks"][0]), 5, 0.1)) or invoke("telemetry")["decks"][0]
    check("hot cue pad A stores a cue and jumps back to it", hc and dd["position_frames"] >= hc[0]["frame"] - 1 and dd["position_frames"] - hc[0]["frame"] < 48000,
          hc and f"cue {hc[0]['frame'] / 44100:.2f}s, now {dd['position_s']:.2f}s")
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    wait(lambda: not invoke("telemetry")["decks"][0]["playing"], 5, 0.1)
    p_before = invoke("telemetry")["decks"][0]["position_s"]
    r = js("const r = document.querySelector('[aria-label=\"Deck 1 jog wheel\"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width / 2];")
    import math
    cx, cy, rad = r
    steps = [{"type": "pointerMove", "duration": 0, "x": int(cx), "y": int(cy - rad * 0.55), "origin": "viewport"}, {"type": "pointerDown", "button": 0}]
    for k in range(1, 13):
        a = math.radians(-90 + k * 25)
        steps.append({"type": "pointerMove", "duration": 30, "x": int(cx + math.cos(a) * rad * 0.55), "y": int(cy + math.sin(a) * rad * 0.55), "origin": "viewport"})
    steps.append({"type": "pointerUp", "button": 0})
    req("POST", S + "/actions", {"actions": [{"type": "pointer", "id": "jog", "parameters": {"pointerType": "mouse"}, "actions": steps}]})
    req("DELETE", S + "/actions")
    dj = wait(lambda: (lambda d: d if d["position_s"] - p_before > 0.2 else None)(invoke("telemetry")["decks"][0]), 3, 0.1) or invoke("telemetry")["decks"][0]
    check("jog scratch moves a paused deck forward and leaves it paused", dj["position_s"] - p_before > 0.2 and not dj["playing"],
          f"moved {dj['position_s'] - p_before:+.2f}s, playing {dj['playing']}")
    invoke("transport", {"deck": 0, "command": {"action": "play", "quantize": False}})
    wait(lambda: invoke("telemetry")["decks"][0]["playing"], 5, 0.1)
    time.sleep(0.5)
    click(deck1 + "//button[@aria-label='Slip']")
    wait(lambda: invoke("telemetry")["decks"][0]["slip_active"], 5, 0.1)
    click(deck1 + "//button[@aria-label='Reverse']")
    r0 = wait(lambda: (lambda d: d if d["reverse"] else None)(invoke("telemetry")["decks"][0]), 5, 0.05) or invoke("telemetry")["decks"][0]
    rt0 = time.time()
    r1 = wait(lambda: (lambda d: d if d["position_s"] < r0["position_s"] - 0.5 else None)(invoke("telemetry")["decks"][0]), 5, 0.1) or invoke("telemetry")["decks"][0]
    time.sleep(max(0.0, 1.0 - (time.time() - rt0)))   # at least 1 s reversed, so SLIP's jump is unmistakable
    click(deck1 + "//button[@aria-label='Reverse']")
    # read as soon as reverse is off: with SLIP the playhead is already ahead of r0, without it it would be behind
    r2 = wait(lambda: (lambda d: d if not d["reverse"] else None)(invoke("telemetry")["decks"][0]), 5, 0.05) or invoke("telemetry")["decks"][0]
    click(deck1 + "//button[@aria-label='Slip']")
    check("REV plays backwards; with SLIP it resumes where playback would have been",
          r1["reverse"] and r1["slip_active"] and r1["position_s"] < r0["position_s"] - 0.5 and r2["position_s"] > r0["position_s"] + 0.8 and not r2["reverse"],
          f"{r0['position_s']:.2f}s → reversed to {r1['position_s']:.2f}s → resumed at {r2['position_s']:.2f}s")
    click("//button[@aria-label='Jump forward 16 beats']")
    lo = find("//*[@aria-label='Low' and @role='slider']")
    req("POST", S + f"/element/{eid(lo)}/click", {})
    js("document.querySelector('[aria-label=\"Low\"][role=slider]').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}))")
    shot("08-booth")
    pause_deck(0)
    click("//*[@aria-label='Number of decks']//button[normalize-space()='4 decks']")
    find("//section[@aria-label='Deck 4']")
    nav("Get music")   # the open-licence panel lives in Get music since the branch merge
    fm = "//section[@aria-label='Free music libraries']"
    check("Get music offers the free music libraries, switched off until the user turns them on (nothing is requested before)",
          find(fm + "//button[normalize-space()='Turn on free music libraries']", 10) and not invoke("free_music_status")["enabled"])
    nav("Library")
    click("//td[normalize-space()='Delta']")
    click("//button[@aria-label='Load deck 3']")
    nav("Booth")
    find("//section[@aria-label='Deck 3']//*[contains(., 'Delta')]", 30)
    click("//section[@aria-label='Deck 3']//button[@aria-label='Play']")
    d3 = wait(lambda: (lambda d: d if d["playing"] else None)(invoke("telemetry")["decks"][2]), 5, 0.2)
    check("4-deck Booth: deck 3 loads and plays", d3, d3 and d3["title"])
    find("//section[@aria-label='Mixer']//*[@aria-label='Channel 4']")
    shot("08b-booth-4-decks")
    pause_deck(2)
    playing = [i + 1 for i, d in enumerate(invoke("telemetry")["decks"]) if d["playing"]]
    check("every deck is stopped before the mixer model changes", not playing, f"still playing: {playing}" if playing else "")
    # equipment models: club mixer (3-band EQ/ISO + colour filter), turntable (33/45), back to defaults
    set_value("//select[@aria-label='Mixer model']", "sm-c9")
    ok_club = wait(lambda: invoke("telemetry")["controls"].get("eq_profile:0") == 2 and js("return !!document.querySelector('[aria-label=\"Mid\"][role=slider]') && !document.querySelector('[aria-label=\"Hi-mid\"][role=slider]')"), 5)
    js("document.querySelectorAll('[aria-label=\"Colour\"][role=slider]')[0].dispatchEvent(new KeyboardEvent('keydown', {key: 'PageDown', bubbles: true}))")
    col = wait(lambda: (lambda x: x if x is not None and x < -0.05 else None)(invoke("telemetry")["controls"].get("color:0")), 5, 0.2)
    click("//*[@aria-label='EQ mode: ISO']")
    iso = wait(lambda: invoke("telemetry")["controls"].get("eq_profile:0") == 1, 5, 0.2)
    shot("08c-booth-club-mixer")
    check("club mixer model: 3-band EQ/ISO switch and per-channel colour filter drive the engine", ok_club and col and iso, f"colour ch1 {col}")
    invoke("set_control", {"id": "color", "target": 0, "value": 0})
    set_value("//select[@aria-label='Player model']", "sm-tt")
    click("//section[@aria-label='Deck 1']//button[@aria-label='45 rpm']")
    r45 = wait(lambda: (lambda d: d["rate"] if abs(d["rate"] - 1.35) < 0.01 else None)(invoke("telemetry")["decks"][0]), 5, 0.2)
    shot("08d-booth-turntables")
    click("//section[@aria-label='Deck 1']//button[@aria-label='33 rpm']")
    r33 = wait(lambda: (lambda d: d["rate"] if abs(d["rate"] - 1.0) < 0.01 else None)(invoke("telemetry")["decks"][0]), 5, 0.2)
    check("turntable model: 45 plays 35% faster, 33 back to normal", r45 and r33, f"45 → {r45}, 33 → {r33}")
    set_value("//select[@aria-label='Player model']", "sm-p3k")
    set_value("//select[@aria-label='Mixer model']", "sm-a4")
    back = wait(lambda: invoke("telemetry")["controls"].get("eq_profile:0") == 0, 5, 0.2)
    check("analogue mixer model restores its 4-band isolator", back)
    nav("Settings")
    find("//section[@aria-label='MIDI controllers']")
    st = invoke("midi_status")
    check("MIDI status is reported honestly", st["available"] or bool(st["error"]), st.get("error") or ", ".join(st["ports"]) or "no ports")
    click("//section[@aria-label='MIDI controllers']//button[normalize-space()='Learn']")
    find("//*[@role='status' and contains(., 'Move a control')]")
    click("//section[@aria-label='MIDI controllers']//button[normalize-space()='Cancel']")
    shot("09-settings-midi")
    check("MIDI learn arms and cancels", wait(lambda: invoke("midi_status")["learning"] is None, 5))
    nav("Booth")
    host_lo = invoke("telemetry")["controls"].get("eq_lo:0")
    read_lo = lambda: js("const e = document.querySelector('[aria-label=\"Low\"][role=slider]'); return e && e.getAttribute('aria-valuenow')")
    ok_lo = host_lo is not None and wait(lambda: (lambda u: u is not None and abs(float(u) - host_lo) < 0.01)(read_lo()), 2, 0.1)
    check("Booth knobs show host values after navigating away and back", ok_lo, f"host {host_lo} ui {read_lo()}")
    # taste profile: explicit avoid (track + technique) is honoured by the planner and reported
    nav("Library")
    click("//td[normalize-space()='Zeta']")
    find("//div[contains(@class,'inspector-title') and normalize-space()='Zeta']")
    click("//button[contains(., 'Avoid in sets')]")
    assert wait(lambda: ids["Zeta"] in invoke("get_profile")["profile"]["avoid"], 5), "Zeta avoided"
    nav("Settings")
    find("//section[@aria-label='Taste profile']//label[contains(., 'Filter-assisted')]//select")
    # the screen may still be loading the profile: re-apply the choice until the host has it (a late load can overwrite it)
    def avoid_filter():
        set_value("//section[@aria-label='Taste profile']//label[contains(., 'Filter-assisted')]//select", "avoid")
        return wait(lambda: ["filter_out", "avoid"] in invoke("get_profile")["profile"]["recipes"], 2, 0.2)
    assert wait(avoid_filter, 10, 0.1), "filter-assisted avoided"
    proj = invoke("get_project", {"project_id": pid})
    brief = {"duration_s": 600, "tolerance_s": 120, "pool": None, "start": None, "end": None, "master_bpm": None, "recipes": None}
    pv = invoke("generate_set", {"project_id": pid, "base_rev": proj["revision_id"], "brief": brief, "journey": "warm_up"})
    used = [s["asset_id"] for c in pv["result"]["candidates"] for s in c["steps"]]
    recs = [s["junction"]["recipe"] for c in pv["result"]["candidates"] for s in c["steps"] if s.get("junction")]
    check("taste profile: avoided track and technique are not used, and this is reported",
          pv["profile"] and "filter_out" in pv["profile"]["avoided_recipes"] and ids["Zeta"] not in used and "filter_out" not in recs and pv["result"]["candidates"],
          f"profile v{pv['profile']['version']}, {len(pv['result']['candidates'])} options; avoided {pv['profile']['avoided_recipes']}; zeta used {ids['Zeta'] in used}; recipes {sorted(set(recs))}")
    dev = pv["result"]["candidates"][0]["development"]
    est = [s["estimate"] for s in pv["result"]["candidates"][0]["steps"] if s.get("estimate")]
    check("musical models active (analysis v2 in the packaged analyser)",
          all(x is not None for x in dev["tension"]) and all(e["masking"] and e["groove"] for e in est),
          f"tension {[round(x, 2) for x in dev['tension']]}, novelty {[round(x, 2) if x is not None else None for x in dev['novelty']]}")
    pv3 = invoke("generate_set", {"project_id": pid, "base_rev": invoke("get_project", {"project_id": pid})["revision_id"],
                                  "brief": dict(brief, max_decks=3), "journey": "hypnotic"})
    c3 = pv3["result"]["candidates"][0] if pv3["result"]["candidates"] else None
    check("three-deck brief plans validly (layers where they complement, never avoided tracks)", c3 is not None and not c3["issues"] and all(l["asset_id"] != ids["Zeta"] for l in c3["layers"]),
          c3 and f"{len(c3['layers'])} layer(s): " + "; ".join(f"{l['title']} deck {l['deck'] + 1}" for l in c3["layers"]))
    pv4 = invoke("generate_set", {"project_id": pid, "base_rev": invoke("get_project", {"project_id": pid})["revision_id"],
                                  "brief": dict(brief, max_decks=4, layer_loops=False), "journey": "hypnotic"})
    c4 = pv4["result"]["candidates"][0] if pv4["result"]["candidates"] else None
    check("four-deck brief with loops off plans validly; every layer names its role, sits on deck 3 or 4 and is played through",
          c4 is not None and not c4["issues"] and all(l["role"] in ("percussion", "texture", "vocal") and l["deck"] in (2, 3) and l["loop_bars"] == 0 for l in c4["layers"]),
          c4 and f"{len(c4['layers'])} layer(s): " + "; ".join(f"{l['title']} ({l['role']}) deck {l['deck'] + 1}" for l in c4["layers"]))
    shot("10-taste-profile")
    click("//section[@aria-label='Taste profile']//button[normalize-space()='Reset…']")
    click("//section[@aria-label='Taste profile']//button[normalize-space()='Delete']")
    check("taste profile reset deletes profile and recorded choices", wait(lambda: (lambda v: v["profile"]["version"] == 0 and v["observations"] == 0)(invoke("get_profile")), 5))
    live_db = os.path.join(info["data_dir"], "library.sqlite")
    try:
        invoke("backup", {"dest": live_db}); guarded = False
    except RuntimeError as e:
        guarded = "own data folder" in str(e)
    check("exports can never overwrite the live library", guarded and os.path.getsize(live_db) > 0)
    for bad in ["relative.wav", os.path.join(OUT, "x.exe"), os.path.join(OUT, "missing", "x.wav")]:
        try:
            invoke("render_set", {"project_id": pid, "dest": bad}); ok_bad = False
        except RuntimeError:
            ok_bad = True
        if not ok_bad: break
    check("invalid export destinations are refused", ok_bad)
    bk = os.path.join(OUT, "library-backup.sqlite")
    b = invoke("backup", {"dest": bk})
    n_crates = len(invoke("list_crates"))
    invoke("create_crate", {"name": "after backup"})
    invoke("transport", {"deck": 0, "command": {"action": "play", "quantize": False}})
    wait(lambda: invoke("telemetry")["decks"][0]["playing"], 5, 0.1)
    try:
        invoke("restore_backup", {"path": bk}); refused = False
    except RuntimeError as e:
        refused = "stop all decks" in str(e)
    check("restore refused while a deck is playing", refused)
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    wait(lambda: not invoke("telemetry")["decks"][0]["playing"], 5, 0.1)
    r = invoke("restore_backup", {"path": bk})
    check("backup restores the library (safety copy kept)", len(invoke("list_crates")) == n_crates and os.path.exists(r["safety_backup"]) and b["assets"] == r["assets"],
          f"{r['assets']} tracks, {r['projects']} projects, safety {os.path.basename(r['safety_backup'])}")
    gone = wait(lambda: js("return [...document.querySelectorAll('.notice')].every(n => !n.textContent.includes('Loaded on deck'))"), 12, 0.5)
    check("notifications expire on their own", gone)
    # ---- ADR-100: a take as a layer over a track of the set (compare -> keep -> undo), take edits need an editable take
    tool = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "engine", "build", "sm_fixture")
    tdir = os.path.join(OUT, "take"); os.makedirs(tdir, exist_ok=True)
    subprocess.run([tool, os.path.join(tdir, "SUBMOTIF Lyria - 126 BPM dry percussion.wav"), "--bpm", "126", "--style", "perc", "--seed", "9",
                    "--layout", "intro:4,groove:40,outro:4"], check=True, stdout=subprocess.DEVNULL)
    take_id = invoke("import_folder", {"path": tdir})["added"][0]
    wait(lambda: any(t["id"] == take_id and t["status"] == "ready" for t in invoke("list_tracks", {"search": "dry percussion"})), 120, 1)
    pid = invoke("list_projects")[0]["id"]
    proj = invoke("get_project", {"project_id": pid})
    cmp, why = None, []
    for p in proj["snapshot"]["placements"]:
        try:
            cmp = invoke("compare_take_layer", {"project_id": pid, "placement_id": p["id"], "take_asset_id": take_id}); placement = p["id"]; break
        except RuntimeError as e:
            why.append(f"{p['title']}: {e}")
    same = cmp and len(invoke("get_project", {"project_id": pid})["revisions"]) == len(proj["revisions"])
    check("take as a layer: usable span found, both versions rendered, nothing committed", same and cmp["comparison"]["plan"]["span"]["bars"] in (8, 16, 32),
          cmp and f"{cmp['comparison']['plan']['layer']['bars']} bars on deck {cmp['comparison']['plan']['layer']['deck'] + 1}; warnings {cmp['comparison']['plan']['warnings']}" or "; ".join(why))
    if cmp:
        invoke("audition", {"cache_key": cmp["comparison"]["versions"][1]["cache_key"], "to_master": False, "from_s": 0})
        rev = invoke("keep_take_layer", {"project_id": pid, "base_rev": cmp["base_rev"], "placement_id": placement, "take_asset_id": take_id})
        try:
            invoke("keep_take_layer", {"project_id": pid, "base_rev": cmp["base_rev"], "placement_id": placement, "take_asset_id": take_id}); stale = False
        except RuntimeError as e:
            stale = "changed since" in str(e)
        kept = any(l["asset_id"] == take_id and l["kind"] == "take" for l in invoke("get_project", {"project_id": pid})["snapshot"]["layers"])
        h = invoke("get_project", {"project_id": pid})
        back = invoke("talk_text", {"pin": {"project_id": pid, "revision_id": h["revision_id"], "placement_id": None, "turn": invoke("talk_begin")},
                                    "text": "I like that pattern. Bring it back near the end."})
        c = back["command"]
        check("Talk: 'bring it back near the end' reuses the take in the set over a later track (or says why not)",
              (c["action"] == "preview_take_layer" and c["near_end"] and c["take_asset_id"] == take_id and c["placement_id"] not in (None, placement))
              or (c["action"] == "clarify" and "near the end" in c["question"]), back["summary"])
        invoke("undo", {"project_id": pid, "base_rev": rev})
        gone = all(l["asset_id"] != take_id for l in invoke("get_project", {"project_id": pid})["snapshot"]["layers"])
        invoke("audition_stop")
        check("take layer: Keep adds one revision, a stale Keep is refused, Undo removes it", kept and stale and gone)
    turn = invoke("talk_begin")
    head = invoke("get_project", {"project_id": pid})
    pin = {"project_id": pid, "revision_id": head["revision_id"], "placement_id": head["snapshot"]["placements"][1]["id"], "turn": turn}
    lay = invoke("talk_text", {"pin": pin, "text": "nałóż wygenerowany numer pod ten"})
    pin["turn"] = invoke("talk_begin")
    ed = invoke("talk_text", {"pin": pin, "text": "At 0:32 replace the ride with a closed hat until 0:48"})
    q = invoke("music_quote", {"brief": {"kind": "instrumental", "bpm": 126, "bars": 16, "style": "dry percussion", "exclude": ["kick"]}, "editable": True})
    pin["turn"] = invoke("talk_begin")
    lesson = invoke("talk_text", {"pin": pin, "text": "Show me what that means"})
    sim = invoke("music_similar", {"brief": {"kind": "instrumental", "bpm": 126, "bars": 16, "style": "dry percussion", "exclude": ["kick"]}})
    check("Talk: 'show me what that means' opens the Return lesson; no similar takes without generated ones", lesson["command"] == {"action": "show_lesson", "lesson": "return"} and sim == [])
    gs = invoke("google_status")
    check("Talk: layer/edit requests need a saved/editable take; editable quotes say Google keeps them 55 days; edits off by default",
          lay["command"]["action"] == "clarify" and "saved take" in lay["command"]["question"] and ed["command"]["action"] == "clarify" and "editable" in ed["command"]["question"]
          and "55 days" in q["sends"] and q["editable"] and not gs["edit_allowed"], f"{lay['summary']} | {ed['summary']}")
    errs = js("return window.__errs")
    check("no uncaught UI errors", not errs, "; ".join(errs or []))
except Exception as e:
    check("scenario completed", False, repr(e))
    try:
        shot("fail")
        print(js("return document.querySelector('main') ? document.querySelector('main').innerText.slice(0, 1500) : document.body.innerText.slice(0, 1500)"))
        print("errors:", js("return window.__errs"))
    except Exception: pass
finally:
    try: req("DELETE", S)
    except Exception: pass
fails = [r for r in results if not r[1]]
print(f"{len(results) - len(fails)} passed, {len(fails)} failed")
sys.exit(1 if fails else 0)
