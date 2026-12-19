#!/usr/bin/env python3
"""Software bill of materials + licence review for the SUBMOTIF desktop application (phase 09).

Inputs (all local, no network beyond cargo's own registry cache):
  * Rust: `cargo metadata` of apps/desktop/src-tauri per target platform; only packages reachable
    from the app through *normal* dependencies are shipped (build-only tools are listed separately).
  * npm: apps/desktop/package-lock.json, non-dev packages (bundled into the web UI).
  * Vendored C/C++: third_party/ and the SQLite amalgamation bundled by rusqlite.
Outputs (in --out, default SBOM/):
  sbom.json           CycloneDX 1.5 JSON (components, licences, scope, platform)
  LICENCE_REVIEW.md   policy result per licence + every component that is not plainly permissive
  THIRD_PARTY_NOTICES.txt  licence texts found for shipped components (for distribution)
Exit status 1 if any shipped component is BLOCKED by policy.

Usage: python3 tools/sbom.py [--out SBOM]
"""
import argparse, glob, json, os, re, subprocess, sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, "apps", "desktop")
TARGETS = {"linux-x86_64": "x86_64-unknown-linux-gnu", "macos-arm64": "aarch64-apple-darwin"}

ALLOW = {"MIT", "MIT-0", "Apache-2.0", "Apache-2.0 WITH LLVM-exception", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib",
         "Unicode-3.0", "Unicode-DFS-2016", "0BSD", "CC0-1.0", "Unlicense", "BSL-1.0", "Public-Domain", "BlueOak-1.0.0",
         "CDLA-Permissive-2.0"}  # permissive data licence (CA root list); notice is shipped
REVIEW = {"MPL-2.0", "LGPL-2.1", "LGPL-2.1-or-later", "LGPL-3.0", "OpenSSL", "Python-2.0", "CC-BY-4.0"}
BLOCK_PREFIX = ("GPL", "AGPL", "SSPL", "CC-BY-NC", "BUSL")


def norm(expr):
    if not expr:
        return ""
    e = expr.replace("/", " OR ").strip()
    return re.sub(r"\s+", " ", e)


def classify(expr):
    """allow / review / block for an SPDX-ish expression (OR = any acceptable branch, AND = all)."""
    e = norm(expr)
    if not e:
        return "block", "no licence declared"
    def one(term):
        t = term.strip().strip("()")
        if t in ALLOW: return "allow"
        if t.startswith(BLOCK_PREFIX) and "LGPL" not in t: return "block"
        if t in REVIEW or t.startswith("LGPL"): return "review"
        return "review"
    rank = {"allow": 0, "review": 1, "block": 2}
    best = None
    for alt in re.split(r"\bOR\b", e):
        parts = [one(p) for p in re.split(r"\bAND\b", alt)]
        worst = max(parts, key=lambda x: rank[x])
        if best is None or rank[worst] < rank[best]:
            best = worst
    return best, e


def cargo_graph(target):
    out = subprocess.run(["cargo", "metadata", "--format-version", "1", "--filter-platform", target],
                         cwd=os.path.join(APP, "src-tauri"), capture_output=True, text=True, check=True).stdout
    meta = json.loads(out)
    pkgs = {p["id"]: p for p in meta["packages"]}
    nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
    root = meta["resolve"]["root"]
    def reach(kinds):
        seen, stack = set(), [root]
        while stack:
            i = stack.pop()
            if i in seen: continue
            seen.add(i)
            for d in nodes[i]["deps"]:
                if any((k["kind"] or "normal") in kinds for k in d["dep_kinds"]):
                    stack.append(d["pkg"])
        return seen
    shipped = reach({"normal"})
    everything = reach({"normal", "build"})
    return pkgs, shipped, everything - shipped


def licence_texts(manifest_dir, limit=40000):
    files = sorted(set(glob.glob(os.path.join(manifest_dir, "LICEN[CS]E*")) + glob.glob(os.path.join(manifest_dir, "COPYING*"))
                       + glob.glob(os.path.join(manifest_dir, "license*")) + glob.glob(os.path.join(manifest_dir, "NOTICE*"))))
    texts = []
    for f in files:
        if os.path.isfile(f):
            try: texts.append((os.path.basename(f), open(f, encoding="utf-8", errors="replace").read()[:limit]))
            except OSError: pass
    return texts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(ROOT, "SBOM"))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    comps, notices, build_only = {}, {}, {}
    own = {"submotif-desktop", "submotif_host"}

    for plat, target in TARGETS.items():
        pkgs, shipped, build = cargo_graph(target)
        for pid in shipped:
            p = pkgs[pid]
            if p["name"] in own: continue
            key = ("cargo", p["name"], p["version"])
            c = comps.setdefault(key, {"type": "library", "name": p["name"], "version": p["version"], "licence": p.get("license") or "",
                                       "purl": f"pkg:cargo/{p['name']}@{p['version']}", "platforms": [], "source": "crates.io", "scope": "required"})
            c["platforms"].append(plat)
            if key not in notices:
                notices[key] = licence_texts(os.path.dirname(p["manifest_path"]))
        for pid in build:
            p = pkgs[pid]
            build_only[(p["name"], p["version"])] = p.get("license") or ""

    lock = json.load(open(os.path.join(APP, "package-lock.json")))
    for path, p in lock.get("packages", {}).items():
        if not path or p.get("dev") or p.get("devOptional"): continue
        name = path.split("node_modules/")[-1]
        key = ("npm", name, p.get("version", "?"))
        comps[key] = {"type": "library", "name": name, "version": p.get("version", "?"), "licence": p.get("license") or "",
                      "purl": f"pkg:npm/{name}@{p.get('version', '?')}", "platforms": list(TARGETS), "source": "npm (bundled UI)", "scope": "required"}
        notices[key] = licence_texts(os.path.join(APP, path))

    tp = os.path.join(ROOT, "third_party")
    vendored = [
        ("miniaudio", "0.11.26", "Unlicense OR MIT-0", os.path.join(tp, "miniaudio")),
        ("signalsmith-stretch", "a670068 (recorded 1.4.0; header constant 1.3.2)", "MIT", os.path.join(tp, "signalsmith-stretch")),
        ("signalsmith-linear", "0.6.4 (de55e6a)", "MIT", os.path.join(tp, "signalsmith-stretch", "signalsmith-linear")),
    ]
    sqlite_dir = next(iter(sorted(glob.glob(os.path.expanduser("~/.cargo/registry/src/*/libsqlite3-sys-*/sqlite3")))), None)
    sqlite_ver = "?"
    if sqlite_dir:
        m = re.search(r'#define SQLITE_VERSION\s+"([^"]+)"', open(os.path.join(sqlite_dir, "sqlite3.h"), errors="replace").read())
        sqlite_ver = m.group(1) if m else "?"
    vendored.append(("SQLite (amalgamation via libsqlite3-sys, bundled)", sqlite_ver, "Public-Domain", sqlite_dir or ""))
    for name, ver, lic, d in vendored:
        key = ("vendored", name, ver)
        comps[key] = {"type": "library", "name": name, "version": ver, "licence": lic, "purl": f"pkg:generic/{name}@{ver}",
                      "platforms": list(TARGETS), "source": "vendored source", "scope": "required"}
        notices[key] = licence_texts(d) if d and os.path.isdir(d) else []
    if not notices[("vendored", "miniaudio", "0.11.26")]:
        hdr = os.path.join(tp, "miniaudio", "miniaudio.h")
        if os.path.exists(hdr):
            txt = open(hdr, errors="replace").read()
            i = txt.find("This software is available as a choice of the following licenses")
            notices[("vendored", "miniaudio", "0.11.26")] = [("miniaudio.h (licence section)", txt[i:i + 3000] if i >= 0 else "")]
    system = [
        ("WebKitGTK 4.1 / GTK 3 / GLib (Linux, system, dynamically linked, not bundled)", "LGPL-2.1-or-later"),
        ("libasound / ALSA (Linux, system, dynamically linked via midir/alsa-sys and miniaudio runtime load)", "LGPL-2.1-or-later"),
        ("WKWebView / CoreAudio / CoreMIDI (macOS system frameworks)", "Apple system frameworks (OS licence)"),
    ]

    # Research-only components: listed for traceability, never shipped (ADR-056). The guard
    # fails the run if any release build input references the experimental tree.
    research = []
    exp = os.path.join(ROOT, "experimental")
    for req in sorted(glob.glob(os.path.join(exp, "*", "requirements.txt"))):
        for line in open(req):
            line = line.split("#")[0].strip()
            if "==" in line: research.append((os.path.relpath(req, ROOT), *line.split("==", 1)))
    for mj in sorted(glob.glob(os.path.join(exp, "*", "models.json"))):
        m = json.load(open(mj))
        research.append((os.path.relpath(mj, ROOT), m["name"] + " (model weights)", m["revision"][:12] + f"; {m['weights_licence']}; export {m['export_licence']}"))
    leaks = []
    for d in ("host", "engine", os.path.join("apps", "desktop")):
        for dp, dns, fns in os.walk(os.path.join(ROOT, d)):
            dns[:] = [x for x in dns if x not in ("target", "build", "node_modules", "dist", "gen", "binaries")]
            for fn in fns:
                if fn.endswith((".rs", ".toml", ".json", ".ts", ".tsx", ".cpp", ".h", ".txt", ".sh")):
                    fp = os.path.join(dp, fn)
                    if "experimental/" in open(fp, errors="replace").read(): leaks.append(os.path.relpath(fp, ROOT))
    leaks += [c["name"] for c in comps.values() if c["name"] in ("onnxruntime", "ort", "ort-sys", "onnxruntime-web", "onnxruntime-node")]
    # Licensed replica skins of third-party products must never reach a release frontend without recorded
    # licences (COMMERCIAL/LICENSED_SKINS.md): the built app bundle must not contain them or their names.
    dist = os.path.join(APP, "dist", "assets")
    if os.path.isdir(dist):
        marks = ("CDJ-3000X", "CDJ-2000NXS2", "DJM-A9", "DJM-V10", "DJM-900NXS2", "DJM-S11", "XONE:96", "XONE:92", "MODEL 1",
                 "SL-1200MK7", "SC6000", "DDJ-FLX", "XDJ-RX3", "OPUS-QUAD", "MIXSTREAM", "KONTROL S4", "licensed skin")
        # Owner exception (19 Dec 2026, ADR-069 addenda 2–4): Pioneer DJ / AlphaTheta units — landing hero and Booth —
        # ship in every build, all from ONE chunk "pioneer-*" (vite.config.ts manualChunks). Only Pioneer DJ marks, only
        # in that chunk; any other manufacturer's replica, a licensed-* chunk, or these names elsewhere still fail.
        # Reported on every run: a release blocker until Pioneer DJ / AlphaTheta give written permission.
        pioneer_ok = ("CDJ-3000X", "CDJ-2000NXS2", "DJM-A9", "DJM-V10", "DJM-900NXS2", "DJM-S11", "DDJ-FLX", "XDJ-RX3", "OPUS-QUAD")
        for fn in os.listdir(dist):
            if fn.startswith("licensed-"): leaks.append(f"apps/desktop/dist/assets/{fn} (licensed skin chunk)"); continue
            txt = open(os.path.join(dist, fn), errors="replace").read()
            pio = fn.startswith("pioneer-")
            for m in marks:
                if m in txt and not (pio and m in pioneer_ok): leaks.append(f"apps/desktop/dist/assets/{fn} contains '{m}'")
            if pio: print(f"OWNER EXCEPTION: {fn} ships Pioneer DJ replica units (landing hero + Booth) — release blocker until licensed (COMMERCIAL/LICENSED_SKINS.md)")

    # ---------------------------------------------------------------- classify + write
    rows, counts, blocked = [], {"allow": 0, "review": 0, "block": 0}, []
    for key, c in sorted(comps.items(), key=lambda kv: (kv[0][0], kv[0][1].lower())):
        cls, e = classify(c["licence"])
        c["policy"] = cls
        counts[cls] += 1
        if cls != "allow": rows.append((key[0], c["name"], c["version"], e or "(none)", cls, ", ".join(sorted(set(c["platforms"])))))
        if cls == "block": blocked.append(c["name"])

    bom = {"bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1,
           "metadata": {"timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "component": {"type": "application", "name": "SUBMOTIF (provisional name)", "version": "0.1.0"},
                        "tools": [{"name": "tools/sbom.py"}]},
           "components": [{"type": c["type"], "name": c["name"], "version": c["version"], "purl": c["purl"],
                           "licenses": [{"expression": norm(c["licence"]) or "NOASSERTION"}],
                           "properties": [{"name": "submotif:source", "value": c["source"]}, {"name": "submotif:policy", "value": c["policy"]},
                                          {"name": "submotif:platforms", "value": ",".join(sorted(set(c["platforms"])))}]}
                          for c in comps.values()]}
    json.dump(bom, open(os.path.join(a.out, "sbom.json"), "w"), indent=1)

    with open(os.path.join(a.out, "LICENCE_REVIEW.md"), "w") as f:
        f.write("# Licence review (generated by tools/sbom.py — do not edit by hand)\n\n")
        f.write(f"Shipped components: {len(comps)} — allowed {counts['allow']}, needs review {counts['review']}, blocked {counts['block']}.\n")
        f.write("Policy: permissive licences allowed; weak copyleft / unusual licences need review; GPL/AGPL/noncommercial/none blocked. "
                "An `A OR B` choice counts as its most permissive branch (the distributor elects it). This is an engineering "
                "inventory, not legal advice; counsel review remains a release gate.\n\n")
        f.write("## Components that are not plainly permissive\n\n| Ecosystem | Component | Version | Licence | Policy | Platforms |\n|---|---|---|---|---|---|\n")
        for r in rows: f.write("| " + " | ".join(r) + " |\n")
        if not rows: f.write("| – | none | | | | |\n")
        miss = sorted(f"{c['name']} {c['version']} ({norm(c['licence'])})" for k, c in comps.items() if not notices.get(k) and c["policy"] != "block")
        f.write(f"\n## Licence text not included in the package ({len(miss)})\n\nThe identifier is declared but no licence file ships with the package. "
                "Before distribution, add the upstream licence text with its copyright line to THIRD_PARTY_NOTICES (do not synthesise one).\n\n")
        for m in miss: f.write(f"- {m}\n")
        f.write("\n## System libraries (not distributed by us)\n\n")
        for n, l in system: f.write(f"- {n}: {l}\n")
        f.write("\n## Research-only (excluded from release builds, ADR-056)\n\n")
        for src, n, v in research: f.write(f"- {n} {v} — `{src}`\n")
        f.write(f"\nRelease-exclusion guard: {'PASS' if not leaks else 'FAIL ' + ', '.join(leaks)}\n")
        f.write(f"\n## Build-time only (compilers, build scripts; not shipped)\n\n{len(build_only)} crates, e.g. " +
                ", ".join(sorted(f"{n} {v}" for n, v in build_only)[:12]) + " …\n")
    with open(os.path.join(a.out, "THIRD_PARTY_NOTICES.txt"), "w") as f:
        f.write("SUBMOTIF (provisional name) — third-party notices\nGenerated by tools/sbom.py. Licence texts as shipped by each component.\n\n")
        missing = 0
        for key, c in sorted(comps.items(), key=lambda kv: kv[0][1].lower()):
            f.write("=" * 78 + f"\n{c['name']} {c['version']} — {norm(c['licence']) or 'NOASSERTION'} ({c['source']})\n" + "=" * 78 + "\n")
            texts = notices.get(key) or []
            if not texts:
                missing += 1
                f.write("(no licence file in the package; licence identifier above as declared)\n\n")
            for fn, t in texts: f.write(f"--- {fn} ---\n{t.strip()}\n\n")
    print(f"components {len(comps)}: allow {counts['allow']} review {counts['review']} block {counts['block']}; build-only {len(build_only)}")
    for r in rows: print("  ", " | ".join(r))
    print(f"research-only {len(research)} (excluded); release-exclusion guard {'PASS' if not leaks else 'FAIL'}")
    if leaks:
        print("RESEARCH LEAK:", ", ".join(leaks)); return 1
    if blocked:
        print("BLOCKED:", ", ".join(blocked)); return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
