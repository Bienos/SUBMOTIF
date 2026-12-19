import { useEffect, useState } from "react";
import { api, Discovery, errText, Filter, Match, TrackSummary } from "../api";
import { useApp } from "../ctx";
import PlaylistImport from "../components/PlaylistImport";
import FreeMusicPanel from "../components/FreeMusicPanel";

const LABELS = ["", "intro", "stable_groove", "core", "breakdown", "build", "outro", "texture"];

/** Exact filtered retrieval over the local library (no invented matches), plus openly licensed free music libraries (opt-in). */
export default function Discover() {
  const { notify, go } = useApp();
  const [f, setF] = useState<Filter & { _key?: string }>({ max_rate_change: 0.06, grid_qualified_only: true });
  const [res, setRes] = useState<Match[] | null>(null);
  const num = (v: string) => (v === "" ? undefined : Number(v));
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [seed, setSeed] = useState("");
  const [ideas, setIdeas] = useState<Discovery[] | null>(null);
  const [mode, setMode] = useState<"familiar" | "complement" | "fresh" | "surprise">("complement");
  const [want, setWant] = useState(0.5);
  useEffect(() => { api.listTracks("").then((t) => setTracks(t.filter((x) => x.status === "ready"))).catch(() => {}); }, []);
  const ideasFor = (m: typeof mode, w = want) => {
    setMode(m);
    const q = m === "surprise" ? api.discoverSurprise(seed, w, null, f.max_rate_change ?? 0.06, []) : api.discoverMode(seed, m, f.max_rate_change ?? 0.06);
    q.then(setIdeas).catch((e) => notify(errText(e), "err"));
  };
  const run = async () => {
    try {
      const filter: Filter = { ...f, harmonic_with: f.harmonic_with?.trim() || undefined, label: f.label || undefined };
      setRes(await api.discover(filter));
    } catch (e) { notify(errText(e), "err"); }
  };
  return (
    <div>
      <h1>Discover in your library</h1>
      <PlaylistImport />
      <FreeMusicPanel />
      <section className="panel" aria-label="Ideas for a track" style={{ marginBottom: 12 }}>
        <div className="row end">
          <label className="field">Ideas for<select value={seed} onChange={(e) => { setSeed(e.target.value); setIdeas(null); }}><option value="">Choose a track…</option>
            {tracks.map((t) => <option key={t.id} value={t.id}>{t.title}{t.bpm ? ` · ${t.bpm.toFixed(1)}` : ""}</option>)}</select></label>
          {(["familiar", "complement", "fresh"] as const).map((m) => <button key={m} className="btn" disabled={!seed} aria-pressed={ideas != null && mode === m} onClick={() => ideasFor(m)}>
            {m === "familiar" ? "Similar material" : m === "complement" ? "Complements its groove" : "Something fresh that mixes"}</button>)}
          <button className="btn" disabled={!seed} aria-pressed={ideas != null && mode === "surprise"} onClick={() => ideasFor("surprise")}
            title="Ranked by the Anticipation model's surprise at the handover after the track's exit">Surprise it well</button>
          <label className="field" title="How much model surprise you want at the handover">Wanted surprise
            <select aria-label="Wanted surprise" value={want} onChange={(e) => { const w = Number(e.target.value); setWant(w); if (mode === "surprise" && ideas) ideasFor("surprise", w); }}>
              <option value={0.15}>Keep it rolling (15%)</option><option value={0.5}>Lift (50%)</option><option value={0.8}>Reset (80%)</option></select></label>
        </div>
        {ideas && (ideas.length === 0 ? <p className="muted">No mixable tracks with analysis data (re-analyse older tracks).</p> :
          <table className="data" style={{ marginTop: 8 }}><tbody>{ideas.map((d) => <tr key={d.id}><td>{d.title}</td><td className="text2">{d.reasons.join(" · ")}</td>
            <td><button className="btn small" onClick={() => go("lab", { from: seed, to: d.id })}>Mix into…</button></td></tr>)}</tbody></table>)}
        <p className="muted" style={{ margin: "6px 0 0" }}>Ranked by computational models of groove, spectrum and material similarity (or, for "Surprise it well", the Anticipation model's estimate of surprise at the handover); only tracks within your tempo range and without a key clash.</p>
      </section>
      <p className="text2">Find tracks by tempo reach, harmonic relation, relative energy and structure. Results come only from analysed local files you can play.</p>
      <div className="panel row end" style={{ marginBottom: 12 }}>
        <label className="field">Mix from tempo (BPM)<input type="number" step="0.1" onChange={(e) => setF({ ...f, target_bpm: num(e.target.value) })} /></label>
        <label className="field">Max tempo change<select value={f.max_rate_change} onChange={(e) => setF({ ...f, max_rate_change: Number(e.target.value) })}>
          {[0.02, 0.04, 0.06, 0.08, 0.1].map((x) => <option key={x} value={x}>±{x * 100}%</option>)}</select></label>
        <label className="field">BPM min<input type="number" onChange={(e) => setF({ ...f, bpm_min: num(e.target.value) })} /></label>
        <label className="field">BPM max<input type="number" onChange={(e) => setF({ ...f, bpm_max: num(e.target.value) })} /></label>
        <label className="field">Harmonic with (Camelot, e.g. 8A)<input type="text" style={{ width: 80 }} maxLength={3} onChange={(e) => setF({ ...f, harmonic_with: e.target.value })} /></label>
        <label className="field">Energy min<input type="number" onChange={(e) => setF({ ...f, energy_min_db: num(e.target.value) })} /></label>
        <label className="field">Energy max<input type="number" onChange={(e) => setF({ ...f, energy_max_db: num(e.target.value) })} /></label>
        <label className="field">Has section<select onChange={(e) => setF({ ...f, label: e.target.value })}>{LABELS.map((l) => <option key={l} value={l}>{l || "any"}</option>)}</select></label>
        <label className="row text2"><input type="checkbox" checked={!!f.grid_qualified_only} onChange={(e) => setF({ ...f, grid_qualified_only: e.target.checked })} style={{ minHeight: 0 }} />Qualified grid only</label>
        <button className="btn primary" onClick={run}>Search</button>
      </div>
      {res && (res.length === 0 ? <div className="empty">No tracks match. Widen the tempo range or remove the harmonic filter.</div> :
        <table className="data"><thead><tr><th>Title</th><th>Artist</th><th>BPM</th><th>Rate</th><th>Key relation</th><th>Energy</th><th /></tr></thead><tbody>
          {res.map((m) => <tr key={m.id}>
            <td>{m.title}</td><td className="text2">{m.artist ?? "–"}</td><td className="num">{m.bpm?.toFixed(2) ?? "–"}</td>
            <td className="num">{m.rate != null ? `${((m.rate - 1) * 100).toFixed(1)}%` : "–"}</td>
            <td>{m.key_relation === "unknown" ? <span className="muted">unknown</span> : m.key_relation}</td>
            <td className="num">{m.energy_db?.toFixed(1) ?? "–"}</td>
            <td><button className="btn small" onClick={() => go("lab", { to: m.id })}>Mix into…</button></td>
          </tr>)}
        </tbody></table>)}
      <p className="muted" style={{ marginTop: 8 }}>Key relations account for the pitch change of the tempo adjustment (generated sets and previews use varispeed; key lock is a Booth deck option). Weak key estimates are reported as unknown rather than guessed.</p>
    </div>
  );
}
