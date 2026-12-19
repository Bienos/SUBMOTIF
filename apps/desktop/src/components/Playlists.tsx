import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, errText, fmtTime, PlLine, PlReport, PlSummary, SourcesView, SpotifyPlaylist } from "../api";
import { useApp } from "../ctx";
import { Icon } from "./Icon";

const STATUS: Record<PlLine["status"], [string, string]> = { have: ["In your library", "ok"], other_version: ["Other version", "warn"], missing: ["To get", "info"] };

/** Playlist → shopping list (ADR-096): read titles from Spotify or any pasted/exported list, match them
 *  against the library, and show what to buy or find. Never streams or downloads service audio. */
export function Playlists() {
  const { notify, go, libraryVersion } = useApp();
  const [cfg, setCfg] = useState<SourcesView | null>(null);
  const [lists, setLists] = useState<PlSummary[]>([]);
  const [rep, setRep] = useState<PlReport | null>(null);
  const [mode, setMode] = useState<"spotify" | "paste">("paste");
  const refresh = () => { api.sourcesConfig().then(setCfg).catch(() => {}); api.playlists().then(setLists).catch(() => {}); };
  useEffect(refresh, []);
  // a purchase imported later turns "To get" into "In your library"
  useEffect(() => { if (rep) api.playlistReport(rep.id).then(setRep).catch(() => {}); }, [libraryVersion]);
  const show = (r: PlReport) => { setRep(r); refresh(); };

  return (
    <section className="card wide" id="playlists" aria-label="Playlists to shopping list">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="card-icon"><Icon name="list" /></div>
        <div className="grow">
          <h2>Your playlists → shopping list</h2>
          <p className="text2" style={{ maxWidth: 820 }}>Spotify, SoundCloud and Apple Music streams can’t be mixed in any independent DJ app — the audio is encrypted and their terms forbid it. But your playlists are a great wish list: bring one in, and SUBMOTIF shows which tracks you already have, which you have in another version, and where to get the rest.</p>
        </div>
      </div>
      <div className="seg big" role="tablist" aria-label="Playlist source">
        <button role="tab" aria-selected={mode === "paste"} aria-pressed={mode === "paste"} onClick={() => setMode("paste")}>Paste a list or file (any service)</button>
        <button role="tab" aria-selected={mode === "spotify"} aria-pressed={mode === "spotify"} onClick={() => setMode("spotify")}>Spotify</button>
      </div>
      {mode === "paste" ? <PasteImport onReport={show} cfg={cfg} /> : <SpotifyImport cfg={cfg} onCfg={refresh} onReport={show} />}

      {lists.length > 0 && <div className="row" role="group" aria-label="Imported playlists">
        <span className="text2">Imported:</span>
        {lists.map((l) => <button key={l.id} className="chip" aria-pressed={rep?.id === l.id} onClick={() => api.playlistReport(l.id).then(setRep).catch((e) => notify(errText(e), "err"))}>
          {l.source === "spotify" ? "● " : ""}{l.name} ({l.entries})</button>)}
      </div>}

      {rep && <div className="panel shopping" aria-label={`Shopping list for ${rep.name}`}>
        <div className="row">
          <h3 style={{ margin: 0, textTransform: "none", letterSpacing: 0, color: "var(--text)", fontSize: 15 }}>{rep.name}</h3>
          {rep.link && <button className="btn small" onClick={() => openUrl(rep.link!).catch(() => {})}>Open in Spotify ↗</button>}
          <span className="grow" />
          <button className="btn small" disabled={!rep.have} onClick={() => api.playlistCrate(rep.id).then(() => { notify(`Crate “Playlist: ${rep.name}” made from the ${rep.have} tracks you have`); go("set"); }).catch((e) => notify(errText(e), "err"))}>
            Make a set from the ones I have →</button>
          <button className="btn small danger" onClick={() => api.playlistDelete(rep.id).then(() => { setRep(null); refresh(); })}>Remove</button>
        </div>
        <div className="meterbar" aria-label={`${rep.have} in library, ${rep.other_version} other version, ${rep.missing} to get`}>
          <span className="ok" style={{ flex: rep.have }} /><span className="warn" style={{ flex: rep.other_version }} /><span className="info" style={{ flex: rep.missing }} />
        </div>
        <p className="text2" style={{ margin: "4px 0 8px" }}><b style={{ color: "var(--accent)" }}>{rep.have}</b> in your library · <b style={{ color: "var(--warn)" }}>{rep.other_version}</b> in another version · <b style={{ color: "var(--info)" }}>{rep.missing}</b> to get</p>
        <table className="data"><thead><tr><th>Track</th><th>Artist</th><th>Length</th><th>Status</th><th>Get it</th></tr></thead><tbody>
          {rep.lines.map((l, i) => <tr key={i}>
            <td title={l.entry.album ?? ""}>{l.entry.title}</td><td className="text2">{l.entry.artist}</td><td className="num">{fmtTime(l.entry.length_s)}</td>
            <td><span className={`badge ${STATUS[l.status][1]}`} title={l.note}>{STATUS[l.status][0]}</span>{l.status === "other_version" && <div className="muted why" style={{ fontSize: 11 }}>{l.note}</div>}</td>
            <td className="loadbtns">{l.status !== "have" && l.links.filter(([n]) => n !== "MusicBrainz").map(([n, u]) => <button key={n} className="btn small" onClick={() => openUrl(u).catch(() => {})}>{n}</button>)}
              {l.entry.link && <button className="btn small" title="Open in Spotify" onClick={() => openUrl(l.entry.link!).catch(() => {})}>♫</button>}</td>
          </tr>)}
        </tbody></table>
        <p className="muted" style={{ marginTop: 6 }}>Matching uses ISRC when a track’s identity is confirmed, otherwise artist and title. Radio edits and extended mixes count as the same track; remixes, dubs and live versions never do. Buy, download and import the files you get — this list updates by itself.</p>
      </div>}
    </section>
  );
}

function PasteImport({ onReport, cfg }: { onReport: (r: PlReport) => void; cfg: SourcesView | null }) {
  const { notify } = useApp();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (n: string, t: string) => {
    setBusy(true);
    try { const r = await api.playlistImportText(n || "My list", t); onReport(r); setText(""); setName(""); notify(`Imported ${r.lines.length} tracks`); }
    catch (e) { notify(errText(e), "err"); }
    setBusy(false);
  };
  return (
    <div className="paste">
      <div className="grow" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <input aria-label="Playlist name" placeholder="Name (e.g. SoundCloud likes)" value={name} onChange={(e) => setName(e.target.value)} />
        <textarea aria-label="Track list" rows={6} placeholder={"One track per line:\nBicep - Glue\nFour Tet - Baby\n\n…or paste a CSV export (Exportify, TuneMyMusic, Soundiiz) or an M3U playlist."} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row">
          <button className="btn primary" disabled={!text.trim() || busy} onClick={() => go(name, text)}>{busy ? "Matching…" : "Check my library"}</button>
          <label className="btn small filebtn">Choose a file…<input type="file" accept=".csv,.txt,.m3u,.m3u8" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            if (f.size > 4 * 1024 * 1024) { notify("File too large (4 MB max)", "err"); return; }
            go(name || f.name.replace(/\.[^.]+$/, ""), await f.text()); e.target.value = "";
          }} /></label>
        </div>
      </div>
      <ul className="tight text2 tips">
        <li><b>SoundCloud</b>: paste the track list text here, or import a public playlist link below with your own SoundCloud app.</li>
        <li><b>Apple Music / YouTube Music / TIDAL</b>: export with TuneMyMusic or Soundiiz as CSV.</li>
        <li><b>Spotify</b>: connect it in the Spotify tab, or paste an Exportify CSV.</li>
      </ul>
      <SoundCloudImport onReport={onReport} builtin={!!cfg?.builtin?.includes("soundcloud")} />
    </div>
  );
}

function SpotifyImport({ cfg, onCfg, onReport }: { cfg: SourcesView | null; onCfg: () => void; onReport: (r: PlReport) => void }) {
  const { notify } = useApp();
  const [cid, setCid] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [mine, setMine] = useState<SpotifyPlaylist[] | null>(null);
  const [link, setLink] = useState("");
  useEffect(() => { if (cfg?.spotify_connected && !mine) api.spotifyPlaylists().then(setMine).catch(() => {}); }, [cfg?.spotify_connected]);
  if (!cfg) return null;
  if (!cfg.online) return <div className="notice row"><span className="grow">Online services are off. Spotify needs them to read your playlists (titles and artists only).</span>
    <button className="btn primary" onClick={() => api.setOnline(true).then(onCfg).catch((e) => notify(errText(e), "err"))}>Turn on online services</button></div>;
  const connect = async () => {
    setBusy("Waiting for you to approve in the browser…");
    try {
      const url = await api.spotifyBegin();
      await openUrl(url);
      await api.spotifyFinish();
      notify("Spotify connected (until you close SUBMOTIF)");
      onCfg();
      setMine(await api.spotifyPlaylists());
    } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  const importOne = async (p: string) => {
    setBusy("Reading the playlist…");
    try { onReport(await api.spotifyImport(p)); } catch (e) { notify(errText(e), "err"); }
    setBusy(null);
  };
  if (!cfg.spotify_client_id) return (
    <div className="panel keysetup">
      <b>Connect Spotify once (free, about 3 minutes)</b>
      <p className="text2" style={{ margin: 0 }}>Spotify only lets apps read playlists through a developer app you own. It is free; the account that creates it needs Premium.</p>
      <ol className="tight text2">
        <li>Open the Spotify Developer Dashboard and press <b>Create app</b> (any name, e.g. “SUBMOTIF at home”).</li>
        <li>Redirect URI: <code className="copy" title="Click to copy" onClick={() => navigator.clipboard?.writeText(cfg.spotify_redirect)}>{cfg.spotify_redirect}</code> · API: <b>Web API</b>.</li>
        <li>Open the app’s <b>Settings</b>, copy the <b>Client ID</b> and paste it here. (No client secret is needed or stored.)</li>
      </ol>
      <div className="row"><button className="btn small" onClick={() => openUrl("https://developer.spotify.com/dashboard").catch(() => {})}>Open the Dashboard ↗</button>
        <input aria-label="Spotify client id" placeholder="Client ID (32 characters)" value={cid} onChange={(e) => setCid(e.target.value)} style={{ width: 280 }} />
        <button className="btn primary" disabled={cid.trim().length !== 32} onClick={() => api.setClientId("spotify", cid).then(onCfg).catch((e) => notify(errText(e), "err"))}>Save</button></div>
    </div>);
  return (
    <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {busy && <div className="notice" role="status" style={{ margin: 0 }}>{busy}</div>}
      {!cfg.spotify_connected ? <div className="row"><button className="btn primary big" disabled={!!busy} onClick={connect}><span className="spotify-dot" /> Connect Spotify</button>
        <span className="muted">Opens Spotify in your browser; SUBMOTIF asks only to read your playlists. The sign-in is kept in memory until you close the app.</span>
        {!cfg.builtin?.includes("spotify") && <button className="linkbtn" onClick={() => api.setClientId("spotify", "").then(onCfg)}>change client id</button>}</div> : <>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (link.trim()) importOne(link); }}>
          <input aria-label="Spotify playlist link" placeholder="Paste any Spotify playlist link" value={link} onChange={(e) => setLink(e.target.value)} style={{ width: 380 }} />
          <button className="btn primary" disabled={!link.trim() || !!busy}>Check my library</button>
        </form>
        {mine && <div className="sp-grid">{mine.map((p) => <button key={p.id} className="sp-pl" disabled={!!busy} onClick={() => importOne(p.id)}>
          <b className="ellipsis">{p.name}</b><span className="muted">{p.total ?? "?"} tracks · {p.owner}</span></button>)}</div>}
      </>}
    </div>
  );
}

/** A public SoundCloud playlist via the official API with the user's own app (ADR-096): the list only, never audio.
 *  The Client ID and Secret are used for this one request and not stored. */
function SoundCloudImport({ onReport, builtin }: { onReport: (r: PlReport) => void; builtin: boolean }) {
  const { notify } = useApp();
  const [id, setId] = useState(""), [secret, setSecret] = useState(""), [url, setUrl] = useState(""), [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { const r = await api.soundcloudImport(id, secret, url); onReport(r); setUrl(""); notify(`Imported ${r.lines.length} tracks from SoundCloud`); }
    catch (e) { notify(errText(e), "err"); }
    setBusy(false);
  };
  return (
    <details className="panel" aria-label="SoundCloud playlist link">
      <summary>SoundCloud playlist link{builtin ? "" : " (your own SoundCloud app)"}</summary>
      <p className="muted">{builtin ? "This build includes SUBMOTIF's SoundCloud app, so just paste a public playlist link; only the track list is read. You can still enter your own app below. " : "Needs the Client ID and Client Secret of a SoundCloud app you registered; they are used for this request only and not stored. "}Online services must be on.</p>
      <div className="row">
        <label className="field">Client ID{builtin ? " (optional)" : ""}<input value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" /></label>
        <label className="field">Client Secret{builtin ? " (optional)" : ""}<input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" /></label>
        <label className="field" style={{ flex: 1 }}>Playlist link<input value={url} placeholder="https://soundcloud.com/…/sets/…" onChange={(e) => setUrl(e.target.value)} /></label>
        <button className="btn primary" disabled={busy || !url || (!builtin && (!id || !secret))} onClick={run}>{busy ? "Importing…" : "Import"}</button>
      </div>
    </details>
  );
}
