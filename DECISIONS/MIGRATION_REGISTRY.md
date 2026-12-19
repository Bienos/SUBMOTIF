# Migration registry — one number per database schema step across all branches
Created 19 Dec 2026 (ADR-111). Branches had reused the same migration numbers for different tables (see "Older
numberings" below). A library records the highest number it has applied and the app runs only higher numbers, so
two branches using the same number for different steps silently skip one of them after a merge.

**Rules**
- Migration numbers are global across branches. Before adding one to `host/src/db.rs`, take the next free number
  below and add its row here **in the same commit**, with the first 12 hex digits of the SHA-256 of its SQL text
  (the same hash the app stores in `schema_migrations.migration_hash`).
- Never change the SQL of a migration that any build has applied; add a new one. Prefer `IF NOT EXISTS` so a library
  that reached the same table another way still upgrades.
- When numberings collide, the line that merges them adds a catch-up migration (as 8 and 10 below) and records the
  older numbering here.
- `host/src/db.rs` test `migrations_match_registry` fails if a migration is missing here or its fingerprint differs.

Next free number: **12**.

## Canonical sequence (integration line `claude/dreamy-tesla-ukxwq2`, plus later rows)

| # | What it does | SHA-256 (12) | Introduced by |
|---|---|---|---|
| 1 | Core library: assets, locations, grid/analysis revisions, heads, cues, passages, projects, revisions, crates, settings | `211d311ebb20` | all branches |
| 2 | `external_metadata` (MusicBrainz hypotheses) | `90b0ee3bc58b` | all branches |
| 3 | `derived_assets` (research stems) | `9fda7ce6f8d8` | all branches |
| 4 | `cues.loop_end_frame` (saved loops) | `5ea64baf5382` | all branches |
| 5 | `cues.active` (active loops) | `bf05e6daad3d` | all branches |
| 6 | `asset_licences` (open-licence imports), if not exists | `126bb3951c59` | adoring-ritchie line, canonical form on dreamy-tesla |
| 7 | `transfer_trials` (transfer practice), if not exists | `22a706671fb7` | laughing-bell line, canonical form on dreamy-tesla |
| 8 | Catch-up: `asset_licences`, `transfer_trials`, `drum_marks` if not exists (libraries of either 6/7 numbering) | `183817c1f2b3` | dreamy-tesla |
| 9 | `drum_marks`, if not exists | `052b6b22145b` | laughing-bell line, canonical form on dreamy-tesla |
| 10 | Catch-up for the Talk line: `asset_licences`, `transfer_trials`, `drum_marks`, `music_jobs` if not exists (plus the `music_jobs` column check in `Db::migrate`) | `23db2142d68a` | dreamy-tesla |
| 11 | `groove_takes` (groove sketch), if not exists | `201e9e15c24a` | laughing-keller-lmwzkm (ADR-114), canonical form (with the catch-up) on dreamy-tesla |

## Older numberings (before this registry)

| Branch / build | Its numbers | How it converges on the canonical sequence |
|---|---|---|
| laughing-keller-lmwzkm, 19 Dec 2026 (never released) | 10 `bb9c73a34f9b`, 11 `a12d44eb8f37` (same tables, before the integration line folded the catch-up into both) | `CREATE … IF NOT EXISTS` throughout and `Db::migrate` does not re-check applied hashes, so such a library is already at the canonical schema |
| Talk line, `claude/laughing-keller-lmwzkm` up to e52d5d3; **test .dmg of 19 Dec 2026 (e38898c, schema 8)** | 6 `transfer_trials` (`8907c898b193`), 7 `music_jobs` (`c72814a9c473`), 8 `music_jobs` columns (`7fbcbdecafe1`), 9 `drum_marks` (`9f71e3113da1`), 10 `groove_takes` (`c3e986ef4e69`) | at 8 or 9: canonical 9/10 add what is missing, the column check keeps the columns, 11 adds `groove_takes`. A development library at 10 (groove takes, never shipped) skips canonical 10 and lacks `asset_licences`; recreate it |
| `claude/laughing-bell-nwewoy`, `claude/serene-wright-27agbu` | 6 `transfer_trials` (`8907c898b193`), 7 `drum_marks` (`3599a1a367ca`) | at 7: canonical 8–11 |
| `claude/adoring-ritchie-g91c1g` | 6 `asset_licences` without `IF NOT EXISTS` (`b96be4e6dd1b`) | at 6: canonical 7–11 |
| `claude/optimistic-pascal-eyrkqt` | 1–3 only, identical | canonical 4–11 |
| The other 16 branches surveyed on 19 Dec 2026 | 1–5 only, identical to the canonical rows | canonical 6–11 |
