#!/usr/bin/env python3
"""Publishes built installers to the landing page. Reads each package, copies it to site/downloads/, measures it,
updates site/downloads.json and re-renders every platform-dependent part of the English page (site/index.html) and the Polish page
(site/pl/index.html): the regions between `<!-- gen:NAME -->` and `<!-- /gen:NAME -->`. Size, SHA-256, version and dependencies come
from the file itself, so the page can never show a number nobody measured, and macOS or Windows is only offered when a real
installer has been added.

Usage:
  python3 -I tools/make_download_manifest.py <SUBMOTIF_x.y.z_amd64.deb | SUBMOTIF_x.y.z_aarch64.dmg | SUBMOTIF_x.y.z_x64-setup.exe> [...] [--built YYYY-MM-DD]
  python3 -I tools/make_download_manifest.py                # no package: re-render both pages from the manifest
  python3 -I tools/make_download_manifest.py --check        # verify files, manifest and pages agree; exit 1 if not
Options: --site DIR (default site). --built overrides the build date of the packages given (default: file date, UTC).
.deb metadata is read with dpkg-deb (Linux). A .dmg is checked for the UDIF 'koly' trailer, a Windows setup .exe for the MZ header and the NSIS marker.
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
            die(f"refusing: {pkg.name} is not named SUBMOTIF_<version>_x64-setup.exe (Windows x64 NSIS installer)")
        data = pkg.read_bytes()
        if data[:2] != b"MZ" or b"Nullsoft" not in data:
            die(f"refusing: {pkg.name} is not a Windows executable built by NSIS")
        return {"platform": "windows-x86_64", "kind": "exe", "version": m.group(1), "built": built, "name": pkg.name,
                "path": f"downloads/{pkg.name}", "bytes": size, "sha256": sha, "signed": False, "notarised": False}
    die(f"unsupported package type: {pkg.name}")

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
lin, mac, win = files.get("linux-x86_64"), files.get("macos-aarch64"), files.get("windows-x86_64")

# ---------------------------------------------------------------- words, per language
MONTHS_PL = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"]
T = {
 "en": {
  "copy": "Copy", "mb": lambda n: f"{n:.1f} MB", "date": lambda d: f"{d.day} {d.strftime('%B %Y')}",
  "or": " or ", "file": "File", "version": "Version", "needs": "Needs", "built": "{v}, built {d}",
  "check": "Check the download", "install": "Install", "first": "First launch", "remove": "Remove",
  "apt_adds": " apt adds any that are missing.",
  "lin_h": "SUBMOTIF {v} beta for Linux", "lin_sub": "64-bit Debian and Ubuntu package. Not signed.", "lin_btn": "Download the .deb ({mb})",
  "mac_h": "SUBMOTIF {v} beta for macOS", "mac_sub": "For Macs with Apple silicon (M1 or newer). Not signed or notarised.", "mac_btn": "Download the .dmg ({mb})",
  "mac_needs": "A Mac with Apple silicon. Intel Macs are not supported by this build.",
  "mac_install": "Open the .dmg and drag SUBMOTIF into Applications.",
  "mac_first": "Because the app is not signed or notarised, macOS will refuse to open it at first. Control-click SUBMOTIF in Applications, choose Open, then Open again. If that option is missing, open System Settings, Privacy &amp; Security, and choose Open Anyway. Do this only for software you trust. We have not run this build on a Mac, so tell us if these steps differ on your version of macOS.",
  "mac_remove": "Drag SUBMOTIF to the Bin. Your library stays in <code>~/Library/Application Support/app.submotif.desktop</code> until you delete that folder.",
  "win_h": "SUBMOTIF {v} beta for Windows", "win_sub": "For 64-bit Windows 10 and 11. Not signed.", "win_btn": "Download the .exe ({mb})",
  "win_needs": "Windows 10 or 11, 64-bit, with Microsoft's WebView2 runtime. If it is missing, the installer downloads it, so it needs an internet connection once.",
  "win_install": "Run the installer. Because it is not signed, Windows SmartScreen may show &ldquo;Windows protected your PC&rdquo;. Choose More info, then Run anyway. Do this only for software you trust. We have not run this build on Windows, so tell us if these steps differ on your version.",
  "win_remove": "Open Settings, Apps, Installed apps, find SUBMOTIF and choose Uninstall. Your library is in <code>%APPDATA%\\app.submotif.desktop</code>; the uninstaller may offer to delete it. We have not checked this on Windows.",
  "others": "Other systems", "src_k": "From source",
  "src_v": 'The code is on <a href="https://github.com/Bienos/SUBMOTIF">GitHub</a>. Build steps for the desktop app are in <code>apps/desktop/README.md</code>.',
  "no_mac_k": "macOS", "no_mac_v": "No build yet. It needs a Mac to build, sign and notarise.",
  "no_win_k": "Windows", "no_win_v": "No installer yet. The code compiles, but nothing has run on Windows audio hardware.",
  "data_any": "Your library lives in the folder shown in Settings, under Data. Removing SUBMOTIF keeps it. Delete that folder to remove all SUBMOTIF data.",
  "data_lin": "Your library lives in <code>~/.local/share/app.submotif.desktop</code>. Removing the package keeps it. Delete that folder to remove all SUBMOTIF data.",
 },
 "pl": {
  "copy": "Kopiuj", "mb": lambda n: f"{n:.1f} MB".replace(".", ","), "date": lambda d: f"{d.day} {MONTHS_PL[d.month - 1]} {d.year}",
  "or": " lub ", "file": "Plik", "version": "Wersja", "needs": "Wymaga", "built": "{v}, zbudowana {d}",
  "check": "Sprawdź pobrany plik", "install": "Instalacja", "first": "Pierwsze uruchomienie", "remove": "Usuwanie",
  "apt_adds": " apt doinstaluje brakujące.",
  "lin_h": "SUBMOTIF {v} beta na Linuksa", "lin_sub": "64-bitowy pakiet dla Debiana i Ubuntu. Niepodpisany.", "lin_btn": "Pobierz plik .deb ({mb})",
  "mac_h": "SUBMOTIF {v} beta na macOS", "mac_sub": "Dla Maców z procesorem Apple silicon (M1 i nowszych). Niepodpisana i bez notaryzacji.", "mac_btn": "Pobierz plik .dmg ({mb})",
  "mac_needs": "Mac z procesorem Apple silicon. Maców z procesorem Intel ta wersja nie obsługuje.",
  "mac_install": "Otwórz plik .dmg i przeciągnij SUBMOTIF do folderu Programy.",
  "mac_first": "Aplikacja nie jest podpisana ani notaryzowana, więc macOS najpierw odmówi jej otwarcia. Kliknij SUBMOTIF w folderze Programy z wciśniętym klawiszem Control, wybierz Otwórz, a potem jeszcze raz Otwórz. Jeśli nie ma takiej opcji, otwórz Ustawienia systemowe, Prywatność i ochrona, i wybierz Otwórz mimo to. Rób to tylko z oprogramowaniem, któremu ufasz. Nie uruchamialiśmy tej wersji na Macu, więc daj znać, jeśli te kroki różnią się w Twojej wersji macOS.",
  "mac_remove": "Przeciągnij SUBMOTIF do Kosza. Twoja biblioteka zostaje w <code>~/Library/Application Support/app.submotif.desktop</code>, dopóki nie usuniesz tego folderu.",
  "win_h": "SUBMOTIF {v} beta na Windowsa", "win_sub": "Dla 64-bitowego Windowsa 10 i 11. Niepodpisana.", "win_btn": "Pobierz plik .exe ({mb})",
  "win_needs": "Windows 10 lub 11, 64-bitowy, ze środowiskiem Microsoft WebView2. Jeśli go brakuje, instalator je pobierze, więc raz potrzebne jest połączenie z internetem.",
  "win_install": "Uruchom instalator. Ponieważ nie jest podpisany, Windows SmartScreen może pokazać &bdquo;System Windows ochronił ten komputer&rdquo;. Wybierz Więcej informacji, a potem Uruchom mimo to. Rób to tylko z oprogramowaniem, któremu ufasz. Nie uruchamialiśmy tej wersji na Windowsie, więc daj znać, jeśli te kroki różnią się w Twojej wersji.",
  "win_remove": "Otwórz Ustawienia, Aplikacje, Zainstalowane aplikacje, znajdź SUBMOTIF i wybierz Odinstaluj. Twoja biblioteka jest w <code>%APPDATA%\\app.submotif.desktop</code>; deinstalator może zaproponować jej usunięcie. Nie sprawdzaliśmy tego na Windowsie.",
  "others": "Inne systemy", "src_k": "Ze źródeł",
  "src_v": 'Kod jest na <a href="https://github.com/Bienos/SUBMOTIF">GitHubie</a>. Instrukcja budowania aplikacji jest w <code>apps/desktop/README.md</code>.',
  "no_mac_k": "macOS", "no_mac_v": "Jeszcze nie ma wersji. Do zbudowania, podpisania i notaryzacji potrzebny jest Mac.",
  "no_win_k": "Windows", "no_win_v": "Jeszcze nie ma instalatora. Kod się kompiluje, ale nic nie działało na sprzęcie audio z Windowsem.",
  "data_any": "Twoja biblioteka leży w folderze pokazanym w Ustawieniach, w sekcji Data. Odinstalowanie SUBMOTIF jej nie usuwa. Usuń ten folder, żeby skasować wszystkie dane SUBMOTIF.",
  "data_lin": "Twoja biblioteka leży w <code>~/.local/share/app.submotif.desktop</code>. Usunięcie pakietu jej nie kasuje. Usuń ten folder, żeby skasować wszystkie dane SUBMOTIF.",
 },
}

def L(loc, k): return T[loc][k]

# ---------------------------------------------------------------- regions
def cmd(loc, cid, text):
    return f'<div class="cmd"><code id="{cid}">{e(text)}</code><button class="copy" type="button" data-copy="{cid}" hidden>{L(loc, "copy")}</button></div>'

def deps_html(loc, depends):
    return ", ".join(L(loc, "or").join(f"<code>{e(alt.strip())}</code>" for alt in dep.split("|")) for dep in depends.split(","))

def facts(loc, f, needs_html):
    built = L(loc, "built").format(v=e(f["version"]), d=e(L(loc, "date")(datetime.date.fromisoformat(f["built"]))))
    return (f'<dl class="facts">\n'
            f'            <div><dt>{L(loc, "file")}</dt><dd><code>{e(f["name"])}</code></dd></div>\n'
            f'            <div><dt>{L(loc, "version")}</dt><dd>{built}</dd></div>\n'
            f'            <div><dt>SHA-256</dt><dd class="hash"><code id="sha-{f["kind"]}"><span>{f["sha256"][:32]}</span><span>{f["sha256"][32:]}</span></code>'
            f'<button class="copy" type="button" data-copy="sha-{f["kind"]}" hidden>{L(loc, "copy")}</button></dd></div>\n'
            f'            <div><dt>{L(loc, "needs")}</dt><dd>{needs_html}</dd></div>\n'
            f'          </dl>')

def card(loc, pre, f, key, needs, cmds):
    mb = L(loc, "mb")(f["bytes"] / 1_000_000)
    return f"""<div class="card">
          <h3>{L(loc, key + "_h").format(v=e(f["version"]))}</h3>
          <p class="sub">{L(loc, key + "_sub")}</p>
          <a class="btn" href="{pre}{e(f["path"])}" download>{L(loc, key + "_btn").format(mb=mb)}</a>
          {facts(loc, f, needs)}
          <div class="cmds">
            {cmds}
          </div>
        </div>"""

def linux_card(loc, pre, f):
    cmds = (f'<h4>{L(loc, "check")}</h4>\n            {cmd(loc, "c-sum-deb", "sha256sum " + f["name"])}\n'
            f'            <h4>{L(loc, "install")}</h4>\n            {cmd(loc, "c-install", "sudo apt install ./" + f["name"])}\n'
            f'            <h4>{L(loc, "remove")}</h4>\n            {cmd(loc, "c-remove", "sudo apt remove " + f["package"])}')
    return card(loc, pre, f, "lin", deps_html(loc, f["depends"]) + "." + L(loc, "apt_adds"), cmds)

def mac_card(loc, pre, f):
    cmds = (f'<h4>{L(loc, "check")}</h4>\n            {cmd(loc, "c-sum-dmg", "shasum -a 256 " + f["name"])}\n'
            f'            <h4>{L(loc, "install")}</h4>\n            <p class="step-note">{L(loc, "mac_install")}</p>\n'
            f'            <h4>{L(loc, "first")}</h4>\n            <p class="step-note">{L(loc, "mac_first")}</p>\n'
            f'            <h4>{L(loc, "remove")}</h4>\n            <p class="step-note">{L(loc, "mac_remove")}</p>')
    return card(loc, pre, f, "mac", L(loc, "mac_needs"), cmds)

def win_card(loc, pre, f):
    cmds = (f'<h4>{L(loc, "check")}</h4>\n            {cmd(loc, "c-sum-exe", "Get-FileHash .\\" + f["name"])}\n'
            f'            <h4>{L(loc, "install")}</h4>\n            <p class="step-note">{L(loc, "win_install")}</p>\n'
            f'            <h4>{L(loc, "remove")}</h4>\n            <p class="step-note">{L(loc, "win_remove")}</p>')
    return card(loc, pre, f, "win", L(loc, "win_needs"), cmds)

def r_downloads(loc, pre):
    cards = "\n        ".join(c for c in (linux_card(loc, pre, lin) if lin else None, mac_card(loc, pre, mac) if mac else None,
                                          win_card(loc, pre, win) if win else None) if c)
    items = []
    if not mac:
        items.append(f'<li><strong>{L(loc, "no_mac_k")}</strong>{L(loc, "no_mac_v")}</li>')
    if not win:
        items.append(f'<li><strong>{L(loc, "no_win_k")}</strong>{L(loc, "no_win_v")}</li>')
    items.append(f'<li><strong>{L(loc, "src_k")}</strong>{L(loc, "src_v")}</li>')
    data = L(loc, "data_any") if (mac or win) else L(loc, "data_lin")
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
    have = [bool(lin), bool(mac), bool(win)]
    n = sum(have)
    if loc == "en":
        names = [x for x, h in zip(("for Ubuntu and Debian", "for Macs with Apple silicon", "for 64-bit Windows"), have) if h]
        beta = names[0] if n == 1 else ", ".join(names[:-1]) + ", and " + names[-1]
        label = "Download the beta" if n > 1 else {0: "Download for Linux", 1: "Download for macOS", 2: "Download for Windows"}[have.index(True)]
        miss = {(False, False): "macOS and Windows builds are not ready yet.", (False, True): "macOS is not ready yet.",
                (True, False): "Windows is not ready yet.", (True, True): ""}[(bool(mac), bool(win))]
        text = f"Beta {beta}. {miss}".strip()
    else:
        names = [x for x, h in zip(("dla Ubuntu i Debiana", "dla Maców z procesorem Apple silicon", "dla 64-bitowego Windowsa"), have) if h]
        beta = names[0] if n == 1 else ", ".join(names[:-1]) + " oraz " + names[-1]
        miss = {(False, True): "Wersja na macOS nie jest jeszcze gotowa.", (True, False): "Wersja na Windowsa nie jest jeszcze gotowa.",
                (False, False): "Wersje na macOS i Windowsa nie są jeszcze gotowe."}.get((bool(mac), bool(win)), "")
        label = "Pobierz betę" if n > 1 else {0: "Pobierz na Linuksa", 1: "Pobierz na macOS", 2: "Pobierz na Windowsa"}[have.index(True)]
        text = f"Beta {beta}. {miss}".strip()
    return f'<a class="btn" href="#download">{label}</a>\n        <p class="note">{text}</p>'

def r_dl_intro(loc, pre):
    n = sum(map(bool, (lin, mac, win)))
    if loc == "en":
        if n == 1:
            t = ("This beta is built, installs cleanly and passes its end-to-end test, but it has only run on a machine without a sound card. "
                 'Read <a href="#status">where it stands</a> before you rely on it for a gig.')
        else:
            first = "The Linux build installs cleanly and passes its end-to-end test. " if lin else ""
            who = {(True, False): "the macOS build on a Mac", (False, True): "the Windows build on Windows", (True, True): "the macOS or Windows builds on a Mac or on Windows"}[(bool(mac), bool(win))]
            every = "Neither build has" if n == 2 else "None of the builds has"
            rely = "either" if n == 2 else "any of them"
            t = (f'{first}{every} been tried with a real sound card, and we have not run {who}. '
                 f'Read <a href="#status">where it stands</a> before you rely on {rely} for a gig.')
    else:
        if n == 1:
            t = ("Ta beta jest zbudowana, instaluje się czysto i przechodzi test od początku do końca, ale działała tylko na maszynie bez karty dźwiękowej. "
                 'Zanim zaufasz jej na gigu, przeczytaj, <a href="#status">na jakim etapie jesteśmy</a>.')
        else:
            first = "Wersja na Linuksa instaluje się czysto i przechodzi test od początku do końca. " if lin else ""
            who = {(True, False): "wersji na macOS nie uruchomiliśmy na Macu", (False, True): "wersji na Windowsa nie uruchomiliśmy na Windowsie",
                   (True, True): "wersji na macOS i Windowsa nie uruchomiliśmy na Macu ani na Windowsie"}[(bool(mac), bool(win))]
            every = "Żadna z wersji nie była próbowana z prawdziwą kartą dźwiękową, a "
            t = (f'{first}{every}{who}. Zanim zaufasz któreś na gigu, przeczytaj, <a href="#status">na jakim etapie jesteśmy</a>.')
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
        if not mac and not win:
            items.append("<li><strong>macOS and Windows.</strong> The code builds and passes its build tests on both. There is no installer yet, and nothing has run on a Mac or on Windows hardware.</li>")
        elif not mac:
            items.append("<li><strong>macOS.</strong> The code builds and passes its build tests. There is no installer yet, and nothing has run on a Mac.</li>")
        elif not win:
            items.append("<li><strong>Windows.</strong> The code builds and passes its build tests. There is no installer yet, and nothing has run on Windows hardware.</li>")
        sig = ["The .deb has no signature."]
        if mac: sig.append("The .dmg is not signed or notarised, so macOS warns before it opens.")
        if win: sig.append("The Windows installer is not signed, so SmartScreen warns before it runs.")
        items.append(f"<li><strong>{'Signed packages' if len(sig) > 1 else 'A signed package'}.</strong> {' '.join(sig)}</li>")
        items.append("<li><strong>A final icon and name.</strong> The app icon is a placeholder, and SUBMOTIF is a provisional name.</li>")
        items.append("<li><strong>Streaming services.</strong> SUBMOTIF does not connect to any. Each one needs the provider's agreement first.</li>")
    else:
        if not mac and not win:
            items.append("<li><strong>macOS i Windows.</strong> Kod się buduje i przechodzi testy budowania na obu. Nie ma jeszcze instalatora i nic nie działało na Macu ani na sprzęcie z Windowsem.</li>")
        elif not mac:
            items.append("<li><strong>macOS.</strong> Kod się buduje i przechodzi testy budowania. Nie ma jeszcze instalatora i nic nie działało na Macu.</li>")
        elif not win:
            items.append("<li><strong>Windows.</strong> Kod się buduje i przechodzi testy budowania. Nie ma jeszcze instalatora i nic nie działało na sprzęcie z Windowsem.</li>")
        sig = ["Plik .deb nie ma podpisu."]
        if mac: sig.append("Plik .dmg nie jest podpisany ani notaryzowany, więc macOS ostrzega przed jego otwarciem.")
        if win: sig.append("Instalator na Windowsa nie jest podpisany, więc SmartScreen ostrzega przed jego uruchomieniem.")
        items.append(f"<li><strong>{'Podpisane pakiety' if len(sig) > 1 else 'Podpisany pakiet'}.</strong> {' '.join(sig)}</li>")
        items.append("<li><strong>Ostateczna ikona i nazwa.</strong> Ikona aplikacji to tymczasowa grafika, a SUBMOTIF to nazwa robocza.</li>")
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
