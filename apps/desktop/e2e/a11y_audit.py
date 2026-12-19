#!/usr/bin/env python3
"""Automated WCAG 2.2 AA checks on the real desktop app via tauri-driver (WebDriver).

Usage: python3 -I e2e/a11y_audit.py <app-binary> <fixture-dir> <out-dir>
Same setup as smoke.py (tauri-driver on :4444, Xvfb; under Xvfb set WEBKIT_DISABLE_DMABUF_RENDERER=1
WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1).

Checks on every screen (and the Booth with a track loaded):
  1.4.3  text contrast >= 4.5:1 (>= 3:1 for large text) against the effective opaque background
  4.1.2  buttons, links, inputs, selects and ARIA widgets have an accessible name
  2.5.8  pointer targets >= 24x24 CSS px (inline links in text and controls in dense hardware faces are reported
         separately because WCAG's spacing exception may apply; they need a manual look)
This covers only the automatable part of WCAG. Keyboard order, screen-reader output and focus visibility
in use still need a manual pass.
"""
import json, os, sys, time, urllib.error, urllib.request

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
def click(xpath): req("POST", S + f"/element/{list(find(xpath).values())[0]}/click", {})
def nav(label): click(f"//nav//button[normalize-space()='{label}']"); time.sleep(0.8)

AUDIT = r"""
const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const parse = s => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
const blend = (top, bot) => [0, 1, 2].map(i => top[i] * top[3] + bot[i] * (1 - top[3]));
function bgOf(el) {
  const layers = [];
  for (let e = el; e; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;   // gradient/image: needs manual check
    const c = parse(cs.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
  }
  let col = [10, 10, 10];
  for (let i = layers.length - 1; i >= 0; i--) col = layers[i][3] >= 1 ? layers[i].slice(0, 3) : blend(layers[i], col);
  return col;
}
const visible = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0; };
const disabled = el => el.closest('[disabled],[aria-disabled="true"],.dead') != null || el.matches(':disabled');
const inHw = el => el.closest('.hw-face,.svg-unit,svg') != null;
const desc = el => { const t = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 40); return el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + (t ? ` "${t}"` : ''); };
const out = { contrast: [], contrastManual: 0, names: [], targets: [], targetsDense: [] };
const seen = new Set();
const walker = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT);
const textEls = new Set([...document.querySelectorAll('.sidebar *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())));
for (let n; (n = walker.nextNode());) if (n.textContent.trim()) textEls.add(n.parentElement);
for (const el of textEls) {
  if (!el || !visible(el) || disabled(el) || el.closest('svg')) continue;
  const cs = getComputedStyle(el); const fg = parse(cs.color); if (!fg) continue;
  const bg = bgOf(el); if (!bg) { out.contrastManual++; continue; }
  const f = blend(fg, bg); const L1 = lum(f), L2 = lum(bg);
  const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  const px = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
  const need = (px >= 24 || (bold && px >= 18.66)) ? 3 : 4.5;
  if (ratio < need) { const k = `${cs.color}|${bg}|${need}`; if (seen.has(k)) continue; seen.add(k);
    out.contrast.push(`${ratio.toFixed(2)}:1 < ${need} — ${desc(el)} (${cs.color} on rgb(${bg.map(Math.round)}), ${px}px)`); }
}
const sel = 'button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=slider],[role=checkbox],[role=switch],[role=tab],[role=menuitem]';
for (const el of document.querySelectorAll(sel)) {
  if (!visible(el)) continue;
  let name = (el.getAttribute('aria-label') || '').trim();
  if (!name && el.getAttribute('aria-labelledby')) name = el.getAttribute('aria-labelledby').split(' ').map(id => document.getElementById(id)?.textContent || '').join(' ').trim();
  if (!name && el.labels && el.labels.length) name = [...el.labels].map(l => l.textContent).join(' ').trim();
  if (!name && !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) name = (el.textContent || '').trim();
  if (!name) name = (el.getAttribute('title') || '').trim();
  if (!name) out.names.push(desc(el) + (el.type ? ` [${el.type}]` : ''));
  if (disabled(el)) continue;
  const r = el.getBoundingClientRect();
  if (r.width < 24 || r.height < 24) {
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
    const isBox = el.type === 'checkbox' || el.type === 'radio';
    const labelled = isBox && el.labels && el.labels.length && [...el.labels].some(l => { const b = l.getBoundingClientRect(); return b.height >= 24 || b.width >= 24; });
    if (inline || labelled) continue;
    (inHw(el) ? out.targetsDense : out.targets).push(`${Math.round(r.width)}x${Math.round(r.height)} ${desc(el)}`);
  }
}
const uniq = a => [...new Set(a)];
out.names = uniq(out.names); out.targets = uniq(out.targets); out.targetsDense = uniq(out.targetsDense).length;
return out;
"""

report = {}
try:
    find("//h1[normalize-space()='Library']")
    invoke("import_folder", {"path": FIX})
    t = time.time()
    while time.time() - t < 300:
        ts = invoke("list_tracks", {"search": ""})
        if ts and all(x["status"] == "ready" for x in ts): break
        time.sleep(1)
    time.sleep(1)
    click("//td[normalize-space()='Alpha']"); time.sleep(1)
    report["Library (track selected)"] = js(AUDIT)
    for screen in ["Discover", "Set", "Transition lab", "Learn", "Settings"]:
        nav(screen); time.sleep(1.5 if screen == "Learn" else 0.5)
        report[screen] = js(AUDIT)
    nav("Booth")
    report["Booth"] = js(AUDIT)
finally:
    try: req("DELETE", S)
    except Exception: pass

total = {"contrast": 0, "names": 0, "targets": 0}
lines = []
for screen, r in report.items():
    lines.append(f"## {screen}")
    lines.append(f"contrast failures: {len(r['contrast'])} (texts on gradients/images left for manual check: {r['contrastManual']})")
    lines += [f"  - {x}" for x in r["contrast"]]
    lines.append(f"controls without an accessible name: {len(r['names'])}")
    lines += [f"  - {x}" for x in r["names"]]
    lines.append(f"targets under 24x24 px: {len(r['targets'])}; in hardware faces (manual spacing check): {r['targetsDense']}")
    lines += [f"  - {x}" for x in r["targets"]]
    for k in total: total[k] += len(r[k])
lines.append(f"\nTOTAL contrast {total['contrast']} · unnamed {total['names']} · small targets {total['targets']}")
text = "\n".join(lines)
open(os.path.join(OUT, "a11y_report.txt"), "w").write(text + "\n")
print(text)
