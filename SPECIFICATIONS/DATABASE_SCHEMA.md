# Logical SQLite schema and storage contract
Normative logical schema, not executable migration. UUID text keys; timestamps UTC; units in names; booleans CHECK 0/1; all foreign keys enabled per connection; use parameterised SQL; integer nonnegative source/output frames. Constraints across JSON and multiple rows also validated in host. Versioned immutable records and content hashes; DB is source of truth for accepted project head, not UI cache. Maintain pinned patched SQLite as R39. No direct writes from worker or webview.

| Table | Columns (PK first unless stated) | Invariants/index |
|---|---|---|
| schema_migrations | version, applied_at, migration_hash | monotonic |
| recordings | id, canonical_title, artist, identity_confidence | non-unique titles; external IDs separate |
| recording_versions | id, recording_id FK, mix_name, ISRC nullable, duration_hint | version never inferred solely by title |
| assets | id, version_id FK, sha256, source_rate, channels, decoded_frames, decoder_policy, status, rights_id FK | unique exact hash+decode policy where appropriate |
| asset_locations | id, asset_id FK, path_or_bookmark, last_seen, availability | allow relink, validate hash before replacement |
| rights | id, provider, asset_scope, territory, purpose, capabilities_json, term_version, expiry, provenance | deny unknown; expiry recheck |
| provider_listings | id, version_id FK, provider, remote_id, field_provenance_json, expiry | unique provider+remote_id; storage allowed only |
| grid_revisions | id, asset_id FK, parent_id FK, model_hash, grid_blob, status | immutable, indexed asset |
| analysis_revisions | id, asset_id FK, grid_id FK nullable, feature_schema, config_hash, manifest_hash, status | immutable |
| asset_heads | asset_id PK/FK, current_grid_id, current_analysis_id | update transaction; validate lineage |
| features | id, analysis_id FK, feature_id, shape_json, dtype, units, blob_hash nullable, missing_reason | value xor missing; index analysis+feature |
| blobs | sha256, relative_path, byte_count, mime, created_at | content-addressed, bounds/format validated |
| cues | id, analysis_id FK, asset_id FK, source_frame, role_json, confidence, origin, protected | source bounds; immutable per revision |
| passages | id, analysis_id FK, asset_id FK, grid_id FK, start_frame, end_frame, manifest_json | start<end; indexed role/asset |
| crates | id, name, created_at | local collection |
| crate_members | (crate_id,asset_id) composite PK, order_key, notes | FKs; stable order |
| projects | id, name, head_revision_id nullable, created_at | head must belong to project |
| project_revisions | id, project_id FK, parent_id nullable, snapshot_hash, schema_version, created_at, author, reason | immutable, parent same project |
| render_plans | id, revision_id FK, manifest_hash, core_version, profile_version, status | immutable manifest; status lifecycle separate |
| render_artifacts | id, plan_id FK, blob_hash FK, mode, report_hash, created_at | rights checked before playback/export |
| jobs | id, kind, idempotency_key, input_hash, base_revision nullable, state, priority, lease_until, attempt, error_json, output_ref | indexed queue; atomic claims; state transition rules |
| preference_profiles | id, name, explicit_json, head_snapshot | versioned settings |
| preference_observations | id, profile_id FK, context_json, exposure_json, choice_json, created_at | append-only except user deletion |
| preference_snapshots | id, profile_id FK, model_version, weights_blob, confidence_json, data_cutoff | exact generation snapshot |
| settings | key, value_json, version | no credentials |
| performance_sessions | id, project_revision FK nullable, device_epoch, event_log_hash, status | snapshot pinned; recovery explicit |

Project snapshots contain sections, placements, transitions, automation, locks, anchors and equipment refs; avoid duplicate mutable rows initially. For fast lookup materialise derived index by revision, not authority. Use JSON with schema validation, numeric finite, canonical serializer and version. Large binary blobs little-endian arrays with header (schema, dtype, dimensions, shape, axes, endianness, compression, checksum); bounds checked before allocation; paths relative to app data. Decoded PCM cache temporary and bounded; no full-library duplicates. Use online DB backup and blob manifest; restore in staging, validate, then switch. Tokens in OS keychain only. Deletion removes/revokes affected data and derived index/cache, with documented backup expiration and no silent reimport. Cross-table integrity tests cover asset/cue/grid revision match, lock closure, protected hash equality, project head CAS and rights provenance.
