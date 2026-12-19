import { useEffect, useState } from "react";
import { api, errText, FreeMusicView, Provider } from "../api";
import { useApp } from "../ctx";

const STATUS: Record<string, string> = {
  available: "available", opt_in: "available when you turn it on above", needs_user_credential: "needs your key/token",
  needs_agreement: "needs a provider agreement", not_permitted: "not permitted by the provider's terms", not_built: "not built yet",
};

/** Online services: off by default; every capability is checked per provider (default deny). */
export default function OnlinePanel() {
  const { notify } = useApp();
  const [st, setSt] = useState<{ online: boolean; providers: Provider[] } | null>(null);
  const [free, setFree] = useState<FreeMusicView | null>(null);
  const [jid, setJid] = useState("");
  useEffect(() => { api.providers().then(setSt).catch(() => {}); api.freeMusicStatus().then(setFree).catch(() => {}); }, []);
  return (
    <section className="panel" aria-label="Online services">
      <h2 style={{ marginTop: 0 }}>Online services</h2>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input type="checkbox" checked={!!st?.online} onChange={(e) => api.setOnline(e.target.checked).then(setSt).catch((x) => notify(errText(x), "err"))} />
        Allow online services: metadata lookups (MusicBrainz sends only artist and title of the track you identify) and the free Creative Commons catalogue (archive.org receives only your search words).</label>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input type="checkbox" checked={!!free?.enabled} onChange={(e) => api.setFreeMusic(e.target.checked).then(setFree).catch((x) => notify(errText(x), "err"))} />
        Allow free music libraries (Internet Archive, Wikimedia Commons, Audius, Jamendo, ccMixter): search sends your search words; adding a track downloads that one openly licensed file.</label>
      <div className="row" style={{ marginTop: 4 }}>
        <label className="field">Jamendo client ID{free?.jamendo_client_id_set ? " (saved)" : ""}<input value={jid} maxLength={64} placeholder={free?.jamendo_client_id_set ? "••••••" : "from devportal.jamendo.com"} onChange={(e) => setJid(e.target.value)} /></label>
        <button className="btn small" disabled={!jid.trim()} onClick={() => api.setFreeMusic(!!free?.enabled, jid).then((v) => { setFree(v); setJid(""); notify("Jamendo client ID saved"); }).catch((x) => notify(errText(x), "err"))}>Save</button>
        {free?.jamendo_client_id_set && <button className="btn small" onClick={() => api.setFreeMusic(!!free?.enabled, "").then(setFree).catch((x) => notify(errText(x), "err"))}>Remove</button>}
        <span className="muted">Jamendo's API is free for non-commercial use with your own client ID (no secret is needed or stored).</span>
      </div>
      <table className="data" style={{ marginTop: 8 }}><thead><tr><th>Service</th><th>What this build can do</th><th>Outstanding</th></tr></thead><tbody>
        {st?.providers.map((p) => <tr key={p.id}><td>{p.name}</td>
          <td className="text2">{p.capabilities.map((c) => `${c.id.replace(/_/g, " ")}: ${STATUS[c.status]}`).join(" · ")}</td>
          <td className="muted">{p.outstanding}</td></tr>)}
      </tbody></table>
      <p className="muted">Streaming services' terms exclude mixing or analysing their audio; SUBMOTIF never downloads, caches or processes provider audio without a permission recorded here; free libraries offer only tracks with a recognised Creative Commons or public-domain licence.</p>
    </section>
  );
}
