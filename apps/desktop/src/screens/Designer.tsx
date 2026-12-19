import { useEffect, useMemo, useState } from "react";
import { api, Design, DesignPreview, errText, fmtTime, Style } from "../api";
import { useApp, useTelemetry } from "../ctx";
import { Icon } from "../components/Icon";

const STYLES: { id: Style; name: string; hint: string; bpm: number }[] = [
  { id: "deep", name: "Deep house", hint: "swung hats, off-beat bass, warm chords", bpm: 120 },
  { id: "melodic", name: "Melodic", hint: "arpeggios and pads carry the drop", bpm: 123 },
  { id: "minimal", name: "Minimal", hint: "clicks, plucked bass, lots of space", bpm: 125 },
  { id: "techno", name: "Techno", hint: "driving kick, rolling 16th bass", bpm: 128 },
];
const LENGTHS: [number, string][] = [[0.67, "Short · ~2 min"], [1, "Club · ~3 min"], [1.33, "Extended · ~4 min"]];
const NOTE = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const SECTION_COLORS: Record<string, string> = { intro: "#4d6b8a", groove: "#7d6bff", breakdown: "#2f8f83", build: "#c98a2b", drop: "#c9fa36", outro: "#4d6b8a" };
// Camelot: n A (minor) / n B (major). One step clockwise = up a fifth.
const camelotRoot = (n: number, minor: boolean) => (((minor ? 9 : 0) + 7 * (n - 8)) % 12 + 12) % 12;
const camelotOf = (root: number, minor: boolean) => { for (let n = 1; n <= 12; n++) if (camelotRoot(n, minor) === root) return n; return 8; };
const WORDS_A = ["Midnight", "Velvet", "Neon", "Silent", "Golden", "Hidden", "Electric", "Paper", "Deep", "Solar", "Glass", "Lunar", "Night", "Slow", "Wild"];
const WORDS_B = ["Motion", "Tides", "Signals", "Garden", "Engine", "Lights", "Rooms", "Echoes", "Drive", "Bloom", "Pulse", "Horizon", "Static", "Waves", "Run"];
const randomName = () => `${WORDS_A[Math.floor(Math.random() * WORDS_A.length)]} ${WORDS_B[Math.floor(Math.random() * WORDS_B.length)]}`;

/** Track designer (ADR-096): the built-in synthesiser with your choices. Preview the drop, then keep it. */
export default function Designer() {
  const { notify, bumpLibrary, go } = useApp();
  const t = useTelemetry(15);
  const [d, setD] = useState<Design>(() => ({ title: randomName(), bpm: 124, root: 9, minor: true, style: "deep", seed: 1 + Math.floor(Math.random() * 9999), length: 1 }));
  const [pv, setPv] = useState<DesignPreview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [kept, setKept] = useState<string[]>([]);
  const key = useMemo(() => JSON.stringify(d), [d]);
  const [pvKey, setPvKey] = useState("");
  const fresh = pv != null && pvKey === key;
  useEffect(() => () => { api.auditionStop().catch(() => {}); }, []);

  const set = (patch: Partial<Design>) => setD((x) => ({ ...x, ...patch }));
  const play = async (fromDrop: boolean) => {
    try {
      let p = pv;
      if (!fresh) { setBusy("Composing…"); p = await api.designPreview(d); setPv(p); setPvKey(key); }
      await api.audition(p!.cache_key, false, fromDrop ? Math.max(0, p!.drop_s - 4) : 0);
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const keep = async () => {
    setBusy("Saving to your library…");
    try { const r = await api.designKeep(d); setKept((k) => [r.title, ...k]); bumpLibrary(); notify(`“${r.title}” added to the crate “My tracks”. Analysing…`); }
    catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const sections = pv && fresh ? pv.sections : null;
  const totalBars = sections ? sections.reduce((a, s) => a + s[1], 0) : 0;
  const playing = !!t?.preview_playing && fresh;
  const pos = playing && pv ? (t?.preview_position_s ?? 0) / pv.duration_s : null;
  const cam = camelotOf(d.root, d.minor);

  return (
    <div className="page designer">
      <header className="hero">
        <div>
          <p className="eyebrow">Create</p>
          <h1>Track designer</h1>
          <p className="text2">Shape a brand-new club track — every choice is rendered by SUBMOTIF’s own synthesiser, so the result is yours to play, record and publish.</p>
        </div>
      </header>

      <div className="designer-grid">
        <section className="card" aria-label="Design">
          <label className="field">Name
            <div className="row" style={{ flexWrap: "nowrap" }}><input aria-label="Track name" value={d.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} style={{ flex: 1 }} />
              <button className="btn" title="Another name" onClick={() => set({ title: randomName() })}>🎲</button></div></label>

          <div className="field">Style</div>
          <div className="stylecards" role="radiogroup" aria-label="Style">
            {STYLES.map((s) => <button key={s.id} role="radio" aria-checked={d.style === s.id} className={`stylecard s-${s.id}`} onClick={() => set({ style: s.id, bpm: d.style === s.id ? d.bpm : s.bpm })}>
              <span className="eq" aria-hidden><i /><i /><i /><i /><i /></span><b>{s.name}</b><span className="muted">{s.hint}</span></button>)}
          </div>

          <div className="row" style={{ gap: 24, alignItems: "flex-start", marginTop: 8 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <label className="field">Tempo <b className="bignum">{d.bpm}<small> BPM</small></b>
                <input type="range" aria-label="Tempo in BPM" min={100} max={140} step={1} value={d.bpm} onChange={(e) => set({ bpm: Number(e.target.value) })} /></label>
              <div className="field" style={{ marginTop: 10 }}>Mood</div>
              <div className="seg" role="group" aria-label="Mood">
                <button aria-pressed={d.minor} onClick={() => set({ minor: true, root: camelotRoot(cam, true) })}>Dark (minor)</button>
                <button aria-pressed={!d.minor} onClick={() => set({ minor: false, root: camelotRoot(cam, false) })}>Bright (major)</button>
              </div>
              <div className="field" style={{ marginTop: 10 }}>Length</div>
              <div className="seg" role="group" aria-label="Length">{LENGTHS.map(([v, l]) => <button key={v} aria-pressed={d.length === v} onClick={() => set({ length: v })}>{l}</button>)}</div>
              <div className="field" style={{ marginTop: 10 }}>Variation</div>
              <div className="row"><button className="btn" onClick={() => set({ seed: 1 + Math.floor(Math.random() * 99999) })}>🎲 Roll a new variation</button><span className="muted num">#{d.seed}</span></div>
            </div>
            <div>
              <div className="field">Key — {NOTE[d.root]} {d.minor ? "minor" : "major"} · {cam}{d.minor ? "A" : "B"}</div>
              <svg viewBox="0 0 200 200" width={190} height={190} className="keywheel pick" role="radiogroup" aria-label="Key (Camelot wheel)">
                {Array.from({ length: 12 }, (_, i) => {
                  const n = i + 1, a = (i / 12) * Math.PI * 2 - Math.PI / 2;
                  return [false, true].map((minor) => {
                    const r = minor ? 52 : 82, x = 100 + r * Math.cos(a), y = 100 + r * Math.sin(a);
                    const on = cam === n && d.minor === minor;
                    return <g key={`${n}${minor}`} role="radio" aria-checked={on} aria-label={`${n}${minor ? "A" : "B"} ${NOTE[camelotRoot(n, minor)]} ${minor ? "minor" : "major"}`} tabIndex={0}
                      onClick={() => set({ root: camelotRoot(n, minor), minor })} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") set({ root: camelotRoot(n, minor), minor }); }} style={{ cursor: "pointer" }}>
                      <circle cx={x} cy={y} r={on ? 15 : 12} className={on ? `kw on h${i}` : "kw"} />
                      <text x={x} y={y + 3} textAnchor="middle" className={on ? "kwt" : "kwt dim"}>{n}{minor ? "A" : "B"}</text></g>;
                  });
                })}
                <text x={100} y={104} textAnchor="middle" className="kwc">{NOTE[d.root]}{d.minor ? "m" : ""}</text>
              </svg>
            </div>
          </div>
        </section>

        <section className="card listen" aria-label="Listen and keep">
          <div className="art-big" style={{ background: `conic-gradient(from ${d.seed % 360}deg, ${styleHue(d.style)}, #101110 40%, ${styleHue(d.style)} 70%, #101110)` }} aria-hidden>
            <div className={`vinyl${playing ? " spin" : ""}`}><span>{d.bpm}</span></div>
          </div>
          <div style={{ textAlign: "center" }}><b style={{ fontSize: 18 }}>{d.title || "Untitled"}</b><div className="muted">{STYLES.find((s) => s.id === d.style)?.name} · {NOTE[d.root]} {d.minor ? "minor" : "major"} · {d.bpm} BPM</div></div>
          <div className="arrangement" aria-label="Arrangement">
            {sections ? sections.map(([k, b], i) => <span key={i} style={{ flex: b, background: SECTION_COLORS[k] }} title={`${k}: ${b} bars`}><em>{b >= 12 || (k === "drop") ? k : ""}</em></span>)
              : <span style={{ flex: 1 }} className="placeholder"><em>press play to compose</em></span>}
            {pos != null && <i className="playhead" style={{ left: `${Math.min(100, pos * 100)}%` }} />}
          </div>
          {sections && <div className="row muted" style={{ justifyContent: "space-between", fontSize: 11 }}><span>{totalBars} bars · DJ-friendly drum intro and outro</span><span>{fmtTime(pv!.duration_s)}</span></div>}
          <div className="row" style={{ justifyContent: "center" }}>
            <button className="btn primary big" disabled={!!busy} onClick={() => play(true)}><Icon name="play" size={16} /> {busy === "Composing…" ? "Composing…" : "Hear the drop"}</button>
            <button className="btn big" disabled={!!busy} onClick={() => play(false)}>From the start</button>
            <button className="btn big" disabled={!playing} onClick={() => api.auditionStop()}>■ Stop</button>
          </div>
          <button className="btn primary big keep" disabled={!!busy || !d.title.trim()} onClick={keep}>Keep it — add to my library</button>
          <p className="muted" style={{ margin: 0, textAlign: "center", fontSize: 12 }}>Want to shape the groove itself? The <button className="linkbtn" onClick={() => go("set")}>Groove sketch in the Set maker</button> builds a four-bar loop you change one part at a time. It needs an open set.</p>
          {t?.device_is_null && <p className="muted" style={{ margin: 0, textAlign: "center" }}>No audio device here: previews run silently (positions are real).</p>}
          {kept.length > 0 && <div className="kept">
            <div className="text2">Made this session: {kept.join(" · ")}</div>
            <div className="row"><button className="btn small" onClick={() => go("library")}>See in Library</button><button className="btn small primary" onClick={() => go("set", { quick: true })}>Make a set →</button></div>
          </div>}
        </section>
      </div>
    </div>
  );
}

const styleHue = (s: Style) => ({ deep: "#7d6bff", melodic: "#2fbfa8", minimal: "#c98a2b", techno: "#c9fa36" }[s]);
