import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, errText, ExternalMatch, FreeTrack } from "../api";
import { conditions, LicenceBadge } from "./FreeMusicPanel";
import { useApp } from "../ctx";

/** Catalogue identity for one track: MusicBrainz match hypotheses (confirm/reject) and store search links. */
export default function IdentityPanel({ id }: { id: string }) {
  const { notify } = useApp();
  const [m, setM] = useState<ExternalMatch[]>([]);
  const [links, setLinks] = useState<[string, string][]>([]);
  const [busy, setBusy] = useState(false);
  const [src, setSrc] = useState<FreeTrack | null>(null);
  const load = () => api.externalMetadata(id).then(setM).catch(() => {});
  useEffect(() => { load(); api.storeLinks(id).then(setLinks).catch(() => {}); api.freeSource(id).then(setSrc).catch(() => setSrc(null)); }, [id]);
  const shown = m.filter((x) => x.provider === "musicbrainz" && x.status !== "rejected").slice(0, 3);
  return (
    <div aria-label="Catalogue identity">
      <h3>Identity</h3>
      {src && <div className="row" aria-label="Source and licence" style={{ marginBottom: 4 }}>
        <span className="text2">From {({ internet_archive: "Internet Archive", wikimedia_commons: "Wikimedia Commons", audius: "Audius", freesound: "Freesound", europeana: "Europeana", funkwhale: "Funkwhale", dogmazic: "Dogmazic", openverse: "Openverse", ccmixter: "ccMixter", jamendo: "Jamendo" } as Record<string, string>)[src.provider] ?? src.provider}: “{src.title}” by {src.artist || "unknown artist"}</span>
        <LicenceBadge l={src.licence} /><span className="muted">{conditions(src.licence).join(" · ")}</span>
        <button className="btn small" onClick={() => openUrl(src.page_url).catch((e) => notify(errText(e), "err"))}>Source</button>
        <button className="btn small" onClick={() => openUrl(src.licence.url).catch((e) => notify(errText(e), "err"))}>Licence</button>
      </div>}
      <div className="row">
        <button className="btn small" disabled={busy} onClick={() => { setBusy(true); api.identifyTrack(id).then(setM).catch((e) => notify(errText(e), "err")).finally(() => setBusy(false)); }}>
          {busy ? "Looking up…" : "Identify on MusicBrainz"}</button>
        <span className="text2">Find:</span>
        {links.map(([n, u]) => <button key={n} className="btn small" onClick={() => openUrl(u).catch((e) => notify(errText(e), "err"))}>{n}</button>)}
      </div>
      {shown.map((x) => <div key={x.id} className="row" style={{ marginTop: 4 }}>
        <span className={`badge ${x.status === "confirmed" ? "ok" : ""}`}>{x.status === "confirmed" ? "confirmed" : `match ${(x.confidence * 100).toFixed(0)}%`}</span>
        <span className="text2">{x.data.artist} — {x.data.title}{x.data.disambiguation ? ` (${x.data.disambiguation})` : ""}{x.data.length_s ? ` · ${Math.round(x.data.length_s)} s` : ""}{x.data.isrcs.length ? ` · ISRC ${x.data.isrcs[0]}` : ""}{x.data.releases[0] ? ` · ${x.data.releases[0][0]} ${x.data.releases[0][1]}` : ""}</span>
        {x.status === "hypothesis" && <><button className="btn small" onClick={() => api.decideMatch(x.id, true).then(load)}>Confirm</button>
          <button className="btn small" onClick={() => api.decideMatch(x.id, false).then(load)}>Not this</button></>}
      </div>)}
      {shown.length > 0 && <p className="muted" style={{ margin: "4px 0" }}>MusicBrainz data (CC0). Matches are hypotheses until you confirm; your file stays the identity of the track.</p>}
    </div>
  );
}
