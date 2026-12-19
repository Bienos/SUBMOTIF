#!/usr/bin/env python3
"""Publishes built installers to the landing page. Reads each package, copies it to site/downloads/, measures it,
updates site/downloads.json and re-renders every platform-dependent part of the English page (site/index.html) and the Polish page
(site/pl/index.html): the regions between `<!-- gen:NAME -->` and `<!-- /gen:NAME -->`. Size, SHA-256, version and dependencies come
from the file itself, so the page can never show a number nobody measured, and macOS or Windows is only offered when a real
installer has been added. Linux is not offered (ADR-081).

Usage:
  python3 -I tools/make_download_manifest.py <SUBMOTIF_x.y.z_aarch64.dmg | SUBMOTIF_x.y.z_x64-setup.exe> [...] [--built YYYY-MM-DD]
  python3 -I tools/make_download_manifest.py                # no package: re-render both pages from the manifest
  python3 -I tools/make_download_manifest.py --check        # verify files, manifest and pages agree; exit 1 if not
Options: --site DIR (default site). --built overrides the build date of the packages given (default: file date, UTC).
A .dmg is checked for the UDIF 'koly' trailer, a Windows setup .exe for the MZ header and the NSIS marker.
"""
import argparse, datetime, hashlib, html, json, pathlib, re, shutil, sys

ap = argparse.ArgumentParser()
ap.add_argument("packages", nargs="*")
ap.add_argument("--site", default="site")
ap.add_argument("--built")
ap.add_argument("--check", action="store_true")
ap.add_argument("--notarised", action="store_true",
                help="mark the .dmg given in this run as Developer ID signed AND notarised by Apple. Only after you have checked it on a Mac or in the build log (spctl accepted, source=Notarized Developer ID); the page then drops its macOS warnings.")
a = ap.parse_args()
if a.notarised and not any(x.endswith(".dmg") for x in a.packages):
    sys.exit("--notarised needs the .dmg in the same run")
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
    if pkg.suffix == ".dmg":
        m = re.fullmatch(r"SUBMOTIF_(\d+\.\d+\.\d+)_aarch64\.dmg", pkg.name)
        if not m:
            die(f"refusing: {pkg.name} is not named SUBMOTIF_<version>_aarch64.dmg (Apple silicon build)")
        with open(pkg, "rb") as fh:
            fh.seek(-512, 2)
            if fh.read(4) != b"koly":
                die(f"refusing: {pkg.name} does not end with a disk-image (UDIF) trailer")
        return {"platform": "macos-aarch64", "kind": "dmg", "version": m.group(1), "built": built, "name": pkg.name,
                "path": f"downloads/{pkg.name}", "bytes": size, "sha256": sha, "signed": a.notarised, "notarised": a.notarised}
    if pkg.suffix == ".exe":
        m = re.fullmatch(r"SUBMOTIF_(\d+\.\d+\.\d+)_x64-setup\.exe", pkg.name)
        if not m:
            die(f"refusing: {pkg.name} is not named SUBMOTIF_<version>_x64-setup.exe (Windows x64 NSIS installer)")
        data = pkg.read_bytes()
        if data[:2] != b"MZ" or b"Nullsoft" not in data:
            die(f"refusing: {pkg.name} is not a Windows executable built by NSIS")
        return {"platform": "windows-x86_64", "kind": "exe", "version": m.group(1), "built": built, "name": pkg.name,
                "path": f"downloads/{pkg.name}", "bytes": size, "sha256": sha, "signed": False, "notarised": False}
    die(f"unsupported package type: {pkg.name} (only the macOS .dmg and the Windows setup .exe are offered)")

# ---------------------------------------------------------------- manifest
manifest = json.loads(mpath.read_text()) if mpath.exists() else {"product": "SUBMOTIF", "channel": "beta", "version": None, "files": []}

if not a.check:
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
mac, win = files.get("macos-aarch64"), files.get("windows-x86_64")
mac_ok = bool(mac and mac.get("notarised"))   # trusted by Gatekeeper: the page drops the macOS warnings
win_ok = bool(win and win.get("signed"))
if not (mac or win):
    die("manifest has no macOS or Windows file")

# ---------------------------------------------------------------- words, per language
MONTHS_PL = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"]
T = {
 "en": {
  "copy": "Copy", "mb": lambda n: f"{n:.1f} MB", "date": lambda d: f"{d.day} {d.strftime('%B %Y')}",
  "or": " or ", "file": "File", "version": "Version", "needs": "Needs", "built": "{v}, built {d}",
  "check": "Check the download", "remove": "Remove",
  "mac_h": "SUBMOTIF {v} beta for macOS", "mac_sub": "For Macs with Apple silicon (M1 or newer).", "mac_btn": "Download the .dmg ({mb})",
  "mac_needs": "A Mac with Apple silicon. Intel Macs are not supported by this build.",
  "mac_install": "Open the .dmg and drag SUBMOTIF into Applications.",
  "mac_first": "macOS will say it cannot verify SUBMOTIF. Open System Settings, then Privacy &amp; Security, scroll to Security, choose Open Anyway next to the note about SUBMOTIF, and confirm. On macOS 14 and earlier you can instead Control-click SUBMOTIF, choose Open, then Open again. We have not yet confirmed that this build starts on a Mac, so tell us if these steps differ.",
  "badge": "Signed and notarised",
  "win_warn": "Not signed yet, so Windows may show a warning the first time.",
  "mac_warn": "Not signed by Apple yet, so macOS asks you to confirm the first time you open it. Steps are below.", "mac_sub_ok": "For Macs with Apple silicon (M1 or newer).",
  "mac_first_ok": "macOS asks once whether you want to open an app downloaded from the Internet. Choose Open.",
  "mac_damaged": "If macOS says SUBMOTIF is &ldquo;damaged&rdquo;, it is the same block, not a broken download (compare the SHA-256). Run this once in Terminal, then open the app:",
  "mac_remove": "Drag SUBMOTIF to the Bin. Your library stays in <code>~/Library/Application Support/app.submotif.desktop</code> until you delete that folder.",
  "win_h": "SUBMOTIF {v} beta for Windows", "win_sub": "For 64-bit Windows 10 and 11.", "win_btn": "Download the .exe ({mb})",
  "win_needs": "Windows 10 or 11, 64-bit. Two Microsoft runtimes: WebView2, which the installer downloads if it is missing (so it needs an internet connection once), and the Visual C++ Redistributable 2015&ndash;2022 (x64), which the installer does <em>not</em> include. If SUBMOTIF will not start and Windows names <code>MSVCP140.dll</code> or <code>VCRUNTIME140.dll</code>, install it from <a href=\"https://aka.ms/vs/17/release/vc_redist.x64.exe\">Microsoft</a>.",
  "win_s2": "If Windows SmartScreen says &ldquo;Windows protected your PC&rdquo;, choose More info, then Run anyway. We have not run this build on Windows, so tell us if these steps differ.",
  "win_remove": "Open Settings, Apps, Installed apps, find SUBMOTIF and choose Uninstall. Your library is in <code>%APPDATA%\\app.submotif.desktop</code>; the uninstaller may offer to delete it. We have not checked this on Windows.",
  "more": "Checksum, file details and removal", "how": "How to install",
  "win_s1": "Open the installer you downloaded.",
  "others": "Other systems", "src_k": "From source",
  "src_v": 'The code is on <a href="https://github.com/Bienos/SUBMOTIF">GitHub</a>. Build steps for the desktop app are in <code>apps/desktop/README.md</code>.',
  "no_mac_k": "macOS", "no_mac_v": "No build yet. It needs a Mac to build, sign and notarise.",
  "no_win_k": "Windows", "no_win_v": "No installer yet. The code compiles, but nothing has run on Windows audio hardware.",
  "data_any": "Your library lives in the folder shown in Settings, under Data. Removing SUBMOTIF keeps it. Delete that folder to remove all SUBMOTIF data.",
 },
 "pl": {
  "copy": "Kopiuj", "mb": lambda n: f"{n:.1f} MB".replace(".", ","), "date": lambda d: f"{d.day} {MONTHS_PL[d.month - 1]} {d.year}",
  "or": " lub ", "file": "Plik", "version": "Wersja", "needs": "Wymaga", "built": "{v}, zbudowana {d}",
  "check": "Sprawdź pobrany plik", "remove": "Usuwanie",
  "mac_h": "SUBMOTIF {v} beta na macOS", "mac_sub": "Dla Maców z procesorem Apple silicon (M1 i nowszych).", "mac_btn": "Pobierz plik .dmg ({mb})",
  "mac_needs": "Mac z procesorem Apple silicon. Maców z procesorem Intel ta wersja nie obsługuje.",
  "mac_install": "Otwórz plik .dmg i przeciągnij SUBMOTIF do folderu Programy.",
  "mac_first": "macOS napisze, że nie może zweryfikować SUBMOTIF. Otwórz Ustawienia systemowe, Prywatność i ochrona, przewiń do sekcji Zabezpieczenia, wybierz Otwórz mimo to przy informacji o SUBMOTIF i potwierdź. W macOS 14 i starszych możesz zamiast tego kliknąć SUBMOTIF z wciśniętym klawiszem Control, wybrać Otwórz, a potem jeszcze raz Otwórz. Nie potwierdziliśmy jeszcze, że ta wersja uruchamia się na Macu, więc daj znać, jeśli kroki się różnią.",
  "badge": "Podpisana i notaryzowana",
  "win_warn": "Jeszcze niepodpisana, więc przy pierwszym uruchomieniu Windows może pokazać ostrzeżenie.",
  "mac_warn": "Jeszcze niepodpisana przez Apple, więc przy pierwszym otwarciu macOS poprosi o potwierdzenie. Kroki są niżej.", "mac_sub_ok": "Dla Maców z procesorem Apple silicon (M1 i nowszych).",
  "mac_first_ok": "macOS zapyta raz, czy otworzyć aplikację pobraną z internetu. Wybierz Otwórz.",
  "mac_damaged": "Jeśli macOS pisze, że SUBMOTIF jest &bdquo;uszkodzony&rdquo;, to ta sama blokada, a nie zepsuty plik (porównaj SHA-256). Uruchom raz to polecenie w Terminalu i otwórz aplikację:",
  "mac_remove": "Przeciągnij SUBMOTIF do Kosza. Twoja biblioteka zostaje w <code>~/Library/Application Support/app.submotif.desktop</code>, dopóki nie usuniesz tego folderu.",
  "win_h": "SUBMOTIF {v} beta na Windowsa", "win_sub": "Dla 64-bitowego Windowsa 10 i 11.", "win_btn": "Pobierz plik .exe ({mb})",
  "win_needs": "Windows 10 lub 11, 64-bitowy. Dwa środowiska Microsoftu: WebView2, które instalator pobierze, jeśli go brakuje (więc raz potrzebne jest połączenie z internetem), oraz Visual C++ Redistributable 2015&ndash;2022 (x64), którego instalator <em>nie</em> zawiera. Jeśli SUBMOTIF się nie uruchamia, a Windows wymienia <code>MSVCP140.dll</code> lub <code>VCRUNTIME140.dll</code>, zainstaluj je ze <a href=\"https://aka.ms/vs/17/release/vc_redist.x64.exe\">strony Microsoftu</a>.",
  "win_s2": "Jeśli Windows SmartScreen pokaże &bdquo;System Windows ochronił ten komputer&rdquo;, wybierz Więcej informacji, a potem Uruchom mimo to. Nie uruchamialiśmy tej wersji na Windowsie, więc daj znać, jeśli kroki się różnią.",
  "win_remove": "Otwórz Ustawienia, Aplikacje, Zainstalowane aplikacje, znajdź SUBMOTIF i wybierz Odinstaluj. Twoja biblioteka jest w <code>%APPDATA%\\app.submotif.desktop</code>; deinstalator może zaproponować jej usunięcie. Nie sprawdzaliśmy tego na Windowsie.",
  "more": "Suma kontrolna, dane pliku i usuwanie", "how": "Jak zainstalować",
  "win_s1": "Otwórz pobrany instalator.",
  "others": "Inne systemy", "src_k": "Ze źródeł",
  "src_v": 'Kod jest na <a href="https://github.com/Bienos/SUBMOTIF">GitHubie</a>. Instrukcja budowania aplikacji jest w <code>apps/desktop/README.md</code>.',
  "no_mac_k": "macOS", "no_mac_v": "Jeszcze nie ma wersji. Do zbudowania, podpisania i notaryzacji potrzebny jest Mac.",
  "no_win_k": "Windows", "no_win_v": "Jeszcze nie ma instalatora. Kod się kompiluje, ale nic nie działało na sprzęcie audio z Windowsem.",
  "data_any": "Twoja biblioteka leży w folderze pokazanym w Ustawieniach, w sekcji Data. Odinstalowanie SUBMOTIF jej nie usuwa. Usuń ten folder, żeby skasować wszystkie dane SUBMOTIF.",
 },
}

def L(loc, k): return T[loc][k]

# ---------------------------------------------------------------- regions
def cmd(loc, cid, text):
    return f'<div class="cmd"><code id="{cid}">{e(text)}</code><button class="copy" type="button" data-copy="{cid}" hidden>{L(loc, "copy")}</button></div>'

def facts(loc, f, needs_html):
    built = L(loc, "built").format(v=e(f["version"]), d=e(L(loc, "date")(datetime.date.fromisoformat(f["built"]))))
    return (f'<dl class="facts">\n'
            f'            <div><dt>{L(loc, "file")}</dt><dd><code>{e(f["name"])}</code></dd></div>\n'
            f'            <div><dt>{L(loc, "version")}</dt><dd>{built}</dd></div>\n'
            f'            <div><dt>SHA-256</dt><dd class="hash"><code id="sha-{f["kind"]}"><span>{f["sha256"][:32]}</span><span>{f["sha256"][32:]}</span></code>'
            f'<button class="copy" type="button" data-copy="sha-{f["kind"]}" hidden>{L(loc, "copy")}</button></dd></div>\n'
            f'            <div><dt>{L(loc, "needs")}</dt><dd>{needs_html}</dd></div>\n'
            f'          </dl>')

def card(loc, pre, f, key, needs, steps, cmds, ok=False):
    mb = L(loc, "mb")(f["bytes"] / 1_000_000)
    sub = L(loc, key + ("_sub_ok" if ok else "_sub"))
    # the status line (badge or warning) sits under the button in both cards, so the two buttons line up
    status = f'<p class="trust"><span>{L(loc, "badge")}</span></p>' if ok else f'<p class="warn">{L(loc, key + "_warn")}</p>'
    return f"""<div class="card" data-os="{key}">
          <h3>{L(loc, key + "_h").format(v=e(f["version"]))}</h3>
          <p class="sub">{sub}</p>
          <div class="dl-main">
          <div class="dl-act">
          <a class="btn" href="{pre}{e(f["path"])}" download>{L(loc, key + "_btn").format(mb=mb)}</a>
          {status}
          </div>
          <div class="how">
          <h4>{L(loc, "how")}</h4>
          <ol>
          {steps}
          </ol>
          </div>
          </div>
          <details class="more">
          <summary>{L(loc, "more")}</summary>
          {facts(loc, f, needs)}
          <div class="cmds">
            {cmds}
          </div>
          </details>
        </div>"""

def mac_card(loc, pre, f):
    ok = bool(f.get("notarised"))
    check = f'<h4>{L(loc, "check")}</h4>\n            {cmd(loc, "c-sum-dmg", "shasum -a 256 " + f["name"])}\n'
    tail = f'            <h4>{L(loc, "remove")}</h4>\n            <p class="step-note">{L(loc, "mac_remove")}</p>'
    if ok:   # Developer ID signed and notarised: no Terminal workaround, no Privacy & Security step
        steps = f'<li>{L(loc, "mac_install")}</li>\n          <li>{L(loc, "mac_first_ok")}</li>'
    else:
        steps = (f'<li>{L(loc, "mac_install")}</li>\n          <li>{L(loc, "mac_first")}\n'
                 f'          <span class="step-sub">{L(loc, "mac_damaged")}</span>\n          {cmd(loc, "c-xattr", "xattr -cr /Applications/SUBMOTIF.app")}</li>')
    return card(loc, pre, f, "mac", L(loc, "mac_needs"), steps, check + tail, ok)

def win_card(loc, pre, f):
    steps = f'<li>{L(loc, "win_s1")}</li>\n          <li>{L(loc, "win_s2")}</li>'
    cmds = (f'<h4>{L(loc, "check")}</h4>\n            {cmd(loc, "c-sum-exe", "Get-FileHash .\\" + f["name"])}\n'
            f'            <h4>{L(loc, "remove")}</h4>\n            <p class="step-note">{L(loc, "win_remove")}</p>')
    return card(loc, pre, f, "win", L(loc, "win_needs"), steps, cmds)

def r_downloads(loc, pre):
    cards = "\n        ".join(c for c in (mac_card(loc, pre, mac) if mac else None, win_card(loc, pre, win) if win else None) if c)
    items = []
    if not mac:
        items.append(f'<li><strong>{L(loc, "no_mac_k")}</strong>{L(loc, "no_mac_v")}</li>')
    if not win:
        items.append(f'<li><strong>{L(loc, "no_win_k")}</strong>{L(loc, "no_win_v")}</li>')
    items.append(f'<li><strong>{L(loc, "src_k")}</strong>{L(loc, "src_v")}</li>')
    data = L(loc, "data_any")
    return f"""<div class="dl">
        <div class="cards">
        {cards}
        </div>
        <aside class="others" aria-labelledby="oth-h">
          <h3 id="oth-h">{L(loc, "others")}</h3>
          <ul>
          {chr(10).join(["          " + i if n else i for n, i in enumerate(items)])}
          </ul>
          <p class="fine">{data}</p>
        </aside>
      </div>"""

def r_hero_cta(loc, pre):
    have = [bool(mac), bool(win)]
    n = sum(have)
    if loc == "en":
        names = [x for x, h in zip(("for Macs with Apple silicon", "for 64-bit Windows"), have) if h]
        beta = " and ".join(names)
        label = "Download the beta" if n > 1 else {0: "Download for macOS", 1: "Download for Windows"}[have.index(True)]
        miss = {(False, True): "macOS is not ready yet.", (True, False): "Windows is not ready yet.", (True, True): ""}[(bool(mac), bool(win))]
        text = f"Beta {beta}. {miss}".strip()
    else:
        names = [x for x, h in zip(("dla Maców z procesorem Apple silicon", "dla 64-bitowego Windowsa"), have) if h]
        beta = " oraz ".join(names)
        miss = {(False, True): "Wersja na macOS nie jest jeszcze gotowa.", (True, False): "Wersja na Windowsa nie jest jeszcze gotowa.", (True, True): ""}[(bool(mac), bool(win))]
        label = "Pobierz betę" if n > 1 else {0: "Pobierz na macOS", 1: "Pobierz na Windowsa"}[have.index(True)]
        text = f"Beta {beta}. {miss}".strip()
    direct = "".join(f' data-dl-{k}="{pre}{e(f["path"])}"' for k, f, ok in (("mac", mac, mac_ok), ("win", win, win_ok)) if ok)
    return f'<a class="btn" href="#download"{direct}>{label}</a>\n        <p class="note">{text}</p>'

def r_dl_intro(loc, pre):
    n = sum(map(bool, (mac, win)))
    if loc == "en":
        who = {(True, False): "the macOS build on a Mac", (False, True): "the Windows build on Windows", (True, True): "the macOS or Windows builds on a Mac or on Windows"}[(bool(mac), bool(win))]
        every = "Neither build has" if n == 2 else "This build has not"
        rely = "either" if n == 2 else "it"
        t = (f'{every} been tried with a real sound card, and we have not run {who}. '
             f'Read <a href="#status">where it stands</a> before you rely on {rely} for a gig.')
    else:
        who = {(True, False): "wersji na macOS nie uruchomiliśmy na Macu", (False, True): "wersji na Windowsa nie uruchomiliśmy na Windowsie",
               (True, True): "wersji na macOS i Windowsa nie uruchomiliśmy na Macu ani na Windowsie"}[(bool(mac), bool(win))]
        every = "Żadna z wersji nie była próbowana z prawdziwą kartą dźwiękową, a " if n == 2 else "Ta wersja nie była próbowana z prawdziwą kartą dźwiękową, a "
        rely = "któreś" if n == 2 else "jej"
        t = (f'{every}{who}. Zanim zaufasz {rely} na gigu, przeczytaj, <a href="#status">na jakim etapie jesteśmy</a>.')
    return f'<p class="intro">{t}</p>'

def r_ledger_unproven_extra(loc, pre):
    out = []
    if loc == "en":
        if mac:
            out.append("<li><strong>The macOS build.</strong> It is compiled on a macOS build server, which also runs the engine and library tests. "
                       "Nobody here has opened the app on a Mac, and Core Audio output is untested.</li>")
        if win:
            out.append("<li><strong>The Windows build.</strong> It is compiled on a Windows build server, which also runs the engine and library tests. "
                       "Nobody here has opened the app on Windows, and audio output through Windows is untested.</li>")
    else:
        if mac:
            out.append("<li><strong>Wersja na macOS.</strong> Jest kompilowana na serwerze z macOS, który uruchamia też testy silnika i biblioteki. "
                       "Nikt u nas nie otworzył aplikacji na Macu, a wyjście dźwięku przez Core Audio nie było testowane.</li>")
        if win:
            out.append("<li><strong>Wersja na Windowsa.</strong> Jest kompilowana na serwerze z Windowsem, który uruchamia też testy silnika i biblioteki. "
                       "Nikt u nas nie otworzył aplikacji na Windowsie, a wyjście dźwięku przez Windows nie było testowane.</li>")
    return "\n          ".join(out)

def r_ledger_missing(loc, pre):
    items = []
    if loc == "en":
        if not mac:
            items.append("<li><strong>macOS.</strong> The code builds and passes its build tests. There is no installer yet, and nothing has run on a Mac.</li>")
        elif not win:
            items.append("<li><strong>Windows.</strong> The code builds and passes its build tests. There is no installer yet, and nothing has run on Windows hardware.</li>")
        sig = []
        if mac and not mac_ok: sig.append("The .dmg is not signed or notarised, so macOS warns before it opens.")
        if win and not win_ok: sig.append("The Windows installer is not signed, so SmartScreen warns before it runs.")
        if sig: items.append(f"<li><strong>{'Signed packages' if len(sig) > 1 else 'A signed package'}.</strong> {' '.join(sig)}</li>")
        items.append("<li><strong>A final name.</strong> SUBMOTIF is a provisional name.</li>")
        items.append("<li><strong>Streaming services.</strong> SUBMOTIF does not connect to any. Each one needs the provider's agreement first.</li>")
    else:
        if not mac:
            items.append("<li><strong>macOS.</strong> Kod się buduje i przechodzi testy budowania. Nie ma jeszcze instalatora i nic nie działało na Macu.</li>")
        elif not win:
            items.append("<li><strong>Windows.</strong> Kod się buduje i przechodzi testy budowania. Nie ma jeszcze instalatora i nic nie działało na sprzęcie z Windowsem.</li>")
        sig = []
        if mac and not mac_ok: sig.append("Plik .dmg nie jest podpisany ani notaryzowany, więc macOS ostrzega przed jego otwarciem.")
        if win and not win_ok: sig.append("Instalator na Windowsa nie jest podpisany, więc SmartScreen ostrzega przed jego uruchomieniem.")
        if sig: items.append(f"<li><strong>{'Podpisane pakiety' if len(sig) > 1 else 'Podpisany pakiet'}.</strong> {' '.join(sig)}</li>")
        items.append("<li><strong>Ostateczna nazwa.</strong> SUBMOTIF to nazwa robocza.</li>")
        items.append("<li><strong>Serwisy streamingowe.</strong> SUBMOTIF z żadnym się nie łączy. Każdy wymaga najpierw zgody dostawcy.</li>")
    return "\n          ".join(items)

REGIONS = {"hero-cta": r_hero_cta, "dl-intro": r_dl_intro, "downloads": r_downloads,
           "ledger-unproven-extra": r_ledger_unproven_extra, "ledger-missing": r_ledger_missing}
PAGES = {"en": (site / "index.html", ""), "pl": (site / "pl" / "index.html", "../")}

def render(loc):
    path, pre = PAGES[loc]
    if not path.exists():
        die(f"missing page: {path}")
    text = path.read_text(encoding="utf-8")
    new = text
    for name, fn in REGIONS.items():
        pat = re.compile(rf"(<!-- gen:{name} -->).*?(<!-- /gen:{name} -->)", re.S)
        if not pat.search(new):
            die(f"region {name} not found in {path}")
        body = fn(loc, pre)
        new = pat.sub(lambda m: f"{m.group(1)}\n{body}\n{m.group(2)}" if body else f"{m.group(1)}\n{m.group(2)}", new)
    return path, text, new

rendered = {loc: render(loc) for loc in PAGES}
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
    for loc, (path, text, new) in rendered.items():
        if new != text:
            problems.append(f"{path} is out of step with the manifest")
    if problems:
        print("CHECK FAILED:\n  " + "\n  ".join(problems)); sys.exit(1)
    print("pages, manifest and files agree:", ", ".join(f["name"] for f in manifest["files"])); sys.exit(0)

mpath.write_text(mtext, encoding="utf-8")
for loc, (path, text, new) in rendered.items():
    path.write_text(new, encoding="utf-8")
for f in manifest["files"]:
    print(f'{f["name"]}  {f["bytes"]} bytes  sha256 {f["sha256"]}')
print(f"wrote {mpath} and regenerated {', '.join(REGIONS)} in {', '.join(str(p) for p, _ in PAGES.values())}")
