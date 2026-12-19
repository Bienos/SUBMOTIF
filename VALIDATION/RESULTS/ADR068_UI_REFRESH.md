# ADR-068 UI refresh — verification (19 Dec 2026)
Environment: Linux x86_64 container, Xvfb, no audio device (engine runs silent), tauri-driver 2.0.4 +
WebKitWebDriver (webkit2gtk-driver 4.1, apt). Synthetic fixtures from `engine/build/sm_fixture`
(Alpha 126, Beta 126, Gamma 127, Delta 125, Tool 126 perc, Epsilon 128, Zeta 124; not music).

| Command | Result |
|---|---|
| `cd apps/desktop && npm run build` | PASS |
| `cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build engine/build` | PASS |
| `cd apps/desktop/src-tauri && CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 cargo build --release --features tauri/custom-protocol` | PASS (4 min) |
| `XDG_DATA_HOME=<empty> xvfb-run -a -s "-screen 0 1600x1000x24" bash run.sh` (tauri-driver, then `e2e/smoke.py`) | see below |

## E2E smoke — incomplete because the test driver disconnects
Every run ended with `RemoteDisconnected` from WebKitWebDriver, at a different step each time
(driver log: `Connection reset by peer`; the WebKitWebDriver process was left defunct). Runs on the new build:
13 passed then drop; 29 passed then drop; 13 passed then drop. The pre-restyle commit 6a980de, built and run the same
way, also dropped (23 passed). The drop is therefore in the WebDriver/WebKit setup of this container, not caused by
ADR-068. (Recorded runs in phase07/phase09 completed on an earlier container.)

Best run on the new build (verbatim check names): app starts on Library with empty state; analyser available; import
adds fixtures; background analysis completes (8.2 s); library table shows BPM and key; inspector shows grid tools and
marker; grid correction creates verified revision; discovery modes rank mixable ideas; online lookups off by default;
release build: research stems off and refused; rendered preview plays; A/B comparison recorded; Learn A/B lessons
build and play; accepting a set feeds the set-preference model; accepted set is a new revision (5 tracks, 702 s);
accepted set shows development and explains transitions; lock recorded; regenerate keeps locked opening; undo moves
head back; full set renders and passes gates (peak −0.23 dBFS); cue sheet exported; portable project exports and
re-imports; malformed project file refused; deck plays on engine clock (1.50 s); key lock engages (150 ms
look-ahead); deck loop IN/OUT; hot cue A stores and jumps; jog scratch moves a paused deck; REV + SLIP resumes.
**29 passed, then disconnect.**

Not reached on the new build: the steps after REV/SLIP (Booth EQ slider + 4-deck layout, later Library checks).
The real Tauri WebView rendering of the new style was seen in the run's screenshots (`adr068_set_webview.png`).

## Resolution — full pass
The disconnects came from WebKit's GPU/DMA-buf rendering under Xvfb. With these test-only environment variables
the smoke completes:
```bash
export WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1
XDG_DATA_HOME=<empty> xvfb-run -a -s "-screen 0 1600x1000x24" bash run.sh
```
Result on the ADR-068 build: **46 passed, 0 failed** (verbatim: `adr068_e2e_smoke.txt`). Booth screenshot in the
native WebView: `adr068_booth_webview.png`.
