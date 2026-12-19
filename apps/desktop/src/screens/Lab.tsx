import { Fragment, useEffect, useState } from "react";
import { api, errText, Preview, Proposal, Recipe, RECIPE_NAMES, FAMILY_NAMES, Reveal, REVEAL_NAMES, RevealCurve, TrackSummary } from "../api";
import { useApp, useTelemetry } from "../ctx";
import { KeepLanding } from "../components/KeepLanding";

export default function Lab() {
  const { notify, navArg, info } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [from, setFrom] = useState<string>(navArg?.from ?? "");
  const [to, setTo] = useState<string>(navArg?.to ?? "");
  const [rate, setRate] = useState(0.06);
  const [recipes, setRecipes] = useState<Set<Recipe>>(new Set(["bass_swap", "blend", "percussion_first", "filter_out", "breakdown", "staggered"]));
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
          <thead><tr><th>Technique</th><th>Out at bar</th><th>In at bar</th><th>Overlap</th><th>Tempo</th><th>Key</th><th>Leads</th><th>Est. score</th><th>Weakest</th><th>Render</th></tr></thead>
          <tbody>{props.map((p, i) => {
            const worst = [...p.estimate.families].sort((a, b) => b[1] - a[1])[0];
            const r = previews[i];
            return <tr key={i} className={i === selected ? "sel" : ""} onClick={() => (previews[i] ? setSelected(i) : render(i))}>
              <td>{RECIPE_NAMES[p.junction.recipe]}</td><td className="num">{p.junction.exit_bar + 1}</td><td className="num">{p.junction.entry_bar + 1}</td>
              <td className="num">{p.junction.overlap_bars} bars</td><td className="num">{((p.rate_in - 1) * 100).toFixed(1)}%</td>
              <td title={p.estimate.tonal_basis === "overlap" ? "Judged on the overlapping bars: 0 = the most consonant alignment of these two tracks, 1 = the least" : p.estimate.tonal_basis === "abstained" ? "The overlap is too weakly tonal to judge key" : "Whole-track key label (re-analyse the library for an overlap-based reading)"}>
                {p.estimate.tonal ? `${p.estimate.tonal.position.toFixed(2)} (overlap)` : p.estimate.tonal_basis === "abstained" ? <span className="muted">not judged</span> : p.estimate.key_relation}</td>
              <td className="num" title="Seconds in which a lead or vocal-like line sounds on both tracks over the overlap (heuristic; the Set Maker drops transitions above 2 s)">
                {p.estimate.lead ? (p.estimate.lead.seconds_both > 2 ? <span style={{ color: "var(--warn)" }}>{p.estimate.lead.seconds_both.toFixed(1)} s</span> : `${p.estimate.lead.seconds_both.toFixed(1)} s`) : <span className="muted">–</span>}</td>
              <td className="num">{p.estimate.score.toFixed(2)}</td>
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
        {pv && props && props[selected].junction.recipe !== "filter_out" && <KeepLanding master={master} resetKey={`${from}|${to}|${selected}`} run={(beats, mode) => api.compareLanding(from, to, props[selected], beats, mode).then((comparison) => ({ base_rev: null, comparison }))} />}
        {pv && props ? <PreviewPanel p={props[selected]} pv={pv} from={name(from)} to={name(to)} master={master} setMaster={setMaster} fromId={from} toId={to} /> :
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

/** Reveal timing A/B (ADR-103): the model's surprise across the overlap per reveal, and the two most different
 *  variants (early vs after the build) rendered with the mixer engine to hear side by side. */
function RevealCompare({ p, fromId, toId, master }: { p: Proposal; fromId: string; toId: string; master: boolean }) {
  const { notify } = useApp();
  const [curves, setCurves] = useState<RevealCurve[] | null>(null);
  const [ab, setAb] = useState<Partial<Record<Reveal, Preview>>>({});
  const [busy, setBusy] = useState(false);
  const jkey = JSON.stringify(p.junction);
  useEffect(() => { setCurves(null); setAb({}); api.revealCurves(fromId, toId, p.junction).then(setCurves).catch(() => setCurves([])); }, [jkey, fromId, toId]);
  const renderAB = async () => {
    setBusy(true);
    try {
      const out: Partial<Record<Reveal, Preview>> = {};
      for (const r of ["early", "after_build"] as Reveal[]) out[r] = await api.renderTransition(fromId, toId, { ...p, junction: { ...p.junction, reveal: r } });
      setAb(out);
    } catch (e) { notify(errText(e), "err"); } finally { setBusy(false); }
  };
  const playV = (r: Reveal) => { const v = ab[r]; if (v) api.audition(v.cache_key, master, Math.max(0, v.overlap[0] / v.schedule.rate_hz - 8)).catch((e) => notify(errText(e), "err")); };
  const W = 220, H = 40;
  return (
    <section aria-label="Reveal timing">
      <h3>Reveal timing</h3>
      <p className="muted" style={{ margin: "0 0 4px" }}>When the incoming track's low end takes over (after the build, its highs wait too). The model's surprise across the overlap, bar by bar:</p>
      {curves == null ? <p className="muted">Estimating…</p> : curves.length === 0 ? <p className="muted">Not enough analysed bars before this exit to estimate.</p> :
        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>{curves.map((c) => {
          const n = Math.max(2, c.surprise.length), x = (i: number) => 2 + (i / (n - 1)) * (W - 4), y = (v: number) => H - 2 - v * (H - 4);
          return <figure key={c.reveal} style={{ margin: 0 }}>
            <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`${REVEAL_NAMES[c.reveal]}: model surprise peaks at overlap bar ${c.peak_bar + 1}`}>
              <rect x={0} y={0} width={W} height={H} fill="none" stroke="var(--line)" />
              <line x1={x(c.reveal_bar)} x2={x(c.reveal_bar)} y1={0} y2={H} stroke="var(--accent)" strokeDasharray="2 2" />
              <polyline points={c.surprise.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--deck-a)" strokeWidth={1.5} />
            </svg>
            <figcaption className="text2" style={{ fontSize: 12 }}>{REVEAL_NAMES[c.reveal]}{c.reveal === (p.junction.reveal ?? "phrase") ? " (this one)" : ""} · peak at bar {c.peak_bar + 1}</figcaption>
          </figure>; })}</div>}
      <div className="row" style={{ marginTop: 6 }}>
        <button className="btn small" disabled={busy} onClick={renderAB}>{busy ? "Rendering both…" : "Render early vs after the build"}</button>
        {(["early", "after_build"] as Reveal[]).map((r, k) => ab[r] && <span key={r} className="row" style={{ gap: 4 }}>
          <button className="btn small" onClick={() => playV(r)}>▶ {k === 0 ? "A" : "B"}: {REVEAL_NAMES[r]}</button><StatusBadge s={ab[r]!.metrics.status} /></span>)}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>Model estimates of musical expectation, not listener measurements: listen to A and B and trust your ears.</p>
    </section>
  );
}

export function PreviewPanel({ p, pv, from, to, master, setMaster, fromId, toId }: { p: Proposal; pv: Preview; from: string; to: string; master: boolean; setMaster: (b: boolean) => void; fromId?: string; toId?: string }) {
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
        <dt>Level flatness</dt><dd className="num" title="Largest deviation of the overlap's bar level from a constant-power crossfade between the level before and after it; per band: below 220 Hz, 220–1760 Hz, above 1760 Hz">{m.flatness_db == null ? "–" : `${m.flatness_db.toFixed(1)} dB`}{m.flatness_db != null && ` (low / mid / high ${m.band_flatness_db.map((b) => (b == null ? "–" : b.toFixed(1))).join(" / ")})`}</dd>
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
      {fromId && toId && <RevealCompare p={p} fromId={fromId} toId={toId} master={master} />}
      <h3>Estimated risk families</h3>
      <dl className="kv">{p.estimate.families.map(([k, v]) => <Fragment key={k}><dt>{FAMILY_NAMES[k] ?? k}</dt><dd className="num">{v.toFixed(2)}</dd></Fragment>)}
        {p.estimate.missing.length > 0 && <><dt>unknown</dt><dd>{p.estimate.missing.join(", ")}</dd></>}</dl>
      <p className="muted">The automation (fader, EQ, filter moves) is generated per bar from the beat grids; musical judgement stays with you.</p>
    </div>
  );
}

