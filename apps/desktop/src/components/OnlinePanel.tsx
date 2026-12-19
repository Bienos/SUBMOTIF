import { useEffect, useState } from "react";
import { api, errText, FreeMusicView, Provider, SecretsView } from "../api";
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
  const [pod, setPod] = useState("");
  const [sec, setSec] = useState<SecretsView | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [reg, setReg] = useState({ name: "SUBMOTIF (personal)", description: "Personal desktop DJ app: search Creative Commons audio and play it locally with its licence and credit.", email: "" });
  const refresh = () => { api.freeMusicStatus().then(setFree).catch(() => {}); };
  const [delKeys, setDelKeys] = useState(true);
  useEffect(() => { api.providers().then(setSt).catch(() => {}); refresh(); api.secretsStatus().then(setSec).catch(() => {}); }, []);
  const isSet = (n: string) => !!sec?.items.find((i) => i.name === n)?.set;
  const save = (n: string) => api.setSecret(n, vals[n] ?? "").then((v) => { setSec(v); setVals((x) => ({ ...x, [n]: "" })); refresh(); notify("Saved in your system keychain"); }).catch((x) => notify(errText(x), "err"));
  const remove = (n: string) => api.deleteSecret(n).then((v) => { setSec(v); refresh(); }).catch((x) => notify(errText(x), "err"));
  const secretField = (n: string, label: string, hint: string) => <div className="row" style={{ marginTop: 4 }} key={n}>
    <label className="field">{label}{isSet(n) ? " (saved)" : ""}<input type="password" autoComplete="off" spellCheck={false} value={vals[n] ?? ""} maxLength={512}
      placeholder={isSet(n) ? "saved — type to replace" : hint} onChange={(e) => setVals((x) => ({ ...x, [n]: e.target.value }))} aria-label={label} /></label>
    <button className="btn small" disabled={!(vals[n] ?? "").trim() || !sec?.available} onClick={() => save(n)}>Save</button>
    {isSet(n) && <button className="btn small" onClick={() => remove(n)}>Remove</button>}
  </div>;
  return (
    <section className="panel" aria-label="Online services">
      <h2 style={{ marginTop: 0 }}>Online services</h2>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input type="checkbox" checked={!!st?.online} onChange={(e) => api.setOnline(e.target.checked).then(setSt).catch((x) => notify(errText(x), "err"))} />
        Allow online services: metadata lookups (MusicBrainz sends only artist and title of the track you identify) and the free Creative Commons catalogue (archive.org receives only your search words).</label>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input type="checkbox" checked={!!free?.enabled} onChange={(e) => api.setFreeMusic(e.target.checked).then(setFree).catch((x) => notify(errText(x), "err"))} />
        Allow free music libraries (Internet Archive, Wikimedia Commons, Audius, Freesound, Europeana, Funkwhale, Dogmazic, Jamendo, Openverse, ccMixter): search sends your search words; adding a track downloads that one openly licensed file.</label>
      <div className="row" style={{ marginTop: 8, alignItems: "center" }}>
        <button className="btn small" onClick={() => api.loadLocalKeys(delKeys).then((r) => {
          if (!r.file_found) { notify("No keys.local.json in the data folder."); return; }
          api.secretsStatus().then(setSec).catch(() => {}); refresh();
          notify(`Keys file read: ${r.applied.length} saved${r.already_set.length ? `, ${r.already_set.length} already yours` : ""}${r.rejected.length ? `, ${r.rejected.length} rejected` : ""}${r.unknown.length ? `, ${r.unknown.length} unknown` : ""}${r.file_deleted ? " · file deleted" : ""}.`, r.rejected.length ? "warn" : "ok");
        }).catch((x) => notify(errText(x), "err"))}>Load keys from keys.local.json</button>
        <label className="check inline"><input type="checkbox" checked={delKeys} onChange={(e) => setDelKeys(e.target.checked)} /> Delete the file afterwards</label>
        <span className="muted">Put <code>keys.local.json</code> in the app's data folder (see Data below). It is read on every launch and only fills in keys you haven't saved. Names: {"freesound_api_key, europeana_api_key, openverse_client_id, openverse_client_secret, dogmazic_api_key, jamendo_client_id"}.</span>
      </div>
      <div className="row" style={{ marginTop: 4 }}>
        <label className="field">Jamendo client ID{free?.jamendo_client_id_set ? " (saved)" : ""}<input value={jid} maxLength={64} placeholder={free?.jamendo_client_id_set ? "••••••" : "from devportal.jamendo.com"} onChange={(e) => setJid(e.target.value)} /></label>
        <button className="btn small" disabled={!jid.trim()} onClick={() => api.setFreeMusic(!!free?.enabled, jid).then((v) => { setFree(v); setJid(""); notify("Jamendo client ID saved"); }).catch((x) => notify(errText(x), "err"))}>Save</button>
        {free?.jamendo_client_id_set && <button className="btn small" onClick={() => api.setFreeMusic(!!free?.enabled, "").then(setFree).catch((x) => notify(errText(x), "err"))}>Remove</button>}
        <span className="muted">Jamendo's API is free for non-commercial use with a client ID (no secret is needed or stored).{free?.builtin_keys?.includes("jamendo") ? " This build includes SUBMOTIF's own, so yours is optional." : ""}</span>
      </div>
      <div className="row" style={{ marginTop: 4 }} aria-label="Funkwhale pod">
        <label className="field">Funkwhale pod{free?.funkwhale_pod ? ` (now: ${free.funkwhale_pod})` : ""}<input value={pod} maxLength={253} placeholder="e.g. open.audio" onChange={(e) => setPod(e.target.value)} aria-label="Funkwhale pod address" /></label>
        <button className="btn small" disabled={!pod.trim()} onClick={() => api.setFunkwhalePod(pod).then((v) => { setFree(v); setPod(""); notify("Funkwhale pod saved"); }).catch((x) => notify(errText(x), "err"))}>Save</button>
        {["open.audio", "music.humanoids.be", "tanukitunes.com"].map((p) => <button key={p} className="btn small" onClick={() => api.setFunkwhalePod(p).then(setFree).catch((x) => notify(errText(x), "err"))}>{p}</button>)}
        <span className="muted">Funkwhale is run by independent servers ("pods"); each has its own terms. No account needed where the pod allows listening without one.</span>
      </div>
      <section aria-label="Keys in your system keychain" style={{ marginTop: 10 }}>
        <h3 style={{ margin: "6px 0" }}>Keys (kept in your system keychain)</h3>
        {sec && !sec.available && <p className="notice warn">No system keychain is available: {sec.error}. Keys cannot be saved; SUBMOTIF never stores them anywhere else.</p>}
        {secretField("freesound_api_key", "Freesound API key", "from freesound.org/apiv2/apply")}
        <p className="muted" style={{ margin: "2px 0 8px" }}>Freesound: free for non-commercial use with your own key. Sounds are added as HQ MP3 previews (original files need a Freesound login).{free?.builtin_keys?.includes("freesound") ? " This build includes SUBMOTIF's own key, so yours is optional." : ""}</p>
        {secretField("europeana_api_key", "Europeana API key", "free at pro.europeana.eu/page/get-api")}
        <p className="muted" style={{ margin: "2px 0 8px" }}>Europeana: openly licensed recordings from European archives and broadcasters. Items with a direct audio file play; others open their page.
          {free?.builtin_keys?.includes("europeana") ? " This build includes SUBMOTIF's own key, so yours is optional." : ""}</p>
        {secretField("dogmazic_api_key", "Dogmazic API key", "from your Dogmazic account settings")}
        <p className="muted" style={{ margin: "2px 0 8px" }}>Dogmazic: freely licensed music (play.dogmazic.net). Make a free account, then copy the API key from your account settings.</p>
        {secretField("openverse_client_id", "Openverse client ID", "from your Openverse registration")}
        {secretField("openverse_client_secret", "Openverse client secret", "from your Openverse registration")}
        {free?.builtin_keys?.includes("openverse") && <p className="muted" style={{ margin: "2px 0 8px" }}>This build includes SUBMOTIF's own Openverse client, so yours is optional.</p>}
        {!(isSet("openverse_client_id") && isSet("openverse_client_secret")) && <details style={{ marginTop: 4 }}>
          <summary className="text2">No Openverse client yet? Register one</summary>
          <div className="row" style={{ marginTop: 4 }}>
            <label className="field">Name (unique)<input value={reg.name} maxLength={150} onChange={(e) => setReg({ ...reg, name: e.target.value })} /></label>
            <label className="field">Your e-mail (sent to Openverse only)<input type="email" value={reg.email} maxLength={254} onChange={(e) => setReg({ ...reg, email: e.target.value })} /></label>
            <button className="btn small" disabled={!reg.email.includes("@") || !reg.name.trim() || !sec?.available}
              onClick={() => api.openverseRegister(reg.name, reg.description, reg.email).then((v) => { setSec(v); refresh(); notify("Registered: check your e-mail and click Openverse's verification link"); }).catch((x) => notify(errText(x), "err"))}>Register</button>
          </div>
          <label className="field" style={{ marginTop: 4 }}>Description<input value={reg.description} maxLength={2000} onChange={(e) => setReg({ ...reg, description: e.target.value })} /></label>
          <p className="muted" style={{ margin: "2px 0" }}>Openverse e-mails a verification link; until you click it, Openverse allows about 10 searches a day. SUBMOTIF does not keep your e-mail; the client ID and secret go to your keychain.</p>
        </details>}
      </section>
      <table className="data" style={{ marginTop: 8 }}><thead><tr><th>Service</th><th>What this build can do</th><th>Outstanding</th></tr></thead><tbody>
        {st?.providers.map((p) => <tr key={p.id}><td>{p.name}</td>
          <td className="text2">{p.capabilities.map((c) => `${c.id.replace(/_/g, " ")}: ${STATUS[c.status]}`).join(" · ")}</td>
          <td className="muted">{p.outstanding}</td></tr>)}
      </tbody></table>
      <p className="muted">Streaming services' terms exclude mixing or analysing their audio; SUBMOTIF never downloads, caches or processes provider audio without a permission recorded here; free libraries offer only tracks with a recognised Creative Commons or public-domain licence.</p>
    </section>
  );
}
