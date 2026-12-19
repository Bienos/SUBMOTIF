# ADR-068 results — Talk and generated takes (19 Dec 2026)

Environment: Linux x86_64 cloud VM, Xvfb, webkit2gtk 4.1, no audio or MIDI hardware (miniaudio null backend), no
microphone, **no Google API key**. No request to Google was made (free or paid). Fixtures: synthetic `sm_fixture`
tracks (126–150 BPM, seeds 1–7), not music.

## Commands and results
| Command | Result |
|---|---|
| `git merge --ff-only origin/claude/laughing-bell-nwewoy` | fast-forward to 271fd18 (Keep the landing, Return lesson, transfer) |
| `cmake --build engine/build && engine/build/engine_tests` | 39 passed, 0 failed (new: `capture_device_is_separate_and_bounded`: null capture 65 536 samples at 48 kHz into a 1 s ring, 6 464 dropped and counted, drained, 0 s refused) |
| `python3 -I engine/tests/analyzer_fixtures.py engine/build` | 5 passed |
| `cd host && cargo test --lib` | 60 passed, 1 ignored (talk 7, voice 2, google 4, music 4, secrets 1, util base64 1, providers, midi push-to-talk) |
| `cargo test --test security --test library_analysis --test live --test set_maker` | all pass (security 4/4 after fixing `sec05`, see below) |
| `cargo test --lib os_keychain -- --ignored` inside `dbus-run-session` with `gnome-keyring-daemon --unlock` | pass: set / get / delete via Secret Service |
| same without a keyring service | refused with the real cause: `zbus error: Failed to connect to address unix:path=/run/user/0/bus` |
| `cargo test --test google_live` | compiles; 2 ignored (need `GEMINI_API_KEY`; Lyria also `SUBMOTIF_ALLOW_PAID=1`) |
| `npx tsc --noEmit`, `npm run build`, release build (`--features tauri/custom-protocol`) | pass, no warnings |
| `python3 tools/sbom.py` | 379 components: allow 374, review 5 (unchanged MPL set), block 0; `keyring` 4.2.0 + `keyring-core` added (MIT OR Apache-2.0); research guard PASS |
| E2E smoke (`apps/desktop/e2e/smoke.py`, real release binary via tauri-driver) | **52 passed, 0 failed**, 48 s (`adr068_e2e_smoke.txt`) |

New E2E checks in the running app: typed "Same entry, take the bass out one bar earlier." renders the existing
4-beat Keep-the-landing pair on the selected transition with no new revision; "zdejmij dół dwa takty wcześniej" → 8
beats; "two beats" is refused with an explanation (not 2 bars); a music request becomes a priced draft showing the
exact prompt, model, price and what is sent, while generation is off nothing is queued; a stale revision is refused;
the microphone cannot open while spoken requests are off (button disabled, host refuses); Google capabilities off by
default.

## Defect found and fixed
`host/tests/security.rs::sec05` simulated a schema-1 library by dropping later tables but had not been updated for
migration 6 (`transfer_trials`, from the merged branch) — it failed with "table transfer_trials already exists".
It now drops migrations 6 and 7 and asserts both are re-applied.

## Not verified (needs the owner or hardware)
- Any Google call: Gemini tool-call accuracy for English/Polish speech, latency after release, real cost per command;
  the Lyria 4 response shape (parser follows Google's documented `steps[].content[]` path and block codes) and the
  quality, tempo accuracy and usable bars of a real take. Run `host/tests/google_live.rs` with your key.
- A real microphone (device permission prompts on macOS/Windows, 44.1 kHz inputs on hardware; resampler verified on
  synthetic tones at 44.1 and 48 kHz, aliasing < −50 dB).
- MIDI push-to-talk on a controller (mapper logic unit-tested; no ports in the VM).
- Audition of a take through a real headphone output.
