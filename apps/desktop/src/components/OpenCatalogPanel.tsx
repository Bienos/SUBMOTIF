import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, errText, OpenHit, OpenItem, OpenSearch } from "../api";
import { useApp } from "../ctx";

const PROVIDERS: [string, string][] = [["internet_archive", "Internet Archive (netlabels)"], ["ccmixter", "ccMixter"]];
const mb = (n: number | null) => (n == null ? "" : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`);

/**
 * Free music under open licences (CC0, public domain, CC BY, CC BY-SA; never non-commercial or no-derivatives).
 * Off until online services are switched on in Settings. A download goes into SUBMOTIF's own data folder and is imported
 * like any other file; the licence is kept with the track and is credited in cue sheets, playlists and exports.
 */
export default function OpenCatalogPanel({ onImported }: { onImported: () => void }) {
  const { notify, go } = useApp();
  const [online, setOnline] = useState(false);
  const [provider, setProvider] = useState(PROVIDERS[0][0]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [res, setRes] = useState<OpenSearch | null>(null);
  const [item, setItem] = useState<OpenItem | null>(null);
  const refresh = () => api.providers().then((p) => setOnline(p.online)).catch(() => {});
  useEffect(() => { refresh(); }, []);

  const search = async () => {
    setBusy("search"); setItem(null);
    try { setRes(await api.openCatalogSearch(provider, q.trim(), 25)); } catch (e) { notify(errText(e), "err"); setRes(null); }
    setBusy(null);
  };
  const open = async (h: OpenHit) => {
    setBusy(h.item_id);
    try { setItem(await api.openCatalogItem(h.provider, h.item_id)); } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const imp = async (it: OpenItem, file: string) => {
    setBusy(file);
    try {
      const r = await api.openCatalogImport(it.hit.provider, it.hit.item_id, file);
      notify(r.duplicate ? `Already in your library: “${r.title}”` : `Imported “${r.title}” by ${r.creator} (${r.licence.label}). Analysis runs in the background.`, "ok");
      onImported();
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };

  return (
    <details className="panel" aria-label="Free music (open licences)" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) refresh(); }}>
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>Free music (open licences)</summary>
      <p className="muted" style={{ margin: "6px 0" }}>CC0, public domain, CC BY and CC BY-SA only; non-commercial and no-derivatives items are never offered. The licence is read from each item when you import it, kept with the track and credited in cue sheets and exports.</p>
      {!online && <p className="text2" role="status">Online services are off. Switch them on in <a href="#settings" onClick={(e) => { e.preventDefault(); go("settings"); }}>Settings → Online services</a> to search and download. Nothing is requested while they are off.</p>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (q.trim()) search(); }}>
        <select value={provider} onChange={(e) => { setProvider(e.target.value); setRes(null); setItem(null); }} aria-label="Free music source">
          {PROVIDERS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
        <input type="search" placeholder="Search free music" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search free music" style={{ width: 220 }} />
        <button className="btn" type="submit" disabled={!online || !q.trim() || busy === "search"}>{busy === "search" ? "Searching…" : "Search"}</button>
      </form>
      {res && <>
        {res.hits.length === 0 ? <p className="muted">No usable results.</p> :
          <table className="data" style={{ marginTop: 6 }}><thead><tr><th>Title</th><th>Creator</th><th>Licence</th><th /></tr></thead><tbody>
            {res.hits.map((h) => <tr key={h.item_id} className={item?.hit.item_id === h.item_id ? "sel" : ""}>
              <td title={h.title}>{h.title}</td><td className="text2">{h.creator}</td>
              <td><span className="badge ok" title={h.licence.url}>{h.licence.label}</span></td>
              <td><button className="btn small" disabled={busy != null} onClick={() => open(h)}>{busy === h.item_id ? "…" : "Files"}</button></td></tr>)}
          </tbody></table>}
        {res.refused.length > 0 && <p className="muted" style={{ margin: "4px 0" }}>Left out: {res.refused.map(([why, n]) => `${n} (${why})`).join(" · ")}</p>}
      </>}
      {item && <div style={{ marginTop: 8 }} aria-label="Item files">
        <div className="row"><b>{item.hit.title}</b><span className="text2">{item.hit.creator}</span>
          <span className="badge ok" title={item.hit.licence.url}>{item.hit.licence.label}</span>
          <button className="btn small" onClick={() => openUrl(item.hit.page_url).catch((e) => notify(errText(e), "err"))}>Open page</button></div>
        {item.files.length === 0 ? <p className="muted">No audio files this app can read.</p> :
          <table className="data" style={{ marginTop: 4 }}><tbody>
            {item.files.map((f) => <tr key={f.name}><td title={f.name}>{f.title ?? f.name}</td><td className="text2">{f.format}</td><td className="num">{mb(f.size_bytes)}</td>
              <td><button className="btn small primary" disabled={busy != null} onClick={() => imp(item, f.name)}>{busy === f.name ? "Downloading…" : "Import"}</button></td></tr>)}
          </tbody></table>}
      </div>}
      <p className="muted" style={{ margin: "6px 0 0" }}>Credits are written for you, not legal advice; read each licence before you publish a mix.</p>
    </details>
  );
}
