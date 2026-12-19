import { GATE_KEY, GATE_EVENT } from "../components/LicenseGate";
import { useEffect, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { api, DeviceInfo, errText } from "../api";
import { useApp, useTelemetry } from "../ctx";
import MidiPanel from "../components/MidiPanel";
import TastePanel from "../components/TastePanel";
import OnlinePanel from "../components/OnlinePanel";
import GooglePanel from "../components/GooglePanel";

export default function Settings() {
  const { info, notify } = useApp();
  const t = useTelemetry(4);
  const [devs, setDevs] = useState<DeviceInfo[]>([]);
  const [dev, setDev] = useState(-1);
  const [ch, setCh] = useState(2);
  const [mode, setMode] = useState(0);
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  useEffect(() => { api.listDevices().then(setDevs).catch(() => setDevs([])); }, []);
  return (
    <div style={{ maxWidth: 900, display: "flex", flexDirection: "column", gap: 12 }}>
      <h1>Settings</h1>
      <GooglePanel />
      <section className="panel" aria-label="Account and licence (mock-up)">
        <h2 style={{ marginTop: 0 }}>Account and licence <span className="gate-tag" style={{ marginLeft: 8 }}>Mock-up</span></h2>
        <p className="text2" style={{ marginTop: 0 }}>The sign-in and licence screen is a preview of the proposal in ADR-121. No account service exists yet; nothing is sent or checked. Free local use always works.</p>
        <div className="row"><span className="badge">{({ active: "Sample licence active", none: "No licence (free local use)", limit: "Licence limit reached (sample)" } as Record<string, string>)[localStorage.getItem(GATE_KEY) ?? ""] ?? "Not signed in"}</span>
          <button className="btn" onClick={() => { localStorage.removeItem(GATE_KEY); window.dispatchEvent(new Event(GATE_EVENT)); }}>Show the sign-in screen</button></div>
      </section>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Audio output</h2>
        <p className="text2">Current: {t?.device_is_null ? "no hardware (silent null output)" : t?.device?.name ?? "–"} · {t?.sample_rate ?? "–"} Hz · {t?.output_channels ?? "–"} channels · {t?.callbacks ?? 0} callbacks, {t?.over_deadline ?? 0} over deadline</p>
        {info?.audio_warning && <div className="notice warn">{info.audio_warning}</div>}
        <div className="row end">
          <label className="field">Device<select value={dev} onChange={(e) => setDev(Number(e.target.value))}>
            <option value={-1}>System default</option>{devs.map((d) => <option key={d.index} value={d.index}>{d.name} ({d.backend}, {d.max_channels || "?"} ch)</option>)}</select></label>
          <label className="field">Channels<select value={ch} onChange={(e) => setCh(Number(e.target.value))}><option value={2}>2 (stereo)</option><option value={4}>4 (master 1/2 + cue 3/4)</option></select></label>
          <button className="btn primary" onClick={() => api.selectDevice(dev, ch).then((w) => notify(w ?? "Audio device opened", w ? "warn" : "ok")).catch((e) => notify(errText(e), "err"))}>Apply</button>
        </div>
        <div className="row end" style={{ marginTop: 8 }}>
          <label className="field">Output routing<select value={mode} onChange={(e) => { const m = Number(e.target.value); setMode(m); api.setControl("output_mode", 0, m).catch((x) => notify(errText(x), "err")); }}>
            <option value={0}>Auto (4 ch: master 1/2, cue 3/4; 2 ch: master)</option><option value={1}>Stereo master</option><option value={2}>Stereo cue (headphones only)</option><option value={3}>Split mono (cue left, master right)</option></select></label>
        </div>
        <p className="muted">With a 2-channel device, independent headphone cueing needs “Split mono”. Previews default to the cue bus and only reach the master when you choose so. Device latency and hot-plug behaviour have not been qualified on real hardware yet.</p>
      </section>
      <TastePanel />
      <OnlinePanel />
      <MidiPanel />
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Data</h2>
        <dl className="kv"><dt>Library folder</dt><dd className="num">{info?.data_dir}</dd><dt>Engine</dt><dd>{info?.engine}</dd><dt>SQLite</dt><dd>{info?.sqlite}</dd>
          <dt>Analyser</dt><dd>{info?.analyzer_found ? "found" : <span className="badge err">missing — analysis unavailable</span>}</dd><dt>Planner</dt><dd>{info?.planner}</dd></dl>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn" onClick={async () => {
            const dest = await save({ defaultPath: "submotif-backup.sqlite", filters: [{ name: "SQLite backup", extensions: ["sqlite"] }] });
            if (dest) api.backup(dest).then((b) => notify(`Backup written and verified: ${b.assets} tracks, ${b.projects} projects`)).catch((e) => notify(errText(e), "err"));
          }}>Back up library database…</button>
          <button className="btn" onClick={async () => {
            const p = await open({ multiple: false, directory: false, filters: [{ name: "SQLite backup", extensions: ["sqlite"] }] });
            if (typeof p === "string") setRestorePath(p);
          }}>Restore from backup…</button>
        </div>
        {restorePath && <div className="notice warn" role="alertdialog" aria-label="Confirm restore" style={{ marginTop: 8 }}>
          <p style={{ marginTop: 0 }}>Replace the current library (tracks, analysis, crates, projects, MIDI mappings) with <span className="num">{restorePath}</span>?</p>
          <p>The current library is saved first to the <span className="num">backups</span> folder, so this can be undone by restoring that copy. Audio files are not touched.</p>
          <div className="row">
            <button className="btn danger" disabled={restoring} onClick={async () => {
              setRestoring(true);
              try {
                const r = await api.restoreBackup(restorePath);
                notify(`Library restored: ${r.assets} tracks, ${r.projects} projects${r.missing_waveforms ? ` · ${r.missing_waveforms} waveform overviews missing (re-analyse those tracks)` : ""}. Previous library saved to ${r.safety_backup}`);
                setRestorePath(null);
                setTimeout(() => window.location.reload(), 2500);
              } catch (e) { notify(errText(e), "err"); }
              setRestoring(false);
            }}>{restoring ? "Restoring…" : "Replace library"}</button>
            <button className="btn" disabled={restoring} onClick={() => setRestorePath(null)}>Cancel</button>
          </div>
        </div>}
        <p className="muted">Everything stays on this computer. No account, cloud service or AI provider is used. Audio files are never copied or uploaded.</p>
      </section>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>About</h2>
        <p>SUBMOTIF is a provisional working name. Not affiliated with or endorsed by any equipment manufacturer. Third-party components: miniaudio, Signalsmith Stretch, SQLite, midir, Tauri, React (see licence notices in the repository).</p>
      </section>
    </div>
  );
}
