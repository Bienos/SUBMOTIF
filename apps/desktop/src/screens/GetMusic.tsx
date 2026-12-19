import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { api, errText } from "../api";
import FreeMusicPanel from "../components/FreeMusicPanel";
import OpenCatalogPanel from "../components/OpenCatalogPanel";
import { useApp } from "../ctx";
import { Icon } from "../components/Icon";
import { Playlists } from "../components/Playlists";

/** Every legitimate way to get mixable audio into the library, in one place (ADR-095/069). */
export default function GetMusic() {
  const { notify, bumpLibrary, go } = useApp();
  const [starter, setStarter] = useState<{ i: number; n: number } | null>(null);
  const [starterDone, setStarterDone] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  useEffect(() => { api.listCrates().then((cs) => { const c = cs.find((x) => x.name === "Starter pack"); if (c?.members.length) setStarterDone(c.members.length); }).catch(() => {}); }, []);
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
          <p className="text2">SUBMOTIF analyses the actual audio — tempo, beat grid, key, structure — so it needs files on this computer. Make some, pick free ones from the internet, or bring your own.</p>
        </div>
        <nav className="jump" aria-label="On this page">
          <a href="#free-music">Free music online</a><a href="#playlists">Playlists → shopping list</a>
        </nav>
      </header>

      <div className="cards three">
        <section className="card feature" aria-label="Starter pack">
          <div className="card-icon"><Icon name="spark" /></div>
          <h2>Starter pack</h2>
          <p className="text2">Eight original club tracks (118–128 BPM, deep house to techno) generated on your computer. Free to play, record and publish.</p>
          {starter ? <div aria-live="polite"><div className="progress"><span style={{ width: `${(starter.i / Math.max(1, starter.n)) * 100}%` }} /></div><p className="muted" style={{ marginTop: 6 }}>Making track {Math.min(starter.i + 1, starter.n)} of {starter.n}…</p></div>
            : starterDone != null ? <div className="row"><span className="badge ok">✓ {starterDone} tracks in your library</span><button className="btn" onClick={() => go("set")}>Make a set →</button></div>
            : <button className="btn primary" onClick={installStarter}>Install starter pack</button>}
        </section>
        <section className="card" aria-label="Design your own tracks">
          <div className="card-icon"><Icon name="wave" /></div>
          <h2>Design your own tracks</h2>
          <p className="text2">Pick a style, tempo, key and mood; preview the drop; keep it. Every track is new and yours.</p>
          <button className="btn primary" onClick={() => go("designer")}>Open the Track designer →</button>
        </section>
        <section className="card" aria-label="Your own files">
          <div className="card-icon"><Icon name="folder" /></div>
          <h2>Your own files</h2>
          <p className="text2">WAV, AIFF, FLAC or MP3 you own: Bandcamp, Beatport, Juno or Traxsource purchases, your productions, promos, your SoundCloud uploads.</p>
          <button className="btn primary" onClick={importFolder} disabled={importing}>{importing ? "Importing…" : "Import folder…"}</button>
        </section>
      </div>

      <FreeMusic />
      <Playlists />
    </div>
  );
}

/** Free, openly licensed music: the one free-music feature (ADR-108's backend and panel; Internet Archive,
 *  ccMixter, Jamendo), placed in Get music. */
function FreeMusic() {
  const { bumpLibrary } = useApp();
  return (
    <section className="card wide" id="free-music" aria-label="Free music catalogue">
      <FreeMusicPanel />
      <OpenCatalogPanel onImported={bumpLibrary} />
    </section>
  );
}

export function art(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360, b = (a + 50 + (h >> 9) % 80) % 360;
  return `linear-gradient(135deg, hsl(${a} 70% 45%), hsl(${b} 60% 22%))`;
}
