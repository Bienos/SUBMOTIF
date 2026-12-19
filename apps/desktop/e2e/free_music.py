#!/usr/bin/env python3
"""Real-app check of the free music libraries (ADR-108) via tauri-driver. Needs network access to
ccmixter.org and archive.org.

Usage: python3 -I e2e/free_music.py <app-binary> <out-dir>
Requires: tauri-driver on PATH (port 4444), WebKitWebDriver, an X display, an empty XDG_DATA_HOME.
"""
import base64, json, os, sys, time, urllib.error, urllib.request

APP, OUT = sys.argv[1], sys.argv[2]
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
req("POST", S + "/timeouts", {"script": 300000})  # network-backed commands (ccMixter can take a while)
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
def exists(xpath):
    try: req("POST", S + "/element", {"using": "xpath", "value": xpath}); return True
    except urllib.error.HTTPError: return False
def eid(e): return list(e.values())[0]
def click(xpath, timeout=30): req("POST", S + f"/element/{eid(find(xpath, timeout))}/click", {})
def shot(name): open(os.path.join(OUT, name + ".png"), "wb").write(base64.b64decode(req("GET", S + "/screenshot")))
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

P = "//section[@aria-label='Free music libraries']"
try:
    js("window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', e => window.__errs.push(String(e.reason && e.reason.message || e.reason)));")
    find("//h1[normalize-space()='Library']")
    nav("Discover")
    find(P + "//button[normalize-space()='Turn on free music libraries']")
    try: invoke("free_search", {"provider": "ccmixter", "query": "piano"}); denied = False
    except RuntimeError as e: denied = "off" in str(e)
    check("free libraries are off by default and searches are refused (default deny)", denied)
    click(P + "//button[normalize-space()='Turn on free music libraries']")
    find(P + "//select")
    check("Jamendo without a client ID is marked and not searchable", exists(P + "//option[@value='jamendo' and contains(., 'needs your Jamendo client ID')]"))

    # ccMixter: search only; its file server blocks app downloads, so rows link to the track page
    set_value(P + "//select", "ccmixter")
    set_value(P + "//input[@placeholder='artist, title, genre…']", "piano")
    click(P + "//button[normalize-space()='Search']")
    find(P + "//table//tr[1]//button[normalize-space()='Get from ccMixter']", 120)
    lic = js("return document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.textContent", P + "//table//tr[1]//span[contains(@class,'badge')]")
    check("ccMixter search lists licensed tracks with a link to the track page (no app download)",
          lic.startswith(("CC", "Public")) and not exists(P + "//button[normalize-space()='Play on deck 1']"), lic)
    try: invoke("free_add", {"track": invoke("free_search", {"provider": "ccmixter", "query": "piano"})["tracks"][0]}); refused = False
    except RuntimeError as e: refused = "does not allow" in str(e)
    check("ccMixter download is refused by the host as well", refused)
    shot("free-01-ccmixter-results")

    # Internet Archive: release → tracks → play the smallest on deck 1 (download, import, analysis, load, play)
    set_value(P + "//select", "internet_archive")
    set_value(P + "//input[@placeholder='artist, title, genre…']", "techno")
    click(P + "//button[normalize-space()='Search']")
    click(P + "//table//tr[1]//button[@aria-expanded='false']", 90)
    find(P + "//button[normalize-space()='Play on deck 1']", 90)
    check("Internet Archive releases expand into playable tracks", True)
    pick = js("""const rows = [...document.querySelectorAll("section[aria-label='Free music libraries'] tr")].filter(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Play on deck 1'));
      const mb = r => { const m = /([0-9.]+) MB/.exec(r.textContent); return m ? +m[1] : 1e9; };
      rows.sort((a, b) => mb(a) - mb(b)); const r = rows[0]; r.setAttribute('data-pick', '1');
      return [r.querySelector('td').firstChild.textContent, r.querySelector('.badge').textContent, mb(r)];""")
    title, lic = pick[0], pick[1]
    shot("free-02-internet-archive")
    t0 = time.time()
    click(P + "//tr[@data-pick='1']//button[normalize-space()='Play on deck 1']")
    playing = wait(lambda: (lambda t: t if t and t["decks"][0]["playing"] else None)(invoke("telemetry")), 240, 1)
    check("Play on deck 1 downloads, imports, analyses and plays the track", playing, f"{pick[2]} MB, {time.time() - t0:.1f}s, deck 1: {playing and playing['decks'][0].get('title')}")
    shot("free-03-playing")
    tracks = invoke("list_tracks", {"search": ""})
    t = next((x for x in tracks if x["title"] == title), None)
    check("track is in the library, analysed, with the provider's title", t and t["status"] == "ready", t and f"{t['title']} · {t['bpm']} BPM")
    src = invoke("free_source", {"id": t["id"]}) if t else None
    check("source and licence recorded as provenance", src and src["provider"] == "internet_archive" and src["licence"]["name"] == lic, src and f"{lic} · {src['page_url']}")
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})

    nav("Library")
    click(f"//td[normalize-space()={json.dumps(title)}]") if '"' not in title else None
    check("Library inspector shows source and licence", '"' in title or find("//*[@aria-label='Source and licence']//span[contains(@class,'badge')]", 30))
    shot("free-04-library-source")

    # Netlabels: one-click "Techno" genre → release → play on deck 1
    nav("Discover")
    find(P + "//select/option[@value='netlabels']")
    set_value(P + "//select", "netlabels")
    click(P + "//div[@aria-label='Genres']//button[normalize-space()='Techno']")
    click(P + "//table//tr[1]//button[@aria-expanded='false']", 90)
    find(P + "//button[normalize-space()='Play on deck 1']", 90)
    pick = js("""const rows = [...document.querySelectorAll("section[aria-label='Free music libraries'] tr")].filter(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Play on deck 1'));
      const mb = r => { const m = /([0-9.]+) MB/.exec(r.textContent); return m ? +m[1] : 1e9; };
      rows.sort((a, b) => mb(a) - mb(b)); rows[0].setAttribute('data-pick', 'n'); return [rows[0].querySelector('td').firstChild.textContent, mb(rows[0])];""")
    shot("free-10-netlabels-techno")
    t0 = time.time()
    click(P + "//tr[@data-pick='n']//button[normalize-space()='Play on deck 1']")
    playing = wait(lambda: (lambda t: t if t and t["decks"][0]["playing"] and t["decks"][0].get("title") == pick[0] else None)(invoke("telemetry")), 240, 1)
    check("Netlabels 'Techno' button: release → Play on deck 1 plays a techno track", playing, f"{pick[1]} MB, {time.time() - t0:.1f}s, deck 1: {playing and playing['decks'][0].get('title')}")
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})

    # Audius: Creative Commons tracks; free downloads play, gated ones only link to their page
    nav("Discover")
    find(P + "//select/option[@value='audius']")
    set_value(P + "//select", "audius")
    set_value(P + "//input[@placeholder='artist, title, genre…']", "cc by")
    click(P + "//button[normalize-space()='Search']")
    find(P + "//table//tr[1]//button[normalize-space()='Play on deck 1' or normalize-space()='Open on Audius']", 90)
    check("Audius lists gated Creative Commons tracks with a link only", exists(P + "//button[normalize-space()='Open on Audius']"))
    title = js("const r = [...document.querySelectorAll(\"section[aria-label='Free music libraries'] tr\")].find(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Play on deck 1')); r.setAttribute('data-pick', 'a'); return r.querySelector('td').firstChild.textContent")
    shot("free-05-audius")
    t0 = time.time()
    click(P + "//tr[@data-pick='a']//button[normalize-space()='Play on deck 1']")
    playing = wait(lambda: (lambda t: t if t and t["decks"][0]["playing"] and t["decks"][0].get("title") == title else None)(invoke("telemetry")), 240, 1)
    check("Audius: Play on deck 1 downloads, imports, analyses and plays the track", playing, f"{time.time() - t0:.1f}s, deck 1: {playing and playing['decks'][0].get('title')}")
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})

    # Wikimedia Commons (rate-limits shared addresses: reported as SKIP, not as a pass)
    try:
        wm = invoke("free_search", {"provider": "wikimedia_commons", "query": "techno"})
        check("Wikimedia Commons search lists licensed MP3s", wm["tracks"] and all(t["format"] == "mp3" for t in wm["tracks"]), f"{len(wm['tracks'])} tracks")
    except RuntimeError as e:
        if "limiting requests" in str(e): print("SKIP Wikimedia Commons search: rate-limited on this connection", flush=True)
        else: check("Wikimedia Commons search", False, str(e)[:200])

    # Jamendo (only when JAMENDO_CLIENT_ID is set in the environment; the ID is typed into Settings like a user would)
    jid = os.environ.get("JAMENDO_CLIENT_ID")
    if jid:
        nav("Settings")
        set_value("//label[contains(., 'Jamendo client ID')]//input", jid)
        click("//section[@aria-label='Online services']//button[normalize-space()='Save']")
        check("Jamendo client ID saved in Settings", wait(lambda: invoke("free_music_status")["jamendo_client_id_set"], 10))
        nav("Discover")
        find(P + "//select/option[@value='jamendo' and not(contains(., 'needs'))]")  # panel status reloaded on remount
        set_value(P + "//select", "jamendo")
        set_value(P + "//input[@placeholder='artist, title, genre…']", "techno")
        click(P + "//button[normalize-space()='Search']")
        find(P + "//table//tr[1]//button[normalize-space()='Play on deck 1']", 90)
        pick = js("""const rows = [...document.querySelectorAll("section[aria-label='Free music libraries'] tr")].filter(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Play on deck 1'));
          const sec = r => { const m = /(\\d+):(\\d\\d)/.exec(r.querySelector('td.num').textContent); return m ? +m[1] * 60 + +m[2] : 1e9; };
          rows.sort((a, b) => sec(a) - sec(b)); rows[0].setAttribute('data-pick', 'j'); return [rows[0].querySelector('td').firstChild.textContent, sec(rows[0])];""")
        shot("free-05-jamendo-results")
        t0 = time.time()
        click(P + "//tr[@data-pick='j']//button[normalize-space()='Play on deck 1']")
        playing = wait(lambda: (lambda t: t if t and t["decks"][0]["playing"] and t["decks"][0].get("title") == pick[0] else None)(invoke("telemetry")), 240, 1)
        check("Jamendo: Play on deck 1 downloads, imports, analyses and plays the track", playing, f"{pick[1]} s track, {time.time() - t0:.1f}s, deck 1: {playing and playing['decks'][0].get('title')}")
        tj = next((x for x in invoke("list_tracks", {"search": ""}) if x["title"] == pick[0]), None)
        sj = invoke("free_source", {"id": tj["id"]}) if tj else None
        check("Jamendo provenance and licence recorded", sj and sj["provider"] == "jamendo" and sj["licence"]["name"].startswith("CC"), sj and f"{sj['licence']['name']} · {sj['page_url']}")
        invoke("transport", {"deck": 0, "command": {"action": "pause"}})

    # Keys in the system keychain (ADR-110): saved via Settings, never returned to the UI, never in the database
    nav("Settings")
    find("//section[@aria-label='Keys in your system keychain']")
    st = invoke("secrets_status")
    check("system keychain available to the app", st["available"], st.get("error") or "")
    dummy = "e2eDummyKey" + str(int(time.time()))
    set_value("//input[@aria-label='Freesound API key']", dummy)
    click("//section[@aria-label='Keys in your system keychain']//label[contains(., 'Freesound API key')]/following-sibling::button[normalize-space()='Save']")
    saved = wait(lambda: any(i["name"] == "freesound_api_key" and i["set"] for i in invoke("secrets_status")["items"]), 10)
    check("Freesound key saved from Settings and shown only as saved", saved and dummy not in json.dumps(invoke("secrets_status")) and exists("//label[contains(., 'Freesound API key (saved)')]"))
    data_files = [os.path.join(r, f) for base in [os.environ.get("XDG_DATA_HOME", "")] if base for r, _, fs in os.walk(base) for f in fs]
    leaked = [f for f in data_files if dummy.encode() in open(f, "rb").read()]
    check("key is not written to the app's data folder (database, settings)", not leaked, f"{len(data_files)} files checked; leaked in: {leaked}")
    fs_lib = next(l for l in invoke("free_music_status")["libraries"] if l["id"] == "freesound")
    check("Freesound becomes searchable once a key is saved", fs_lib["ready"])
    if os.environ.get("FREESOUND_VIA_PROXY"):
        # cloud session: the user's real key is a network secret; the proxy replaces whatever key the app sends
        nav("Discover")
        find(P + "//select/option[@value='freesound' and not(contains(., 'needs'))]")
        set_value(P + "//select", "freesound")
        set_value(P + "//input[@placeholder='artist, title, genre…']", "drum loop")
        click(P + "//button[normalize-space()='Search']")
        find(P + "//table//tr[1]//button[normalize-space()='Play on deck 1']", 90)
        pick = js("""const rows = [...document.querySelectorAll("section[aria-label='Free music libraries'] tr")].filter(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Play on deck 1'));
          const sec = r => { const m = /(\\d+):(\\d\\d)/.exec(r.querySelector('td.num').textContent); return m ? +m[1] * 60 + +m[2] : 1e9; };
          const ok = rows.filter(r => sec(r) >= 8).sort((a, b) => sec(a) - sec(b)); ok[0].setAttribute('data-pick', 'f'); return [ok[0].querySelector('td').firstChild.textContent, sec(ok[0])];""")
        shot("free-07-freesound")
        t0 = time.time()
        click(P + "//tr[@data-pick='f']//button[normalize-space()='Play on deck 1']")
        playing = wait(lambda: (lambda t: t if t and t["decks"][0]["playing"] and t["decks"][0].get("title") == pick[0] else None)(invoke("telemetry")), 240, 1)
        check("Freesound (key from the keychain path): Play on deck 1 plays the sound", playing, f"{pick[1]} s, {time.time() - t0:.1f}s, deck 1: {playing and playing['decks'][0].get('title')}")
        invoke("transport", {"deck": 0, "command": {"action": "pause"}})
        nav("Settings")
    else:
        try: invoke("free_search", {"provider": "freesound", "query": "kick"}); msg = "accepted a dummy key?"
        except RuntimeError as e: msg = str(e)
        check("a wrong Freesound key gets a clear message", "refused your key" in msg, msg[:160])
    find("//input[@aria-label='Openverse client ID']")
    set_value("//input[@aria-label='Openverse client ID']", "e2eDummyClient")
    click("//label[contains(., 'Openverse client ID')]/following-sibling::button[normalize-space()='Save']")
    set_value("//input[@aria-label='Openverse client secret']", dummy)
    click("//label[contains(., 'Openverse client secret')]/following-sibling::button[normalize-space()='Save']")
    wait(lambda: all(i["set"] for i in invoke("secrets_status")["items"] if i["name"].startswith("openverse_")), 10)
    try: invoke("free_search", {"provider": "openverse", "query": "techno"}); msg = "accepted a dummy client?"
    except RuntimeError as e: msg = str(e)
    check("a wrong Openverse client gets a clear message", "refused the client" in msg or "limiting requests" in msg, msg[:160])
    shot("free-06-keys")
    # a build with SUBMOTIF's Europeana project key (ADR-113): Europeana works before the user enters a key
    if os.environ.get("EXPECT_EUROPEANA_BUILTIN"):
        fm = invoke("free_music_status")
        eu = next(l for l in fm["libraries"] if l["id"] == "europeana")
        n = len(invoke("free_search", {"provider": "europeana", "query": "jazz"})["tracks"]) if eu["ready"] else 0
        check("Europeana works with the built-in project key and no user key", fm["europeana_builtin_key"] and eu["ready"] and n > 0, f"{n} items")
    # Europeana with its public demo key (meant for tests), saved through the same Settings field
    set_value("//input[@aria-label='Europeana API key']", "api2demo")
    click("//label[contains(., 'Europeana API key')]/following-sibling::button[normalize-space()='Save']")
    wait(lambda: any(i["name"] == "europeana_api_key" and i["set"] for i in invoke("secrets_status")["items"]), 10)
    nav("Discover")
    find(P + "//select/option[@value='europeana' and not(contains(., 'needs'))]")
    set_value(P + "//select", "europeana")
    set_value(P + "//input[@placeholder='artist, title, genre…']", "jazz")
    click(P + "//button[normalize-space()='Search']")
    find(P + "//table//tr[1]//button[normalize-space()='Play on deck 1']", 90)
    title = js("const r = [...document.querySelectorAll(\"section[aria-label='Free music libraries'] tr\")].find(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Play on deck 1')); r.setAttribute('data-pick', 'e'); return r.querySelector('td').firstChild.textContent")
    shot("free-08-europeana")
    t0 = time.time()
    click(P + "//tr[@data-pick='e']//button[normalize-space()='Play on deck 1']")
    playing = wait(lambda: (lambda t: t if t and t["decks"][0]["playing"] and t["decks"][0].get("title") == title else None)(invoke("telemetry")), 240, 1)
    check("Europeana: Play on deck 1 downloads from the archive, analyses and plays", playing, f"{time.time() - t0:.1f}s, deck 1: {playing and playing['decks'][0].get('title')}")
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    # Funkwhale: pod chosen with a suggestion button in Settings, anonymous search and play
    nav("Settings")
    click("//div[@aria-label='Funkwhale pod']//button[normalize-space()='open.audio']")
    wait(lambda: invoke("free_music_status")["funkwhale_pod"] == "open.audio", 10)
    nav("Discover")
    find(P + "//select/option[@value='funkwhale' and not(contains(., 'needs'))]")
    set_value(P + "//select", "funkwhale")
    set_value(P + "//input[@placeholder='artist, title, genre…']", "ambient")
    click(P + "//button[normalize-space()='Search']")
    find(P + "//table//tr[1]//button[normalize-space()='Play on deck 1']", 90)
    title = js("const r = [...document.querySelectorAll(\"section[aria-label='Free music libraries'] tr\")].find(r => [...r.querySelectorAll('button')].some(b => b.textContent === 'Play on deck 1')); r.setAttribute('data-pick', 'w'); return r.querySelector('td').firstChild.textContent")
    shot("free-09-funkwhale")
    t0 = time.time()
    click(P + "//tr[@data-pick='w']//button[normalize-space()='Play on deck 1']")
    playing = wait(lambda: (lambda t: t if t and t["decks"][0]["playing"] and t["decks"][0].get("title") == title else None)(invoke("telemetry")), 240, 1)
    check("Funkwhale (open.audio, no account): Play on deck 1 plays the track", playing, f"{time.time() - t0:.1f}s, deck 1: {playing and playing['decks'][0].get('title')}")
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    try: invoke("set_funkwhale_pod", {"pod": "127.0.0.1"}); refused = False
    except RuntimeError: refused = True
    check("a local or IP pod address is refused", refused)
    nav("Settings")
    for n in ["freesound_api_key", "openverse_client_id", "openverse_client_secret", "europeana_api_key"]: invoke("delete_secret", {"name": n})
    check("keys removed from the keychain", not any(i["set"] for i in invoke("secrets_status")["items"]))

    errs = js("return window.__errs")
    check("no uncaught UI errors", not errs, "; ".join(errs or []))
except Exception as e:
    check("test ran to the end", False, repr(e)[:400])
    try: shot("free-error")
    except Exception: pass
finally:
    try: req("DELETE", S)
    except Exception: pass
    passed = sum(1 for r in results if r[1])
    print(f"\n{passed} passed, {len(results) - passed} failed")
    sys.exit(0 if results and passed == len(results) else 1)
