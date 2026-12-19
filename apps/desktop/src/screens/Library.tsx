import { TrackAnticipation } from "../components/TrackAnticipation";
import { useEffect, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, Crate, errText, fmtTime, GridOp, OpenCredit, Similar, TrackDetail, TrackSummary } from "../api";
import { useApp } from "../ctx";
import { useProfile } from "../components/useProfile";
import IdentityPanel from "../components/IdentityPanel";
import { Waveform } from "../components/Waveform";

type SortKey = "title" | "artist" | "bpm" | "camelot" | "energy_db" | "duration_s" | "status";

export default function Library() {
  const { notify, libraryVersion, bumpLibrary, go } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<[SortKey, number]>(["artist", 1]);
  const [sel, setSel] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const { pv } = useProfile();
  const [crates, setCrates] = useState<Crate[]>([]);
  const [crate, setCrate] = useState<string>("");
  const [importing, setImporting] = useState(false);
  const [crateName, setCrateName] = useState("");

  useEffect(() => {
    const h = setTimeout(() => api.listTracks(search).then(setTracks).catch((e) => notify(errText(e), "err")), 150);
    return () => clearTimeout(h);
  }, [search, libraryVersion, notify]);
  useEffect(() => { api.listCrates().then(setCrates).catch(() => {}); }, [libraryVersion]);

  const rows = useMemo(() => {
    const members = crate ? new Set(crates.find((c) => c.id === crate)?.members ?? []) : null;
    const v = tracks.filter((t) => !members || members.has(t.id));
    const [k, d] = sort;
    return [...v].sort((a, b) => {
      const x = a[k] ?? (typeof a[k] === "number" ? -1e9 : ""), y = b[k] ?? (typeof b[k] === "number" ? -1e9 : "");
      return (x < y ? -1 : x > y ? 1 : 0) * d;
    });
  }, [tracks, sort, crate, crates]);

  const doImport = async () => {
    const dir = await open({ directory: true, multiple: false, title: "Import music folder" });
    if (!dir || Array.isArray(dir)) return;
    setImporting(true);
    try {
      const r = await api.importFolder(dir);
      notify(`Scanned ${r.scanned} files: ${r.added.length} added, ${r.duplicates.length} already in library, ${r.relinked} relinked, ${r.unsupported} unsupported${r.errors.length ? `, ${r.errors.length} errors` : ""}. Analysis runs in the background.`, r.errors.length ? "warn" : "ok");
      bumpLibrary();
    } catch (e) { notify(errText(e), "err"); }
    setImporting(false);
  };
  const th = (k: SortKey, label: string) => (
    <th onClick={() => setSort(([sk, d]) => [k, sk === k ? -d : 1])} aria-sort={sort[0] === k ? (sort[1] > 0 ? "ascending" : "descending") : "none"}>
      {label}{sort[0] === k ? (sort[1] > 0 ? " ▲" : " ▼") : ""}
    </th>
  );
  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="split">
      <section aria-label="Track list" style={{ minWidth: 0 }}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h1 style={{ margin: 0 }}>Library</h1>
          <input type="search" placeholder="Search title or artist" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search library" style={{ width: 260 }} />
          <select value={crate} onChange={(e) => setCrate(e.target.value)} aria-label="Crate filter">
            <option value="">All tracks</option>
            {crates.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.members.length})</option>)}
          </select>
          <span className="grow" />
          {checked.size > 0 && <form className="row" onSubmit={async (e) => {
            e.preventDefault();
            const name = crateName.trim();
            if (!name) return;
            try { const id = await api.createCrate(name); await api.setCrateMembers(id, [...checked]); setChecked(new Set()); setCrateName(""); bumpLibrary(); notify(`Crate "${name}" created`); } catch (x) { notify(errText(x), "err"); }
          }}>
            <input aria-label="Crate name" placeholder={`Crate for ${checked.size} selected`} value={crateName} onChange={(e) => setCrateName(e.target.value)} />
            <button className="btn" type="submit" disabled={!crateName.trim()}>Create crate</button>
          </form>}
          <button className="btn" onClick={() => go("get")}>Get music…</button>
          <button className="btn primary" onClick={doImport} disabled={importing}>{importing ? "Importing…" : "Import folder…"}</button>
        </div>
        {tracks.length < 30 && !search && <div className="notice" style={{ marginTop: 8 }}>Not much music yet? <button className="btn small" onClick={() => go("get")}>Get music</button> — the starter pack, free Creative Commons libraries and your playlists.</div>}
        {tracks.length === 0 && !search ? (
          <div className="empty"><p>No music yet.</p><p>Import a folder of WAV, AIFF, FLAC or MP3 files you are allowed to use, install the free starter pack, or download Creative Commons tracks. Files stay where they are; SUBMOTIF stores references and analysis only.</p>
            <div className="row" style={{ justifyContent: "center" }}><button className="btn primary" onClick={doImport}>Import folder…</button><button className="btn" onClick={() => go("get")}>Starter pack & free music…</button></div>
            <ol className="steps" aria-label="Getting started">
              <li><b>Import</b> a folder. Analysis runs in the background: tempo, beat grid, key, structure, groove.</li>
              <li><b>Check the grid</b> of a few tracks (select one, look at the green downbeats, confirm or nudge).</li>
              <li><b>Plan a set</b> in Set: length, start and end, an energy journey. Compare options, listen to transitions, accept.</li>
              <li><b>Learn</b> shows A/B examples rendered from your own tracks once two of them mix.</li>
            </ol></div>
        ) : (
          <div className="tablewrap">
            <table className="data">
              <thead><tr><th aria-label="Select" />{th("title", "Title")}{th("artist", "Artist")}{th("bpm", "BPM")}{th("camelot", "Key")}{th("energy_db", "Energy")}{th("duration_s", "Length")}<th>Grid</th>{th("status", "Status")}</tr></thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className={sel === t.id ? "sel" : ""} onClick={() => setSel(t.id)} draggable onDragStart={(e) => e.dataTransfer.setData("text/submotif-asset", t.id)}>
                    <td onClick={(e) => e.stopPropagation()}><label className="hit"><input type="checkbox" checked={checked.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Select ${t.title}`} style={{ minHeight: 0 }} /></label></td>
                    <td title={t.title}>{pv?.profile.favourites.includes(t.id) && <span aria-label="favourite" title="Favourite" style={{ color: "var(--accent)" }}>★ </span>}{pv?.profile.avoid.includes(t.id) && <span aria-label="avoided" title="Avoided by Set Maker" className="muted">⊘ </span>}{t.title}{t.stem_kind && <span className="badge" style={{ marginLeft: 6 }} title="Derived stem (research build): used only as a layer, never as a main track">stem · research</span>}</td>
                    <td className="text2">{t.artist ?? "–"}</td>
                    <td className="num">{t.bpm?.toFixed(2) ?? "–"}</td>
                    <td className="num" title={t.key_confidence != null ? `confidence ${t.key_confidence.toFixed(2)}` : ""}>{t.camelot ? `${t.camelot} ${t.key}` : "–"}{t.key_confidence != null && t.key_confidence < 0.15 ? " ?" : ""}</td>
                    <td className="num">{t.energy_db?.toFixed(1) ?? "–"}</td>
                    <td className="num">{fmtTime(t.duration_s)}</td>
                    <td><GridBadge s={t.grid_status} c={t.grid_confidence} /></td>
                    <td><StatusBadge t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted" style={{ marginTop: 6 }}>{rows.length} tracks · energy is relative to this analyser (not dBFS) · “?” marks low key confidence</p>
      </section>
      <aside aria-label="Track inspector">{sel ? <Inspector id={sel} key={sel} onChanged={bumpLibrary} go={go} /> : <div className="empty">Select a track to inspect its grid, cues and structure.</div>}</aside>
    </div>
  );
}

export function GridBadge({ s, c }: { s: string | null; c: number | null }) {
  if (s === "user_verified") return <span className="badge ok">✓ verified</span>;
  if (s === "estimated") return c != null && c >= 0.5 ? <span className="badge info">estimated {c.toFixed(2)}</span> : <span className="badge warn">⚠ check {c?.toFixed(2)}</span>;
  return <span className="badge">{s ?? "none"}</span>;
}
function StatusBadge({ t }: { t: TrackSummary }) {
  if (t.status === "ready") return <span className="badge ok">ready</span>;
  if (t.status === "failed") return <span className="badge err" title={t.error ?? ""}>failed</span>;
  if (t.status === "missing") return <span className="badge err">missing file</span>;
  return <span className="badge info">{t.status}</span>;
}

function Inspector({ id, onChanged, go }: { id: string; onChanged: () => void; go: (s: any, a?: any) => void }) {
  const { notify, info } = useApp();
  const { pv, update } = useProfile();
  const fav = !!pv?.profile.favourites.includes(id), avoid = !!pv?.profile.avoid.includes(id);
  const mark = (kind: "fav" | "avoid") => update((p) => {
    const on = kind === "fav" ? !fav : !avoid;
    p.favourites = p.favourites.filter((x) => x !== id);
    p.avoid = p.avoid.filter((x) => x !== id);
    if (on) (kind === "fav" ? p.favourites : p.avoid).push(id);
    return p;
  }).catch((e) => notify(errText(e), "err"));
  const [d, setD] = useState<TrackDetail | null>(null);
  const [marker, setMarker] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState<Similar[] | null>(null);
  const [credits, setCredits] = useState<OpenCredit[]>([]);
  const load = () => api.trackDetail(id).then((x) => setD((cur) => (x.summary.id === id ? x : cur))).catch((e) => notify(errText(e), "err"));
  // never show (or act on) the previous track's details while the selected one loads
  useEffect(() => { setD(null); setSim(null); setMarker(null); setCredits([]); load(); api.assetCredits(id).then(setCredits).catch(() => {}); }, [id]);
  if (!d || d.summary.id !== id) return <div className="empty">Loading…</div>;
  const rate = d.sample_rate ?? 44100;
  const g = d.grid;
  const fpb = g?.frames_per_beat ?? 0;
  const segs = d.analysis?.structure?.segments ?? [];
  const zoomCenter = marker ?? g?.beats?.[0] ?? 0;
  const view: [number, number] = [zoomCenter - fpb * 8, zoomCenter + fpb * 8];
  const gridOp = async (op: GridOp) => {
    if (!g) return;
    setBusy(true);
    try { await api.correctGrid(id, g.id, op); notify("New grid revision saved; analysis re-derived with it"); await load(); onChanged(); }
    catch (e) { notify(errText(e), "err"); }
    setBusy(false);
  };
  return (
    <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div><div className="inspector-title" style={{ fontWeight: 600, fontSize: 15 }}>{d.summary.title}</div><div className="text2">{d.summary.artist ?? "Unknown artist"}</div></div>
      <Waveform label={`Overview of ${d.summary.title}`} wf={d.waveform} height={72} cues={d.cues} segments={segs} frames={d.frames ?? undefined} position={marker ?? undefined} onSeek={setMarker} />
      {g && fpb > 0 && <Waveform label="Zoomed beat grid" wf={d.waveform} height={90} beats={g.beats} beatInBar={g.beat_in_bar} cues={d.cues} view={view} frames={d.frames ?? undefined} position={marker ?? undefined} onSeek={setMarker} />}
      <p className="muted" style={{ margin: 0 }}>Click the overview to place a marker; the lower view shows ±2 bars of the grid around it (green lines = downbeats).</p>
      <dl className="kv">
        <dt>Tempo</dt><dd className="num">{g?.bpm?.toFixed(3) ?? "–"} BPM {g && <GridBadge s={g.status} c={g.confidence} />}</dd>
        <dt>Key</dt><dd>{d.summary.key ?? "–"} {d.summary.camelot && `(${d.summary.camelot})`} <span className="muted">conf {d.summary.key_confidence?.toFixed(2) ?? "–"}</span></dd>
        <dt>Loudness</dt><dd className="num">{d.summary.lufs?.toFixed(1) ?? "–"} LUFS · LRA {d.analysis?.loudness?.lra_lu?.toFixed(1) ?? "–"} LU · TP {d.analysis?.loudness?.true_peak_dbtp?.toFixed(1) ?? "–"} dBTP</dd>
        <dt>Structure</dt><dd>{segs.map((s: any) => `${s.label} ${s.start_bar + 1}–${s.end_bar}`).join(" · ") || "–"}</dd>
        {credits.length > 0 && <><dt>Licence</dt><dd>{credits.map((c) => <span key={c.page_url + c.licence_id} className="row" style={{ gap: 6 }}>
          <button className="badge ok" style={{ cursor: "pointer" }} title={c.licence_url} onClick={() => openUrl(c.licence_url).catch((e) => notify(errText(e), "err"))}>{c.licence_label}</button>
          <span className="text2">via {c.provider}</span>
          <button className="btn small" onClick={() => openUrl(c.page_url).catch((e) => notify(errText(e), "err"))}>Source page</button></span>)}
          <span className="muted">Credited automatically in cue sheets, playlists and exports.</span></dd></>}
        <dt>Marker</dt><dd className="num">{marker != null ? `${fmtTime(marker / rate)} (${(marker / rate).toFixed(3)} s)` : "none"}</dd>
      </dl>
      <TrackAnticipation id={id} onMark={setMarker} version={g?.id} />
      <h3>Beat grid</h3>
      {!g ? <p className="muted">No grid. Analysis may still be running.</p> : <>
        <div className="row">
          <button className="btn small" disabled={busy} onClick={() => gridOp({ op: "shift", frames: -rate * 0.01 })} aria-label="Shift grid 10 ms earlier">−10 ms</button>
          <button className="btn small" disabled={busy} onClick={() => gridOp({ op: "shift", frames: -rate * 0.001 })} aria-label="Shift grid 1 ms earlier">−1 ms</button>
          <button className="btn small" disabled={busy} onClick={() => gridOp({ op: "shift", frames: rate * 0.001 })} aria-label="Shift grid 1 ms later">+1 ms</button>
          <button className="btn small" disabled={busy} onClick={() => gridOp({ op: "shift", frames: rate * 0.01 })} aria-label="Shift grid 10 ms later">+10 ms</button>
          <button className="btn small" disabled={busy} onClick={() => gridOp({ op: "double" })}>×2 tempo</button>
          <button className="btn small" disabled={busy} onClick={() => gridOp({ op: "halve" })}>½ tempo</button>
        </div>
        <div className="row">
          <button className="btn small" disabled={busy || marker == null} onClick={() => marker != null && gridOp({ op: "set_downbeat", frame: marker })}>Downbeat at marker</button>
          <label className="row text2">BPM <input type="number" step="0.01" defaultValue={g.bpm?.toFixed(2)} onKeyDown={(e) => { if (e.key === "Enter") gridOp({ op: "set_bpm", bpm: Number((e.target as HTMLInputElement).value) }); }} aria-label="Set BPM (Enter to apply)" /></label>
          <button className="btn small primary" disabled={busy || g.status === "user_verified"} onClick={() => gridOp({ op: "confirm" })}>Confirm grid</button>
        </div>
        <p className="muted">Each correction creates a new grid revision; your hot cues keep their audio position.</p>
      </>}
      <h3>Cues</h3>
      <div className="row">
        {[0, 1, 2, 3].map((s) => <button key={s} className="btn small" disabled={marker == null} onClick={async () => { try { await api.setHotcue(id, s, marker!); load(); } catch (e) { notify(errText(e), "err"); } }}>Hot cue {s + 1} at marker</button>)}
      </div>
      <table className="data"><tbody>
        {d.cues.map((c) => <tr key={c.id} onClick={() => setMarker(c.frame)}>
          <td className="num">{fmtTime(c.frame / rate)}</td><td>{c.role}</td><td className="text2" title={c.label ?? ""}>{c.label}</td>
          <td>{c.origin === "user" ? <button className="btn small danger" onClick={async (e) => { e.stopPropagation(); await api.deleteCue(c.id).catch((x) => notify(errText(x), "err")); load(); }}>Delete</button> : <span className="muted">suggested</span>}</td>
        </tr>)}
      </tbody></table>
      <IdentityPanel id={id} />
      <h3>Use</h3>
      <div className="row" style={{ marginBottom: 6 }}>
        <button className="btn small" aria-pressed={fav} onClick={() => mark("fav")} title="Set Maker prefers favourites when options are otherwise equal">★ Favourite</button>
        <button className="btn small" aria-pressed={avoid} onClick={() => mark("avoid")} title="Set Maker will not use this track unless you make it an anchor">⊘ Avoid in sets</button>
      </div>
      <div className="row">
        <span className="row" role="group" aria-label="Load to deck" style={{ gap: 4 }}><span className="text2">Load to deck</span>
          {Array.from({ length: localStorage.getItem("booth.decks") === "4" ? 4 : 2 }, (_, k) =>
            <button key={k} className="btn small" aria-label={`Load deck ${k + 1}`} onClick={() => api.loadDeck(k, id).then(() => notify(`Loaded on deck ${k + 1}`)).catch((e) => notify(errText(e), "err"))}>{k + 1}</button>)}
        </span>
        <button className="btn" onClick={() => go("lab", { from: id })}>Mix out of this…</button>
        <button className="btn" onClick={() => api.similar(id, 6).then(setSim).catch((e) => notify(errText(e), "err"))}>Similar</button>
        <button className="btn" onClick={() => api.reanalyze(id).then(() => notify("Re-analysis queued")).catch((e) => notify(errText(e), "err"))}>Re-analyse</button>
        {info?.research_stems && !d.summary.stem_of && <button className="btn" title="Research build: import the stems the separation tool wrote for this track (audio you own or may process)" onClick={async () => {
          const p = await open({ multiple: false, directory: false, filters: [{ name: "Separation manifest", extensions: ["json"] }] });
          if (typeof p !== "string") return;
          api.importStems(id, p).then((r) => { notify(`Imported ${r.stems.length} stems (${r.generator}); analysing`); onChanged(); }).catch((e) => notify(errText(e), "err"));
        }}>Import stems (research)…</button>}
      </div>
      {sim && <table className="data"><thead><tr><th>Similar (library-relative)</th><th>dist</th><th>key</th></tr></thead><tbody>
        {sim.map((s) => <tr key={s.id} onClick={() => go("lab", { from: id, to: s.id })} title={`by feature: ${s.contributions.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}${s.missing.length ? `; missing ${s.missing.join(", ")}` : ""}`}>
          <td>{s.title}</td><td className="num">{s.distance.toFixed(2)}</td><td>{s.key_relation}</td></tr>)}
      </tbody></table>}
    </div>
  );
}
