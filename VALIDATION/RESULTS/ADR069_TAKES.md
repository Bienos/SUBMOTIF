# ADR-100 results — usable span, take as a layer, editable takes (19 Dec 2026)

Environment as ADR-098 (Linux VM, null audio device, no microphone, no Google key; no Google request made). The
"take" in the integration and E2E tests is a synthetic kick-less percussion `sm_fixture` track (`--style perc`),
standing in for a Lyria result.

| Command | Result |
|---|---|
| `cd host && cargo test --release --lib` | 64 passed, 1 ignored (new: span 2, editable takes/edits 1, talk layer/edit phrases, render replay regression 1) |
| `cargo test --release --test takes` | pass: real analyser on the kick-less take → 128.0 BPM, grid conf 0.61, span 32 bars (run 48, max bar deviation 0.000%); saved loop idempotent; compare over every eligible track renders; Keep with other tracks locked; stale Keep refused; already-in-set refused; Undo removes the layer |
| `cargo test --release --test set_maker --test multideck --test security --test live --test library_analysis` | all pass after the renderer changes |
| replay regression test with each fix disabled | fails ("engine command queue full"; "engine rejected command kind 5 … reason 1"), passes with the fixes |
| takes test with the automation re-sort restored | fails ("locked material changed"), passes with the fix |
| `npx tsc --noEmit`, `npm run build`, release build | pass, no warnings |
| E2E smoke (real release binary) | **55 passed, 0 failed**, 56 s (`adr069_e2e_smoke.txt`) |

New E2E checks: a take imported into the running app is layered over an unlocked track of the accepted set (locked
tracks refused with a reason), both versions render and nothing is committed; Keep adds one revision, a stale Keep
is refused, Undo removes it; Talk layer/edit requests explain what is missing (no saved / editable take); an editable
quote states that Google keeps the take 55 days; editable takes are off by default.

## Not verified
Editing against Google (request shape from Google's documentation: `store: true`, `previous_interaction_id`);
quality of edits; the take-as-layer panel and inbox span/edit controls were type-checked and built, the flows were
exercised through IPC in the app, not by clicking (a saved generated take needs a Google call); listening.
