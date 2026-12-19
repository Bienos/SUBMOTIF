import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, AppInfo, errText } from "./api";
import { AppCtx, Screen, useTelemetry } from "./ctx";
import { Meter } from "./components/Controls";
import Library from "./screens/Library";
import Discover from "./screens/Discover";
import SetScreen from "./screens/SetScreen";
import Lab from "./screens/Lab";
import Booth from "./screens/Booth";
import Learn from "./screens/Learn";
import Settings from "./screens/Settings";

const TABS: [Screen, string][] = [["library", "Library"], ["discover", "Discover"], ["set", "Set"], ["lab", "Transition lab"], ["booth", "Booth"], ["learn", "Learn"], ["settings", "Settings"]];

export default function App() {
  const [screen, setScreen] = useState<Screen>("library");
  const [navArg, setNavArg] = useState<any>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [notices, setNotices] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const t = useTelemetry(10);

  const notify = useCallback((msg: string, kind: "err" | "warn" | "ok" = "ok") => {
    const id = Date.now() + Math.random();
    setNotices((n) => [...n.slice(-3), { id, msg, kind }]);
    setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), kind === "err" ? 9000 : 4500);
  }, []);
  useEffect(() => { api.appInfo().then(setInfo).catch((e) => notify(errText(e), "err")); }, [notify]);
  useEffect(() => {
    const un = listen<any>("analysis", (e) => {
      if (e.payload.kind === "failed") notify(`Analysis failed: ${e.payload.message}`, "err");
      if (e.payload.kind !== "started") setLibraryVersion((v) => v + 1);
    });
    return () => { un.then((f) => f()); };
  }, [notify]);
  useEffect(() => { for (const r of t?.rejections ?? []) notify(`Engine refused a command: ${r}`, "warn"); }, [t?.rejections, notify]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") api.auditionStop().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (s: Screen, arg?: any) => { setNavArg(arg ?? null); setScreen(s); };
  const ctx = { info, notify, libraryVersion, bumpLibrary: () => setLibraryVersion((v) => v + 1), go, navArg };
  const dev = t?.device;
  return (
    <AppCtx.Provider value={ctx}>
      <aside className="sidebar">
        <div className="brand">
          <svg width="18" height="18" viewBox="0 0 22 22" aria-hidden="true"><rect x="1" y="1" width="20" height="20" rx="5" fill="none" stroke="var(--accent)" strokeWidth="1.5" /><path d="M5 13 L8 9 L11 12 L14 6 L17 10" fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <div>SUBMOTIF<small>Beyond the next track · provisional</small></div>
        </div>
        <nav className="tabs" aria-label="Main">
          {TABS.map(([id, label]) => <button key={id} aria-current={screen === id ? "page" : undefined} onClick={() => go(id)}>{label}</button>)}
        </nav>
        <div className="status" aria-live="polite">
          {t && t.analysis_pending > 0 && <span className="badge info">Analysing {t.analysis_pending}</span>}
          {t?.preview_playing && <span className="badge ok">Preview {Math.floor(t.preview_position_s ?? 0)}s · Esc stops</span>}
          <span className="dev" title={info?.audio_warning ?? ""}>
            <span className={`dot ${t?.device_is_null ? "warn" : ""}`} aria-hidden="true" />
            {t?.device_is_null ? "No audio device (silent)" : dev ? `${dev.name} · ${t?.sample_rate} Hz` : "Audio starting"}
          </span>
          <div className="mlabel"><span>Master</span><Meter label="Master" horizontal peaks={t?.master_peak ?? [0, 0]} /></div>
        </div>
      </aside>
      <div style={{ position: "fixed", right: 16, bottom: 16, zIndex: 10, display: "flex", flexDirection: "column", gap: 8, maxWidth: 420, pointerEvents: "none" }} aria-live="assertive">
        {notices.map((n) => <div key={n.id} className={`notice ${n.kind === "ok" ? "" : n.kind}`} role={n.kind === "err" ? "alert" : "status"}
          style={{ pointerEvents: "auto", cursor: "pointer" }} title="Click to dismiss" onClick={() => setNotices((x) => x.filter((y) => y.id !== n.id))}>{n.msg}</div>)}
      </div>
      <main>
        {screen === "library" && <Library />}
        {screen === "discover" && <Discover />}
        {screen === "set" && <SetScreen />}
        {screen === "lab" && <Lab />}
        {screen === "booth" && <Booth />}
        {screen === "learn" && <Learn />}
        {screen === "settings" && <Settings />}
      </main>
    </AppCtx.Provider>
  );
}
