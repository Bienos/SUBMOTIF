# macOS onboarding prototype (mock)

A clickable mock of SUBMOTIF's **download → install → sign in → license → open** experience on a Mac.
**Simulated only**: no accounts, payments, licensing servers, downloads or app launches. All names, dates and devices are
sample data, and nothing you type is read or sent. Not wired into `apps/desktop`, the build or CI.

## Preview

Plain HTML, CSS and JS. No install, no build, no dependencies.

```bash
cd prototypes/macos-onboarding
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open http://127.0.0.1:8000/. Opening `index.html` straight from disk also works.

## Using it

* Click through the flow, or use the **Jump to a screen or state** menu in the bar to reach any screen (sign-in pop-up, create account,
  verify email, recover, no license, **buy a license (checkout)**, order confirmed, activation limit, offline, dashboard, open).
* The numbered ruler shows the seven steps; **Reset** returns to the start; **About** explains what is simulated.
* In the app, sign-in is a **pop-up over a dimmed, locked app** (a blurred tab bar and a slowly pulsing step-sequencer grid, no audio). It has a glowing logo, a show/hide password button, "Keep me signed in on this Mac", a "Sign in with Touch ID or a passkey" button and a "Signing in…" state. The checkout is a website page; on it, "Simulate: next payment is declined" shows the failure path.
* Sample verification code: `123456`. Sign-in accepts anything. Please do not type real card numbers or passwords: nothing is read or sent, but the page is only a drawing.
* In the installer, drag the SUBMOTIF icon onto Applications (or focus it and press Enter).
* Each screen ends with a strip: what it does, what is simulated here, what a real version needs.
* Dashboard has working-looking Deactivate and Replacement flows; they only change prototype state.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell, strict CSP, icon sprite, reviewer bar |
| `styles.css` | Design tokens (copied from `apps/desktop/src/styles.css`), screens, responsive and accessibility rules |
| `app.js` | Router, state, sample data, every screen |
| `assets/logo.svg` | The SUBMOTIF logo, an unmodified copy of `site/assets/logo.svg` from the landing page (branch `claude/magical-euler-ogpuc6`, hosted on Render). `site/` is not on this branch, so the copy keeps the prototype self-contained |
| `DESIGN_NOTE.md` | Flow, research, recommended license model, security design, open decisions |
| `SIMULATED_VS_REAL.md` | What is fake, what a real version needs, what was and was not verified |

Related proposal record: `DECISIONS/ADR-111.md` (status: proposed).
