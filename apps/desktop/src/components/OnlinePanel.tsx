import { useEffect, useState } from "react";
import { api, errText, Provider } from "../api";
import { useApp } from "../ctx";

const STATUS: Record<string, string> = {
  available: "available", opt_in: "available when online lookups are on", needs_user_credential: "needs your key/token",
  needs_agreement: "needs a provider agreement", not_permitted: "not permitted by the provider's terms", not_built: "not built yet",
};

/** Online services: off by default; every capability is checked per provider (default deny). */
export default function OnlinePanel() {
  const { notify } = useApp();
  const [st, setSt] = useState<{ online: boolean; providers: Provider[] } | null>(null);
  useEffect(() => { api.providers().then(setSt).catch(() => {}); }, []);
  return (
    <section className="panel" aria-label="Online services">
      <h2 style={{ marginTop: 0 }}>Online services</h2>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input type="checkbox" checked={!!st?.online} onChange={(e) => api.setOnline(e.target.checked).then(setSt).catch((x) => notify(errText(x), "err"))} />
        Allow online services: metadata lookups (MusicBrainz: sends only artist and title of the track you identify) and open-licence music search and download (Internet Archive, ccMixter: sends your search words; downloads only items under CC0, public domain, CC BY or CC BY-SA).</label>
      <table className="data" style={{ marginTop: 8 }}><thead><tr><th>Service</th><th>What this build can do</th><th>Outstanding</th></tr></thead><tbody>
        {st?.providers.map((p) => <tr key={p.id}><td>{p.name}</td>
          <td className="text2">{p.capabilities.map((c) => `${c.id.replace(/_/g, " ")}: ${STATUS[c.status]}`).join(" · ")}</td>
          <td className="muted">{p.outstanding}</td></tr>)}
      </tbody></table>
      <p className="muted">Streaming services' terms exclude mixing or analysing their audio; SUBMOTIF never downloads, caches or processes provider audio without a permission recorded here.</p>
    </section>
  );
}
