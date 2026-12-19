import { useEffect, useMemo, useState } from "react";
import { api, errText, TrackSummary } from "../api";
import { useApp } from "../ctx";
import { Icon } from "../components/Icon";

/** Start screen: where you are (library, sets) and the next useful step, one click away. */
export default function Home() {
  const { go, notify, libraryVersion, bumpLibrary } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [projects, setProjects] = useState(0);
  const [installing, setInstalling] = useState(false);
  useEffect(() => { api.listTracks("").then(setTracks).catch(() => setTracks([])); api.listProjects().then((p) => setProjects(p.length)).catch(() => {}); }, [libraryVersion]);
  const ready = useMemo(() => (tracks ?? []).filter((t) => t.status === "ready" && !t.stem_of), [tracks]);
  const pending = (tracks ?? []).filter((t) => t.status !== "ready" && t.status !== "failed" && t.status !== "missing").length;
  const minutes = ready.reduce((a, t) => a + (t.duration_s ?? 0), 0) / 60;
  const bpms = ready.map((t) => t.bpm).filter((b): b is number => b != null);

  const quickStart = async () => {
    setInstalling(true);
    try { const r = await api.installStarterPack(); bumpLibrary(); notify(`Starter pack: ${r.tracks} tracks. Analysing — the Set maker starts as soon as they are ready.`); go("set", { quick: true }); }
    catch (e) { notify(errText(e), "err"); }
    setInstalling(false);
  };

  const step = (n: number, done: boolean, title: string, body: string, icon: string, action: React.ReactNode) => (
    <section className={`card step${done ? " done" : ""}`} aria-label={title}>
      <div className="row"><span className="stepno">{done ? "✓" : n}</span><Icon name={icon} /></div>
      <h2>{title}</h2><p className="text2">{body}</p>{action}
    </section>
  );
  return (
    <div className="page">
      <header className="hero big">
        <div>
          <p className="eyebrow">SUBMOTIF</p>
          <h1>Plan it, hear it, play it.</h1>
          <p className="text2" style={{ maxWidth: 640 }}>Bring in music, let the Set maker build a set that flows — tempo, key, energy and phrasing worked out — listen to every transition, then take it to the decks.</p>
        </div>
        {tracks && ready.length === 0 && pending === 0 && <button className="btn primary hero-cta" disabled={installing} onClick={quickStart}>
          <Icon name="spark" size={18} /> {installing ? "Making tracks…" : "Try it now with the free starter pack"}</button>}
      </header>

      <div className="cards three">
        {step(1, ready.length >= 4, "Get music", ready.length ? `${ready.length} tracks ready · ${Math.round(minutes)} min${pending ? ` · ${pending} analysing` : ""}` : pending ? `${pending} tracks analysing…` : "Starter pack, your own files or free Creative Commons music.", "download",
          <button className="btn" onClick={() => go("get")}>Get music →</button>)}
        {step(2, projects > 0, "Make a set", ready.length >= 3 ? `Enough for about ${Math.max(5, Math.floor(minutes * 0.7 / 5) * 5)} minutes. Pick a vibe and press one button.` : "Needs at least three analysed tracks.", "wand",
          <button className={`btn${ready.length >= 3 ? " primary" : ""}`} onClick={() => go("set", { quick: true })}>Open Set maker →</button>)}
        {step(3, false, "Play it", "Two to four decks and a mixer. Load from the browser under the decks; suggestions show what mixes next.", "decks",
          <button className="btn" onClick={() => go("booth")}>Go to the Booth →</button>)}
      </div>

      {ready.length > 0 && <section className="card wide" aria-label="Your library at a glance">
        <h2>Your library at a glance</h2>
        <div className="glance">
          <TempoHistogram bpms={bpms} />
          <KeyWheel tracks={ready} />
        </div>
        <p className="muted">Each bar is a 2-BPM range. Tracks within about 6 % of each other mix without audible pitch change; gaps in the chart are where new music helps the Set maker most.</p>
      </section>}
    </div>
  );
}

export function TempoHistogram({ bpms, highlight }: { bpms: number[]; highlight?: number | null }) {
  const lo = 100, hi = 150, w = 2;
  const bins = Array.from({ length: (hi - lo) / w }, (_, i) => bpms.filter((b) => b >= lo + i * w && b < lo + (i + 1) * w).length);
  const max = Math.max(1, ...bins);
  return (
    <figure className="histo" aria-label={`Tempo distribution of ${bpms.length} tracks`}>
      <div className="histo-bars">{bins.map((n, i) => <span key={i} title={`${lo + i * w}–${lo + (i + 1) * w} BPM: ${n}`} className={highlight != null && highlight >= lo + i * w && highlight < lo + (i + 1) * w ? "hl" : ""} style={{ height: `${(n / max) * 100}%` }} />)}</div>
      <figcaption className="row muted"><span>{lo}</span><span className="grow" style={{ textAlign: "center" }}>BPM</span><span>{hi}</span></figcaption>
    </figure>
  );
}

/** Camelot wheel: outer ring = major (B), inner = minor (A); dot size = number of tracks. */
export function KeyWheel({ tracks }: { tracks: TrackSummary[] }) {
  const count: Record<string, number> = {};
  for (const t of tracks) if (t.camelot) count[t.camelot] = (count[t.camelot] ?? 0) + 1;
  const max = Math.max(1, ...Object.values(count));
  const R = 80, cx = 100, cy = 100;
  return (
    <svg className="keywheel" viewBox="0 0 200 200" width={200} height={200} role="img" aria-label={`Keys: ${Object.entries(count).map(([k, n]) => `${k} ${n}`).join(", ") || "none detected"}`}>
      <circle cx={cx} cy={cy} r={R + 12} className="ring" /><circle cx={cx} cy={cy} r={R - 26} className="ring" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        return ["B", "A"].map((m, j) => {
          const r = j === 0 ? R : R - 38, k = `${i + 1}${m}`, n = count[k] ?? 0;
          const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
          return <g key={k}><circle cx={x} cy={y} r={n ? 5 + 9 * (n / max) : 3} className={n ? `kw on h${i}` : "kw"} /><text x={x} y={y + 3} textAnchor="middle" className="kwt">{n ? k : ""}</text></g>;
        });
      })}
      <text x={cx} y={cy + 4} textAnchor="middle" className="kwc">keys</text>
    </svg>
  );
}
