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
import GetMusic from "./screens/GetMusic";
import Home from "./screens/Home";
import Designer from "./screens/Designer";
import { Icon } from "./components/Icon";
import { LicenseGate, GATE_KEY, GATE_EVENT, GateResult } from "./components/LicenseGate";

const NAV: { group: string; items: [Screen, string, string][] }[] = [
  { group: "", items: [["home", "Home", "home"]] },
  { group: "Music", items: [["get", "Get music", "download"], ["library", "Library", "library"], ["discover", "Discover", "compass"]] },
  { group: "Create", items: [["set", "Set maker", "wand"], ["designer", "Track designer", "wave"], ["lab", "Transition lab", "flask"]] },
  { group: "Play", items: [["booth", "Booth", "decks"]] },
  { group: "More", items: [["learn", "Learn", "book"], ["settings", "Settings", "gear"]] },
];

export default function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [navArg, setNavArg] = useState<any>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [notices, setNotices] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const t = useTelemetry(10);
  // Sign-in / licence MOCK-UP (ADR-123): shown on launch until you sign in or skip; never shown to automated tests.
  const [gate, setGate] = useState(() => !navigator.webdriver && !localStorage.getItem(GATE_KEY) && !sessionStorage.getItem("submotif.mock.skip"));
  const closeGate = useCallback((r: GateResult) => { if (r === "skipped") sessionStorage.setItem("submotif.mock.skip", "1"); else localStorage.setItem(GATE_KEY, r); setGate(false); }, []);
  useEffect(() => { const on = () => setGate(true); window.addEventListener(GATE_EVENT, on); return () => window.removeEventListener(GATE_EVENT, on); }, []);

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
      <div className={`shell${screen === "booth" ? " compact" : ""}`}>
      <aside className="sidebar">
        <div className="appbrand"><img className="logo" src="/logo.svg" alt="" width="30" height="30" /><span className="nav-label">SUBMOTIF<small>Beyond the next track</small></span></div>
        <nav className="tabs" aria-label="Main">
          {NAV.map((g) => <div key={g.group} className="navgroup">
            {g.group && <div className="navhead nav-label">{g.group}</div>}
            {g.items.map(([id, label, icon]) => <button key={id} aria-current={screen === id ? "page" : undefined} title={label} onClick={() => go(id)}><Icon name={icon} size={18} /><span className="nav-label">{label}</span></button>)}
          </div>)}
        </nav>
        <div className="status" aria-live="polite">
          {t && t.analysis_pending > 0 && <span className="badge info">Analysing {t.analysis_pending}</span>}
          {t?.preview_playing && <span className="badge ok">Preview {Math.floor(t.preview_position_s ?? 0)}s · Esc</span>}
          <div className="row" style={{ flexWrap: "nowrap", gap: 8 }}>
            <span className={`dot ${t?.device_is_null ? "warn" : "ok"}`} aria-hidden />
            <span className="nav-label devname" title={info?.audio_warning ?? ""}>{t?.device_is_null ? "No audio device (silent)" : dev ? `${dev.name} · ${t?.sample_rate} Hz` : "Audio starting"}</span>
            <Meter label="Master" height={28} peaks={t?.master_peak ?? [0, 0]} />
          </div>
        </div>
      </aside>
      <div style={{ position: "fixed", right: 16, bottom: 16, zIndex: 10, display: "flex", flexDirection: "column", gap: 8, maxWidth: 420, pointerEvents: "none" }} aria-live="assertive">
        {/* toasts never block the controls under them: only the × takes clicks */}
        {notices.map((n) => <div key={n.id} className={`notice toast ${n.kind === "ok" ? "" : n.kind}`} role={n.kind === "err" ? "alert" : "status"}>
          <span className="grow">{n.msg}</span><button className="toast-x" aria-label="Dismiss notification" onClick={() => setNotices((x) => x.filter((y) => y.id !== n.id))}>×</button></div>)}
      </div>
      {gate && <LicenseGate onClose={closeGate} />}
      <main>
        {screen === "home" && <Home />}
        {screen === "get" && <GetMusic />}
        {screen === "library" && <Library />}
        {screen === "discover" && <Discover />}
        {screen === "set" && <SetScreen />}
        {screen === "designer" && <Designer />}
        {screen === "lab" && <Lab />}
        {screen === "booth" && <Booth />}
        {screen === "learn" && <Learn />}
        {screen === "settings" && <Settings />}
      </main>
      </div>
    </AppCtx.Provider>
  );
}
