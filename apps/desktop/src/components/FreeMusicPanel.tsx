import { Fragment, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, errText, fmtTime, FreeMusicView, FreeRelease, FreeTrack, Licence } from "../api";
import { useApp } from "../ctx";

/** One-click genres (host: freemusic::GENRES; searched by tag where the library has tags). */
const GENRES = ["techno", "house", "minimal", "electro", "trance", "drum and bass", "dubstep", "ambient", "downtempo", "hip hop", "breakbeat", "acid"];

/** Plain-language licence conditions (mirrors freemusic::Licence::conditions on the host). */
export const conditions = (l: Licence) => {
  const v: string[] = [];
  if (l.attribution) v.push("credit the artist when you share or perform it");
  if (!l.commercial) v.push("non-commercial use only");
  if (!l.adaptations) v.push("no derivatives: keep mixes containing it private");
  if (l.share_alike) v.push("share mixes containing it under the same licence");
  return v.length ? v : ["no conditions (public domain dedication)"];
};

export function LicenceBadge({ l }: { l: Licence }) {
  const strict = !l.adaptations || !l.commercial;
  return <span className={`badge ${strict ? "warn" : "ok"}`} title={conditions(l).join("; ")}>{l.name}</span>;
}

/** Free, openly licensed music (ADR-108, ADR-109): search Internet Archive, Wikimedia Commons, Audius, Jamendo or ccMixter, add a track to the
 *  library (download + import + analysis) and play it on a deck. Off until the user turns it on. */
export default function FreeMusicPanel() {
  const { notify, go } = useApp();
  const [st, setSt] = useState<FreeMusicView | null>(null);
  const [provider, setProvider] = useState("internet_archive");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ releases: FreeRelease[]; tracks: FreeTrack[]; skipped_unlicensed: number } | null>(null);
  const [open, setOpen] = useState<Record<string, FreeTrack[] | "loading">>({});
  const [publishable, setPublishable] = useState(false);
  const [commercial, setCommercial] = useState(false);
  const [adding, setAdding] = useState<Record<string, string>>({}); // external_id → state text
  const [added, setAdded] = useState<Record<string, string>>({});    // external_id → asset id
  const waiting = useRef<Record<string, (ok: boolean, msg?: string) => void>>({});

  useEffect(() => { api.freeMusicStatus().then(setSt).catch(() => {}); }, []);
  useEffect(() => {
    const un = listen<any>("analysis", (e) => {
      const w = waiting.current[e.payload.asset_id];
      if (!w) return;
      if (e.payload.kind === "finished") w(true); else if (e.payload.kind === "failed") w(false, e.payload.message);
    });
    return () => { un.then((f) => f()); };
  }, []);

  const lib = st?.libraries.find((l) => l.id === provider);
  const keep = (l: Licence) => (!publishable || l.adaptations) && (!commercial || l.commercial);
  const search = () => {
    if (!q.trim()) return;
    setBusy(true); setRes(null); setOpen({});
    api.freeSearch(provider, q).then(setRes).catch((e) => notify(errText(e), "err")).finally(() => setBusy(false));
  };
  const genre = (g: string) => {
    setBusy(true); setRes(null); setOpen({}); setQ(g);
    api.freeSearchGenre(provider, g).then(setRes).catch((e) => notify(errText(e), "err")).finally(() => setBusy(false));
  };
  const toggleRelease = (r: FreeRelease) => {
    if (open[r.id]) { const o = { ...open }; delete o[r.id]; setOpen(o); return; }
    setOpen((o) => ({ ...o, [r.id]: "loading" }));
    api.freeReleaseTracks(r.provider, r.id).then((t) => setOpen((o) => ({ ...o, [r.id]: t })))
      .catch((e) => { notify(errText(e), "err"); setOpen((o) => { const n = { ...o }; delete n[r.id]; return n; }); });
  };

  /** Adds to the library; resolves with the asset id once analysis is finished (decks need the grid). */
  const add = async (t: FreeTrack): Promise<string> => {
    const k = t.external_id;
    if (added[k]) return added[k];
    setAdding((a) => ({ ...a, [k]: "Downloading…" }));
    try {
      const r = await api.freeAdd(t);
      setAdding((a) => ({ ...a, [k]: "Analysing…" }));
      const detail = await api.trackDetail(r.asset_id).catch(() => null);
      if (detail?.summary.status !== "ready") {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => { delete waiting.current[r.asset_id]; reject(new Error("analysis is taking long; the track is in your library")); }, 300000);
          waiting.current[r.asset_id] = (ok, msg) => { clearTimeout(timer); delete waiting.current[r.asset_id]; ok ? resolve() : reject(new Error(`analysis failed: ${msg ?? ""}`)); };
        });
      }
      setAdded((a) => ({ ...a, [k]: r.asset_id }));
      notify(r.already_in_library ? `“${r.title}” was already in your library` : `Added “${r.title}” to your library`);
      return r.asset_id;
    } finally { setAdding((a) => { const n = { ...a }; delete n[k]; return n; }); }
  };
  const play = async (t: FreeTrack) => {
    try {
      const id = await add(t);
      await api.loadDeck(0, id);
      await api.transport(0, { action: "play", quantize: false });
      notify(`Playing “${t.title}” on deck 1`);
    } catch (e) { notify(errText(e), "err"); }
  };

  const row = (t: FreeTrack) => <tr key={t.external_id}>
    <td>{t.title}<div className="muted">{t.artist}</div></td>
    <td className="num">{fmtTime(t.duration_s)}</td>
    <td><LicenceBadge l={t.licence} /> <span className="muted">{t.format.toUpperCase()}{t.bytes ? ` · ${(t.bytes / 1048576).toFixed(1)} MB` : ""}</span></td>
    <td style={{ whiteSpace: "nowrap" }}>
      {!st?.libraries.find((l) => l.id === t.provider)?.downloads || t.link_only
        ? <button className="btn small" title={t.link_only ? "The artist has not released this track for free download: open its page" : "This library does not let apps download files: download it from its page, then import it in Library"}
            onClick={() => openUrl(t.page_url).catch((e) => notify(errText(e), "err"))}>{t.link_only ? "Open on" : "Get from"} {st?.libraries.find((l) => l.id === t.provider)?.name}</button>
        : <>{adding[t.external_id] ? <span className="text2">{adding[t.external_id]}</span> : <>
          <button className="btn small" onClick={() => play(t)}>Play on deck 1</button>
          <button className="btn small" disabled={!!added[t.external_id]} onClick={() => add(t).catch((e) => notify(errText(e), "err"))}>{added[t.external_id] ? "In library" : "Add to library"}</button></>}
          <button className="btn small" onClick={() => openUrl(t.page_url).catch((e) => notify(errText(e), "err"))}>Source</button></>}
    </td></tr>;

  if (st && !st.enabled) return (
    <section className="panel" aria-label="Free music libraries" style={{ marginBottom: 12 }}>
      <h2 style={{ marginTop: 0 }}>Free music libraries</h2>
      <p className="text2">Search openly licensed music on the Internet Archive (incl. its Netlabels), Wikimedia Commons, Audius, Freesound, Europeana, Funkwhale, Dogmazic, Jamendo, Openverse and ccMixter, add tracks to your library and play them on the decks.
        Searches send only your search words; only tracks with a Creative Commons or public-domain licence are offered, and each track's licence and credit are kept with it.</p>
      <button className="btn" onClick={() => api.setFreeMusic(true).then(setSt).catch((e) => notify(errText(e), "err"))}>Turn on free music libraries</button>
    </section>);

  const tracks = (res?.tracks ?? []).filter((t) => keep(t.licence));
  const releases = (res?.releases ?? []).filter((r) => keep(r.licence));
  return (
    <section className="panel" aria-label="Free music libraries" style={{ marginBottom: 12 }}>
      <h2 style={{ marginTop: 0 }}>Free music libraries</h2>
      <div className="row end">
        <label className="field">Library<select value={provider} onChange={(e) => { setProvider(e.target.value); setRes(null); }}>
          {st?.libraries.map((l) => <option key={l.id} value={l.id}>{l.name}{l.ready ? "" : ` (needs ${l.needs})`}</option>)}</select></label>
        <label className="field" style={{ flex: 1 }}>Search<input value={q} maxLength={120} placeholder="artist, title, genre…" onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") search(); }} /></label>
        <button className="btn primary" disabled={busy || !q.trim() || !lib?.ready} onClick={search}>{busy ? "Searching…" : "Search"}</button>
      </div>
      <div className="row" style={{ marginTop: 6 }} aria-label="Genres">
        <span className="text2">Genre:</span>
        {GENRES.map((g) => <button key={g} className="btn small" disabled={busy || !lib?.ready} onClick={() => genre(g)}>{g[0].toUpperCase() + g.slice(1)}</button>)}
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <label className="text2"><input type="checkbox" checked={publishable} onChange={(e) => setPublishable(e.target.checked)} /> Only tracks I may use in published mixes (no ND)</label>
        <label className="text2"><input type="checkbox" checked={commercial} onChange={(e) => setCommercial(e.target.checked)} /> Commercial use allowed (no NC)</label>
      </div>
      {lib && !lib.ready && <p className="muted">{lib.name} needs {lib.needs}: Settings → Online services.</p>}
      {lib?.ready && lib.id === "netlabels" && <p className="muted">Netlabels: free electronic-music labels on the Internet Archive (techno, house, ambient …). Open a release to see its tracks.</p>}
      {lib?.ready && lib.id === "freesound" && <p className="muted">Freesound sounds are added as HQ MP3 previews (original files need a Freesound login). Mostly samples, loops and one-shots.</p>}
      {lib?.ready && lib.id === "funkwhale" && <p className="muted">Searching the Funkwhale pod {st?.funkwhale_pod}. Opus/Ogg tracks are requested as MP3; a pod that can't convert them is reported per track.</p>}
      {lib?.ready && lib.id === "europeana" && <p className="muted">Europeana gathers recordings from archives and broadcasters. Items with a direct audio file play here; the others open their page (the archive's own player).</p>}
      {lib?.ready && lib.id === "openverse" && <p className="muted">Openverse searches several libraries at once. Wikimedia files play here; for Jamendo, Freesound or ccMixter results, open the page or use that library directly.</p>}
      {lib?.ready && !lib.downloads && <p className="muted">{lib.name} lets you search here, but its file server only serves downloads from its own pages: “Get” opens the track page; import the file in Library afterwards.</p>}
      {res && releases.length + tracks.length === 0 && <p className="muted">Nothing openly licensed found{res.skipped_unlicensed ? ` (${res.skipped_unlicensed} results without a recognised licence were left out)` : ""}.</p>}
      {releases.length > 0 && <table className="data" style={{ marginTop: 8 }}><tbody>
        {releases.map((r) => <Fragment key={r.id}>
          <tr><td><button className="btn small" aria-expanded={!!open[r.id]} onClick={() => toggleRelease(r)}>{open[r.id] ? "▾" : "▸"}</button> {r.title}<div className="muted">{r.artist}{r.year ? ` · ${r.year}` : ""}{r.tags?.length ? ` · ${r.tags.join(", ")}` : ""}</div></td>
            <td colSpan={2}><LicenceBadge l={r.licence} /></td>
            <td><button className="btn small" onClick={() => openUrl(r.page_url).catch((e) => notify(errText(e), "err"))}>Source</button></td></tr>
          {open[r.id] === "loading" && <tr key={r.id + "-l"}><td colSpan={4} className="muted">Loading tracks…</td></tr>}
          {Array.isArray(open[r.id]) && ((open[r.id] as FreeTrack[]).length === 0
            ? <tr key={r.id + "-e"}><td colSpan={4} className="muted">No file in a format SUBMOTIF plays (FLAC, MP3, WAV, AIFF).</td></tr>
            : (open[r.id] as FreeTrack[]).map(row))}
        </Fragment>)}</tbody></table>}
      {tracks.length > 0 && <table className="data" style={{ marginTop: 8 }}><tbody>{tracks.map(row)}</tbody></table>}
      <p className="muted" style={{ margin: "6px 0 0" }}>
        Tracks are downloaded once into SUBMOTIF's data folder, analysed and mixed locally like your own files. Licence and credit stay with the track and are
        added to cue sheets you export. Hover a licence for its conditions; this is a summary, not legal advice.
        {" "}<button className="btn small" onClick={() => go("booth")}>Open Booth</button></p>
    </section>
  );
}
