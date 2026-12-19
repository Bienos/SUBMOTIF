/* SUBMOTIF macOS onboarding prototype.
 * SIMULATION ONLY. There is no network code in this file (the page's CSP forbids it), no storage, and the
 * password/email inputs are never read. All accounts, devices, dates and licence data below are sample data.
 * Plain script (no modules, no build) so it also works when index.html is opened from disk. */
(() => {
"use strict";

/* ---------------------------------------------------------------- helpers */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ic = (n, cls = "") => `<svg class="ic ${cls}" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
const appicon = (cls = "") => `<img class="appicon ${cls}" src="assets/logo.svg" alt="" width="128" height="128" draggable="false">`;
const mark = (cls = "mark") => `<img class="${cls}" src="assets/logo.svg" alt="" width="32" height="32" draggable="false">`;
const tag = (t = "Simulated") => `<span class="tag">${esc(t)}</span>`;
const stage = $("#stage");

let timers = [];
const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
const every = (fn, ms) => { const id = setInterval(fn, ms); timers.push(id); return id; };
const clearTimers = () => { timers.forEach((id) => { clearTimeout(id); clearInterval(id); }); timers = []; };

/* ---------------------------------------------------------------- sample data (all invented) */
const EMAIL = "demo@submotif.example";
const FILE = "SUBMOTIF_0.1.0_aarch64.dmg";
const MAC = (o) => Object.assign({ chip: "Apple silicon", os: "macOS 15", added: "19 Dec 2026", seen: "Now", isThis: false, stale: false }, o);
const THIS_MAC = () => MAC({ id: "this", name: "MacBook Pro 14″", isThis: true });
const D_IMAC = () => MAC({ id: "d1", name: "Studio iMac", os: "macOS 14", added: "2 Mar 2026", seen: "3 days ago" });
const D_MBP16 = () => MAC({ id: "d2", name: "Travel MacBook Pro 16″", os: "macOS 14", added: "2 Mar 2026", seen: "2 days ago" });
const D_MINI = () => MAC({ id: "d3", name: "Booth Mac mini", os: "macOS 13", added: "30 Jun 2026", seen: "41 days ago", stale: true });
const seedDevices = (scn) => (scn === "limit" ? [D_MBP16(), D_MINI()] : scn === "active" ? (S.justBought ? [] : [D_IMAC()]) : []);

const fresh = () => ({
  scenario: "active",           // active | none | limit | down  (which sample account is signed in)
  signedIn: false, activated: false, offlineMode: false, devices: [],
  limit: 2, swapsUsed: 1, swapsMax: 3,
  dl: { state: "idle", pct: 0 },
  dmg: { phase: "idle", pct: 0 },
  verifyFrom: "create", attempts: 5, resendIn: 0, codeBad: false,
  recover: "email",
  limitPick: null,
  tries: 0, tryBusy: false,
  twoStep: false, passkeys: 1, otherSessions: 1,
  openFrom: "app", openPhase: "launching",
  actStep: 0,
  justBought: false, buy: { decline: false, busy: false }, buyFrom: "welcome",
});
let S = fresh();
const freeSlots = () => S.limit - S.devices.length;
const activateThisMac = () => { if (!S.devices.some((d) => d.isThis)) S.devices.unshift(THIS_MAC()); S.activated = true; };

/* ---------------------------------------------------------------- routes */
const STEPS = [[1, "Download"], [2, "Install"], [3, "Welcome"], [4, "Sign in"], [5, "License"], [6, "Account"], [7, "Open"]];
const STEP_ENTRY = { 1: "download", 2: "install", 3: "welcome", 4: "signin", 5: "active", 6: "account", 7: "open" };
const ROUTES = {
  download: { step: 1, label: "Download page (web)" },
  install: { step: 2, label: "Installer window (DMG preview)" },
  gatekeeper: { step: 2, label: "First open: macOS check" },
  welcome: { step: 3, label: "First launch: welcome" },
  signin: { step: 4, label: "Sign in" },
  create: { step: 4, label: "Create account" },
  verify: { step: 4, label: "Verify email" },
  recover: { step: 4, label: "Password recovery" },
  nolicense: { step: 5, label: "State: account has no license yet" },
  buy: { step: 5, label: "Buy a license (website checkout)" },
  purchased: { step: 5, label: "Order confirmed (website)" },
  activating: { step: 5, label: "State: activating this Mac", hidden: true },
  active: { step: 5, label: "State: license active on this Mac" },
  limit: { step: 5, label: "State: activation limit reached" },
  offline: { step: 5, label: "State: offline, Mac already activated" },
  offlinefirst: { step: 5, label: "State: connection problem, first activation" },
  account: { step: 6, label: "Account dashboard (web)" },
  open: { step: 7, label: "Open SUBMOTIF" },
};
const SEQ = Object.keys(ROUTES).filter((k) => !ROUTES[k].hidden);
let current = "download";

/* Make a directly-jumped-to screen self-consistent without disturbing a flow that is already in progress. */
function ensure(name) {
  switch (name) {
    case "nolicense": S.signedIn = true; S.scenario = "none"; S.devices = []; S.activated = false; break;
    case "active": case "open":
      S.signedIn = true;
      if (!S.activated) { if (S.devices.length >= S.limit || S.scenario !== "active") { S.scenario = "active"; S.devices = seedDevices("active"); } activateThisMac(); }
      break;
    case "account": if (!S.signedIn) { S.signedIn = true; S.scenario = "active"; S.devices = seedDevices("active"); activateThisMac(); } break;
    case "limit": S.signedIn = true; if (S.activated || S.devices.length < S.limit) { S.scenario = "limit"; S.devices = seedDevices("limit"); S.activated = false; } S.limitPick = null; break;
    case "offline": case "offlinefirst": S.signedIn = true; break;
    case "purchased": S.justBought = true; S.scenario = "active"; if (!S.activated) S.devices = []; break;
    default: break;
  }
}

/* ---------------------------------------------------------------- frames */
const lights = `<span class="lights" aria-hidden="true"><i></i><i></i><i></i></span>`;
const browser = (url, inner, extra = "") => `<section class="win ${extra}" aria-label="Browser window (simulated)"><div class="win-bar">${lights}<div class="url">${ic("lock")}<span>${esc(url)}</span></div></div><div class="win-body">${inner}</div></section>`;
const appWin = (inner, { title = "SUBMOTIF", cls = "narrow" } = {}) => `<section class="win ${cls}" aria-label="SUBMOTIF app window (simulated)"><div class="win-bar">${lights}<span class="win-title">${esc(title)}</span></div><div class="win-body">${inner}</div></section>`;
const desk = (inner) => `<section class="win narrow" aria-label="macOS desktop (simulated)"><div class="desk"><div class="menubar" aria-hidden="true"><b>SUBMOTIF</b><span>File</span><span>Edit</span><span>View</span><span class="sp"></span><span>Fri 19 Dec</span></div>${inner}</div></section>`;
const APP_TABS = ["Library", "Discover", "Set", "Lab", "Booth", "Learn", "Settings"];
const lockedBg = () => {
  const cells = Array.from({ length: 112 }, (_, i) => `<i class="sc${1 + ((i * 5) % 4)} sd${1 + ((i * 3) % 8)}${(i * 37) % 5 < 2 ? " on" : ""}"></i>`).join("");
  return `<div class="appmock locked" aria-hidden="true" inert><div class="top"><span class="word">SUBMOTIF</span><span class="tabs">${APP_TABS.map((t, i) => `<span${i === 0 ? ' class="on"' : ""}>${t}</span>`).join("")}</span><span class="chip warn stat">${ic("lock")} Locked</span></div><div class="seq">${cells}</div></div>`;
};
/* A pop-up dialog from the app: the app window sits dimmed and locked behind it. */
const gate = (inner, { center = false, wide = false, hero = false } = {}) => appWin(`<div class="gate">${lockedBg()}<section class="popup${wide ? " wide" : ""}${hero ? " splash" : ""}" role="dialog" aria-modal="false" aria-label="SUBMOTIF dialog (simulated pop-up from the app)">${hero
  ? `<span class="pop-tag">${tag("Simulated pop-up")}</span><div class="pop-hero"><span class="logo-glow">${mark()}</span><span class="word">SUBMOTIF</span></div>`
  : `<div class="pop-brand">${mark()}<span class="word">SUBMOTIF</span>${tag("Simulated pop-up")}</div>`}<div class="pane${center ? " center" : ""}">${inner}</div>${hero ? `<p class="pop-foot">Version 0.1.0 · Provisional name</p>` : ""}</section></div>`);
const pnote = (t) => `<p class="pnote"><b>Prototype</b>${t}</p>`;

/* ---------------------------------------------------------------- reviewer captions */
const NOTES = {
  download: ["Sets expectations before anything is downloaded: what the file is, what to do next, requirements, help.", "The button runs a fake progress bar. No file exists; links are placeholders.", "A signed, notarised DMG on a CDN, a published checksum, real release notes and help pages."],
  install: ["A familiar DMG window: drag the app to Applications. Keyboard and button alternatives are included.", "A browser mock of a Finder window. The copy is fake.", "A real DMG (hdiutil/create-dmg) built in CI from a signed .app, with background art and icon layout."],
  gatekeeper: ["Shows the normal macOS check on first open so customers know what to expect.", "Drawn by us; macOS decides what the real dialog says.", "Developer ID signing, notarisation and stapling. Not done yet (COMMERCIAL/RELEASE_READINESS.md, gate G6). Current CI builds are unsigned."],
  welcome: ["First launch: the app opens locked, with a pop-up asking you to sign in with the account that has your license. A short reason for the account is one click away.", "The pop-up is drawn by us over a dimmed app mock. Buttons only move between mock screens; nothing typed is read or sent.", "A first-run route in the Tauri app that keeps licensed features locked until activation. The pop-up is an app dialog that sends the sign-in to the account service; the token is stored in the macOS Keychain."],
  signin: ["Sign in inside the app with the account that has the license. Passkey and password recovery are one click away.", "Nothing typed is read or sent. The sample-account chooser under the window decides which license state you see next.", "A first-party sign-in API over TLS with rate limits, passkeys through the system sheet and optional 2-step. The Rust host handles the credentials, the password is never stored or logged, only a token goes to the Keychain."],
  create: ["Create an account with an email and a strong passphrase; says plainly what is (not) collected.", "No account is created. The next screen is a mock email check.", "Hosted sign-up, email verification, breached-password check, terms and privacy pages from counsel."],
  verify: ["Proves the email is real before a license can be attached.", "Accepts the sample code 123456. Wrong codes show a calm error and a retry counter.", "Server-issued one-time codes or links, short expiry, attempt and resend limits."],
  recover: ["Reset a password without touching licenses or activations.", "No email is sent. The reply is worded so it never reveals whether an address has an account.", "Single-use, short-lived reset links; sessions signed out; notification email to the owner."],
  nolicense: ["A signed-in account with no license is a normal state, not an error. Clear next steps.", "Purchase and plan screens are mock. 'Simulate a purchase' is a reviewer control.", "Payments provider, verified purchase webhook, entitlement written server-side."],
  buy: ["The website checkout: what you get, your email, billing details, payment. One page, no account needed first; the license attaches to your email.", "Every field is prefilled sample data. Nothing you type is read, stored or sent, and no payment exists. Pay runs a timer; 'declined' is a reviewer control.", "A payment provider's hosted checkout so card details never reach our servers, tax calculation, a verified purchase webhook that creates the entitlement, a receipt, and refund terms written with counsel."],
  purchased: ["Confirms the order, says exactly what happens next and gets the customer to the app.", "No email is sent and no license is created. The order number and receipt are sample data.", "A webhook-created entitlement on the account, a receipt email, and a set-password or passkey step for a new account."],
  activating: ["Short, honest progress while this Mac is registered.", "Timed animation only.", "Authenticated call that records this install and returns a signed entitlement."],
  active: ["Confirms the license is active here, which Mac, and that offline use is fine.", "Sample license and device. 'Open SUBMOTIF' continues inside the prototype.", "A signed, short-lived entitlement stored locally and verified by the app on each launch."],
  limit: ["Explains the limit without blame and lets the customer free a slot, even for a Mac they no longer have.", "Deactivation only changes prototype state.", "Server-side device records, swap rate limit, audit trail, support override."],
  offline: ["A returning Mac keeps working during an outage. Shows how long offline use remains.", "Grace period figures are samples.", "Entitlement with a signed expiry; the app verifies it offline and re-checks when online."],
  offlinefirst: ["Being honest: the first activation needs one connection. Offers retry and an offline file route.", "Retry always fails; 'connection restored' is a reviewer control.", "Status page, retry with backoff, optional offline activation file (challenge/response)."],
  account: ["Self-service home for the license: Macs, replacement, downloads, support, security, upgrade.", "All data is sample. Deactivation, passkeys and sessions only change prototype state. Upgrade is a mock.", "Account service, device records, billing portal, session store, support tooling."],
  open: ["The last step: open the app with a valid license.", "A browser cannot launch an installed app by itself. This prototype fakes the hand-off and says so.", "A registered submotif:// URL scheme (no deep-link plugin exists in apps/desktop yet), Keychain storage, signed entitlement check."],
};
const review = (name) => { const n = NOTES[name]; if (!n) return ""; return `<aside class="review" aria-label="Review notes for this screen"><div><h2>What this screen does</h2>${esc(n[0])}</div><div><h2>Simulated here</h2>${esc(n[1])}</div><div><h2>Needed for real</h2>${esc(n[2])}</div></aside>`; };

/* ---------------------------------------------------------------- screens */
const SCREENS = {};

SCREENS.download = () => {
  const d = S.dl;
  let cta;
  if (d.state === "idle") {
    cta = `<button class="btn primary xl" type="button" data-act="download" data-k="dl">${ic("dl")} Download for macOS</button>
      <p class="meta"><span class="mono">${FILE}</span><span class="sep">·</span><span>Disk image</span><span class="sep">·</span><span>Beta 0.1.0</span> ${tag("Sample file")}</p>`;
  } else if (d.state === "going") {
    cta = `<div class="dl-prog" role="status"><div class="bar" data-w="${d.pct}"><span></span></div><p id="dlpct">Downloading ${FILE}… ${d.pct}%</p></div>`;
  } else {
    cta = `<div class="card dl-done"><h2>${ic("check")} Downloaded</h2>
      <p class="text2">Nothing was really downloaded. On a Mac, ${FILE} would now be in your Downloads folder.</p>
      <div><button class="btn primary" type="button" data-act="go" data-arg="install" data-k="dlnext">Show me the installer ${ic("arrow")}</button></div></div>`;
  }
  const inner = `<div class="site">
    <div class="site-nav"><div class="brand">${mark()}<div><span class="word">SUBMOTIF</span><small>Provisional name</small></div></div>
      <ul aria-label="Site"><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Release notes">Release notes</button></li><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Help center">Help</button></li><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Account sign-in on the web">Account</button></li></ul></div>
    <div class="ticks" aria-hidden="true"></div>
    <div class="hero"><div>
      <p class="eyebrow">For macOS · Apple silicon</p>
      <h1>Download SUBMOTIF <em>for Mac</em></h1>
      <p class="lead">Local-first DJ set preparation and mixing. Your music and library stay on your Mac. The account is only for your license.</p>
      <div class="cta">${cta}</div>
    </div>
    <div class="hero-art" aria-hidden="true"><span class="ring"></span><span class="ring two"></span><span class="pulse"></span>${appicon()}</div></div>
    <div class="trio">
      <div class="card step"><span class="num">STEP 1</span><h2>Open the file</h2><p>Double-click <span class="mono">${FILE}</span> in Downloads. A window opens with SUBMOTIF and an Applications shortcut.</p></div>
      <div class="card step"><span class="num">STEP 2</span><h2>Drag to Applications</h2><p>Drop SUBMOTIF onto Applications. That is the whole installation. Nothing else runs.</p></div>
      <div class="card step"><span class="num">STEP 3</span><h2>Open and sign in</h2><p>Open SUBMOTIF, sign in once, and your license is attached to this Mac.</p></div>
    </div>
    <div class="two">
      <div class="card"><h2>What you are downloading</h2><p class="sub">One file. No installer program.</p>
        <div class="file">${appicon()}<div><code>${FILE}</code><p class="text2 filenote">A disk image containing SUBMOTIF.app and a shortcut to Applications. You can download it before you buy; a license is only checked when you open the app.</p></div></div>
        <details class="verify-box"><summary>Verify your download (optional)</summary>A checksum would appear here once a real build is published.<code>SHA-256: sample-value-not-a-real-checksum</code></details></div>
      <div class="card"><h2>Before you install ${tag("Sample")}</h2><p class="sub">Requirements to be confirmed on a qualified build.</p>
        <ul class="reqs"><li>${ic("check")}<span>Mac with Apple silicon (M1 or later)</span></li><li>${ic("check")}<span>macOS 13 Ventura or later <span class="muted">(target, not yet qualified)</span></span></li><li>${ic("check")}<span>Internet for the first sign-in; works offline afterwards</span></li><li>${ic("check")}<span>Intel Macs are not supported in this build</span></li></ul></div>
    </div>
    <div class="linkrow"><button class="linkbtn" type="button" data-act="placeholder" data-arg="Release notes">Release notes</button><button class="linkbtn" type="button" data-act="placeholder" data-arg="Installation guide">Installation guide</button><button class="linkbtn" type="button" data-act="placeholder" data-arg="Help and support">Help &amp; support</button><button class="linkbtn" type="button" data-act="placeholder" data-arg="System requirements">System requirements</button></div>
  </div>`;
  return browser("submotif.example/download", inner);
};

SCREENS.install = () => {
  const p = S.dmg.phase;
  const done = p === "done";
  const overlay = p === "copying" ? `<div class="dmg-copy"><div class="sheet" role="status"><h2>Copying “SUBMOTIF” to Applications…</h2><div class="bar" data-w="${S.dmg.pct}"><span></span></div><p id="copypct">${S.dmg.pct}%</p></div></div>` : "";
  const appItem = done ? "" : `<button class="dmg-item src" type="button" data-k="dmgapp" aria-label="SUBMOTIF app. Drag onto Applications, or press Enter to copy it there.">${appicon()}<span>SUBMOTIF</span></button>`;
  const inner = `<div class="install">
    <div class="dmg" aria-label="Disk image window (preview)"><div class="win-bar">${lights}<span class="win-title">SUBMOTIF</span><span class="badge-prev">${tag("Preview")}</span></div>
      <div class="dmg-stage">
        <h1 class="dmg-title" tabindex="-1">${done ? "SUBMOTIF is in Applications" : "Drag SUBMOTIF to Applications"}<small>${done ? "You can eject this disk image now." : "That is the whole installation."}</small></h1>
        ${done ? "" : `<svg class="dmg-arrow" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><line x1="2" y1="12" x2="86" y2="12"/><path d="M80 3l16 9-16 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
        ${appItem}
        <div class="dmg-item dest" aria-hidden="true"><svg viewBox="0 0 128 128"><use href="#i-folder"/></svg><span>Applications${done ? " ✓" : ""}</span></div>
        <p class="dmg-foot" aria-hidden="true">SUBMOTIF 0.1.0 · disk image</p>${overlay}
      </div></div>
    <div class="card install-next">${done
      ? `<h2>${ic("check")} Installed</h2><p class="text2">SUBMOTIF now lives in your Applications folder. Open it from Applications, Launchpad or Spotlight. The first time, macOS asks you to confirm.</p><div class="row"><button class="btn primary" type="button" data-act="go" data-arg="gatekeeper" data-k="opennow">Open SUBMOTIF ${ic("arrow")}</button><button class="btn ghost" type="button" data-act="eject" data-k="eject">Eject disk image</button></div>`
      : `<h2>How to install</h2><p class="text2">Drag the SUBMOTIF icon onto the Applications folder. No drag? Focus the icon and press Enter, or use the button.</p><div class="row"><button class="btn primary" type="button" data-act="copy" data-k="copybtn"${p === "copying" ? " disabled" : ""}>Move SUBMOTIF to Applications</button></div>`}
      ${pnote("This is an in-page preview of a disk-image window. No .dmg exists yet: the repository can only produce unsigned installers in CI, and a real, signed DMG needs a Mac (see SIMULATED_VS_REAL.md).")}
    </div></div>`;
  return `<div class="install-wrap">${inner}</div>`;
};

SCREENS.gatekeeper = () => desk(`
  <div class="sysdialog" role="alertdialog" aria-labelledby="gkt" aria-describedby="gkd">
    ${appicon()}
    <h1 id="gkt" tabindex="-1">“SUBMOTIF” is an app downloaded from the Internet. Are you sure you want to open it?</h1>
    <p id="gkd">Safari downloaded this file today. Apple checked it for malicious software and none was detected.</p>
    <div class="btns"><button class="sysbtn" type="button" data-act="gk-cancel" data-k="gkc">Cancel</button><button class="sysbtn default" type="button" data-act="go" data-arg="welcome" data-k="gko">Open</button></div>
  </div>
  <p class="pnote float"><b>Simulated macOS dialog</b>This is what a signed and notarised app shows. SUBMOTIF is not signed or notarised yet, so today’s builds would show a stronger warning.</p>`);

const sampleChooser = () => `<fieldset class="samples"><legend>Prototype · sample account</legend>
  ${[["active", "Has a license, one Mac slot free"], ["none", "Signed up, no license yet"], ["limit", "License already on 2 Macs"], ["down", "License service unreachable"]]
    .map(([v, l]) => `<label><input type="radio" name="scn" value="${v}" data-change="scn"${S.scenario === v ? " checked" : ""}> ${esc(l)}</label>`).join("")}
  <small>Decides which state you see after signing in. Nothing you type is read or sent.</small></fieldset>`;

const authTabs = (on) => `<div class="seg" role="group" aria-label="Sign in or create account"><button type="button" data-act="go" data-arg="signin" aria-pressed="${on === "signin"}" data-k="tabIn">Sign in</button><button type="button" data-act="go" data-arg="create" aria-pressed="${on === "create"}" data-k="tabNew">Create account</button></div>`;

const signForm = () => `<form data-form="signin" novalidate>
    <div class="field"><label for="si-email">Email</label><input id="si-email" type="email" value="${EMAIL}" autocomplete="off" spellcheck="false" aria-describedby="si-note"></div>
    <div class="field"><label for="si-pw">Password</label><div class="pw"><input id="si-pw" type="password" value="sample-password" autocomplete="off" aria-describedby="si-note"><button class="eye" type="button" data-act="pw-toggle" aria-pressed="false" aria-label="Show password" data-k="eye">${ic("eye")}</button></div></div>
    <div class="rowend"><label class="check inline"><input type="checkbox" checked> <span>Keep me signed in on this Mac</span></label><button class="linkbtn" type="button" data-act="go" data-arg="recover" data-k="forgot">Forgot password?</button></div>
    <button class="btn primary block lg" type="submit" data-k="submit">Sign in</button>
  </form>
  <div class="divider">or</div>
  <button class="btn block" type="button" data-act="passkey" data-arg="signin" data-k="pk"><svg class="ic" aria-hidden="true" focusable="false" viewBox="0 0 48 48"><use href="#i-fp"/></svg> Sign in with Touch ID or a passkey</button>
  <p class="muted fine" id="si-note">Sample values. This prototype ignores whatever you type; please do not enter a real password.</p>`;
SCREENS.welcome = () => gate(`
  <div class="miniflow" aria-label="Three short steps"><span class="on">1 Account</span><i></i><span>2 License</span><i></i><span>3 Open</span></div>
  <h1 tabindex="-1">Welcome to SUBMOTIF</h1>
  <p class="lead">Sign in with the account that has your license. Your music and library stay on this Mac.</p>
  ${signForm()}
  <p class="pop-links"><span>New here? <button class="linkbtn" type="button" data-act="go" data-arg="create" data-k="w2">Create an account</button></span><span>No license yet? <button class="linkbtn" type="button" data-act="plans" data-k="w3">Buy one on our website</button></span></p>
  <details class="why"><summary>Why do I need an account?</summary><ul>
    <li>${ic("check")}<span><b>Your license, not your files.</b> Your music, library and projects never leave this Mac. The account only holds your email, your license and which Macs use it.</span></li>
    <li>${ic("check")}<span><b>Moving Macs is easy.</b> Deactivate the old one from any browser and activate the new one in a minute.</span></li>
    <li>${ic("check")}<span><b>It works offline.</b> After you activate, SUBMOTIF keeps working without internet for a while and quietly re-checks when you are back online.</span></li></ul></details>`, { hero: true }) + sampleChooser();



SCREENS.signin = () => gate(`${authTabs("signin")}
  <h1 tabindex="-1">Sign in</h1><p class="lead">Use the account that has your license. Your files are never uploaded.</p>
  ${signForm()}`, { hero: true }) + sampleChooser();

SCREENS.create = () => gate(`${authTabs("create")}
  <h1 tabindex="-1">Create your account</h1><p class="lead">The account only stores your email, your license and the Macs using it. You will confirm your email next.</p>
  <form data-form="create" novalidate>
    <div class="field"><label for="ca-email">Email</label><input id="ca-email" type="email" value="${EMAIL}" autocomplete="off" spellcheck="false" aria-describedby="ca-note"></div>
    <div class="field"><label for="ca-pw">Password</label><input id="ca-pw" type="password" value="sample-passphrase-here" autocomplete="off" aria-describedby="ca-hint ca-note"><span class="hint" id="ca-hint">At least 12 characters. A few random words make a strong, easy passphrase. You can add a passkey later.</span></div>
    <label class="check"><input type="checkbox" checked> <span>I agree to the Terms and Privacy Policy ${tag("Placeholder")}</span></label>
    <button class="btn primary block" type="submit" data-k="submit">Create account</button>
  </form>
  <p class="muted fine" id="ca-note">No account is created. Sample values only; please do not enter a real password.</p>`, { hero: true }) + sampleChooser();

SCREENS.verify = () => gate(`
    <h1 tabindex="-1">Check your email</h1>
    <p class="lead">We sent a 6-digit code to <b>${EMAIL}</b>, so only you can attach a license or move it between Macs. ${tag("Nothing was sent")}</p>
    <form data-form="verify" novalidate>
      <div class="codes${S.codeBad ? " bad" : ""}" role="group" aria-label="6-digit code">${[0, 1, 2, 3, 4, 5].map((i) => `<input inputmode="numeric" maxlength="1" pattern="[0-9]" autocomplete="off" aria-label="Digit ${i + 1} of 6" data-digit="${i}">`).join("")}</div>
      ${S.codeBad ? `<p class="err-msg" role="alert">${ic("x")}<span>${S.attempts > 0 ? `That code doesn’t match. ${S.attempts} ${S.attempts === 1 ? "try" : "tries"} left. Check the latest email, or send a new code.` : "Too many tries for this code. Send a new code to keep going. Your account is fine."}</span></p>` : ""}
      <div class="actions row"><button class="btn primary" type="submit" data-k="submit"${S.attempts === 0 ? " disabled" : ""}>Verify email</button><button class="btn ghost" type="button" data-act="fillcode" data-k="fill">Use sample code 123456</button></div>
    </form>
    <p class="text2 t14"><button class="linkbtn" type="button" id="resend" data-act="resend" data-k="resend"${S.resendIn > 0 ? " disabled" : ""}>${S.resendIn > 0 ? `Send a new code in ${S.resendIn}s` : "Send a new code"}</button> · <button class="linkbtn" type="button" data-act="go" data-arg="create" data-k="wrong">Wrong email?</button></p>
    ${pnote("Production would also allow a magic link. Codes expire quickly and tries are limited, which is what the counter above shows.")}
  `, { hero: true });

SCREENS.recover = () => {
  const st = S.recover;
  let body;
  if (st === "email") body = `<h1 tabindex="-1">Reset your password</h1><p class="lead">Enter your email and we will send a reset link. Your license and Macs are not affected.</p>
    <form data-form="recover" novalidate><div class="field"><label for="rc-email">Email</label><input id="rc-email" type="email" value="${EMAIL}" autocomplete="off" spellcheck="false"></div><button class="btn primary block" type="submit" data-k="submit">Send reset link</button></form>`;
  else if (st === "sent") body = `<div class="bigstate info">${ic("check")}</div><h1 tabindex="-1">Check your email</h1><p class="lead">If an account exists for that address, a reset link is on its way. The link works once and expires soon. ${tag("Nothing was sent")}</p>
    <div class="actions"><button class="btn primary" type="button" data-act="rc-open" data-k="open">Open the sample email</button><button class="btn ghost" type="button" data-act="rc-resend" data-k="again">Send it again</button></div>`;
  else if (st === "reset") body = `<h1 tabindex="-1">Choose a new password</h1><p class="lead">Use at least 12 characters. A few random words work well.</p>
    <form data-form="recover2" novalidate><div class="field"><label for="rc-pw">New password</label><input id="rc-pw" type="password" value="sample-new-passphrase" autocomplete="off"></div><button class="btn primary block" type="submit" data-k="submit">Save password</button></form>`;
  else body = `<div class="bigstate ok">${ic("check")}</div><h1 tabindex="-1">Password updated</h1><p class="lead">You’re all set. We signed you out of other sessions for safety. Your license and activated Macs are exactly as you left them.</p>
    <div class="actions"><button class="btn primary" type="button" data-act="go" data-arg="signin" data-k="back">Sign in</button></div>`;
  return gate(`${body}<p class="mt"><button class="linkbtn" type="button" data-act="go" data-arg="signin" data-k="tosign">Back to sign in</button></p>`, { hero: true });
};

SCREENS.nolicense = () => gate(`
    <div class="bigstate info">${ic("key")}</div>
    <h1 tabindex="-1">No license on this account yet</h1>
    <p class="lead">You’re signed in as <b>${EMAIL}</b>. SUBMOTIF can’t open until this account has a license. Nothing has been installed or removed.</p>
    <div class="actions"><button class="btn primary" type="button" data-act="plans" data-k="opts">Buy a license on our website</button>
      <button class="btn" type="button" data-act="linkbuy" data-k="link">I bought with a different email</button></div>
    <p class="text2 t14">Checkout opens in your browser, so you never enter payment details inside the app. <button class="linkbtn" type="button" data-act="signout" data-k="out">Sign out</button></p>
    <div class="ctrl"><span class="eyebrow mute">Prototype control</span><button class="btn small" type="button" data-act="purchase" data-k="buy">Simulate: purchase completed</button></div>
  `);

/* ---- buy a license (website) */
const PRICE = 99, money = (n) => `€${n.toFixed(2)}`, ORDER_NO = "SAMPLE-0001";
const payLabel = () => `${ic("lock")} Pay ${money(PRICE)} (simulated)`;
const buyNav = (sub, back) => `<div class="site-nav"><div class="brand">${mark()}<div><span class="word">SUBMOTIF</span><small>${sub}</small></div></div>
  <ul aria-label="Page">${back ? `<li><button class="linkbtn" type="button" data-act="buy-back" data-k="back">← Back</button></li>` : ""}<li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Help center">Help</button></li></ul></div><div class="ticks" aria-hidden="true"></div>`;

SCREENS.buy = () => browser("submotif.example/buy", `<div class="site">${buyNav("Checkout · provisional name", true)}
  <div class="buy-head"><p class="eyebrow">Buy a license ${tag("Simulated checkout")}</p><h1 tabindex="-1">Get your SUBMOTIF license</h1>
    <p class="lead">One license for you, on up to 2 Macs at a time. Your music and library stay on your Mac.</p></div>
  <div class="buy">
    <form data-form="buy" novalidate autocomplete="off">
      <p class="pnote buy-warn"><b>Sample details</b>Everything below is prefilled sample data. Nothing is charged, stored or sent, and no real payment exists. Please do not type a real card number or password.</p>
      <fieldset class="fs"><legend>1 · Your license</legend>
        <div class="opt"><b>SUBMOTIF license</b><span>One person · up to 2 Macs at a time · move it any time · 12 months of updates ${tag("Sample terms")}</span></div>
        <p class="muted fine13 padt">Need a third Mac later? You will be able to add one from your account.</p></fieldset>
      <fieldset class="fs"><legend>2 · Your email</legend>
        <div class="field"><label for="b-email">Email</label><input id="b-email" type="email" value="${EMAIL}" autocomplete="off" spellcheck="false" aria-describedby="b-email-h"><span class="hint" id="b-email-h">Your license is attached to this email and the receipt goes here. No password needed yet: you set a password or passkey when you first sign in to SUBMOTIF.</span></div></fieldset>
      <fieldset class="fs"><legend>3 · Billing details</legend>
        <div class="field"><label for="b-name">Full name</label><input id="b-name" type="text" value="Sample Customer" autocomplete="off"></div>
        <div class="row2"><div class="field"><label for="b-country">Country or region</label><select id="b-country" autocomplete="off"><option>Poland</option><option>Germany</option><option>United Kingdom</option><option>United States</option><option>Other country or region</option></select></div>
          <div class="field"><label for="b-zip">Postal code</label><input id="b-zip" type="text" value="00-000" autocomplete="off"></div></div>
        <p class="muted fine13">Tax is worked out from this at payment ${tag("Sample")}</p></fieldset>
      <fieldset class="fs"><legend>4 · Payment</legend>
        <p class="pnote">In production this part is the payment provider’s own hosted form, so card details never reach SUBMOTIF’s servers. Here it is a drawing with sample values.</p>
        <div class="field padt"><label for="b-card">Card number</label><input id="b-card" type="text" inputmode="numeric" value="4242 4242 4242 4242" autocomplete="off"></div>
        <div class="row2"><div class="field"><label for="b-exp">Expiry</label><input id="b-exp" type="text" value="12 / 30" autocomplete="off"></div>
          <div class="field"><label for="b-cvc">Security code</label><input id="b-cvc" type="text" inputmode="numeric" value="123" autocomplete="off"></div></div></fieldset>
      <label class="check"><input type="checkbox" checked> <span>I agree to the Terms and the Refund policy ${tag("Placeholder")}</span></label>
      <p class="err-msg" id="buy-err" role="alert" tabindex="-1" hidden>${ic("x")}<span></span></p>
      <button class="btn primary xl block" type="submit" data-k="pay">${payLabel()}</button>
      <p class="muted fine">Payment would be handled by a payment provider (none chosen). SUBMOTIF would never store card numbers.</p>
      <div class="ctrl"><span class="eyebrow mute">Prototype control</span><button class="btn small" type="button" data-act="buy-decline" aria-pressed="false" data-k="dec">Simulate: next payment is declined</button></div>
    </form>
    <aside class="card order" aria-labelledby="h-ord"><h2 id="h-ord">Order summary ${tag("Sample price")}</h2>
      <div class="line"><span>SUBMOTIF license</span><span>${money(PRICE)}</span></div>
      <div class="line"><span>Tax</span><span class="muted">Calculated at payment</span></div>
      <div class="line total"><span>Total today</span><span>${money(PRICE)}</span></div>
      <p class="muted fine13 padt">The price is a placeholder. The real price has not been decided.</p>
      <ul class="get" aria-label="What you get">${["Active on up to 2 Macs, and you can move it yourself", "Keeps working offline after you activate", "Your music and library are never uploaded", "A receipt by email"].map((t) => `<li>${ic("check")}<span>${t}</span></li>`).join("")}</ul></aside>
  </div></div>`);

SCREENS.purchased = () => browser("submotif.example/buy/complete", `<div class="site">${buyNav("Order confirmed · provisional name", false)}
  <div class="done-wrap"><div class="bigstate ok">${ic("check")}</div>
    <p class="eyebrow">Order confirmed ${tag("Simulated")}</p>
    <h1 tabindex="-1">Thank you. Your license is ready.</h1>
    <p class="lead">It is attached to <b>${EMAIL}</b>. Nothing was charged and nothing was emailed: this is a sample order.</p>
    <div class="two">
      <section class="card" aria-labelledby="h-next"><h2 id="h-next">What happens next</h2>
        <ol class="steps-list"><li>Open SUBMOTIF on your Mac. Not installed yet? Download it first.</li><li>Sign in with <b>${EMAIL}</b>. If this is your first time you set a password or passkey after a quick email check.</li><li>The license activates on that Mac by itself. You can use a second Mac the same way.</li></ol>
        <div class="btns"><button class="btn primary" type="button" data-act="purchase-continue" data-k="cont">${S.signedIn ? "Back to SUBMOTIF" : "Sign in to SUBMOTIF"} ${ic("arrow")}</button><button class="btn" type="button" data-act="go" data-arg="download" data-k="dl3">${ic("dl")} Download for Mac</button></div></section>
      <section class="card" aria-labelledby="h-rcpt"><h2 id="h-rcpt">Receipt ${tag("Sample")}</h2>
        <dl class="facts"><dt>Order</dt><dd>${ORDER_NO}</dd><dt>Date</dt><dd>19 Dec 2026</dd><dt>Item</dt><dd>SUBMOTIF license</dd><dt>Total</dt><dd>${money(PRICE)}</dd><dt>Paid with</dt><dd>Sample card ending 4242</dd><dt>Status</dt><dd>Simulated, no charge</dd></dl>
        <p class="muted fine13">A real receipt would be emailed to you and kept on your account page.</p></section>
    </div></div></div>`);

const ACT_STEPS = ["Verifying your account", "Checking your license", "Registering this Mac"];
SCREENS.activating = () => gate(`
  <div class="bigstate info">${ic("spin", "")}</div>
  <h1 tabindex="-1">Activating this Mac</h1><p class="lead">This only takes a moment. Your files aren’t touched. ${tag("Simulated")}</p>
  <div role="status"><ul class="proglist">${ACT_STEPS.map((t, i) => `<li class="${S.actStep > i ? "done" : S.actStep === i ? "now" : ""}">${S.actStep > i ? ic("check") : S.actStep === i ? ic("spin") : `<span class="gap"></span>`}<span>${t}</span></li>`).join("")}</ul></div>
`, { center: true });

SCREENS.active = () => {
  const mac = S.devices.find((d) => d.isThis) || THIS_MAC();
  return gate(`
    <div class="bigstate ok">${ic("check")}</div>
    <h1 tabindex="-1">License active on this Mac</h1>
    <p class="lead">You’re all set. SUBMOTIF will keep working offline and quietly re-check when you’re online.</p>
    <dl class="facts"><dt>License</dt><dd>SUBMOTIF license ${tag("Sample")}</dd><dt>Account</dt><dd>${EMAIL}</dd><dt>This Mac</dt><dd>${esc(mac.name)} · ${esc(mac.chip)}</dd><dt>Macs using it</dt><dd>${S.devices.length} of ${S.limit}</dd><dt>Offline use</dt><dd>Up to 14 days between check-ins ${tag("Sample")}</dd></dl>
    <div class="actions row"><button class="btn primary xl" type="button" data-act="open-app" data-k="openapp">Open SUBMOTIF</button><button class="btn" type="button" data-act="go" data-arg="account" data-k="manage">Manage license &amp; Macs ${ic("ext")}</button></div>
    <details class="why slim"><summary>How is this Mac identified?</summary><p class="text2 t14 padb">With a random ID created when you activate, stored in the macOS Keychain. No serial numbers, no hardware fingerprint, no scanning. Deactivating or reinstalling simply retires the ID.</p></details>
  `, { center: true });
};

SCREENS.limit = () => {
  const rows = S.devices.map((d) => `<label class="dev pick${S.limitPick === d.id ? " sel" : ""}" for="pick-${d.id}"><span class="glyph">${ic("mac")}</span><div><strong class="dname">${esc(d.name)} ${d.stale ? `<span class="chip warn">Not used in a while</span>` : ""}</strong><p>${esc(d.chip)} · ${esc(d.os)} · Last seen ${esc(d.seen)}</p></div><input type="radio" id="pick-${d.id}" name="pickdev" value="${d.id}" data-change="pick"${S.limitPick === d.id ? " checked" : ""} aria-label="Deactivate ${esc(d.name)}"></label>`).join("");
  return gate(`
    <div class="bigstate warn">${ic("mac")}</div>
    <h1 tabindex="-1">Your license is on ${S.limit} Macs already</h1>
    <p class="lead">One license works on ${S.limit} Macs at a time. Choose one to deactivate and this Mac takes its place. Don’t have that Mac any more? That’s fine, you don’t need it.</p>
    <div class="devs" role="radiogroup" aria-label="Choose a Mac to deactivate">${rows}</div>
    <p class="muted fine13 swaps">Swaps used in the last 30 days: ${S.swapsUsed} of ${S.swapsMax} ${tag("Sample")}</p>
    <div class="actions row"><button class="btn primary" type="button" data-act="limit-go" data-k="lgo"${S.limitPick ? "" : ' aria-disabled="true"'}>Deactivate selected &amp; activate this Mac</button><button class="btn" type="button" data-act="go" data-arg="account" data-k="lman">Manage on the web ${ic("ext")}</button></div>
    <p class="text2 t14">Need more than ${S.limit} Macs? <button class="linkbtn" type="button" data-act="plans" data-k="lmore">See options</button> or <button class="linkbtn" type="button" data-act="placeholder" data-arg="Contact support">contact support</button>.</p>
  `, { center: true, wide: true });
};

const graceBar = (used) => `<div class="days" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i class="${i < used ? "used" : ""}"></i>`).join("")}</div>`;
SCREENS.offline = () => gate(`
  <div class="bigstate warn">${ic("wifi-off")}</div>
  <h1 tabindex="-1">Can’t reach the license service</h1>
  <p class="lead">That’s usually temporary, and it doesn’t affect your music or projects. This Mac was activated earlier, so you can keep working.</p>
  <div class="grace"><strong>Offline use is fine for 11 more days ${tag("Sample")}</strong>${graceBar(3)}<span class="text2">Last verified 3 days ago. SUBMOTIF re-checks automatically when you’re online, and will remind you well before offline time runs out.</span></div>
  <div class="actions row"><button class="btn primary" type="button" data-act="continue-offline" data-k="cont">Continue offline</button><button class="btn${S.tryBusy ? " spin" : ""}" type="button" data-act="retry" data-k="retry"${S.tryBusy ? " disabled" : ""}>${S.tryBusy ? ic("spin") + " Trying…" : "Try again"}</button></div>
  <p id="retrymsg" class="text2 t14 retrymsg" role="status">${S.tries ? "Still can’t connect. We’ll keep trying in the background." : ""}</p>
  <div class="ctrl"><span class="eyebrow mute">Prototype control</span><button class="btn small" type="button" data-act="restore" data-k="restore">Simulate: connection restored</button></div>
`, { center: true });

SCREENS.offlinefirst = () => gate(`
  <div class="bigstate warn">${ic("wifi-off")}</div>
  <h1 tabindex="-1">We need a connection, just once</h1>
  <p class="lead">Activating this Mac needs a quick check with the license service, and it can’t be reached right now. Your account and license are safe.</p>
  <ul class="plain-list"><li>${ic("check")}<span>Check your internet connection or VPN, then try again.</span></li><li>${ic("check")}<span>After this first activation, SUBMOTIF works offline.</span></li><li>${ic("check")}<span>No connection at all? An offline activation file lets you finish on another device.</span></li></ul>
  <div class="actions row"><button class="btn primary${S.tryBusy ? " spin" : ""}" type="button" data-act="retry" data-k="retry"${S.tryBusy ? " disabled" : ""}>${S.tryBusy ? ic("spin") + " Trying…" : "Try again"}</button><button class="btn" type="button" data-act="offlinefile" data-k="file">Use an offline activation file</button><button class="btn ghost" type="button" data-act="placeholder" data-arg="Service status page" data-k="status">Check service status</button></div>
  <p id="retrymsg" class="text2 t14 retrymsg" role="status">${S.tries ? "Still can’t connect. Nothing has changed on your account." : ""}</p>
  <div class="ctrl"><span class="eyebrow mute">Prototype control</span><button class="btn small" type="button" data-act="restore" data-k="restore">Simulate: connection restored</button></div>
`, { center: true });

/* ---- account dashboard (web) */
const devRow = (d) => `<li class="dev${d.isThis ? " this" : ""}"><span class="glyph">${ic("mac")}</span><div><h3>${esc(d.name)} ${d.isThis ? `<span class="chip ok">This Mac</span>` : ""}${d.stale ? `<span class="chip warn">Not used in a while</span>` : ""}</h3><p>${esc(d.chip)} · ${esc(d.os)} · Activated ${esc(d.added)} · Last seen ${esc(d.seen)}</p></div><button class="btn small danger" type="button" data-act="deact" data-arg="${esc(d.id)}" data-k="deact-${esc(d.id)}">Deactivate<span class="sr-only"> ${esc(d.name)}</span></button></li>`;

SCREENS.account = () => {
  const free = freeSlots();
  const thisActive = S.devices.some((d) => d.isThis);
  const slots = Array.from({ length: S.limit }, (_, i) => `<i class="${i < S.devices.length ? "on" : ""}"></i>`).join("");
  const inner = `<div class="site">
    <div class="site-nav"><div class="brand">${mark()}<div><span class="word">SUBMOTIF</span><small>Account · provisional name</small></div></div>
      <ul aria-label="Account"><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Help center">Help</button></li><li><button class="linkbtn" type="button" data-act="signout" data-k="so">Sign out</button></li></ul></div>
    <div class="ticks" aria-hidden="true"></div>
    <div class="dash-head"><div><p class="eyebrow">Account ${tag("Sample data")}</p><h1 tabindex="-1">Your license</h1><p>Signed in as <b>${EMAIL}</b> <span class="chip ok">${ic("check")} Email verified</span></p></div>
      <div><button class="btn primary" type="button" data-act="open-web" data-k="openweb"${thisActive ? "" : ' aria-disabled="true"'}>Open SUBMOTIF</button></div></div>
    ${thisActive ? "" : `<div class="banner" role="status"><span>This Mac isn’t activated${free > 0 ? ", and you have a free slot." : ". All slots are in use; deactivate one below to continue."}</span>${free > 0 ? `<button class="btn small primary" type="button" data-act="activate-this" data-k="actthis">Activate this Mac</button>` : ""}</div>`}
    <div class="grid">
      <section class="card lic c7" aria-labelledby="h-lic"><div class="lic-top"><div><p class="eyebrow mute">License</p><h2 id="h-lic">SUBMOTIF license</h2><p class="text2">Single user · up to ${S.limit} Macs at a time</p></div><span class="chip ok">${ic("check")} Active</span></div>
        <dl><div><dt>Purchased</dt><dd>12 Nov 2026</dd></div><div><dt>Order</dt><dd class="mono fine13">SMX-SAMPLE-0001</dd></div><div><dt>Type</dt><dd>Perpetual ${tag("Sample")}</dd></div></dl>
        <div class="slotline"><span class="slots" role="img" aria-label="${S.devices.length} of ${S.limit} Mac slots in use">${slots}</span><strong>${S.devices.length} of ${S.limit} Macs in use</strong><span class="text2">${free > 0 ? `${free} slot free` : "No free slots"}</span></div></section>
      <section class="card c5" aria-labelledby="h-up"><h2 id="h-up">Upgrade or add a license ${tag("Mock")}</h2><p class="sub">Need more Macs, or a license for someone else?</p><button class="btn" type="button" data-act="plans" data-k="upg">View options</button><p class="muted fine">Opens the sample checkout. Nothing is charged.</p></section>
      <section class="card c12" aria-labelledby="h-dev"><h2 id="h-dev">Your Macs</h2><p class="sub">Deactivate any Mac, even one you no longer have. It frees a slot straight away.</p>
        ${S.devices.length ? `<ul class="devs" aria-label="Activated Macs">${S.devices.map(devRow).join("")}</ul>` : `<p class="empty text2">No Macs are activated yet.</p>`}
        <div class="ctrl"><button class="btn primary" type="button" data-act="replace" data-k="repl">Activate a replacement Mac</button><span class="muted fine13">Self-service swaps in the last 30 days: ${S.swapsUsed} of ${S.swapsMax} ${tag("Sample")}</span></div></section>
      <section class="card c6" aria-labelledby="h-dl"><h2 id="h-dl">Download ${tag("Sample")}</h2><p class="sub">Latest version for macOS (Apple silicon).</p>
        <ul class="rows"><li><span>SUBMOTIF 0.1.0 beta</span><span class="mono muted fine">${FILE}</span></li><li><span>Released</span><span>19 Dec 2026</span></li><li><span>Requires</span><span>macOS 13+</span></li></ul>
        <div class="ctrl"><button class="btn" type="button" data-act="go" data-arg="download" data-k="dl2">${ic("dl")} Download for macOS</button><button class="linkbtn" type="button" data-act="placeholder" data-arg="Release notes" data-k="rn">Release notes</button><button class="linkbtn" type="button" data-act="placeholder" data-arg="Older versions" data-k="old">Older versions</button></div></section>
      <section class="card c6" aria-labelledby="h-help"><h2 id="h-help">Help &amp; support</h2><p class="sub">Replaced a Mac, lost one, or stuck? We’ll sort it out.</p>
        <ul class="rows"><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Installation guide">Installation guide</button></li><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Moving SUBMOTIF to a new Mac">Moving SUBMOTIF to a new Mac</button></li><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Lost access to your email">Lost access to your email?</button></li><li><button class="linkbtn" type="button" data-act="placeholder" data-arg="Contact support">Contact support</button></li></ul></section>
      <section class="card c12" aria-labelledby="h-sec"><h2 id="h-sec">Sign-in &amp; security</h2><p class="sub">Calm defaults that protect your license. All toggles are simulated.</p>
        <ul class="rows"><li><span>${ic("check")} Email verified</span><span class="muted">${EMAIL}</span></li>
          <li><span>${ic("key")} Passkeys</span><span>${S.passkeys} saved · <button class="linkbtn" type="button" data-act="passkey" data-arg="create" data-k="addpk">Add a passkey</button></span></li>
          <li><span>Two-step verification</span><button class="switch" type="button" role="switch" aria-checked="${S.twoStep}" aria-label="Two-step verification" data-act="twostep" data-k="two"></button></li>
          <li><span>Signed-in sessions</span><span>This browser${S.otherSessions ? ` + ${S.otherSessions} other` : ""} ${S.otherSessions ? `<button class="linkbtn" type="button" data-act="signout-others" data-k="soo">Sign out others</button>` : ""}</span></li></ul></section>
    </div></div>`;
  return browser("submotif.example/account", inner);
};

/* ---- opening the app */
SCREENS.open = () => {
  const ph = S.openPhase;
  if (ph === "prompt") return desk(`<div class="sysdialog" role="alertdialog" aria-labelledby="opt" aria-describedby="opd"><span class="sysicon">${ic("ext")}</span><h1 id="opt" tabindex="-1">Allow “submotif.example” to open “SUBMOTIF”?</h1><p id="opd">This is the prompt a browser shows before it hands a link to an installed app. It only works if the app has registered a URL scheme. SUBMOTIF has not yet.</p><div class="btns"><button class="sysbtn" type="button" data-act="open-cancel" data-k="oc">Cancel</button><button class="sysbtn default" type="button" data-act="open-allow" data-k="oa">Allow</button></div></div>`);
  if (ph === "launching") return desk(`<div class="launching" role="status"><h1 class="launch-h" tabindex="-1">Opening SUBMOTIF…</h1></div><div class="dock" aria-hidden="true"><i></i><i></i><i></i><span class="bounce">${appicon()}</span><i></i></div>`);
  const chip = S.offlineMode ? `<span class="chip warn stat">Offline · license valid 11 more days ${tag("Sample")}</span>` : `<span class="chip ok stat">${ic("check")} Licensed · active on this Mac</span>`;
  return `<div class="install wide">${appWin(`<div class="appmock"><div class="top"><span class="word">SUBMOTIF</span><span class="tabs" aria-hidden="true"><span class="on">Library</span><span>Discover</span><span>Set</span><span>Lab</span><span>Booth</span><span>Learn</span><span>Settings</span></span>${chip}</div>
    <div class="body"><h1 tabindex="-1">You’re in.</h1><p class="text2">Placeholder window. The real app is the Tauri app in <span class="mono">apps/desktop</span>; this only shows where the license state would appear.</p>${tag("Placeholder window")}</div></div>`, { cls: "" })}
    <div class="card needs"><h2>What a real “Open SUBMOTIF” needs</h2><ul>
      <li><b>A registered URL scheme.</b> The signed Mac app declares a scheme such as <span class="mono">submotif://</span>. The browser then asks permission before opening it. A browser cannot start an installed app on its own. No deep-link plugin exists in <span class="mono">apps/desktop</span> yet.</li>
      <li><b>Sign-in in the system browser.</b> The app opens the browser, receives a one-time code on return (OAuth with PKCE) and exchanges it. The app never sees the password.</li>
      <li><b>Keychain and a signed entitlement.</b> The session token lives in the macOS Keychain. The app verifies a short-lived, signed entitlement locally on every launch, so offline use works.</li>
      <li><b>A signed, notarised build</b> and a fallback message (“open SUBMOTIF from Applications”) for when the link does nothing.</li></ul></div>
    <div class="navrow"><button class="btn ghost" type="button" data-act="restart" data-k="restart">Restart the prototype</button></div></div>`;
};

/* ---------------------------------------------------------------- modals + toasts */
let modalReturn = null;
let pendingDeact = null;   // { id, after } while the deactivate confirmation is open
function openModal(html, { alert = false } = {}) {
  const root = $("#modal-root");
  modalReturn = document.activeElement;
  root.innerHTML = `<div class="scrim" data-scrim><div class="modal" role="${alert ? "alertdialog" : "dialog"}" aria-modal="true" aria-labelledby="mt" tabindex="-1">${html}</div></div>`;
  stage.inert = true; $("#rv").inert = true;
  const dlg = $(".modal", root);
  (dlg.querySelector("[data-autofocus]") || dlg.querySelector("button, input") || dlg).focus();
}
function closeModal() {
  const root = $("#modal-root");
  if (!root.firstChild) return;
  root.innerHTML = ""; stage.inert = false; $("#rv").inert = false;
  if (modalReturn && document.contains(modalReturn)) modalReturn.focus(); else focusHeading();
  modalReturn = null;
}
function toast(msg, kind = "") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`; el.textContent = msg;
  $("#toasts").appendChild(el);
  $("#live").textContent = msg;
  setTimeout(() => el.remove(), 5000);
}

const passkeyModal = (mode) => openModal(`<div class="sys-modal"><span class="eyebrow">${tag("Simulated macOS sheet")}</span><svg class="fp ic" aria-hidden="true"><use href="#i-fp"/></svg>
  <h2 id="mt">${mode === "create" ? "Save a passkey for submotif.example?" : "Sign in to submotif.example?"}</h2>
  <p>${mode === "create" ? "A passkey lets you sign in with Touch ID instead of a password." : "Use Touch ID to sign in with your passkey."} Nothing is stored in this prototype.</p>
  <div class="btns center"><button class="sysbtn" type="button" data-act="close">Cancel</button><button class="sysbtn default" type="button" data-act="passkey-ok" data-arg="${mode}" data-autofocus>Use Touch ID</button></div></div>`);

function confirmDeactivate(d, after) {
  if (S.swapsUsed >= S.swapsMax) {
    openModal(`<p class="eyebrow">Self-service limit</p><h2 id="mt">Let’s sort this with support</h2><p>You’ve used all ${S.swapsMax} self-service swaps for the last 30 days ${tag("Sample")}. This limit exists to stop licenses being passed around, not to get in your way. If you’ve really replaced a Mac, support will free the slot quickly.</p><div class="btns"><button class="btn ghost" type="button" data-act="close" data-autofocus>Close</button><button class="btn primary" type="button" data-act="placeholder" data-arg="Contact support">Contact support</button></div>`, { alert: true });
    return;
  }
  pendingDeact = { id: d.id, after };
  openModal(`<p class="eyebrow">Deactivate a Mac</p><h2 id="mt">Deactivate ${esc(d.name)}?</h2>
    <p>${d.isThis ? "This is the Mac you’re using now. SUBMOTIF will ask you to activate it again before it opens." : `${esc(d.name)} will ask you to sign in again before SUBMOTIF opens on it.`} Your music, library and projects on that Mac are not touched, and you can activate it again later.</p>
    <p class="muted fine13">Uses 1 of your remaining ${S.swapsMax - S.swapsUsed} self-service swaps this month ${tag("Sample")}.</p>
    <div class="btns"><button class="btn ghost" type="button" data-act="close" data-autofocus>Keep it</button><button class="btn danger" type="button" data-act="deact-ok">Deactivate ${esc(d.name)}</button></div>`, { alert: true });
}

/* ---------------------------------------------------------------- chrome (ruler, jump menu) */
function buildChrome() {
  $("#jump").innerHTML = STEPS.map(([n, l]) => `<optgroup label="${n} · ${l}">${Object.entries(ROUTES).filter(([, r]) => r.step === n).map(([k, r]) => `<option value="${k}">${esc(r.label)}</option>`).join("")}</optgroup>`).join("");
}
function updateChrome(name) {
  const st = ROUTES[name].step;
  $("#ruler").innerHTML = STEPS.map(([n, l]) => `<li class="${n === st ? "cur" : n < st ? "done" : ""}"><button type="button" data-act="step" data-arg="${n}"${n === st ? ' aria-current="step"' : ""}><span class="n">${String(n).padStart(2, "0")}</span><span class="l">${l}</span></button></li>`).join("");
  $("#jump").value = name;
  const wrap = $(".ruler-wrap"), cur = $("#ruler li.cur");
  if (wrap && cur) wrap.scrollLeft = cur.offsetLeft - (wrap.clientWidth - cur.offsetWidth) / 2;
  document.title = `${ROUTES[name].label} · SUBMOTIF onboarding prototype`;
}

/* ---------------------------------------------------------------- render + router */
function focusHeading() {
  const h = $("h1, [role=alertdialog] h2", stage);
  if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } else stage.focus({ preventScroll: true });
}
function hydrate() {
  $$("[data-w]").forEach((el) => el.style.setProperty("--w", `${el.dataset.w}%`));
  if (current === "install" && S.dmg.phase === "idle") wireDmg();
  if (current === "verify") wireCodes();
}
function render(keep) {
  const k = keep === undefined ? document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k : keep;
  const prev = window.scrollY;
  const nav = SEQ.indexOf(current);
  stage.innerHTML = `${SCREENS[current]()}${review(current)}<div class="navrow"><button class="btn small ghost" type="button" data-act="prev" data-k="prev"${nav <= 0 ? " disabled" : ""}>← Previous screen</button><button class="btn small ghost" type="button" data-act="next" data-k="next"${nav >= SEQ.length - 1 ? " disabled" : ""}>Next screen →</button></div>`;
  hydrate();
  if (k) { const el = $(`[data-k="${k}"]`, stage); if (el) el.focus({ preventScroll: true }); }
  window.scrollTo(0, prev);
}
function show(name) {
  if (!ROUTES[name]) name = "download";
  clearTimers(); closeModalQuiet();
  ensure(name);
  current = name;
  if (name === "download") S.dl = { state: "idle", pct: 0 };
  if (name === "install") S.dmg = { phase: "idle", pct: 0 };
  if (name === "verify") { S.attempts = 5; S.codeBad = false; S.resendIn = 0; }
  if (name === "recover") S.recover = "email";
  if (name === "buy") S.buy = { decline: false, busy: false };
  if (name === "offline" || name === "offlinefirst") { S.tries = 0; S.tryBusy = false; }
  if (name === "open") { S.openPhase = S.openFrom === "web" ? "prompt" : "launching"; S.openFrom = "app"; if (S.openPhase === "launching") later(() => { S.openPhase = "running"; render(null); focusHeading(); }, 2100); }
  if (name === "activating") runActivation();
  updateChrome(name);
  stage.classList.add("enter"); setTimeout(() => stage.classList.remove("enter"), 600);
  render(null);
  window.scrollTo(0, 0);
  focusHeading();
  $("#live").textContent = ROUTES[name].label;
}
function closeModalQuiet() { const r = $("#modal-root"); if (r.firstChild) { r.innerHTML = ""; stage.inert = false; $("#rv").inert = false; } }
function go(name) { if (location.hash === `#/${name}`) show(name); else location.hash = `#/${name}`; }
window.addEventListener("hashchange", () => show(location.hash.replace(/^#\/?/, "")));

/* ---------------------------------------------------------------- flows */
function runActivation() {
  S.actStep = 0;
  later(() => { S.actStep = 1; render(null); }, 800);
  later(() => { S.actStep = 2; render(null); }, 1600);
  later(() => { S.actStep = 3; render(null); }, 2400);
  later(() => { activateThisMac(); go("active"); }, 2900);
}
function afterAuth() {
  S.signedIn = true; S.offlineMode = false;
  if (S.scenario === "active") { S.devices = seedDevices("active"); S.activated = false; go("activating"); }
  else if (S.scenario === "none") { S.devices = []; S.activated = false; go("nolicense"); }
  else if (S.scenario === "limit") { S.devices = seedDevices("limit"); S.activated = false; S.limitPick = null; go("limit"); }
  else { go("offlinefirst"); }
}
function startDownload() {
  S.dl = { state: "going", pct: 0 }; render("dl");
  every(() => {
    S.dl.pct = Math.min(100, S.dl.pct + 6 + Math.floor(Math.random() * 10));
    const bar = $(".dl-prog .bar"); if (bar) { bar.dataset.w = S.dl.pct; bar.style.setProperty("--w", `${S.dl.pct}%`); }
    const t = $("#dlpct"); if (t) t.textContent = `Downloading ${FILE}… ${S.dl.pct}%`;
    if (S.dl.pct >= 100) { clearTimers(); S.dl.state = "done"; render(null); $("#live").textContent = "Download finished (simulated)"; $("[data-k=dlnext]", stage)?.focus(); }
  }, 130);
}
function startCopy() {
  if (S.dmg.phase !== "idle") return;
  S.dmg = { phase: "copying", pct: 0 }; render(null);
  every(() => {
    S.dmg.pct = Math.min(100, S.dmg.pct + 9 + Math.floor(Math.random() * 9));
    const bar = $(".dmg-copy .bar"); if (bar) { bar.dataset.w = S.dmg.pct; bar.style.setProperty("--w", `${S.dmg.pct}%`); }
    const t = $("#copypct"); if (t) t.textContent = `${S.dmg.pct}%`;
    if (S.dmg.pct >= 100) { clearTimers(); S.dmg = { phase: "done", pct: 100 }; render(null); $("#live").textContent = "SUBMOTIF copied to Applications (simulated)"; $("[data-k=opennow]", stage)?.focus(); }
  }, 140);
}
function wireDmg() {
  const app = $(".dmg-item.src"), dest = $(".dmg-item.dest");
  if (!app || !dest) return;
  let start = null, moved = 0, dragged = false;
  const over = (e) => { const r = dest.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
  app.addEventListener("pointerdown", (e) => { if (e.button !== 0) return; app.setPointerCapture(e.pointerId); start = { x: e.clientX, y: e.clientY }; moved = 0; dragged = false; app.classList.add("dragging"); });
  app.addEventListener("pointermove", (e) => { if (!start) return; const dx = e.clientX - start.x, dy = e.clientY - start.y; moved = Math.max(moved, Math.hypot(dx, dy)); if (moved > 6) dragged = true; app.style.setProperty("--dx", `${dx}px`); app.style.setProperty("--dy", `${dy}px`); dest.classList.toggle("hot", over(e)); });
  const end = (e) => { if (!start) return; const hit = over(e); start = null; app.classList.remove("dragging"); dest.classList.remove("hot"); if (hit && dragged) { startCopy(); } else { app.style.setProperty("--dx", "0px"); app.style.setProperty("--dy", "0px"); } };
  app.addEventListener("pointerup", end); app.addEventListener("pointercancel", end);
  app.addEventListener("click", (e) => { if (e.detail === 0) { startCopy(); } else if (!dragged) { toast("Drag SUBMOTIF onto Applications. Or press Enter on the icon, or use the button below."); } dragged = false; });
}
function wireCodes() {
  const boxes = $$(".codes input");
  boxes.forEach((b, i) => {
    b.addEventListener("input", () => { b.value = b.value.replace(/\D/g, "").slice(0, 1); if (b.value && boxes[i + 1]) boxes[i + 1].focus(); });
    b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && boxes[i - 1]) boxes[i - 1].focus(); });
    b.addEventListener("paste", (e) => { const t = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6); if (!t) return; e.preventDefault(); t.split("").forEach((c, j) => { if (boxes[j]) boxes[j].value = c; }); (boxes[Math.min(t.length, 5)]).focus(); });
  });
}
function startResendTimer() {
  S.resendIn = 20;
  every(() => { S.resendIn -= 1; const b = $("#resend"); if (b) { b.disabled = S.resendIn > 0; b.textContent = S.resendIn > 0 ? `Send a new code in ${S.resendIn}s` : "Send a new code"; } if (S.resendIn <= 0) clearTimers(); }, 1000);
}

/* ---------------------------------------------------------------- actions */
function act(name, arg, el) {
  switch (name) {
    case "go": go(arg); break;
    case "step": go(STEP_ENTRY[arg]); break;
    case "prev": go(SEQ[Math.max(0, SEQ.indexOf(current) - 1)]); break;
    case "next": go(SEQ[Math.min(SEQ.length - 1, SEQ.indexOf(current) + 1)]); break;
    case "close": closeModal(); break;
    case "placeholder": toast(`Placeholder: “${arg}” would open here. No page exists yet.`, "warn"); break;
    case "download": startDownload(); break;
    case "copy": startCopy(); break;
    case "eject": toast("Disk image ejected (simulated)."); el.disabled = true; break;
    case "gk-cancel": toast("Cancelled. Open SUBMOTIF again from Applications when you’re ready.", "warn"); go("install"); break;
    case "plans": if (current !== "buy" && current !== "purchased") S.buyFrom = current; go("buy"); break;
    case "buy-back": go(S.buyFrom && S.buyFrom !== "buy" && S.buyFrom !== "purchased" ? S.buyFrom : "welcome"); break;
    case "buy-decline": S.buy.decline = !S.buy.decline; el.setAttribute("aria-pressed", String(S.buy.decline)); toast(S.buy.decline ? "The next payment will be declined (simulated)." : "The next payment will go through (simulated)."); break;
    case "purchase-continue": go(S.signedIn ? "activating" : "signin"); break;
    case "passkey": passkeyModal(arg); break;
    case "passkey-ok": closeModal(); if (arg === "create") { S.passkeys += 1; render(null); toast("Passkey saved (simulated)."); } else { toast("Signed in with a passkey (simulated)."); afterAuth(); } break;
    case "fillcode": $$(".codes input").forEach((b, i) => { b.value = "123456"[i]; }); $$(".codes input")[5]?.focus(); break;
    case "resend": S.attempts = 5; S.codeBad = false; toast("A new sample code is ready: 123456. Nothing was emailed."); startResendTimer(); render("resend"); break;
    case "rc-open": S.recover = "reset"; render(null); focusHeading(); break;
    case "rc-resend": toast("Sample reset link sent again. Nothing was emailed."); break;
    case "purchase": toast("Purchase simulated. Your account now has a license."); S.justBought = true; S.scenario = "active"; S.devices = seedDevices("active"); go("activating"); break;
    case "linkbuy": openModal(`<p class="eyebrow">Link a purchase ${tag("Mock")}</p><h2 id="mt">Bought with a different email?</h2><p>In production you would enter your order number and confirm by email, and the purchase would move to this account. Here we just pretend it was found.</p><div class="btns"><button class="btn ghost" type="button" data-act="close" data-autofocus>Cancel</button><button class="btn primary" type="button" data-act="purchase-found">Simulate: purchase found</button></div>`); break;
    case "purchase-found": closeModal(); act("purchase"); break;
    case "pw-toggle": { const f = $("#si-pw"); if (!f) break; const show = f.type === "password"; f.type = show ? "text" : "password"; el.setAttribute("aria-pressed", String(show)); el.setAttribute("aria-label", show ? "Hide password" : "Show password"); el.innerHTML = ic(show ? "eye-off" : "eye"); break; }
    case "signout": S.signedIn = false; S.activated = false; S.devices = []; toast("Signed out (simulated)."); go("welcome"); break;
    case "open-app": S.openFrom = "app"; go("open"); break;
    case "open-web": if (el.getAttribute("aria-disabled") === "true") { toast("Activate this Mac first.", "warn"); break; } S.openFrom = "web"; go("open"); break;
    case "open-allow": S.openPhase = "launching"; render(null); focusHeading(); later(() => { S.openPhase = "running"; render(null); focusHeading(); }, 2100); break;
    case "open-cancel": toast("Cancelled. In production the page would explain how to open SUBMOTIF from Applications.", "warn"); go("account"); break;
    case "continue-offline": S.offlineMode = true; S.activated = true; if (!S.devices.some((d) => d.isThis)) S.devices.unshift(THIS_MAC()); S.openFrom = "app"; go("open"); break;
    case "retry": if (S.tryBusy) break; S.tryBusy = true; render("retry"); later(() => { S.tryBusy = false; S.tries += 1; render("retry"); $("#live").textContent = "Still can’t reach the license service (simulated)."; }, 1300); break;
    case "restore": toast("Connection restored (simulated)."); if (current === "offline") { S.offlineMode = false; go("active"); } else { S.devices = seedDevices("active"); S.activated = false; S.scenario = "active"; go("activating"); } break;
    case "offlinefile": openModal(`<p class="eyebrow">Offline activation ${tag("Simulated")}</p><h2 id="mt">Activate without internet on this Mac</h2><ol class="num"><li>This Mac shows a short request code.</li><li>On any device with internet, sign in and enter that code on the activation page.</li><li>You get a small activation file. Drop it onto SUBMOTIF here.</li></ol><p class="muted fine13">Shown for completeness; no code or file exists in this prototype.</p><div class="btns"><button class="btn primary" type="button" data-act="close" data-autofocus>Got it</button></div>`); break;
    case "limit-go": { if (!S.limitPick) { toast("Choose a Mac to deactivate first.", "warn"); break; } const d = S.devices.find((x) => x.id === S.limitPick); confirmDeactivate(d, "activate"); break; }
    case "deact": { const d = S.devices.find((x) => x.id === arg); if (d) confirmDeactivate(d, "stay"); break; }
    case "deact-ok": {
      const { id, after } = pendingDeact || {}, d = S.devices.find((x) => x.id === id);
      pendingDeact = null; closeModal();
      if (!d) break;
      S.devices = S.devices.filter((x) => x.id !== id); S.swapsUsed += 1; if (d.isThis) S.activated = false; S.limitPick = null;
      if (after === "activate") { toast(`${d.name} deactivated. Activating this Mac…`); go("activating"); }
      else { render(null); toast(`${d.name} deactivated. ${freeSlots()} slot${freeSlots() === 1 ? "" : "s"} free (simulated).`); }
      break; }
    case "activate-this": if (freeSlots() > 0) { go("activating"); } break;
    case "replace": {
      const free = freeSlots();
      openModal(`<p class="eyebrow">Replacement Mac</p><h2 id="mt">Activate a replacement Mac</h2>
        ${free > 0 ? `<p>You have ${free} free slot${free === 1 ? "" : "s"}, so the new Mac can activate straight away.</p>` : `<p>All ${S.limit} slots are in use. Deactivate the Mac you’re replacing first (you don’t need access to it), then continue.</p>`}
        <ol class="num"><li>${free > 0 ? "" : "Deactivate the old Mac from this page. "}Download SUBMOTIF on the new Mac.</li><li>Open it and sign in with ${EMAIL}.</li><li>It activates automatically, and you’re done.</li></ol>
        <div class="btns"><button class="btn ghost" type="button" data-act="close" data-autofocus>Not now</button><button class="btn primary" type="button" data-act="replace-dl">Get SUBMOTIF for the new Mac</button></div>`); break; }
    case "replace-dl": closeModal(); go("download"); break;
    case "twostep": S.twoStep = !S.twoStep; render("two"); toast(`Two-step verification ${S.twoStep ? "on" : "off"} (simulated).`); break;
    case "signout-others": S.otherSessions = 0; render(null); toast("Other sessions signed out (simulated)."); break;
    case "restart": S = fresh(); toast("Prototype restarted."); go("download"); break;
    default: break;
  }
}

/* ---------------------------------------------------------------- events */
document.addEventListener("click", (e) => {
  if (e.target.matches("[data-scrim]")) { closeModal(); return; }
  const t = e.target.closest("[data-act]");
  if (!t || t.disabled) return;
  act(t.dataset.act, t.dataset.arg, t);
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target.closest("[data-form]"); if (!f) return;
  switch (f.dataset.form) {
    case "signin": {
      const btn = $("[data-k=submit]", stage); if (!btn || btn.disabled) break;
      btn.disabled = true; btn.classList.add("spin"); btn.innerHTML = `${ic("spin")} Signing in…`;
      $("#live").textContent = "Signing in (simulated)";
      later(afterAuth, 900);
      break; }
    case "create": S.verifyFrom = "create"; go("verify"); break;
    case "verify": {
      const code = $$(".codes input").map((b) => b.value).join("");
      if (code === "123456") { S.signedIn = true; S.scenario = "none"; S.devices = []; toast("Email verified (simulated)."); go("nolicense"); }
      else if (code.length < 6) { toast("Enter all 6 digits.", "warn"); }
      else { S.attempts = Math.max(0, S.attempts - 1); S.codeBad = true; render(null); $("#live").textContent = "That code doesn’t match."; $$(".codes input")[0]?.focus(); }
      break; }
    case "buy": {
      if (S.buy.busy) break;
      const btn = $("[data-k=pay]", stage), err = $("#buy-err");
      S.buy.busy = true; err.hidden = true;
      btn.disabled = true; btn.classList.add("spin"); btn.innerHTML = `${ic("spin")} Processing…`;
      $("#live").textContent = "Processing payment (simulated)";
      later(() => {
        S.buy.busy = false;
        if (S.buy.decline) {
          S.buy.decline = false;
          const d = $("[data-act=buy-decline]", stage); if (d) d.setAttribute("aria-pressed", "false");
          btn.disabled = false; btn.classList.remove("spin"); btn.innerHTML = payLabel();
          err.querySelector("span").textContent = "The payment didn’t go through (simulated). No money was taken. Check the details or try another card. Your order is still here.";
          err.hidden = false; err.focus();
        } else { S.justBought = true; S.scenario = "active"; S.devices = []; S.activated = false; toast("Payment accepted (simulated)."); go("purchased"); }
      }, 1500);
      break; }
    case "recover": S.recover = "sent"; render(null); focusHeading(); break;
    case "recover2": S.recover = "done"; render(null); focusHeading(); break;
    default: break;
  }
});
document.addEventListener("change", (e) => {
  const t = e.target.closest("[data-change]"); if (!t) return;
  if (t.dataset.change === "scn") { S.scenario = t.value; }
  if (t.dataset.change === "pick") { S.limitPick = t.value; render(`dummy`); const el = $(`#pick-${t.value}`); if (el) el.focus({ preventScroll: true }); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#modal-root").firstChild) closeModal(); });
$("#jump").addEventListener("change", (e) => go(e.target.value));
$("#btnReset").addEventListener("click", () => { S = fresh(); toast("Prototype reset."); go("download"); });
$("#btnAbout").addEventListener("click", () => openModal(`<p class="eyebrow">About this prototype</p><h2 id="mt">A reviewable mock, not a product</h2>
  <p>This shows how someone could go from downloading SUBMOTIF for Mac to opening it with a valid license. It is a static page with no network access and no storage.</p>
  <p><span class="tag">Simulated</span> an action that only changes this page &nbsp; <span class="tag">Sample</span> invented data &nbsp; <span class="tag">Mock</span> a nonfunctional entry point</p>
  <p>Use the numbered ruler or the <b>Jump</b> menu to visit any screen or state. <b>Reset</b> starts over.</p>
  <p class="muted fine13">Read next to this folder: <a href="DESIGN_NOTE.md" target="_blank" rel="noopener">DESIGN_NOTE.md</a> (flow and license model) and <a href="SIMULATED_VS_REAL.md" target="_blank" rel="noopener">SIMULATED_VS_REAL.md</a> (what is fake, what would be real).</p>
  <div class="btns"><button class="btn primary" type="button" data-act="close" data-autofocus>Close</button></div>`));

/* ---------------------------------------------------------------- boot */
buildChrome();
show(location.hash.replace(/^#\/?/, "") || "download");
})();
