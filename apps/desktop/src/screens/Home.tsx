import { useEffect, useMemo, useState } from "react";
import { api, errText, GoogleStatus, TrackSummary } from "../api";
import { useApp } from "../ctx";
import { Icon } from "../components/Icon";


const WORDS = ["Plan it.", "Hear it.", "Play it."];

/** Landing page: shows what SUBMOTIF does in motion, where you are, and the next step one click away. */
export default function Home() {
  const { go, notify, libraryVersion, bumpLibrary } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [projects, setProjects] = useState(0);
  const [installing, setInstalling] = useState(false);
  const [w, setW] = useState(0);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  useEffect(() => { api.googleStatus().then(setGoogle).catch(() => setGoogle(null)); }, []);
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
        <HeroScene />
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

      <section aria-label="Connections" className="how">
        <h2 className="section-title">Connections</h2>
        <div className="path">
          <section className="card step" aria-label="Google voice and music">
            <div className="row"><Icon name="spark" /><span className={`badge ${google?.has_key && google.online && google.voice_enabled ? "ok" : ""}`}>{google == null ? "Unavailable" : google.has_key ? (google.online && google.voice_enabled ? "On" : "Key saved, off") : "Off"}</span></div>
            <h2>Google: talk and new music</h2>
            <p className="text2">Ask for changes by typing or speaking, and generate new music takes with your own Google key. Off until you add a key; every spend needs your approval.</p>
            <button className="btn" onClick={() => go("settings")}>{google?.has_key ? "Manage in Settings" : "Add your key"} →</button>
          </section>
          <section className="card step" aria-label="Free music">
            <div className="row"><Icon name="download" /><span className="badge">Creative Commons</span></div>
            <h2>Free music libraries</h2>
            <p className="text2">Internet Archive, Jamendo, Funkwhale, Europeana, Audius and more. Licence shown and stored with every track.</p>
            <button className="btn" onClick={() => go("get")}>Find music →</button>
          </section>
          <section className="card step" aria-label="Playlists">
            <div className="row"><Icon name="library" /><span className="badge">Optional</span></div>
            <h2>Bring a playlist</h2>
            <p className="text2">Turn a pasted list, CSV or M3U (or a Spotify playlist with your own app) into a shopping list that seeds the Set maker.</p>
            <button className="btn" onClick={() => go("get")}>Import a playlist →</button>
          </section>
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
      <p className="muted footnote">Your music and projects stay on this computer. Nothing goes online unless you switch a service on — the music models here are measurable heuristics, not medical claims.</p>
    </div>
  );
}

function HeroScene() {
  const blocks = [{ x: 8, w: 118, c: "var(--deck-a)" }, { x: 98, w: 120, c: "var(--deck-b)" }, { x: 192, w: 118, c: "#b9f0c8" }, { x: 284, w: 108, c: "#f5a8d0" }];
  return (
    <svg className="scene" viewBox="0 0 400 330" role="img" aria-label="Two decks and a mixer play a set that the Set maker arranges on a timeline">
      <defs>
        <radialGradient id="vin" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#2a2d2a" /><stop offset=".25" stopColor="#111" /><stop offset=".26" stopColor="#1b1c1b" /><stop offset="1" stopColor="#0b0b0b" /></radialGradient>
        <linearGradient id="nrg" x1="0" x2="1"><stop offset="0" stopColor="#9ebeff" /><stop offset=".5" stopColor="#c9fa36" /><stop offset="1" stopColor="#f5a8d0" /></linearGradient>
      </defs>
      {/* decks */}
      {[{ cx: 82, col: "var(--deck-a)", cls: "spin" }, { cx: 318, col: "var(--deck-b)", cls: "spin slow" }].map((p, i) => <g key={i}>
        <rect x={p.cx - 70} y={12} width={140} height={140} rx={14} className="unit" />
        <g className={p.cls} style={{ transformOrigin: `${p.cx}px 82px` }}>
          <circle cx={p.cx} cy={82} r={56} fill="url(#vin)" />
          {[44, 36, 28].map((r) => <circle key={r} cx={p.cx} cy={82} r={r} fill="none" stroke="#ffffff10" />)}
          <circle cx={p.cx} cy={82} r={16} fill={p.col} />
          <rect x={p.cx - 1.5} y={30} width={3} height={14} rx={1.5} fill="#fff" opacity=".85" />
        </g>
        <circle cx={p.cx} cy={82} r={3} fill="#101110" />
      </g>)}
      {/* mixer */}
      <rect x={160} y={12} width={80} height={140} rx={10} className="unit" />
      {[0, 1].map((i) => <g key={i}>{Array.from({ length: 9 }, (_, k) => <rect key={k} x={176 + i * 40} y={120 - k * 9} width={8} height={6} rx={1.5} className={`led l${k} ch${i}`} />)}</g>)}
      <rect x={174} y={134} width={52} height={4} rx={2} fill="#2b2e2b" />
      <rect x={192} y={128} width={16} height={16} rx={3} className="xfader" />
      {/* timeline */}
      <g className="timeline-g">
        <rect x={4} y={176} width={392} height={118} rx={12} className="unit soft" />
        {blocks.map((b, i) => <g key={i} className={`blk k${i}`}>
          <rect x={b.x} y={i % 2 ? 222 : 192} width={b.w} height={24} rx={6} fill={b.c} opacity=".85" />
          {i > 0 && <rect x={b.x} y={190} width={blocks[i - 1].x + blocks[i - 1].w - b.x} height={60} rx={4} className="ovl" />}
        </g>)}
        <path className="energy" d="M10 284 C60 282 80 270 120 266 S180 256 210 258 S260 240 300 236 S360 222 392 216" fill="none" stroke="url(#nrg)" strokeWidth={3} strokeLinecap="round" />
        <line className="phead" x1={8} y1={184} x2={8} y2={290} />
      </g>
      <g className="chips-g">
        <g className="chip-f c1"><rect x={110} y={156} width={72} height={18} rx={9} /><text x={146} y={168}>bass swap</text></g>
        <g className="chip-f c2"><rect x={214} y={156} width={64} height={18} rx={9} /><text x={246} y={168}>8A → 9A</text></g>
        <g className="chip-f c3"><rect x={300} y={300} width={70} height={18} rx={9} /><text x={335} y={312}>128 BPM</text></g>
      </g>
    </svg>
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
