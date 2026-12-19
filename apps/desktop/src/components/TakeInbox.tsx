import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { api, errText, GoogleStatus, MusicJob, MusicQuote, SpanResult, TrackSummary } from "../api";
import { QuoteCard } from "./QuoteCard";
import { useApp, useTelemetry } from "../ctx";

const STATUS: Record<string, string> = {
  queued: "waiting to send", running: "being made (up to a few minutes)…", succeeded: "ready", failed: "failed",
  blocked: "declined by Google (not billed)", unknown_submission: "outcome unknown",
};
const BILLED: Record<string, string> = { no: "not billed", yes: "billed", unknown: "may have been billed — check your Google usage" };

/** Generated takes stay here, private, until you save one to a crate. Nothing reaches a deck, the master or the set. */
export function TakeInbox({ refresh, projectBpm, maxRateChange, canLayer, onTryLayer }: {
  refresh: number; projectBpm: number | null; maxRateChange: number;
  /** a track is selected in the set: the take can be tried as a layer over it */
  canLayer: boolean; onTryLayer: (assetId: string) => void;
}) {
  const { notify, bumpLibrary } = useApp();
  const [jobs, setJobs] = useState<MusicJob[]>([]);
  const [tracks, setTracks] = useState<Record<string, TrackSummary>>({});
  const [spans, setSpans] = useState<Record<string, SpanResult>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [editQuote, setEditQuote] = useState<MusicQuote | null>(null);
  const [g, setG] = useState<GoogleStatus | null>(null);
  useEffect(() => { api.googleStatus().then(setG).catch(() => {}); }, [refresh, jobs.length]);
  const t = useTelemetry(2);
  const load = () => api.musicJobs().then(setJobs).catch(() => {});
  useEffect(() => { load(); }, [refresh]);
  useEffect(() => {
    const a = listen<MusicJob>("music-job", (e) => { load(); notify(e.payload.status === "succeeded" ? "A generated take is ready to audition" : `Generated take: ${STATUS[e.payload.status] ?? e.payload.status}`, e.payload.status === "succeeded" ? "ok" : "warn"); });
    const b = listen<{ message: string }>("music-job-error", (e) => { load(); notify(e.payload.message, "err"); });
    const c = listen("analysis", () => refreshTracks());
    return () => { [a, b, c].forEach((u) => u.then((f) => f())); };
  }, []);
  const refreshTracks = () => api.listTracks("SUBMOTIF Lyria").then((ts) => setTracks(Object.fromEntries(ts.map((x) => [x.id, x])))).catch(() => {});
  useEffect(() => { refreshTracks(); }, [jobs.length]);
  // usable span of every saved take whose analysis is ready
  useEffect(() => {
    jobs.filter((j) => j.asset_id && tracks[j.asset_id]?.status === "ready").forEach((j) =>
      api.musicSpan(j.id).then((r) => setSpans((s) => ({ ...s, [j.id]: r }))).catch(() => {}));
  }, [jobs, tracks]);
  if (!jobs.length) return null;
  // engine routing (engine.cpp): with fewer than 4 outputs, modes auto/master play only the master, so the cue
  // preview is silent; "cue" plays only the cue; "split" puts cue left and master right
  const mode = t?.output_mode ?? 0;
  const silentCue = t != null && (t.output_channels ?? 2) < 4 && mode <= 1;

  return (
    <div className="panel" role="region" aria-label="Generated takes" style={{ marginBottom: 8 }}>
      <b>Generated takes</b>
      {silentCue && <div className="notice warn" style={{ marginTop: 4 }}>This audio output has two channels and plays only the master, so a take's cue preview is silent. Set Output mode to Cue or Split in the Booth, or choose a 4-output interface in Settings.</div>}
      {jobs.map((j) => {
        const tr = j.asset_id ? tracks[j.asset_id] : undefined;
        const rate = tr?.bpm && projectBpm ? projectBpm / tr.bpm : null;
        return (
          <div key={j.id} style={{ borderTop: "1px solid var(--line, #333)", marginTop: 8, paddingTop: 8 }}>
            <div className="row">
              <span><b>{j.brief.bars} bars · {j.brief.bpm.toFixed(0)} BPM</b> <span className="text2">{j.brief.style}</span></span>
              <span className={`badge ${j.status === "succeeded" ? "ok" : j.status === "running" || j.status === "queued" ? "info" : "warn"}`}>{STATUS[j.status] ?? j.status}</span>
            </div>
            <p className="muted" style={{ margin: "2px 0" }}>
              {j.model} · US${j.price_usd.toFixed(2)} · {BILLED[j.billed]}
              {j.wav && ` · ${j.wav.seconds.toFixed(1)} s, ${j.wav.rate / 1000} kHz, peak ${j.wav.peak_dbfs.toFixed(1)} dBFS${j.wav.clipped_samples ? `, ${j.wav.clipped_samples} full-scale samples` : ""}`}
              {j.bars_at_brief_tempo != null && ` · about ${j.bars_at_brief_tempo} bars at the requested tempo`}
            </p>
            {j.parent_id && <p className="text2" style={{ margin: "2px 0" }}>Edited version: “{j.instruction}”</p>}
            {j.editable && j.editable_until && j.status === "succeeded" && <p className="muted" style={{ margin: "2px 0" }}>Editable: Google keeps it until {j.editable_until.slice(0, 10)}.</p>}
            {j.error && <p className="notice warn" style={{ margin: "4px 0" }}>{j.error}</p>}
            {j.editable && j.status === "succeeded" && <div className="row" style={{ marginTop: 4 }}>
              <input aria-label="Edit instruction" placeholder="e.g. between 0:32 and 0:48 replace the ride with a closed hat" maxLength={300} style={{ flex: 1, minWidth: 160 }}
                value={edits[j.id] ?? ""} onChange={(e) => setEdits((x) => ({ ...x, [j.id]: e.target.value }))} />
              <button className="btn small" disabled={!(edits[j.id] ?? "").trim()} onClick={() => api.musicQuoteEdit(j.id, edits[j.id]).then(setEditQuote).catch((e) => notify(errText(e), "err"))}>Price this edit</button>
            </div>}
            {editQuote?.parent_id === j.id && <QuoteCard key={editQuote.quote_id} q={editQuote} g={g} projectId={j.project_id} onJob={() => { setEditQuote(null); load(); }} />}
            {j.status === "succeeded" && <div className="row">
              <button className="btn" onClick={() => api.musicAudition(j.id, 0).catch((e) => notify(errText(e), "err"))}>Listen (cue)</button>
              <button className="btn" onClick={() => api.auditionStop().catch(() => {})}>Stop</button>
              {j.asset_id
                ? <span className="badge ok">In crate “Generated takes”</span>
                : <button className="btn primary" onClick={() => api.musicImport(j.id).then(() => { load(); bumpLibrary(); notify("Saved to the crate “Generated takes”. Analysis runs in the background.", "ok"); }).catch((e) => notify(errText(e), "err"))}>Save to crate</button>}
              <button className="btn" onClick={() => { if (confirm("Discard this take? Its private file is deleted (a copy saved to a crate stays).")) api.musicDiscard(j.id).then(load).catch((e) => notify(errText(e), "err")); }}>Discard</button>
            </div>}
            {!["queued", "running", "succeeded"].includes(j.status) && <button className="btn small" onClick={() => api.musicDiscard(j.id).then(load).catch((e) => notify(errText(e), "err"))}>Remove</button>}
            {tr && <p className="text2" style={{ margin: "4px 0 0" }}>
              Library analysis: {tr.status === "ready"
                ? <>measured {tr.bpm?.toFixed(2) ?? "?"} BPM, grid {tr.grid_status ?? "unknown"}{tr.grid_confidence != null ? ` (confidence ${(tr.grid_confidence * 100).toFixed(0)}%)` : ""}.
                    {rate && ` Playing it at ${projectBpm!.toFixed(1)} BPM needs ${((rate - 1) * 100).toFixed(2)}% speed (pitch moves with speed unless key lock is on).`}
                    {rate && Math.abs(rate - 1) > maxRateChange && <b> That is more than the set's tempo limit.</b>}
                    {(tr.grid_confidence ?? 0) < 0.5 && " The grid is uncertain (common without a kick): check or tap it in Library before using the take in a set."}</>
                : tr.status === "failed" ? `failed: ${tr.error}` : "running…"}
            </p>}
            {spans[j.id] && <div style={{ marginTop: 4 }}>
              {spans[j.id].result === "found" ? (() => { const sp = (spans[j.id] as Extract<SpanResult, { result: "found" }>).span; return <>
                <p className="text2" style={{ margin: 0 }}>Usable: {sp.bars} steady bars from {sp.start_s.toFixed(1)} s to {sp.end_s.toFixed(1)} s ({sp.bpm.toFixed(2)} BPM, largest bar deviation {sp.max_bar_deviation_pct.toFixed(2)}%{sp.starts_on_section ? ", starts on a section" : ""}).</p>
                <div className="row">
                  <button className="btn small" onClick={() => api.musicMarkSpan(j.id).then(() => notify("Saved as a memory loop on the take", "ok")).catch((e) => notify(errText(e), "err"))}>Mark as saved loop</button>
                  <button className="btn small" disabled={!canLayer} title={canLayer ? "" : "Select a track in the set first"} onClick={() => onTryLayer(j.asset_id!)}>Try under selected track</button>
                </div></>; })()
                : <p className="notice warn" style={{ margin: 0 }}>{(spans[j.id] as Extract<SpanResult, { result: "abstain" }>).reason}</p>}
            </div>}
            {j.plan_text && <details><summary className="muted">Model's notes (not checked)</summary><p className="text2">{j.plan_text}</p></details>}
          </div>
        );
      })}
    </div>
  );
}
