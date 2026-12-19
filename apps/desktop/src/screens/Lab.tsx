import { Fragment, useEffect, useState } from "react";
import { api, errText, LandingComparison, Preview, Proposal, Recipe, RECIPE_NAMES, FAMILY_NAMES, TrackSummary } from "../api";
import { useApp, useTelemetry } from "../ctx";
import { BlindPair } from "../components/BlindPair";

export default function Lab() {
  const { notify, navArg, info } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [from, setFrom] = useState<string>(navArg?.from ?? "");
  const [to, setTo] = useState<string>(navArg?.to ?? "");
  const [rate, setRate] = useState(0.06);
  const [recipes, setRecipes] = useState<Set<Recipe>>(new Set(["bass_swap", "blend", "percussion_first", "filter_out", "breakdown"]));
  const [props, setProps] = useState<Proposal[] | null>(null);
  const [selected, setSelected] = useState<number>(-1);
  const [previews, setPreviews] = useState<Record<number, Preview>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [master, setMaster] = useState(false);
  useEffect(() => { api.listTracks("").then((t) => setTracks(t.filter((x) => x.status === "ready"))).catch(() => {}); }, []);
  const name = (id: string) => tracks.find((t) => t.id === id)?.title ?? "?";

  const propose = async () => {
    setBusy("Finding transitions…"); setProps(null); setPreviews({}); setSelected(-1);
    try { setProps(await api.proposeTransitions(from, to, { max_rate_change: rate, recipes: [...recipes], limit: 10 })); }
    catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const render = async (i: number) => {
    if (!props) return;
    setSelected(i); setBusy("Rendering preview with the mixer engine…");
    try { const pv = await api.renderTransition(from, to, props[i]); setPreviews((p) => ({ ...p, [i]: pv })); }
    catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const pv = previews[selected];
  const [cmp, setCmp] = useState<number>(-1);
  const rendered = Object.keys(previews).map(Number).filter((i) => i !== selected);
  const side = (p: Proposal) => ({ junction: p.junction, families: p.estimate.families, score: p.estimate.score });
  const compare = (choice: "a" | "b" | "equal" | "neither") => props && api.compareTransitions(side(props[selected]), side(props[cmp]), choice)
    .then((v) => { notify(v.learned_transition?.active ? `Choice recorded · learned ranking active (${v.learned_transition.reason})` : `Choice recorded (${v.learned_transition?.reason ?? "learning starts after a few comparisons"})`); setCmp(-1); })
    .catch((e) => notify(errText(e), "err"));
  const ready = (t: TrackSummary) => `${t.title}${t.bpm ? ` · ${t.bpm.toFixed(1)}` : ""}${t.camelot ? ` · ${t.camelot}` : ""}`;
  return (
    <div className="split">
      <section style={{ minWidth: 0 }}>
        <h1>Transition lab</h1>
        <div className="panel row end">
          <label className="field">Outgoing<select value={from} onChange={(e) => setFrom(e.target.value)} style={{ maxWidth: 300 }}><option value="">Choose…</option>{tracks.map((t) => <option key={t.id} value={t.id}>{ready(t)}</option>)}</select></label>
          <span aria-hidden>→</span>
          <label className="field">Incoming<select value={to} onChange={(e) => setTo(e.target.value)} style={{ maxWidth: 300 }}><option value="">Choose…</option>{tracks.filter((t) => t.id !== from).map((t) => <option key={t.id} value={t.id}>{ready(t)}</option>)}</select></label>
          <label className="field">Tempo range<select value={rate} onChange={(e) => setRate(Number(e.target.value))}>{[0.02, 0.04, 0.06, 0.08, 0.1].map((x) => <option key={x} value={x}>±{x * 100}%</option>)}</select></label>
          <button className="btn primary" disabled={!from || !to || !!busy} onClick={propose}>Propose</button>
        </div>
        <div className="row" style={{ margin: "8px 0" }} role="group" aria-label="Allowed techniques">
          {(info?.recipes ?? []).map((r) => <button key={r.id} className="btn small" aria-pressed={recipes.has(r.id)} title={r.summary}
            onClick={() => setRecipes((s) => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; })}>{r.name}</button>)}
        </div>
        {busy && <div className="notice" role="status">{busy}</div>}
        {props && props.length === 0 && <div className="empty">No feasible transition with these techniques. Try more techniques or a wider tempo range.</div>}
        {props && props.length > 0 && <table className="data">
          <thead><tr><th>Technique</th><th>Out at bar</th><th>In at bar</th><th>Overlap</th><th>Tempo</th><th>Key</th><th>Est. score</th><th>Weakest</th><th>Render</th></tr></thead>
          <tbody>{props.map((p, i) => {
            const worst = [...p.estimate.families].sort((a, b) => b[1] - a[1])[0];
            const r = previews[i];
            return <tr key={i} className={i === selected ? "sel" : ""} onClick={() => (previews[i] ? setSelected(i) : render(i))}>
              <td>{RECIPE_NAMES[p.junction.recipe]}</td><td className="num">{p.junction.exit_bar + 1}</td><td className="num">{p.junction.entry_bar + 1}</td>
              <td className="num">{p.junction.overlap_bars} bars</td><td className="num">{((p.rate_in - 1) * 100).toFixed(1)}%</td>
              <td>{p.estimate.key_relation}</td><td className="num">{p.estimate.score.toFixed(2)}</td>
              <td className="text2">{worst ? `${FAMILY_NAMES[worst[0]] ?? worst[0]} ${worst[1].toFixed(2)}` : "–"}</td>
              <td>{r ? <StatusBadge s={r.metrics.status} /> : <span className="muted">click to render</span>}</td>
            </tr>;
          })}</tbody></table>}
        <p className="muted" style={{ marginTop: 8 }}>Estimated scores are pre-render proxies (timing, bass overlap, key, tempo change, energy step, structure); they are not a quality percentage. Rendered previews are measured with the same engine used live.</p>
      </section>
      <aside>
        {pv && props && rendered.length > 0 && <div className="panel" role="group" aria-label="Compare transitions" style={{ marginBottom: 8 }}>
          <div className="row"><b>Compare by ear</b>
            <select aria-label="Compare with" value={cmp} onChange={(e) => setCmp(Number(e.target.value))}>
              <option value={-1}>with…</option>{rendered.map((i) => <option key={i} value={i}>#{i + 1} {RECIPE_NAMES[props[i].junction.recipe]} {props[i].junction.overlap_bars} bars</option>)}</select></div>
          {cmp >= 0 && <div className="row" style={{ marginTop: 6 }}>
            <button className="btn small" onClick={() => compare("a")}>Prefer this (#{selected + 1})</button>
            <button className="btn small" onClick={() => compare("b")}>Prefer #{cmp + 1}</button>
            <button className="btn small" onClick={() => compare("equal")}>Equal</button>
            <button className="btn small" onClick={() => compare("neither")}>Neither works</button></div>}
          <p className="muted" style={{ margin: "6px 0 0" }}>Your comparisons train a small preference model; it only re-ranks suggestions once it beats the built-in ranking on your recent choices.</p>
        </div>}
        {pv && props && props[selected].junction.recipe === "bass_swap" && <KeepLanding from={from} to={to} p={props[selected]} master={master} />}
        {pv && props ? <PreviewPanel p={props[selected]} pv={pv} from={name(from)} to={name(to)} master={master} setMaster={setMaster} /> :
          <div className="empty">Propose transitions, then click one to render it.</div>}
      </aside>
    </div>
  );
}

export function StatusBadge({ s }: { s: string }) {
  if (s === "window_verified") return <span className="badge ok">✓ passed gates</span>;
  if (s === "review_required") return <span className="badge warn">⚠ review</span>;
  return <span className="badge err">✕ failed gate</span>;
}

export function PreviewPanel({ p, pv, from, to, master, setMaster }: { p: Proposal; pv: Preview; from: string; to: string; master: boolean; setMaster: (b: boolean) => void }) {
  const { notify } = useApp();
  const t = useTelemetry(15);
  const fs = pv.schedule.rate_hz;
  const ov0 = pv.overlap[0] / fs, ov1 = pv.overlap[1] / fs;
  const play = (s: number) => api.audition(pv.cache_key, master, s).catch((e) => notify(errText(e), "err"));
  const m = pv.metrics;
  const lo = Math.min(...m.bar_rms_db), hi = Math.max(...m.bar_rms_db);
  return (
    <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontWeight: 600 }}>{RECIPE_NAMES[p.junction.recipe]} · {p.junction.overlap_bars} bars</div>
      <div className="text2">{from} → {to}</div>
      <div className="row">
        <button className="btn primary" onClick={() => play(Math.max(0, ov0 - 8))}>▶ Play from lead-in</button>
        <button className="btn" onClick={() => play(ov0)}>▶ From overlap</button>
        <button className="btn" onClick={() => api.auditionStop()}>■ Stop</button>
      </div>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0" }}><input type="checkbox" checked={master} onChange={(e) => setMaster(e.target.checked)} style={{ minHeight: 0, margin: 0 }} /><span>Audition on master output (default: cue/headphones)</span></label>
      {t?.preview_playing && <div className="progress" aria-label="Preview position"><span style={{ width: `${(100 * (t.preview_position_s ?? 0)) / Math.max(1, t.preview_duration_s ?? 1)}%` }} /></div>}
      <div><StatusBadge s={m.status} /> <span className="muted">{pv.cached ? "same inputs as before (cached file)" : "fresh render"}</span></div>
      {m.gates.map((g, i) => <div key={i} className={`notice ${g.severity === "error" ? "err" : "warn"}`}>{g.message}</div>)}
      <h3>Level per bar (overlap highlighted)</h3>
      <div className="bars" role="img" aria-label="Bar levels across the preview">
        {m.bar_rms_db.map((v, i) => <span key={i} className={i >= m.overlap_bars[0] && i < m.overlap_bars[1] ? "ov" : ""} style={{ height: `${10 + 90 * (v - lo) / Math.max(1, hi - lo)}%` }} title={`bar ${i + 1}: ${v.toFixed(1)} dB`} />)}
      </div>
      <dl className="kv">
        <dt>Peak</dt><dd className="num">{m.peak_dbfs.toFixed(2)} dBFS ({m.clipped_samples} clipped)</dd>
        <dt>Level change</dt><dd className="num">{m.loudness_change_db.toFixed(1)} dB after vs before</dd>
        <dt>Largest bar step</dt><dd className="num">{m.max_bar_step_db.toFixed(1)} dB</dd>
        <dt>Low-band excess</dt><dd className="num">{m.low_excess_db.toFixed(1)} dB during overlap</dd>
        <dt>Deepest dip</dt><dd className="num">{m.dip_db.toFixed(1)} dB</dd>
        <dt>Beat alignment</dt><dd className="num">{m.alignment_p95_ms != null ? `${m.alignment_p95_ms.toFixed(2)} ms p95 (from grids)` : "unknown"}</dd>
        <dt>Stereo corr.</dt><dd className="num">{m.stereo_correlation.toFixed(2)}</dd>
        <dt>Overlap</dt><dd className="num">{ov0.toFixed(1)}–{ov1.toFixed(1)} s</dd>
        <dt>Pitch change</dt><dd className="num">{p.estimate.pitch_shift_semitones.toFixed(2)} st (varispeed)</dd>
      </dl>
      <h3>Musical models</h3>
      <dl className="kv">
        <dt>Frequency clash</dt><dd className="num">{p.estimate.masking ? `${(p.estimate.masking.collision * 100).toFixed(0)}% of energy in shared critical bands · ${(p.estimate.masking.mutual_masking * 100).toFixed(0)}% masked` : "unknown (re-analyse)"}</dd>
        <dt>Groove</dt><dd className="num">{p.estimate.groove ? `pulse agreement ${p.estimate.groove.pulse_agreement.toFixed(2)} · hats on same steps ${(p.estimate.groove.high_collision * 100).toFixed(0)}% · ${p.estimate.groove.combined_density.toFixed(1)} onsets/beat` : "unknown (re-analyse)"}</dd>
        <dt>Expectation</dt><dd className="num">{p.estimate.anticipation ? `phrase fit ${p.estimate.anticipation.phrase_fit.toFixed(2)}${p.estimate.anticipation.build_release ? " · build resolves into the incoming pulse" : ""}` : "unknown"}</dd>
      </dl>
      <p className="muted">Computational models from the analysed spectra and onset patterns (critical-band masking, groove, phrase expectation) — guides for listening, not perceptual measurements.</p>
      <h3>Estimated risk families</h3>
      <dl className="kv">{p.estimate.families.map(([k, v]) => <Fragment key={k}><dt>{FAMILY_NAMES[k] ?? k}</dt><dd className="num">{v.toFixed(2)}</dd></Fragment>)}
        {p.estimate.missing.length > 0 && <><dt>unknown</dt><dd>{p.estimate.missing.join(", ")}</dd></>}</dl>
      <p className="muted">The automation (fader, EQ, filter moves) is generated per bar from the beat grids; musical judgement stays with you.</p>
    </div>
  );
}

/** Two approaches to the same bass-exchange arrival. Previews only: nothing here changes a saved set. */
function KeepLanding({ from, to, p, master }: { from: string; to: string; p: Proposal; master: boolean }) {
  const { notify } = useApp();
  const [beats, setBeats] = useState<4 | 8>(4);
  const [c, setC] = useState<LandingComparison | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setC(null); }, [from, to, p, beats]);
  const run = async () => { setBusy(true); try { setC(await api.compareLanding(from, to, p, beats)); } catch (e) { notify(errText(e), "err"); } setBusy(false); };
  const names: Record<string, string> = { scheduled: "The scheduled exchange", earlier_low_exit: `Outgoing lows leave ${beats} beats earlier` };
  return (
    <div className="panel" role="group" aria-label="Keep the landing" style={{ marginBottom: 8 }}>
      <b>Keep the landing</b>
      <p className="muted" style={{ margin: "4px 0" }}>Same incoming cue, two approaches to the bass exchange. Only the outgoing low-EQ move differs.</p>
      <div className="row">
        <label className="field">Earlier by<select value={beats} onChange={(e) => setBeats(Number(e.target.value) as 4 | 8)}><option value={4}>4 beats (1 bar)</option><option value={8}>8 beats (2 bars)</option></select></label>
        <button className="btn primary" disabled={busy} onClick={run}>{busy ? "Rendering both…" : "Render both"}</button>
      </div>
      {c && <div style={{ marginTop: 8 }}>
        {c.warnings.map((w, i) => <div key={i} className="notice warn">{w}</div>)}
        <BlindPair items={[{ id: c.versions[0].variant_id, cache_key: c.versions[0].cache_key }, { id: c.versions[1].variant_id, cache_key: c.versions[1].cache_key }]}
          startS={Math.max(0, c.landing_frame / c.rate_hz - 16)} master={master} question="Which approach suits this part of the set?"
          reveal={(order, chosen) => <div>
            <p style={{ marginTop: 0 }}>Take 1 was “{names[order[0]]}”, take 2 was “{names[order[1]]}”.{chosen ? ` You preferred: ${names[chosen]}.` : ""}</p>
            {c.changed_controls.map((k, i) => <p key={i} className="text2">Outgoing low EQ (deck {k.deck + 1}) moves from {(k.baseline_from_frame / c.rate_hz).toFixed(1)}–{(k.baseline_to_frame / c.rate_hz).toFixed(1)} s to {(k.from_frame / c.rate_hz).toFixed(1)}–{(k.to_frame / c.rate_hz).toFixed(1)} s. On a stereo mix this lowers all of the outgoing track's low end, not only its kick.</p>)}
            <p className="muted">{c.same_suffix ? `The audio is the same from ${((c.same_from_frame ?? 0) / c.rate_hz).toFixed(1)} s, just after the landing.` : "The renders differ after the landing; see the note above."} Taking this edit into the saved set is not built yet.</p>
          </div>} />
      </div>}
    </div>
  );
}
