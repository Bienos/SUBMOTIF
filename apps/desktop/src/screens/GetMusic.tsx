import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen } from "@tauri-apps/api/event";
import { api, CatalogTrack, errText, fmtTime, FreeSource, FreeTrack, Release, ReleaseDetail, SourcesView } from "../api";
import { useApp } from "../ctx";
import { Icon } from "../components/Icon";
import { Playlists } from "../components/Playlists";

const GENRES = ["house", "techno", "deep house", "minimal", "electronica", "dub", "drum and bass", "ambient", "breakbeat", "disco"];
type Tab = "archive" | FreeSource;
const SOURCES: { id: Tab; name: string; blurb: string }[] = [
  { id: "ccmixter", name: "ccMixter", blurb: "Remix community with tempo tags — find tracks by BPM here, then download on ccMixter (its site does not allow app downloads) and import the file." },
  { id: "archive", name: "Internet Archive", blurb: "Thousands of netlabel EPs and albums from the 2000s–2020s electronic scene." },
  { id: "jamendo", name: "Jamendo", blurb: "Large independent catalogue; needs your free Jamendo developer client id." },
];

/** Every legitimate way to get mixable audio into the library, in one place (ADR-095/069). */
export default function GetMusic() {
  const { notify, bumpLibrary, go } = useApp();
  const [starter, setStarter] = useState<{ i: number; n: number } | null>(null);
  const [starterDone, setStarterDone] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  useEffect(() => { api.listCrates().then((cs) => { const c = cs.find((x) => x.name === "Starter pack"); if (c?.members.length) setStarterDone(c.members.length); }).catch(() => {}); }, []);
  useEffect(() => { const un = listen<[number, number]>("starter-progress", (e) => setStarter({ i: e.payload[0], n: e.payload[1] })); return () => { un.then((f) => f()); }; }, []);

  const installStarter = async () => {
    setStarter({ i: 0, n: 8 });
    try {
      const r = await api.installStarterPack();
      setStarterDone(r.tracks);
      notify(r.added ? `Starter pack ready: ${r.added} tracks added to the crate “Starter pack”. Analysis runs in the background.` : "Starter pack is already in your library.");
      bumpLibrary();
    } catch (e) { notify(errText(e), "err"); }
    setStarter(null);
  };
  const importFolder = async () => {
    const dir = await open({ directory: true, multiple: false, title: "Import music folder" });
    if (!dir || Array.isArray(dir)) return;
    setImporting(true);
    try {
      const r = await api.importFolder(dir);
      notify(`Scanned ${r.scanned} files: ${r.added.length} added, ${r.duplicates.length} already in library${r.errors.length ? `, ${r.errors.length} errors` : ""}. Analysis runs in the background.`, r.errors.length ? "warn" : "ok");
      bumpLibrary();
    } catch (e) { notify(errText(e), "err"); }
    setImporting(false);
  };

  return (
    <div className="page">
      <header className="hero">
        <div>
          <p className="eyebrow">Step 1</p>
          <h1>Get music to mix</h1>
          <p className="text2">SUBMOTIF analyses the actual audio — tempo, beat grid, key, structure — so it needs files on this computer. Make some, pick free ones from the internet, or bring your own.</p>
        </div>
        <nav className="jump" aria-label="On this page">
          <a href="#free-music">Free music online</a><a href="#playlists">Playlists → shopping list</a>
        </nav>
      </header>

      <div className="cards three">
        <section className="card feature" aria-label="Starter pack">
          <div className="card-icon"><Icon name="spark" /></div>
          <h2>Starter pack</h2>
          <p className="text2">Eight original club tracks (118–128 BPM, deep house to techno) generated on your computer. Free to play, record and publish.</p>
          {starter ? <div aria-live="polite"><div className="progress"><span style={{ width: `${(starter.i / Math.max(1, starter.n)) * 100}%` }} /></div><p className="muted" style={{ marginTop: 6 }}>Making track {Math.min(starter.i + 1, starter.n)} of {starter.n}…</p></div>
            : starterDone != null ? <div className="row"><span className="badge ok">✓ {starterDone} tracks in your library</span><button className="btn" onClick={() => go("set")}>Make a set →</button></div>
            : <button className="btn primary" onClick={installStarter}>Install starter pack</button>}
        </section>
        <section className="card" aria-label="Design your own tracks">
          <div className="card-icon"><Icon name="wave" /></div>
          <h2>Design your own tracks</h2>
          <p className="text2">Pick a style, tempo, key and mood; preview the drop; keep it. Every track is new and yours.</p>
          <button className="btn primary" onClick={() => go("designer")}>Open the Track designer →</button>
        </section>
        <section className="card" aria-label="Your own files">
          <div className="card-icon"><Icon name="folder" /></div>
          <h2>Your own files</h2>
          <p className="text2">WAV, AIFF, FLAC or MP3 you own: Bandcamp, Beatport, Juno or Traxsource purchases, your productions, promos, your SoundCloud uploads.</p>
          <button className="btn primary" onClick={importFolder} disabled={importing}>{importing ? "Importing…" : "Import folder…"}</button>
        </section>
      </div>

      <FreeMusic />
      <Playlists />
    </div>
  );
}

function FreeMusic() {
  const { notify } = useApp();
  const [cfg, setCfg] = useState<SourcesView | null>(null);
  const [tab, setTab] = useState<Tab>("ccmixter");
  useEffect(() => { api.sourcesConfig().then(setCfg).catch(() => {}); }, []);
  const src = SOURCES.find((s) => s.id === tab)!;
  return (
    <section className="card wide" id="free-music" aria-label="Free music catalogue">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="card-icon"><Icon name="globe" /></div>
        <div className="grow">
          <h2>Free music online</h2>
          <p className="text2" style={{ maxWidth: 780 }}>Music that artists publish under Creative Commons for free download. The licence is shown before you download and saved next to the file. “NC” = fine for practice and free mixes; ask the artist before paid gigs.</p>
        </div>
      </div>
      <div className="seg big" role="tablist" aria-label="Free music source">
        {SOURCES.map((s) => <button key={s.id} role="tab" aria-selected={tab === s.id} aria-pressed={tab === s.id} onClick={() => setTab(s.id)}>{s.name}</button>)}
      </div>
      <p className="muted" style={{ margin: 0 }}>{src.blurb}</p>
      {!cfg ? null : !cfg.online ? (
        <div className="notice row"><span className="grow">Online services are off. Turning them on lets SUBMOTIF search these sites (it sends only your search words and filters).</span>
          <button className="btn primary" onClick={() => api.setOnline(true).then(() => api.sourcesConfig().then(setCfg)).catch((e) => notify(errText(e), "err"))}>Turn on online services</button></div>
      ) : tab === "archive" ? <Archive /> : <TrackSource key={tab} source={tab} cfg={cfg} onCfg={() => api.sourcesConfig().then(setCfg)} />}
    </section>
  );
}

/** ccMixter / Jamendo: track-level results with tempo where known, one-click download. */
function TrackSource({ source, cfg, onCfg }: { source: FreeSource; cfg: SourcesView | null; onCfg: () => void }) {
  const { notify, bumpLibrary } = useApp();
  const [genre, setGenre] = useState("house");
  const [q, setQ] = useState("");
  const [bpm, setBpm] = useState<number | null>(source === "ccmixter" ? 124 : null);
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<FreeTrack[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState<Record<string, "busy" | "done" | "err">>({});
  const [cid, setCid] = useState("");
  const needsKey = source === "jamendo" && !cfg?.jamendo_client_id;
  const search = async (g = genre, b = bpm, p = 1) => {
    setBusy(true); setPage(p);
    try { setRes(await api.freeSearch(source, q, g, b, p)); } catch (e) { notify(errText(e), "err"); }
    setBusy(false);
  };
  useEffect(() => { if (!needsKey) search(); }, [needsKey]);
  const download = async (t: FreeTrack) => {
    setDl((d) => ({ ...d, [t.id]: "busy" }));
    try { const r = await api.freeDownload(source, t.id); setDl((d) => ({ ...d, [t.id]: "done" })); notify(`${r.new ? "Added" : "Already in library"}: ${r.title} · ${r.licence.name}`); bumpLibrary(); }
    catch (e) { setDl((d) => ({ ...d, [t.id]: "err" })); notify(errText(e), "err"); }
  };
  if (needsKey) return (
    <div className="panel keysetup">
      <b>Connect Jamendo (free, 2 minutes)</b>
      <ol className="tight text2"><li>Open the Jamendo developer portal and sign up.</li><li>Create an application (any name, e.g. “SUBMOTIF at home”).</li><li>Copy its <b>Client ID</b> and paste it here.</li></ol>
      <div className="row"><button className="btn small" onClick={() => openUrl("https://devportal.jamendo.com/").catch(() => {})}>Open devportal.jamendo.com ↗</button>
        <input aria-label="Jamendo client id" placeholder="Client ID" value={cid} onChange={(e) => setCid(e.target.value)} style={{ width: 220 }} />
        <button className="btn primary" disabled={!cid.trim()} onClick={() => api.setClientId("jamendo", cid).then(onCfg).catch((e) => notify(errText(e), "err"))}>Save</button></div>
    </div>);
  return <>
    <form className="row" onSubmit={(e) => { e.preventDefault(); search(); }}>
      {source === "jamendo" && <input type="search" aria-label="Search Jamendo" placeholder="Artist or title (optional)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />}
      <label className="row text2">Tempo
        <select aria-label="Tempo" value={bpm ?? ""} onChange={(e) => { const b = e.target.value ? Number(e.target.value) : null; setBpm(b); search(genre, b); }}>
          <option value="">any</option>{[90, 100, 110, 115, 120, 124, 128, 132, 140, 170].map((b) => <option key={b} value={b}>{source === "ccmixter" ? `${Math.floor(b / 5) * 5}–${Math.floor(b / 5) * 5 + 5}` : b < 100 ? "medium" : b < 130 ? "fast" : "very fast"} {source === "ccmixter" ? "BPM" : `(~${b})`}</option>)}
        </select></label>
      <button className="btn primary" type="submit" disabled={busy}>{busy ? "Searching…" : "Search"}</button>
      {source === "jamendo" && <button type="button" className="linkbtn" onClick={() => api.setClientId("jamendo", "").then(onCfg)}>change client id</button>}
    </form>
    <div className="chips" role="group" aria-label="Genre">
      {GENRES.map((g) => <button key={g} className="chip" aria-pressed={genre === g} onClick={() => { setGenre(g); search(g); }}>{g}</button>)}
      <button className="chip" aria-pressed={genre === ""} onClick={() => { setGenre(""); search(""); }}>any genre</button>
    </div>
    {res && res.length === 0 && <div className="empty">Nothing free matched. Try another genre or tempo.</div>}
    {source === "ccmixter" && res && res.length > 0 && <p className="muted" style={{ margin: 0 }}>Downloaded something? Import it with <b>Your own files → Import folder</b> (usually your Downloads folder); keep the licence in mind — CC BY needs credit, NC means non-commercial.</p>}
    {res && res.length > 0 && <div className="track-grid">{res.map((t) => { const s = dl[t.id]; return (
      <article key={t.id} className="free-track">
        <span className="release-art small" aria-hidden style={{ background: art(t.source + t.id) }}>{t.bpm ? <b>{Math.round(t.bpm)}</b> : null}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <b className="ellipsis" title={t.title}>{t.title}</b>
          <div className="text2 ellipsis">{t.artist}{t.length_s ? ` · ${fmtTime(t.length_s)}` : ""}{t.bpm ? ` · ${t.bpm.toFixed(0)} BPM` : ""}</div>
          <div className="row" style={{ gap: 4, marginTop: 2 }}><span className={`badge ${t.licence.commercial_use ? "ok" : "warn"}`} title={t.licence.summary}>{t.licence.name}</span>
            {t.tags.slice(0, 2).map((g) => <span key={g} className="badge">{g}</span>)}</div>
        </div>
        <div className="col-actions">
          {source === "ccmixter" ? <button className="btn small primary" title="Opens the track page; use its download button, then import the file" onClick={() => openUrl(t.page).catch(() => {})}>Download on ccMixter ↗</button>
            : s === "done" ? <span className="badge ok">✓ added</span> : <button className="btn small primary" disabled={s === "busy"} onClick={() => download(t)}>{s === "busy" ? "…" : "Get"}</button>}
          {source !== "ccmixter" && t.page && <button className="btn small" title="Open the track page" onClick={() => openUrl(t.page).catch(() => {})}>↗</button>}
        </div>
      </article>); })}</div>}
    {res && res.length > 0 && <div className="row"><button className="btn small" disabled={page <= 1 || busy} onClick={() => search(genre, bpm, page - 1)}>← Previous</button><span className="muted">Page {page}</span>
      <button className="btn small" disabled={res.length < 12 || busy} onClick={() => search(genre, bpm, page + 1)}>Next →</button></div>}
  </>;
}

function Archive() {
  const { notify, bumpLibrary } = useApp();
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("house");
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Release[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ReleaseDetail | null>(null);
  const [dl, setDl] = useState<Record<string, "busy" | "done" | "err">>({});

  const search = async (g = genre, p = 1) => {
    setBusy(true); setOpen(null); setPage(p);
    try { setRes(await api.catalogSearch(q, g, p)); } catch (e) { notify(errText(e), "err"); }
    setBusy(false);
  };
  const openRelease = async (id: string) => {
    if (open?.release.id === id) { setOpen(null); return; }
    try { setOpen(await api.catalogRelease(id)); } catch (e) { notify(errText(e), "err"); }
  };
  const download = async (t: CatalogTrack) => {
    const k = `${t.release_id}/${t.file}`;
    setDl((d) => ({ ...d, [k]: "busy" }));
    try {
      const r = await api.catalogDownload(t.release_id, t.file);
      setDl((d) => ({ ...d, [k]: "done" }));
      notify(`${r.new ? "Added" : "Already in library"}: ${r.title} · ${r.licence.name}`);
      bumpLibrary();
    } catch (e) { setDl((d) => ({ ...d, [k]: "err" })); notify(errText(e), "err"); }
  };
  const downloadAll = async () => { for (const t of open?.tracks ?? []) if (dl[`${t.release_id}/${t.file}`] !== "done") await download(t); };

  return <>
    <form className="row" onSubmit={(e) => { e.preventDefault(); search(); }}>
      <input type="search" aria-label="Search the free catalogue" placeholder="Artist, label or mood (optional)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
      <button className="btn primary" type="submit" disabled={busy}>{busy ? "Searching…" : "Search"}</button>
    </form>
    <div className="chips" role="group" aria-label="Genre">
      {GENRES.map((g) => <button key={g} className="chip" aria-pressed={genre === g} onClick={() => { setGenre(g); search(g); }}>{g}</button>)}
      <button className="chip" aria-pressed={genre === ""} onClick={() => { setGenre(""); search(""); }}>any genre</button>
    </div>
    {res && res.length === 0 && <div className="empty">Nothing with a free licence matched. Try another genre or fewer words.</div>}
    {res && res.length > 0 && <div className="release-grid">
      {res.map((r) => <article key={r.id} className={`release${open?.release.id === r.id ? " open" : ""}`}>
        <button className="release-head" onClick={() => openRelease(r.id)} aria-expanded={open?.release.id === r.id}>
          <span className="release-art" aria-hidden style={{ background: art(r.id) }} />
          <span className="release-meta"><b title={r.title}>{r.title || r.id}</b><span className="text2">{r.creator || "Unknown artist"}{r.year ? ` · ${r.year}` : ""}</span>
            <span className={`badge ${r.licence.commercial_use ? "ok" : "warn"}`} title={r.licence.summary}>{r.licence.name}</span></span>
        </button>
      </article>)}
    </div>}
    {res && res.length > 0 && <div className="row">
      <button className="btn small" disabled={page <= 1 || busy} onClick={() => search(genre, page - 1)}>← Previous</button>
      <span className="muted">Page {page}</span>
      <button className="btn small" disabled={res.length < 24 || busy} onClick={() => search(genre, page + 1)}>Next →</button>
    </div>}
    {open && <div className="panel release-detail" aria-label={`Tracks of ${open.release.title}`}>
      <div className="row"><b>{open.release.title}</b><span className="text2">{open.release.creator}</span><span className="grow" />
        <button className="btn small" onClick={() => openUrl(open.page).catch(() => {})}>Release page ↗</button>
        <button className="btn small primary" disabled={!open.tracks.length} onClick={downloadAll}>Download all ({open.tracks.length})</button></div>
      <p className="muted" style={{ margin: "6px 0" }}>{open.release.licence.name}: {open.release.licence.summary}</p>
      {open.tracks.length === 0 ? <p className="muted">No playable tracks (mixes over 15 minutes and unsupported formats are hidden).</p> :
        <table className="data"><tbody>{open.tracks.map((t) => { const s = dl[`${t.release_id}/${t.file}`]; return <tr key={t.file}>
          <td>{t.title}</td><td className="text2">{t.creator}</td><td className="num">{fmtTime(t.length_s)}</td><td className="muted">{t.format}</td>
          <td style={{ width: 120 }}>{s === "done" ? <span className="badge ok">✓ in library</span> : <button className="btn small" disabled={s === "busy"} onClick={() => download(t)}>{s === "busy" ? "Downloading…" : "Download"}</button>}</td></tr>; })}</tbody></table>}
    </div>}
  </>;
}

/** Deterministic cover colour from an id (no cover art is fetched). */
export function art(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360, b = (a + 50 + (h >> 9) % 80) % 360;
  return `linear-gradient(135deg, hsl(${a} 70% 45%), hsl(${b} 60% 22%))`;
}
