import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen } from "@tauri-apps/api/event";
import { api, CatalogTrack, errText, fmtTime, Release, ReleaseDetail } from "../api";
import { useApp } from "../ctx";
import { Icon } from "../components/Icon";

const GENRES = ["house", "techno", "deep house", "minimal", "electronica", "dub", "drum and bass", "ambient", "breakbeat", "disco"];

/** Every legitimate way to get mixable audio into the library, in one place (ADR-068). */
export default function GetMusic() {
  const { notify, bumpLibrary, go } = useApp();
  const [starter, setStarter] = useState<{ i: number; n: number } | null>(null);
  const [starterDone, setStarterDone] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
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
          <p className="text2">SUBMOTIF analyses the actual audio — tempo, beat grid, key, structure — so it needs files on this computer. Here is every way to get some.</p>
        </div>
      </header>

      <div className="cards three">
        <section className="card feature" aria-label="Starter pack">
          <div className="card-icon"><Icon name="spark" /></div>
          <h2>Starter pack</h2>
          <p className="text2">Eight original club tracks (118–128 BPM, deep house to techno) generated on your computer by SUBMOTIF’s synthesiser. No download, no licence worries: play, record and publish them freely.</p>
          {starter ? <div aria-live="polite"><div className="progress"><span style={{ width: `${(starter.i / Math.max(1, starter.n)) * 100}%` }} /></div><p className="muted" style={{ marginTop: 6 }}>Making track {Math.min(starter.i + 1, starter.n)} of {starter.n}…</p></div>
            : starterDone != null ? <div className="row"><span className="badge ok">✓ {starterDone} tracks in your library</span><button className="btn" onClick={() => go("set")}>Make a set →</button></div>
            : <button className="btn primary" onClick={installStarter}>Install starter pack</button>}
        </section>

        <section className="card" aria-label="Your own files">
          <div className="card-icon"><Icon name="folder" /></div>
          <h2>Your own files</h2>
          <p className="text2">WAV, AIFF, FLAC or MP3 you own: purchases from Bandcamp, Beatport, Juno or Traxsource, your own productions, promos. Files stay where they are.</p>
          <button className="btn primary" onClick={importFolder} disabled={importing}>{importing ? "Importing…" : "Import folder…"}</button>
        </section>

        <section className="card" aria-label="Streaming services">
          <div className="card-icon"><Icon name="cloud" /></div>
          <h2>Spotify, SoundCloud, Apple Music</h2>
          <p className="text2">Streams are encrypted and their terms forbid DJ apps from mixing them, so no independent app can load them. What works:</p>
          <ul className="tight text2">
            <li><b>Your SoundCloud uploads</b>: open each track on soundcloud.com → ⋯ → Download file, then import the folder.</li>
            <li><b>Tracks you like</b>: buy the file (most are €1–2) and import it.</li>
            <li><b>Free and legal</b>: the Creative Commons catalogue below.</li>
          </ul>
        </section>
      </div>

      <Catalogue />
    </div>
  );
}

function Catalogue() {
  const { notify, bumpLibrary } = useApp();
  const [online, setOnline] = useState<boolean | null>(null);
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("house");
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Release[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ReleaseDetail | null>(null);
  const [dl, setDl] = useState<Record<string, "busy" | "done" | "err">>({});
  useEffect(() => { api.providers().then((p) => setOnline(p.online)).catch(() => setOnline(false)); }, []);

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

  return (
    <section className="card wide" aria-label="Free music catalogue">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="card-icon"><Icon name="globe" /></div>
        <div className="grow">
          <h2>Free music catalogue</h2>
          <p className="text2" style={{ maxWidth: 760 }}>Thousands of netlabel releases on the Internet Archive that artists publish under Creative Commons for free download. Every release shows its licence before you download; it is saved next to the file. “NC” licences are fine for practice and non-commercial mixes — ask the artist before paid gigs.</p>
        </div>
      </div>
      {online === false ? (
        <div className="notice row"><span className="grow">Online services are off. Turning them on lets SUBMOTIF search archive.org (it sends only your search words).</span>
          <button className="btn primary" onClick={() => api.setOnline(true).then((p) => setOnline(p.online)).catch((e) => notify(errText(e), "err"))}>Turn on online services</button></div>
      ) : <>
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
        {res && res.length > 0 && <div className="row" style={{ marginTop: 8 }}>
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
      </>}
    </section>
  );
}

/** Deterministic cover colour from the release id (no cover art is fetched). */
function art(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360, b = (a + 50 + (h >> 9) % 80) % 360;
  return `linear-gradient(135deg, hsl(${a} 70% 45%), hsl(${b} 60% 22%))`;
}
