import { useEffect, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { api, DeviceInfo, errText } from "../api";
import { useApp, useTelemetry } from "../ctx";
import MidiPanel from "../components/MidiPanel";

export default function Settings() {
  const { info, notify } = useApp();
  const t = useTelemetry(4);
  const [devs, setDevs] = useState<DeviceInfo[]>([]);
  const [dev, setDev] = useState(-1);
  const [ch, setCh] = useState(2);
  const [mode, setMode] = useState(0);
  useEffect(() => { api.listDevices().then(setDevs).catch(() => setDevs([])); }, []);
  return (
    <div style={{ maxWidth: 900, display: "flex", flexDirection: "column", gap: 12 }}>
      <h1>Settings</h1>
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
      <MidiPanel />
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Data</h2>
        <dl className="kv"><dt>Library folder</dt><dd className="num">{info?.data_dir}</dd><dt>Engine</dt><dd>{info?.engine}</dd><dt>SQLite</dt><dd>{info?.sqlite}</dd>
          <dt>Analyser</dt><dd>{info?.analyzer_found ? "found" : <span className="badge err">missing — analysis unavailable</span>}</dd><dt>Planner</dt><dd>{info?.planner}</dd></dl>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn" onClick={async () => {
            const dest = await save({ defaultPath: "submotif-backup.sqlite", filters: [{ name: "SQLite backup", extensions: ["sqlite"] }] });
            if (dest) api.backup(dest).then(() => notify("Backup written")).catch((e) => notify(errText(e), "err"));
          }}>Back up library database…</button>
        </div>
        <p className="muted">Everything stays on this computer. No account, cloud service or AI provider is used. Audio files are never copied or uploaded.</p>
      </section>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>About</h2>
        <p>SUBMOTIF is a provisional working name. Not affiliated with or endorsed by any equipment manufacturer. Third-party components: miniaudio, Signalsmith Stretch, SQLite, midir, Tauri, React (see licence notices in the repository).</p>
      </section>
    </div>
  );
}
