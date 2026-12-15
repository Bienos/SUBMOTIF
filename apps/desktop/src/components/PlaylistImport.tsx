import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, errText, PlaylistRow, SpotifyPlaylist, SpotifyStatus } from "../api";
import { useApp } from "../ctx";

const q = (r: PlaylistRow) => encodeURIComponent(`${r.wanted.artist ?? ""} ${r.wanted.title}`.trim());

/** Playlist lists (pasted, CSV, Spotify, SoundCloud) matched to files you own. Lists only: no provider audio is used. */
export default function PlaylistImport() {
  const { notify, go } = useApp();
  const [rows, setRows] = useState<PlaylistRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [sp, setSp] = useState<SpotifyStatus | null>(null);
  const [spId, setSpId] = useState("");
  const [lists, setLists] = useState<SpotifyPlaylist[]>([]);
  const [scId, setScId] = useState(""); const [scSecret, setScSecret] = useState(""); const [scUrl, setScUrl] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const run = async (f: () => Promise<PlaylistRow[]>) => {
    setBusy(true);
    try { setRows(await f()); } catch (e) { notify(errText(e), "err"); }
    setBusy(false);
  };
  useEffect(() => { api.spotifyStatus().then((s) => { setSp(s); if (s.client_id) setSpId(s.client_id); }).catch(() => {}); }, []);
  useEffect(() => {   // while the browser sign-in is open, wait for it to complete
    if (!sp?.pending) return;
    const t = setInterval(() => api.spotifyStatus().then((s) => { setSp(s); if (!s.pending && s.error) notify(s.error, "err"); }).catch(() => {}), 1000);
    return () => clearInterval(t);
  }, [sp?.pending]);
  useEffect(() => { if (sp?.connected) api.spotifyPlaylists().then(setLists).catch((e) => notify(errText(e), "err")); else setLists([]); }, [sp?.connected]);

  const connect = async () => {
    try { const url = await api.spotifyBegin(spId); setSp(await api.spotifyStatus()); await openUrl(url); } catch (e) { notify(errText(e), "err"); }
  };
  const matched = rows?.filter((r) => r.track_id) ?? [];
  const ids = [...new Set(matched.map((r) => r.track_id!))];

  return (
    <section className="panel" aria-label="Playlist import" style={{ marginBottom: 12 }}>
      <h2 style={{ marginTop: 0 }}>Match a playlist to your library</h2>
      <p className="text2" style={{ marginTop: 0 }}>Bring in a list from Spotify, SoundCloud or any CSV/text. Tracks you already own are matched and can seed a set; the rest becomes a wishlist. Only artist, title and length are read — never the audio.</p>
      <div className="row end">
        <label className="field" style={{ flex: 1 }}>Paste a list (“Artist - Title” per line, or a CSV export)
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} style={{ width: "100%" }} /></label>
        <div className="row">
          <button className="btn primary" disabled={busy || !text.trim()} onClick={() => run(() => api.playlistMatchText(text))}>Match</button>
          <button className="btn" onClick={() => file.current?.click()}>Load CSV…</button>
          <input ref={file} type="file" accept=".csv,.txt,.tsv" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const t = await f.text(); setText(t); run(() => api.playlistMatchText(t)); } e.target.value = ""; }} />
        </div>
      </div>
      <details style={{ marginTop: 8 }}>
        <summary>Spotify (your own account, official API)</summary>
        <p className="muted">One-time setup: create a free app at developer.spotify.com, add the redirect URI <code>{sp?.redirect_uri ?? "http://127.0.0.1:43019/callback"}</code>, and paste its Client ID. No secret is needed or stored; the sign-in lasts about an hour.</p>
        <div className="row end">
          <label className="field">Client ID<input type="text" value={spId} onChange={(e) => setSpId(e.target.value)} style={{ width: 280 }} /></label>
          {!sp?.connected && <button className="btn primary" disabled={sp?.pending} onClick={connect}>{sp?.pending ? "Waiting for the browser…" : "Connect"}</button>}
          {sp?.connected && <><label className="field">Playlist<select value={spId && lists.length ? undefined : ""} onChange={(e) => e.target.value && run(() => api.spotifyImport(e.target.value))}>
            <option value="">Choose…</option><option value="liked">Liked songs</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.tracks})</option>)}</select></label>
            <button className="btn" onClick={() => api.spotifyDisconnect().then(setSp)}>Disconnect</button></>}
        </div>
      </details>
      <details style={{ marginTop: 8 }}>
        <summary>SoundCloud (public playlist link, your own app)</summary>
        <p className="muted">Needs the Client ID and Secret of a SoundCloud app you registered. They are used for this request only and are not saved.</p>
        <div className="row end">
          <label className="field">Client ID<input type="text" value={scId} onChange={(e) => setScId(e.target.value)} /></label>
          <label className="field">Client secret<input type="password" value={scSecret} onChange={(e) => setScSecret(e.target.value)} autoComplete="off" /></label>
          <label className="field" style={{ flex: 1 }}>Playlist link<input type="text" value={scUrl} placeholder="https://soundcloud.com/…/sets/…" onChange={(e) => setScUrl(e.target.value)} style={{ width: "100%" }} /></label>
          <button className="btn primary" disabled={busy || !scUrl} onClick={() => run(() => api.soundcloudImport(scId, scSecret, scUrl))}>Import</button>
        </div>
      </details>
      {rows && <div style={{ marginTop: 10 }}>
        <div className="row end" style={{ marginBottom: 6 }}>
          <b>{matched.length} of {rows.length} found in your library</b>
          <button className="btn primary" disabled={ids.length < 2} title={ids.length < 2 ? "Needs at least 2 matched tracks" : ""} onClick={() => go("set", { pool: ids })}>Plan a set from these {ids.length} tracks</button>
        </div>
        <table className="data"><thead><tr><th /><th>In the list</th><th>Your file</th><th>Get it</th></tr></thead><tbody>
          {rows.map((r, i) => <tr key={i}>
            <td aria-label={r.track_id ? "matched" : "not matched"}>{r.track_id ? "✓" : "–"}</td>
            <td>{r.wanted.artist ? `${r.wanted.artist} — ` : ""}{r.wanted.title}</td>
            <td className="text2">{r.track_id ? `${r.local_title} (${Math.round(r.score * 100)}%)` : r.note ? <span className="muted">{r.local_title}: {r.note}</span> : <span className="muted">not in library</span>}</td>
            <td>{!r.track_id && <>
              <button className="btn small" onClick={() => openUrl(`https://www.beatport.com/search?q=${q(r)}`).catch((e) => notify(errText(e), "err"))}>Beatport</button>{" "}
              <button className="btn small" onClick={() => openUrl(`https://bandcamp.com/search?q=${q(r)}`).catch((e) => notify(errText(e), "err"))}>Bandcamp</button></>}</td>
          </tr>)}</tbody></table>
      </div>}
    </section>
  );
}
