import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { api, errText, TrackSummary } from "../api";
import { useApp } from "../ctx";
import { Icon } from "../components/Icon";
import { HeroBooth } from "../components/HeroBooth";
import { UnitBoundary } from "../components/UnitBoundary";

// The real club set (two CDJ-3000X + DJM-900NXS2) in every build — owner decision, ADR-069 addendum 2.
const PioneerHeroRig = lazy(() => import("../components/licensed/heroPioneer"));
const PioneerCredit = lazy(() => import("../components/licensed/heroPioneer").then((m) => ({ default: m.PioneerCredit })));

const WORDS = ["Plan it.", "Hear it.", "Play it."];

/** Landing page: shows what SUBMOTIF does in motion, where you are, and the next step one click away. */
export default function Home() {
  const { go, notify, libraryVersion, bumpLibrary } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [projects, setProjects] = useState(0);
  const [installing, setInstalling] = useState(false);
  const [w, setW] = useState(0);
  useEffect(() => { api.listTracks("").then(setTracks).catch(() => setTracks([])); api.listProjects().then((p) => setProjects(p.length)).catch(() => {}); }, [libraryVersion]);
  useEffect(() => { const id = setInterval(() => setW((x) => (x + 1) % WORDS.length), 2200); return () => clearInterval(id); }, []);
  const ready = useMemo(() => (tracks ?? []).filter((t) => t.status === "ready" && !t.stem_of), [tracks]);
  const pending = (tracks ?? []).filter((t) => !["ready", "failed", "missing"].includes(t.status)).length;
  const minutes = ready.reduce((a, t) => a + (t.duration_s ?? 0), 0) / 60;
  const bpms = ready.map((t) => t.bpm).filter((b): b is number => b != null);
  const empty = tracks != null && ready.length === 0 && pending === 0;

  const quickStart = async () => {
    setInstalling(true);
    try { const r = await api.installStarterPack(); bumpLibrary(); notify(`Starter pack: ${r.tracks} tracks. Analysing — the Set maker starts as soon as they are ready.`); go("set", { quick: true }); }
    catch (e) { notify(errText(e), "err"); }
    setInstalling(false);
  };

  return (
    <div className="page landing">
      <section className="hero-stage" aria-label="Welcome">
        <div className="blob b1" aria-hidden /><div className="blob b2" aria-hidden /><div className="blob b3" aria-hidden />
        <div className="hero-copy">
          <p className="eyebrow">SUBMOTIF · your local DJ studio</p>
          <h1 className="headline">Turn a pile of tracks into a set that <span className="flow">flows</span>.</h1>
          <p className="cycler" aria-live="off"><span key={w} className="word">{WORDS[w]}</span></p>
          <p className="text2 lede">It listens to every track — beat grid, key, energy, phrasing — then plans the order and every transition, lets you hear each one before you commit, and hands the set to the decks.</p>
          <div className="row" style={{ gap: 10 }}>
            {empty ? <button className="btn primary hero-cta" disabled={installing} onClick={quickStart}><Icon name="spark" size={18} /> {installing ? "Making tracks…" : "Try it now with the free starter pack"}</button>
              : <button className="btn primary hero-cta" onClick={() => go("set", { quick: true })}><Icon name="wand" size={18} /> Make a set</button>}
            <button className="btn ghost-cta" onClick={() => go("designer")}><Icon name="wave" size={18} /> Design a track</button>
            <button className="btn ghost-cta" onClick={() => go("booth")}><Icon name="decks" size={18} /> Open the decks</button>
          </div>
          {ready.length > 0 && <p className="muted" style={{ marginTop: 10 }}>{ready.length} tracks ready · {Math.round(minutes)} min of music{pending ? ` · ${pending} analysing` : ""}</p>}
        </div>
        <HeroBooth rig={<UnitBoundary name="hero"><Suspense fallback={null}><PioneerHeroRig tracks={tracks} /></Suspense></UnitBoundary>} />
        <Suspense fallback={null}><PioneerCredit /></Suspense>
      </section>

      <section aria-label="How it works" className="how">
        <h2 className="section-title">How it works</h2>
        <div className="path">
          <Step n={1} done={ready.length >= 4} title="Bring music" icon="download" anim="drop"
            body={ready.length ? `${ready.length} tracks ready${pending ? ` · ${pending} analysing` : ""}.` : "Starter pack, tracks you design, free Creative Commons music, your own files — or turn a Spotify playlist into a shopping list."}
            cta="Get music" onClick={() => go("get")} />
          <Step n={2} done={projects > 0} title="Let it plan" icon="wand" anim="plan"
            body={ready.length >= 3 ? `Pick a vibe — warm-up, peak time, waves — and a length (up to ~${Math.max(5, Math.floor((minutes * 0.7) / 5) * 5)} min with your music).` : "Pick a vibe and a length. It compares thousands of orders, entry points and transitions."}
            cta="Open Set maker" primary={ready.length >= 3} onClick={() => go("set", { quick: true })} />
          <Step n={3} done={false} title="Hear it, play it" icon="decks" anim="play"
            body="Audition every transition, keep what you like, render a mix — or take it to 2–4 decks with “mixes next” suggestions."
            cta="Go to the Booth" onClick={() => go("booth")} />
        </div>
      </section>

      <section aria-label="What it understands" className="skills">
        <h2 className="section-title">What it hears in your music</h2>
        <div className="skill-grid">
          <Skill title="Beat grid & phrases" body="Downbeats and 8-bar phrases, so transitions land where DJs would put them." glyph={<div className="g-grid" aria-hidden>{Array.from({ length: 16 }, (_, i) => <i key={i} className={i % 4 === 0 ? "down" : ""} />)}</div>} />
          <Skill title="Key & harmony" body="Camelot keys and which neighbours blend without clashing." glyph={<div className="g-wheel" aria-hidden><span /></div>} />
          <Skill title="Energy journey" body="Builds a warm-up, a peak-time run or waves — not just a playlist." glyph={<svg className="g-curve" viewBox="0 0 120 40" aria-hidden><path d="M2 36 C30 34 40 20 60 18 S95 6 118 4" /></svg>} />
          <Skill title="Transitions, explained" body="Bass swaps, filters, breakdown hand-overs — rendered so you can hear them, with the reasons in plain words." glyph={<div className="g-xfade" aria-hidden><i className="a" /><i className="b" /></div>} />
        </div>
      </section>

      {ready.length > 0 && <section className="card wide" aria-label="Your library at a glance">
        <h2>Your library at a glance</h2>
        <div className="glance"><TempoHistogram bpms={bpms} /><KeyWheel tracks={ready} /></div>
        <p className="muted">Each bar is a 2-BPM range. Tracks within about 6 % of each other mix without audible pitch change; gaps in the chart are where new music helps the Set maker most.</p>
      </section>}
      <p className="muted footnote">Everything runs on this computer. No account, no cloud, no AI service — the models here are measurable music heuristics.</p>
    </div>
  );
}

function Step({ n, done, title, body, icon, anim, cta, primary, onClick }: { n: number; done: boolean; title: string; body: string; icon: string; anim: string; cta: string; primary?: boolean; onClick: () => void }) {
  return (
    <section className={`card step${done ? " done" : ""}`} aria-label={title}>
      <div className={`step-anim a-${anim}`} aria-hidden>{anim === "drop" ? <><i /><i /><i /><b /></> : anim === "plan" ? <><i /><i /><i /><i /></> : <><i /><i /><i /><i /><i /><i /><i /></>}</div>
      <div className="row"><span className="stepno">{done ? "✓" : n}</span><Icon name={icon} /></div>
      <h2>{title}</h2><p className="text2">{body}</p>
      <button className={`btn${primary ? " primary" : ""}`} onClick={onClick}>{cta} →</button>
    </section>
  );
}

function Skill({ title, body, glyph }: { title: string; body: string; glyph: React.ReactNode }) {
  return <div className="skill">{glyph}<b>{title}</b><p className="text2">{body}</p></div>;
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
