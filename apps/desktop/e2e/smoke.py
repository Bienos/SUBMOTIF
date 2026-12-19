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

try:
    js("window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', e => window.__errs.push(String(e.reason && e.reason.message || e.reason)));")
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
    nav("Transition lab")
    find(f"//label[contains(.,'Incoming')]//select/option[@value='{ids['Beta']}']")
    set_value("//label[contains(.,'Outgoing')]//select", ids["Alpha"])
    set_value("//label[contains(.,'Incoming')]//select", ids["Beta"])
    find("//button[normalize-space()='Propose' and not(@disabled)]")
    click("//button[normalize-space()='Propose']")
    find("//table//td[normalize-space()='Bass exchange' or normalize-space()='Extended blend']", 60)
    click("(//table[contains(@class,'data')]//tbody/tr)[1]/td[1]")
    find("//button[normalize-space()='▶ Play from lead-in']", 120)
    click("//button[normalize-space()='▶ Play from lead-in']")
    tel = wait(lambda: (lambda t: t if t.get("preview_playing") else None)(invoke("telemetry")), 10, 0.2)
    check("rendered preview plays", tel and tel["preview_position_s"] > 0, f"pos {tel and tel['preview_position_s']:.2f}s")
    shot("04-transition-lab")
    invoke("audition_stop")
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

    nav("Set")
    set_value("//input[@aria-label='New project name']", "Smoke set")
    click("//button[normalize-space()='Create']")
    find("//h1[normalize-space()='Smoke set']")
    set_value("//label[contains(.,'Length (min)')]//input", 10)
    set_value("//label[contains(.,'± tolerance (min)')]//input", 2)
    find(f"//label[contains(.,'Opening track')]//select/option[@value='{ids['Alpha']}']")
    set_value("//label[contains(.,'Opening track')]//select", ids["Alpha"])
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

    # ---- groove sketch (ADR-111): play, change one part, A/B at the same position, keep, undo; the set is untouched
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
    find("//section[@aria-label='Deck 1']//*[contains(., 'Gamma')]", 30)
    click("//section[@aria-label='Deck 1']//button[@aria-label='Play']")
    p0 = invoke("telemetry")["decks"][0]["position_s"]
    time.sleep(1.5)
    tel = invoke("telemetry")
    check("deck plays on engine clock", tel["decks"][0]["playing"] and tel["decks"][0]["position_s"] - p0 > 1.0, f"{tel['decks'][0]['position_s'] - p0:.2f}s advanced")
    click("//section[@aria-label='Deck 1']//button[normalize-space()='Key lock']")
    kl = wait(lambda: (lambda d: d if d["keylock"] and d["playing"] else None)(invoke("telemetry")["decks"][0]), 5, 0.2)
    check("key lock engages on a playing deck", kl, kl and f"{kl['keylock_latency_ms']:.0f} ms look-ahead")
    # hardware deck behaviour: loop IN/OUT, hot cue pad set + jump, jog scratch on a paused deck (real pointer input)
    deck1 = "//section[@aria-label='Deck 1']"
    click(deck1 + "//button[normalize-space()='IN']")
    time.sleep(1.5)
    click(deck1 + "//button[normalize-space()='OUT']")
    lp = wait(lambda: (lambda d: d if d["loop_active"] else None)(invoke("telemetry")["decks"][0]), 5, 0.2)
    check("deck loop IN/OUT sets a manual loop", lp and 1.0 < lp["loop_end_s"] - lp["loop_start_s"] < 2.5, lp and f"{lp['loop_end_s'] - lp['loop_start_s']:.2f} s loop")
    click(deck1 + "//button[normalize-space()='EXIT']")
    click(deck1 + "//button[@aria-label='Set hot cue A']")
    hc = wait(lambda: [c for c in invoke("track_detail", {"id": ids["Gamma"]})["cues"] if c["hotcue_slot"] == 0], 5, 0.2)
    invoke("transport", {"deck": 0, "command": {"action": "seek", "frame": 0}})
    time.sleep(0.5)
    click(deck1 + "//button[starts-with(@aria-label, 'Hot cue A')]")
    time.sleep(0.4)
    dd = invoke("telemetry")["decks"][0]
    check("hot cue pad A stores a cue and jumps back to it", hc and dd["position_frames"] >= hc[0]["frame"] - 1 and dd["position_frames"] - hc[0]["frame"] < 48000,
          hc and f"cue {hc[0]['frame'] / 44100:.2f}s, now {dd['position_s']:.2f}s")
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    time.sleep(0.4)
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
    time.sleep(0.5)
    dj = invoke("telemetry")["decks"][0]
    check("jog scratch moves a paused deck forward and leaves it paused", dj["position_s"] - p_before > 0.2 and not dj["playing"],
          f"moved {dj['position_s'] - p_before:+.2f}s, playing {dj['playing']}")
    invoke("transport", {"deck": 0, "command": {"action": "play", "quantize": False}})
    time.sleep(0.5)
    click(deck1 + "//button[@aria-label='Slip']")
    click(deck1 + "//button[@aria-label='Reverse']")
    r0 = invoke("telemetry")["decks"][0]
    time.sleep(1.0)
    r1 = invoke("telemetry")["decks"][0]
    click(deck1 + "//button[@aria-label='Reverse']")
    time.sleep(0.3)
    r2 = invoke("telemetry")["decks"][0]
    click(deck1 + "//button[@aria-label='Slip']")
    check("REV plays backwards; with SLIP it resumes where playback would have been",
          r1["reverse"] and r1["slip_active"] and r1["position_s"] < r0["position_s"] - 0.5 and r2["position_s"] > r0["position_s"] + 0.8 and not r2["reverse"],
          f"{r0['position_s']:.2f}s → reversed to {r1['position_s']:.2f}s → resumed at {r2['position_s']:.2f}s")
    click("//button[@aria-label='Jump forward 16 beats']")
    lo = find("//*[@aria-label='Low' and @role='slider']")
    req("POST", S + f"/element/{eid(lo)}/click", {})
    js("document.querySelector('[aria-label=\"Low\"][role=slider]').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}))")
    shot("08-booth")
    click("//section[@aria-label='Deck 1']//button[@aria-label='Pause']")
    click("//*[@aria-label='Number of decks']//button[normalize-space()='4 decks']")
    find("//section[@aria-label='Deck 4']")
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
    click("//section[@aria-label='Deck 3']//button[@aria-label='Pause']")
    wait(lambda: not any(d["playing"] for d in invoke("telemetry")["decks"]), 5)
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
    set_value("//section[@aria-label='Taste profile']//label[contains(., 'Filter-assisted')]//select", "avoid")
    assert wait(lambda: ["filter_out", "avoid"] in invoke("get_profile")["profile"]["recipes"], 5), "filter-assisted avoided"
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
    time.sleep(0.3)
    try:
        invoke("restore_backup", {"path": bk}); refused = False
    except RuntimeError as e:
        refused = "stop all decks" in str(e)
    check("restore refused while a deck is playing", refused)
    invoke("transport", {"deck": 0, "command": {"action": "pause"}})
    time.sleep(0.3)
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
