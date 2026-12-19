# SUBMOTIF on the Mac: download, install, sign in, license — design note

Status: **design proposal + clickable mock** (19 Dec 2026). Nothing here is implemented. No account, licensing, payment or
packaging system exists in the repository; the prototype in this folder fakes all of it and labels every fake.
Decisions that need the owner are listed in §7 and recorded as proposed in `DECISIONS/ADR-121.md`.

## 1. What the customer experiences

| Step | Screen(s) in the prototype | The promise to the customer |
|---|---|---|
| 1 Download | Download page | One clear file, what it is, what to do next. You can download before buying. |
| 2 Install | DMG preview, macOS first-open check | Drag to Applications. Nothing else runs. macOS asks once; that is normal. |
| 3 Welcome | First launch: the app opens locked and a **pop-up** asks you to sign in | Log in right there with the account that has your license. Links to create an account, buy a license on the website, and a short "why an account". |
| 4 Sign in | The same pop-up: sign in, create account, verify email, recover password | Email and password with a show/hide button and "keep me signed in on this Mac", or a Touch ID / passkey button. Recovery never touches your license. |
| 5 License | Pop-ups for no license, activating, active, limit reached, offline; **website checkout** and order confirmation | Every state says what happened, that files are safe, and what to do next. Buying happens on the website, then the customer signs in to the app. |
| 6 Account | Dashboard (web) | See your Macs, deactivate any of them, add a replacement, download, get help, upgrade. |
| 7 Open | Open SUBMOTIF | A licensed app that keeps working offline. |

Principles: nothing the customer did is blamed; a state is never a dead end; the music and library are never part of the
conversation (the account holds an email, a license and a list of Macs, nothing else).

## 2. Research: what was and was not read

I was asked to review Ableton, Serato and Native Instruments documentation. Honest account of what happened:

* **Native Instruments, Native Access FAQ: read.** It confirms: Native Access handles activation, installation and updates
  in one place; products can be installed individually rather than all at once; registering a hardware product also
  activates its bundled software; installing and updating need an internet connection. It does **not** state a device
  limit or a recovery process, so I took nothing about those from it.
* **Ableton (two pages) and Serato (two pages): not read.** Both sites answered the available fetcher with HTTP 403 and I
  did not work around that. **Nothing in this note is quoted or derived from those four pages.** The patterns below are the
  common shape of account-based music-software licensing and are marked *unverified*; read the linked pages before copying
  any specific (device counts, offline windows, wording, deactivation limits).

  * https://help.ableton.com/hc/en-us/articles/209773585-Authorizing-Live-Online
  * https://help.ableton.com/hc/en-us/articles/115000072830-Authorization-FAQ
  * https://support.serato.com/hc/en-us/articles/227785567-Manage-Serato-DJ-Pro-Activations
  * https://support.serato.com/hc/en-us/articles/227883448-Activating-Serato-DJ-Pro

Patterns worth borrowing (the first two are from the NI FAQ; the rest are *unverified here*):

1. One place does installing, signing in and activating, so the customer is never guessing what comes next. (NI)
2. Install what you need, when you need it; nothing is forced. (NI)
3. A license belongs to an account and is attached to a small number of computers. *(unverified)*
4. The customer can release a computer themselves, including one they can no longer open. *(unverified)*
5. There is a route for a computer without internet. *(unverified)*

## 3. Recommended license model (defaults are proposals for the owner)

**Fit with what the repo already says.** `COMMERCIAL/RELEASE_READINESS.md` holds a *price hypothesis*: a free local demo, a
one-time early-access price, a professional licence with 12 months of updates, optional paid major upgrades, and
"essential live stability and local project access are never gated". This design is built to match that: a perpetual
license (so lapse never locks the app), an `updates_until` date on the entitlement, and a demo that needs no account.
The checkout page shows a **sample price of €99.00**, labelled as such; it sits inside the repo's hypothesised range and is a placeholder, not a decision. The figures in the repo are hypotheses to be pilot-tested.

**Ownership.** One customer account owns each license. A license is never "a key someone types in": it is a server-side
entitlement on the account.

**Default: 2 active Macs per license.** Typical use is a studio Mac plus a laptop for gigs. Trade-offs:

| Active Macs | Good | Bad |
|---|---|---|
| 1 | Strictest; simplest to explain | A DJ with a studio and a gig laptop is blocked on day one; every replacement becomes a support ticket |
| **2 (recommended)** | Fits one person's real setups; a replacement Mac can overlap with the old one for a day | Two people can still split a license (see §5) |
| 3+ | Fewest support contacts | Sharing becomes easy; weakens the purchase |

Sell "extra Mac" as an add-on rather than raising the default.

**Replacing, losing or wiping a Mac.**
* From any browser: *Your Macs → Deactivate*. The Mac does not need to exist, be online or be unlocked. It frees the slot at once.
* The old Mac, if it ever turns up, asks for sign-in and, if no slot is free, shows the limit screen. Its music and projects are untouched.
* A **wiped or reinstalled Mac** is simply a new install: it creates a new device record. The stale record is released by
  deactivating it. Optional: records not seen for ~90 days are offered for release (prototype shows "Not used in a while").
* **Swap limit**, sample 3 self-service deactivations per 30 days. Hitting it routes to support with a calm message and
  a quick human override. The limit deters rotating one license between many people; it must never strand an honest customer.

## 4. Entitlement and offline behaviour

* The server issues a **short-lived signed entitlement** (license id, device id, plan/features, issued-at, expires-at, and
  `updates_until` if updates are time-limited), signed with a private key that never leaves the server. The app embeds public
  keys with key ids so keys can rotate.
* The app verifies the signature **locally on every launch**, so there is no network call in the audio path and offline
  use works.
* Proposal: valid **14 days**, silently refreshed whenever the app is online and the token is older than a day. In-app
  reminders at 3 days left. (All figures are samples.)
* After expiry the app still **opens, shows the library and exports the customer's own projects**; only licensed features
  pause until the next check. Customers are never locked out of their own work because of a flaky connection.
* First activation needs one connection (stated plainly on the connection-problem screen). An offline activation file
  (challenge/response via another device) is offered as the fallback.

## 5. Security and account design (calm, realistic)

**Sign-in (a pop-up from the app, as the owner asked).** The app opens locked and shows a dialog where the customer enters the
email and password of the account that has the license, or uses a passkey. For a first-party account this is sound if:
the credentials go only to SUBMOTIF's own account service over TLS; they are handled by the Rust host (a Tauri command), not
by page script, and are never logged or stored; only a short-lived token reaches the macOS **Keychain**; failed attempts are
rate-limited; and passkeys use the system passkey sheet. The cost compared with signing in through the system browser (OAuth 2.0
code + PKCE, RFC 8252) is that the app itself sees the password and cannot reuse a browser session or a password manager as
easily. If sign-in grows (SSO, hardware keys, risk checks) the same pop-up can hand off to the system browser without
changing the flow. Either way the app never keeps the password.

**Accounts.** Verified email before a license can be attached; **passkeys** first-class, optional TOTP second step;
breached-password check and length-over-complexity rules; session list with "sign out others".

**Recovery.** Single-use, short-lived reset link; replies never reveal whether an address has an account; a reset signs
out other sessions and emails the owner, but **never deactivates a Mac**. Lost access to the email address: support, with
proof of purchase and a short cool-off, rather than an automated bypass.

**Verified purchases, server-side.** Payments provider webhooks (signature-verified, idempotent) create the entitlement.
The app and the browser redirect never decide entitlement. Refunds and chargebacks revoke at the next refresh.

**Checkout (website).** One page, no account needed first: what you get, email, billing details, payment, and an order
summary beside it. The license attaches to the email; the customer sets a password or passkey on first sign-in. Payment uses
the provider's **hosted** fields so card numbers never reach SUBMOTIF's servers. A declined payment says so calmly, keeps the
form, and takes no money. Tax, receipts and refund terms need counsel and a provider; none is chosen. The confirmation page
states exactly what happens next (open the app, sign in, the license activates). Buying is a website action; the app's
"no license" pop-up just sends the customer there.

**Device activation records.** On activation the app generates a key pair; the private key stays in the Keychain, the
public key is registered with a **random device id** and a customer-editable name. Entitlements are bound to that key, so
copying a token to another Mac does not work. No hardware serials, MAC addresses or fingerprinting.

**Rate limits, not walls.** Throttle login attempts, code attempts (the prototype shows 5), resend cooldowns, activations
per day and swaps per 30 days. Unusual patterns (many activations from distant places) **notify the owner by email and
flag for human review**; they do not auto-ban.

**Avoid.** Client-side license keys; permanent machine identifiers; intrusive device fingerprinting; obfuscation as a
substitute for server checks. If vouchers are ever needed (gifts, resellers) they are single-use, redeemed on the server
into the account, never validated offline.

**Privacy.** Licensing calls carry account id, device id and name, app and macOS version, and nothing else: no audio, file
paths, track titles or listening data (consistent with `COMMERCIAL/PRIVACY.md`).

**What this does and does not do.** These controls make the honest path the easiest, deter casual sharing and automated
abuse, and keep a clear audit trail for support. **They do not make piracy impossible.** A determined person can patch a
local binary, and two friends can share one account password; a device cap, new-activation emails, passkeys and human
review reduce that without punishing real customers. A false accusation costs more than a leaked copy, so remediation is
support-led.

## 6. Where the prototype is deliberately imperfect

* The pop-ups are drawn over a dimmed mock of the app's tab bar and a decorative step-sequencer grid (CSS only, no audio; it
  stops under "reduce motion"); the real app has no lock screen or sign-in dialog yet. The Touch ID / passkey button opens a
  drawn "simulated macOS sheet" and then continues as if signed in; a real one needs the system passkey sheet (WebAuthn or
  `ASAuthorization`), which this page cannot call.
* The checkout is a drawing with prefilled sample values. Nothing typed is read, and no payment exists.
* "Open SUBMOTIF" is simulated. A browser cannot start an installed app by itself; it needs a registered URL scheme and the
  browser's own permission prompt. `apps/desktop` has no deep-link plugin yet, so this is design only.
* The macOS first-open dialog shows the *signed and notarised* experience. Current CI builds are unsigned and would show a
  stronger warning (`COMMERCIAL/RELEASE_READINESS.md`, gate G6).
* Requirements, sizes, dates, prices and figures are samples. The €99.00 checkout price is a placeholder.

## 7. Decisions for the owner

1. **Account vs local-first.** `CLAUDE.md` says "no compulsory … account", `COMMERCIAL/PRIVACY.md` says "No required account or
   telemetry", and the release-readiness SEC04 row records "no accounts, tokens, network calls". This design adds an account
   and a license check for paid *release* builds. Proposed reconciliation: the account is a licensing layer only; the free
   demo, development and research builds run without it; nothing but the license check touches the network; lapse never
   blocks the customer's own data (§4). If accepted, `PRIVACY.md` and SEC04 must be updated in the same change. Confirm.
2. License type: the repo's hypothesis is perpetual with 12 months of updates; confirm, and set the price after the pilot.
3. Default of 2 Macs, 3 swaps per 30 days, 14-day offline window.
4. Whether to offer a trial without an account, and for how long.
5. Which hosted auth and payments provider (a financial and legal commitment; nothing is chosen here).

## 8. Suggested build order (after §7)

1. Owner decisions, then ADR-121 accepted or revised.
2. Hosted account service: sign-up, email verification, passkeys, recovery, device records, signed entitlements.
3. Payments webhook to entitlements.
4. Host-side `licence` module + Tauri commands: Keychain storage, signature verification, grace logic. New dependencies
   go through the ADR and `tools/sbom.py`.
5. System-browser sign-in with URL scheme (deep-link plugin).
6. macOS packaging: Developer ID signing, notarisation, real DMG.
7. Account pages (this prototype's dashboard is the layout starting point), support tooling, rate limits.
8. WCAG audit and task-based testing of this flow on a real Mac.
