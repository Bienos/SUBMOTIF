# What is simulated, and what a real version needs

Everything in this folder is a **clickable mock**. Nothing here talks to a server, reads what you type, takes a payment,
checks a license or launches an app. The page keeps a reviewer bar with the words "Simulated" visible on every screen, and
each screen has a review strip with three notes: what it does, what is simulated, and what a real version needs.

## Simulated in the prototype

| Area | In the mock | Real version needs |
|---|---|---|
| Download | Fake progress bar for `SUBMOTIF_0.1.0_aarch64.dmg`; **no file is downloaded** | Hosting + CDN, versioned URLs, checksums, release notes, a real signed and notarised DMG |
| Installer | A drawn DMG window; dragging onto "Applications" is a pointer demo | `hdiutil`/create-dmg build with background art, code-signed app, **notarisation**, stapling; clean-Mac install test |
| macOS first-open dialog | A drawn dialog showing the *signed and notarised* experience | Apple Developer ID and notarisation. Current CI builds are unsigned and would show a stronger warning |
| Sign in / create account | A **pop-up over a dimmed, locked app mock** (glowing logo, animated sequencer backdrop) with email and password fields, a show/hide password button, a "keep me signed in" tick box, a "Signing in…" state, a Touch ID / passkey button and a create-account tab; forms accept anything; the tick box does nothing; inputs are **never read or sent** | An in-app dialog that sends credentials to a first-party account service over TLS (handled by the Rust host, never logged), passkeys, TOTP, breached-password check, rate limits, abuse monitoring, a lock screen in `apps/desktop`, tokens in the Keychain |
| Email verification | Accepts only the visible sample code `123456` (6 digits, 5 tries) | Single-use, short-lived codes or links sent by email; server-side attempt counting |
| Password recovery | Four-step walk-through | Reset tokens, session invalidation, owner notification, support path for lost email access |
| License states | Scenario picker: active, none, limit reached, connection problem | Server-side entitlement per account, written from a verified payment event |
| Activation | Timed progress then "active" | Device key pair generated on the Mac (private key in Keychain), server registers the public key, returns a signed entitlement |
| Devices and deactivation | Sample Macs, local state only | Device records, remote deactivation, swap limit, stale-device flagging, email alerts |
| Offline | A retry button and a "continue offline" path | Signature check in the app, grace window, refresh logic, offline activation file |
| Buy a license (website) | A checkout page with prefilled sample details (email, billing, card), an order summary at a **sample price of €99.00**, a "declined" reviewer control and an order-confirmed page. **No payment exists** | Payments provider with hosted card fields (none chosen), tax, receipts, refund policy from counsel, signed webhook, entitlement writer, account creation or linking by email |
| Open SUBMOTIF | A drawn permission prompt, dock bounce and a placeholder app window | A registered URL scheme and `tauri-plugin-deep-link` (not present in `apps/desktop` today); browser permission dialog is the browser's own |
| Data | `demo@submotif.example`, sample Macs, sample dates | Real data and a privacy review (`COMMERCIAL/PRIVACY.md` currently promises no account) |
| Brand | The landing page's logo (`assets/logo.svg`, copied unchanged from `site/assets/logo.svg` on branch `claude/magical-euler-ogpuc6`, the page hosted on Render) and its letter-spaced SUBMOTIF wordmark. The app-icon tile in the DMG, dock and dialogs is that same logo | A macOS `.icns` made from it for `apps/desktop` (the app's own icons are still Tauri templates, see STATUS.md). Name is provisional, no trademark clearance |

## Not part of this work at all

* Any real authentication, payment, licensing server or DRM. No backend code, no SDK, no keys, no network calls (the page's
  Content-Security-Policy forbids them: `default-src 'none'`, no `connect-src`, no form actions).
* Changes to `apps/desktop`, the engine, the host, CI, the SBOM or any release artifact.
* Deployment or publishing. The prototype is not hosted anywhere.

## What was and was not checked

Checked here (ad-hoc scripts run in a scratch folder, **not committed**):

* End-to-end walkthrough in headless Chromium at 1440×900 over `http://127.0.0.1`: download → installer (real pointer drag) →
  first-open dialog → welcome pop-up (sign-in fields inside it, app locked behind it) → activating → active → dashboard
  (deactivate, replacement, checkout entry and Back) → open → running; states reached by the "Jump to" menu; wrong and right
  verification code; limit-reached flow; offline flow. 26 checks, **no request left the prototype folder**, no problems.
* A separate run of the buy flow, 32 checks (including that the sign-in pop-up shows the logo and the "simulated" label): welcome and no-license pop-ups open the checkout and Back returns; sample values are
  prefilled; a declined payment shows a message, keeps the form and moves focus to it; a successful payment shows the
  confirmation and receipt; "Sign in" then activates a brand-new license with no previously activated Mac; no overflow at
  390 px; no console problems; no outside requests.
* axe-core 4 (WCAG 2 A/AA, 2.1, 2.2 AA, best practices) over all 18 routes and 2 modals: 0 violations. This is an
  automated check only and is **not** an accessibility audit.
* No horizontal overflow at 390 px width on any route; keyboard-only install (Enter on the icon) works; focus moves to the
  heading of each new screen.
* The page loads and renders from `file://` with no console or CSP errors.

Not checked:

* Safari and Firefox (only Chromium was run). Real macOS font rendering. A real Mac or phone.
* Manual screen-reader testing, high-contrast and reduced-motion behaviour on a real device, a full WCAG audit.
* Any user testing of the flow or the wording.
* The license model itself: it is a proposal. No part of it has been built or tested.

## Research limits

Only the Native Instruments Native Access FAQ could be read. The Ableton and Serato support pages returned HTTP 403 and
were not worked around, so no claim in `DESIGN_NOTE.md` comes from them. See §2 of the design note for the URLs to check.
