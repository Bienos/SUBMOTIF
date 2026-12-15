#!/usr/bin/env python3
"""Publishes built installers to the landing page. Reads each package, copies it to site/downloads/, measures it,
updates site/downloads.json and re-renders every platform-dependent part of site/index.html (the regions between
`<!-- gen:NAME -->` and `<!-- /gen:NAME -->`). Size, SHA-256, version and dependencies come from the file itself, so the page
can never show a number nobody measured, and macOS is only offered when a real .dmg has been added.

Usage:
  python3 -I tools/make_download_manifest.py <SUBMOTIF_x.y.z_amd64.deb | SUBMOTIF_x.y.z_aarch64.dmg | SUBMOTIF_x.y.z_x64-setup.exe> [...] [--built YYYY-MM-DD]
  python3 -I tools/make_download_manifest.py --check        # verify files, manifest and page agree; exit 1 if not
Options: --site DIR (default site). --built overrides the build date of the packages given (default: file date, UTC).
.deb metadata is read with dpkg-deb (Linux). A .dmg is checked for the UDIF 'koly' trailer. A setup .exe is checked for the
PE header and the NSIS ('NullsoftInst') signature; the CI job lists its contents with 7z.
"""
import argparse, datetime, hashlib, html, json, pathlib, re, shutil, subprocess, sys

ap = argparse.ArgumentParser()
ap.add_argument("packages", nargs="*")
ap.add_argument("--site", default="site")
ap.add_argument("--built")
ap.add_argument("--check", action="store_true")
a = ap.parse_args()
site = pathlib.Path(a.site)
mpath = site / "downloads.json"
e = html.escape

def die(msg):
    sys.exit(msg)

def human_date(iso):
    d = datetime.date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%B %Y')}"

def sha_size(path):
    data = path.read_bytes()
    return hashlib.sha256(data).hexdigest(), len(data)

def describe(pkg: pathlib.Path):
    """Facts about one package, taken from the file."""
    sha, size = sha_size(pkg)
    built = a.built or datetime.datetime.fromtimestamp(pkg.stat().st_mtime, datetime.timezone.utc).date().isoformat()
    datetime.date.fromisoformat(built)
    if pkg.suffix == ".deb":
        f = lambda n: subprocess.run(["dpkg-deb", "-f", str(pkg), n], check=True, capture_output=True, text=True).stdout.strip()
        contents = subprocess.run(["dpkg-deb", "-c", str(pkg)], check=True, capture_output=True, text=True).stdout
        for need in ("usr/bin/submotif-desktop", "usr/bin/submotif-analyze"):
            if need not in contents:
                die(f"refusing: {need} missing from {pkg.name}")
        return {"platform": "linux-x86_64", "kind": "deb", "version": f("Version"), "package": f("Package"), "depends": f("Depends"),
                "built": built, "name": pkg.name, "path": f"downloads/{pkg.name}", "bytes": size, "sha256": sha, "signed": False, "notarised": False}
    if pkg.suffix == ".dmg":
        m = re.fullmatch(r"SUBMOTIF_(\d+\.\d+\.\d+)_aarch64\.dmg", pkg.name)
        if not m:
            die(f"refusing: {pkg.name} is not named SUBMOTIF_<version>_aarch64.dmg (Apple silicon build)")
        with open(pkg, "rb") as fh:
            fh.seek(-512, 2)
            if fh.read(4) != b"koly":
                die(f"refusing: {pkg.name} does not end with a disk-image (UDIF) trailer")
        return {"platform": "macos-aarch64", "kind": "dmg", "version": m.group(1), "built": built, "name": pkg.name,
                "path": f"downloads/{pkg.name}", "bytes": size, "sha256": sha, "signed": False, "notarised": False}
    if pkg.suffix == ".exe":
        m = re.fullmatch(r"SUBMOTIF_(\d+\.\d+\.\d+)_x64-setup\.exe", pkg.name)
        if not m:
            die(f"refusing: {pkg.name} is not named SUBMOTIF_<version>_x64-setup.exe (64-bit Windows NSIS installer)")
        data = pkg.read_bytes()
        if data[:2] != b"MZ" or b"NullsoftInst" not in data:
            die(f"refusing: {pkg.name} is not a Windows (PE) NSIS installer")
        return {"platform": "windows-x86_64", "kind": "exe", "version": m.group(1), "built": built, "name": pkg.name,
                "path": f"downloads/{pkg.name}", "bytes": size, "sha256": sha, "signed": False}
    die(f"unsupported package type: {pkg.name}")

# ---------------------------------------------------------------- manifest
manifest = json.loads(mpath.read_text()) if mpath.exists() else {"product": "SUBMOTIF", "channel": "beta", "version": None, "files": []}

if not a.check:
    if not a.packages:
        die("give at least one package, or --check")
    for p in a.packages:
        pkg = pathlib.Path(p)
        if not pkg.is_file():
            die(f"not a file: {pkg}")
        info = describe(pkg)
        if manifest["version"] not in (None, info["version"]):
            die(f"version mismatch: manifest has {manifest['version']}, {pkg.name} is {info['version']}. Rebuild every platform for one version.")
        manifest["version"] = info["version"]
        manifest["files"] = [f for f in manifest["files"] if f["platform"] != info["platform"]] + [info]
        (site / "downloads").mkdir(parents=True, exist_ok=True)
        dest = site / "downloads" / pkg.name
        if not dest.exists() or dest.read_bytes() != pkg.read_bytes():
            shutil.copyfile(pkg, dest)
    manifest["files"].sort(key=lambda f: f["platform"])

version = manifest["version"]
files = {f["platform"]: f for f in manifest["files"]}
if not files:
    die("manifest has no files")
lin, mac, win = files.get("linux-x86_64"), files.get("macos-aarch64"), files.get("windows-x86_64")

# ---------------------------------------------------------------- regions
def mb(f): return f"{f['bytes'] / 1_000_000:.1f} MB"

def cmd(cid, text):
    return f'<div class="cmd"><code id="{cid}">{e(text)}</code><button class="copy" type="button" data-copy="{cid}" hidden>Copy</button></div>'

def deps_html(depends):
    return ", ".join(" or ".join(f"<code>{e(alt.strip())}</code>" for alt in dep.split("|")) for dep in depends.split(","))

def facts(f, needs_html):
    return (f'<dl class="facts">\n'
            f'            <div><dt>File</dt><dd><code>{e(f["name"])}</code></dd></div>\n'
            f'            <div><dt>Version</dt><dd>{e(f["version"])}, built {e(human_date(f["built"]))}</dd></div>\n'
            f'            <div><dt>SHA-256</dt><dd class="hash"><code id="sha-{f["kind"]}">{f["sha256"]}</code>'
            f'<button class="copy" type="button" data-copy="sha-{f["kind"]}" hidden>Copy</button></dd></div>\n'
            f'            <div><dt>Needs</dt><dd>{needs_html}</dd></div>\n'
            f'          </dl>')

def linux_card(f):
    return f'''<div class="card">
          <h3>SUBMOTIF {e(f["version"])} beta for Linux</h3>
          <p class="sub">64-bit Debian and Ubuntu package. Not signed.</p>
          <a class="btn" href="{e(f["path"])}" download>Download the .deb ({mb(f)})</a>
          {facts(f, deps_html(f["depends"]) + ". apt adds any that are missing.")}
          <div class="cmds">
            <h4>Check the download</h4>
            {cmd("c-sum-deb", "sha256sum " + f["name"])}
            <h4>Install</h4>
            {cmd("c-install", "sudo apt install ./" + f["name"])}
            <h4>Remove</h4>
            {cmd("c-remove", "sudo apt remove " + f["package"])}
          </div>
        </div>'''

def mac_card(f):
    return f'''<div class="card">
          <h3>SUBMOTIF {e(f["version"])} beta for macOS</h3>
          <p class="sub">For Macs with Apple silicon (M1 or newer). Not signed or notarised.</p>
          <a class="btn" href="{e(f["path"])}" download>Download the .dmg ({mb(f)})</a>
          {facts(f, "A Mac with Apple silicon. Intel Macs are not supported by this build.")}
          <div class="cmds">
            <h4>Check the download</h4>
            {cmd("c-sum-dmg", "shasum -a 256 " + f["name"])}
            <h4>Install</h4>
            <p class="step-note">Open the .dmg and drag SUBMOTIF into Applications.</p>
            <h4>First launch</h4>
            <p class="step-note">Because the app is not signed or notarised, macOS will refuse to open it at first. Control-click SUBMOTIF in Applications, choose Open, then Open again. If that option is missing, open System Settings, Privacy &amp; Security, and choose Open Anyway. Do this only for software you trust. We have not run this build on a Mac, so tell us if these steps differ on your version of macOS.</p>
            <h4>Remove</h4>
            <p class="step-note">Drag SUBMOTIF to the Bin. Your library stays in <code>~/Library/Application Support/app.submotif.desktop</code> until you delete that folder.</p>
          </div>
        </div>'''

def win_card(f):
    return f'''<div class="card">
          <h3>SUBMOTIF {e(f["version"])} beta for Windows</h3>
          <p class="sub">For 64-bit Windows 10 and 11. Not signed.</p>
          <a class="btn" href="{e(f["path"])}" download>Download the installer ({mb(f)})</a>
          {facts(f, "64-bit Windows 10 or 11 (Intel or AMD). Windows on ARM is not supported by this build. The installer fetches Microsoft's WebView2 runtime if it is missing.")}
          <div class="cmds">
            <h4>Check the download</h4>
            {cmd("c-sum-exe", "Get-FileHash " + f["name"])}
            <p class="step-note">Run that in PowerShell from the folder you downloaded to (it prints a SHA-256 by default) and compare it with the hash above.</p>
            <h4>Install</h4>
            <p class="step-note">Run the installer and follow the steps. It installs for your user and should not ask for administrator rights.</p>
            <h4>First launch</h4>
            <p class="step-note">Because the installer is not signed, Windows SmartScreen may show &ldquo;Windows protected your PC&rdquo;. Choose More info, then Run anyway. Do this only for software you trust. We have not run this build on Windows, so tell us if these steps differ on your version of Windows.</p>
            <h4>Remove</h4>
            <p class="step-note">Open Settings, Apps, Installed apps, find SUBMOTIF and choose Uninstall. Your library stays in <code>%APPDATA%\\app.submotif.desktop</code> until you delete that folder.</p>
          </div>
        </div>'''

def other_items():
    items = []
    if not mac:
        items.append("<li><strong>macOS</strong>No build yet. It needs a Mac to build, sign and notarise.</li>")
    if not win:
        items.append("<li><strong>Windows</strong>No installer yet. The code compiles, but nothing has run on Windows audio hardware.</li>")
    if mac and win:
        items.append("<li><strong>Intel Macs, Windows on ARM</strong>Not built in this beta. Build from source if you need them.</li>")
    items.append('<li><strong>From source</strong>The code is on <a href="https://github.com/Bienos/SUBMOTIF">GitHub</a>. Build steps for the desktop app are in <code>apps/desktop/README.md</code>.</li>')
    return "\n          ".join(items)

def r_downloads():
    cards = "\n        ".join(c for c in (linux_card(lin) if lin else None, mac_card(mac) if mac else None, win_card(win) if win else None) if c)
    data = ("Your library lives in the folder shown in Settings, under Data. Removing SUBMOTIF keeps it. Delete that folder to remove all SUBMOTIF data."
            if (mac or win) else "Your library lives in <code>~/.local/share/app.submotif.desktop</code>. Removing the package keeps it. Delete that folder to remove all SUBMOTIF data.")
    return f'''<div class="dl">
        <div class="cards">
        {cards}
        </div>
        <aside class="others" aria-labelledby="oth-h">
          <h3 id="oth-h">Other systems</h3>
          <ul>
          {other_items()}
          </ul>
          <p class="fine">{data}</p>
        </aside>
      </div>'''

def r_hero_cta():
    have = [(n, short) for n, short, f in (("Ubuntu and Debian", "Linux", lin), ("Macs with Apple silicon", "macOS", mac), ("64-bit Windows", "Windows", win)) if f]
    missing = [short for short, f in (("macOS", mac), ("Windows", win)) if not f]
    parts = ["for " + n for n, _ in have]
    who = parts[0] if len(parts) == 1 else f"{parts[0]}, and {parts[1]}" if len(parts) == 2 else f"{parts[0]}, {parts[1]}, and {parts[2]}"
    tail = ""
    if len(missing) == 1:
        tail = f" {missing[0]} is not ready yet."
    elif len(missing) == 2:
        tail = f" {missing[0]} and {missing[1]} builds are not ready yet."
    btn = f"Download for {have[0][1]}" if len(have) == 1 else "Download the beta"
    return f'<a class="btn" href="#download">{btn}</a>\n        <p class="note">Beta {who}.{tail}</p>'

def r_dl_intro():
    if mac and win:
        t = ("The Linux build installs cleanly and passes its end-to-end test. None of the builds has been tried with a real sound card, and we have not run the "
             'macOS or Windows builds on a real Mac or Windows PC. Read <a href="#status">where it stands</a> before you rely on any of them for a gig.')
    elif mac or win:
        other, machine = ("macOS", "Mac") if mac else ("Windows", "Windows PC")
        t = (f"The Linux build installs cleanly and passes its end-to-end test. Neither build has been tried with a real sound card, and we have not run the {other} build on a {machine}. "
             'Read <a href="#status">where it stands</a> before you rely on either for a gig.')
    else:
        t = ("This beta is built, installs cleanly and passes its end-to-end test, but it has only run on a machine without a sound card. "
             'Read <a href="#status">where it stands</a> before you rely on it for a gig.')
    return f'<p class="intro">{t}</p>'

def r_ledger_unproven_extra():
    items = []
    if mac:
        items.append("<li><strong>The macOS build.</strong> It is compiled on a macOS build server, which also runs the engine and library tests. "
                     "Nobody here has opened the app on a Mac, and Core Audio output is untested.</li>")
    if win:
        items.append("<li><strong>The Windows build.</strong> It is compiled and packaged on a Windows build server, which also runs the engine and library tests. "
                     "Nobody here has installed or opened it on Windows, and Windows audio output is untested.</li>")
    return "\n          ".join(items)

def r_ledger_missing():
    items = []
    if mac and win:
        items.append("<li><strong>Signed packages.</strong> The .deb has no signature. The .dmg is not signed or notarised, so macOS warns before it opens. The Windows installer is not signed, so SmartScreen may warn.</li>")
    elif mac:
        items.append("<li><strong>Windows.</strong> The code builds and passes its build tests. There is no installer yet, and nothing has run on Windows hardware.</li>")
        items.append("<li><strong>Signed packages.</strong> The .deb has no signature. The .dmg is not signed or notarised, so macOS warns before it opens.</li>")
    elif win:
        items.append("<li><strong>macOS.</strong> The code builds and passes its build tests. There is no installer yet, and nothing has run on a Mac.</li>")
        items.append("<li><strong>Signed packages.</strong> The .deb has no signature. The Windows installer is not signed, so SmartScreen may warn.</li>")
    else:
        items.append("<li><strong>macOS and Windows.</strong> The code builds and passes its build tests on both. There is no installer yet, and nothing has run on a Mac or on Windows hardware.</li>")
        items.append("<li><strong>A signed package.</strong> The .deb has no signature.</li>")
    items.append("<li><strong>A final icon and name.</strong> The app icon is a placeholder, and SUBMOTIF is a provisional name.</li>")
    items.append("<li><strong>Streaming services.</strong> SUBMOTIF does not connect to any. Each one needs the provider's agreement first.</li>")
    return "\n          ".join(items)

REGIONS = {"hero-cta": r_hero_cta, "dl-intro": r_dl_intro, "downloads": r_downloads,
           "ledger-unproven-extra": r_ledger_unproven_extra, "ledger-missing": r_ledger_missing}

page = site / "index.html"
text = page.read_text(encoding="utf-8")
new = text
for name, fn in REGIONS.items():
    pat = re.compile(rf"(<!-- gen:{name} -->).*?(<!-- /gen:{name} -->)", re.S)
    if not pat.search(new):
        die(f"region {name} not found in index.html")
    body = fn()
    new = pat.sub(lambda m: f"{m.group(1)}\n{body}\n{m.group(2)}" if body else f"{m.group(1)}\n{m.group(2)}", new)
mtext = json.dumps(manifest, indent=2) + "\n"

if a.check:
    problems = []
    for f in manifest["files"]:
        p = site / f["path"]
        if not p.is_file():
            problems.append(f"{p} is missing"); continue
        sha, size = sha_size(p)
        if (sha, size) != (f["sha256"], f["bytes"]):
            problems.append(f"{p} differs from the manifest")
    if new != text:
        problems.append("index.html is out of step with the manifest")
    if problems:
        print("CHECK FAILED:\n  " + "\n  ".join(problems)); sys.exit(1)
    print("page, manifest and files agree:", ", ".join(f["name"] for f in manifest["files"])); sys.exit(0)

mpath.write_text(mtext, encoding="utf-8")
page.write_text(new, encoding="utf-8")
for f in manifest["files"]:
    print(f'{f["name"]}  {f["bytes"]} bytes  sha256 {f["sha256"]}')
print(f"wrote {mpath} and regenerated {', '.join(REGIONS)} in {page}")
