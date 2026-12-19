import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, AppInfo, Telemetry } from "./api";

export interface Ctx {
  info: AppInfo | null;
  notify: (msg: string, kind?: "err" | "warn" | "ok") => void;
  libraryVersion: number;
  bumpLibrary: () => void;
  go: (screen: Screen, arg?: any) => void;
  navArg: any;
}
export type Screen = "home" | "get" | "library" | "discover" | "set" | "designer" | "lab" | "booth" | "learn" | "settings";
export const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

/** Polls engine telemetry while mounted (UI never owns the clock; it only displays). */
export function useTelemetry(hz = 20): Telemetry | null {
  const [t, setT] = useState<Telemetry | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (busy.current) return;
      busy.current = true;
      try { const v = await api.telemetry(); if (alive) setT(v); } catch { /* engine unavailable: keep last */ }
      busy.current = false;
    };
    tick();  // first values immediately, not one interval later
    const id = setInterval(tick, 1000 / hz);
    return () => { alive = false; clearInterval(id); };
  }, [hz]);
  return t;
}
