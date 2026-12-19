import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, errText, fmtTime, JamendoTrack } from "../api";
import { useApp } from "../ctx";

/** Search free, download-enabled (Creative Commons) music on Jamendo and add it to the library. Licences are saved next to the files. */
export default function FreeMusic() {
  const { notify, bumpLibrary, go } = useApp();
  const [client, setClient] = useState<string | null | undefined>(undefined);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [res, setRes] = useState<JamendoTrack[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  useEffect(() => { api.jamendoStatus().then(setClient).catch(() => setClient(null)); }, []);

  const search = async () => {
    setBusy("Searching…"); setDone(0);
    try { const r = await api.jamendoSearch(query, 30); setRes(r); setPick(new Set(r.slice(0, 12).map((t) => t.id))); if (r.length === 0) notify("Nothing downloadable found; try another word", "warn"); }
    catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const add = async () => {
    const ids = [...pick]; let ok = 0;
    for (let i = 0; i < ids.length; i++) {
      setBusy(`Downloading ${i + 1} of ${ids.length}…`);
      try { await api.jamendoAdd(ids[i]); ok++; bumpLibrary(); } catch (e) { notify(`${res?.find((t) => t.id === ids[i])?.name ?? "track"}: ${errText(e)}`, "err"); }
    }
    setBusy(null); setDone(ok);
    if (ok) notify(`Added ${ok} track${ok === 1 ? "" : "s"}; analysing in the background (a minute or two)`, "ok");
  };

  if (client === undefined) return null;
  return (
    <section className="panel" aria-label="Find free music" style={{ marginBottom: 12 }}>
      <h2 style={{ marginTop: 0 }}>Find free music</h2>
      {!client ? <>
        <p className="text2" style={{ marginTop: 0 }}>Searches Jamendo for tracks the artists released with downloads allowed (Creative Commons). One-time setup, about 2 minutes:
          create a free app on the <button className="btn small" onClick={() => openUrl("https://devportal.jamendo.com/").catch((e) => notify(errText(e), "err"))}>Jamendo developer portal</button>, then paste its Client ID here.</p>
        <div className="row end"><label className="field">Jamendo Client ID<input type="text" value={draft} onChange={(e) => setDraft(e.target.value)} style={{ width: 240 }} /></label>
          <button className="btn primary" disabled={!draft.trim()} onClick={() => api.jamendoSetClient(draft).then(() => setClient(draft.trim())).catch((e) => notify(errText(e), "err"))}>Save</button></div>
      </> : <>
        <form className="row end" onSubmit={(e) => { e.preventDefault(); if (query.trim() && !busy) search(); }}>
          <label className="field" style={{ flex: 1 }}>Genre, mood or artist<input type="text" value={query} placeholder="e.g. deep house, techno, lofi" onChange={(e) => setQuery(e.target.value)} style={{ width: "100%" }} /></label>
          <button className="btn primary" type="submit" disabled={!!busy || !query.trim()}>Search</button>
        </form>
        {busy && <div className="notice" role="status">{busy}</div>}
        {res && res.length > 0 && <>
          <div className="row end" style={{ margin: "8px 0" }}>
            <b>{pick.size} selected</b>
            <button className="btn primary" disabled={!!busy || pick.size === 0} onClick={add}>Add selected to library</button>
            <button className="btn" onClick={() => setPick(new Set(res.map((t) => t.id)))}>All</button>
            <button className="btn" onClick={() => setPick(new Set())}>None</button>
            {done > 0 && !busy && <button className="btn" onClick={() => go("set")}>Plan a set →</button>}
          </div>
          <table className="data"><thead><tr><th aria-label="Select" /><th>Title</th><th>Artist</th><th>Length</th><th>Genres</th><th>Licence</th></tr></thead><tbody>
            {res.map((t) => <tr key={t.id}>
              <td><input type="checkbox" aria-label={`Select ${t.name}`} checked={pick.has(t.id)} onChange={(e) => { const n = new Set(pick); e.target.checked ? n.add(t.id) : n.delete(t.id); setPick(n); }} /></td>
              <td>{t.name}</td><td className="text2">{t.artist}</td><td className="num">{fmtTime(t.duration_s)}</td><td className="muted">{t.tags.slice(0, 3).join(", ")}</td>
              <td>{t.license_url ? <button className="btn small" onClick={() => openUrl(t.license_url!).catch(() => {})}>{t.license_url.match(/licenses\/([a-z-]+)/)?.[1]?.toUpperCase() ?? "CC"}</button> : <span className="muted">see Jamendo</span>}</td>
            </tr>)}</tbody></table>
          <p className="muted">Files are saved in the app's data folder (jamendo) with a LICENSES.txt listing each track's licence. Most are for personal, non-commercial use and need credit if you publish a mix.</p>
        </>}
      </>}
    </section>
  );
}
