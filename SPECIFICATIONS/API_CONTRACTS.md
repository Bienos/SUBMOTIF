# Host commands and worker boundary
Local typed APIs; no remote HTTP service required. Versioned envelopes: `{request_id, api_version, command, base_revision?, payload}`; response `{request_id,status,data?,error?}`. Errors typed `{code, message, affected_ids, retryable, details}`; no secret/path leakage in telemetry. Commands validated in native host, permission checked, bounds/finite numbers; UI cannot send arbitrary filesystem or shell commands. Payload caps, cancellation and job IDs. Worker private pipes with length-framed UTF-8 JSON for metadata, content-addressed binary files for large arrays. Worker output untrusted, validate before commit. No PCM over JSON. Narrow C ABI for DSP with opaque handles, explicit ownership, bounded queues, no unwind across FFI; audio callback only prepared fixed-size events. Runtime ABI compatibility checked at startup.

| Command | Input | Response / guarantees |
|---|---|---|
| importFolder | user-selected path/bookmark, flags | job ID, incremental asset IDs, duplicate report |
| analyzeAsset | asset ID, expected hash, families, priority | idempotent job; per-stage status |
| correctGrid | asset ID, base grid revision, anchors | new revision, invalidation refs; preserve locked cues |
| queryLibrary | filter, cursor, sort, capability purpose | bounded page, evidence/availability |
| discover | typed role/intent, context, provider scope | ranked candidates, source/evidence and access status |
| createProject | brief, profile | head revision |
| getProject | project/revision ID | immutable snapshot |
| editProject | base revision, operations | validated new head or conflict; undoable |
| generateSet | request in SET_MAKER.md | job, immutable alternatives, progress |
| regenerateRange | base revision, half-open range, constraints, lock closure | proposals only; protected hashes proof |
| acceptCandidate | candidate ID, expected base | atomic new revision or stale conflict |
| previewTransition | plan/candidate, range, monitor route | render job or prepared preview; never master automatically |
| renderSet | revision, mode, output policy | job with verification report |
| exportProject | revision, permitted format, selected destination | atomic file, compatibility/loss report |
| selectDevice | device ID/epoch, rate/buffer/map | validate, safe restart prompt, state |
| setControl | profile version, control ID, value, target frame/epoch optional | accepted/rejected then applied ack |
| transport | deck ID, action, quantize, schedule | prepared state machine transition |
| subscribeTelemetry | scope, bounded rate | immutable snapshots, drop/coalesce telemetry only |
| cancelJob | job ID | cancellation requested; result retained only if current/valid |
| recordPreference | exposure, explicit choice/context | persisted observation and optional update job |
| backup/restore | selected destination/source | validated snapshot/migration and user approval |

Idempotent operations reuse input hash+version. No job mutates accepted project until explicit acceptance. Stale candidates can't apply. Worker crashes return typed partial/failed; lease retry with backoff and cap, no unbounded retry. Keep audio/control operations responsive while analysis runs. Live stop/mute protected channel; queue saturation documented. Log only redacted diagnostics by default.
