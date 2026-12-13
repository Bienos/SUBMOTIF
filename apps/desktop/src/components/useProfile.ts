import { useEffect, useState } from "react";
import { api, Profile, ProfileView } from "../api";

// One profile view shared by every screen; saves are versioned (CAS) by the host.
let cache: ProfileView | null = null;
const subs = new Set<(p: ProfileView | null) => void>();
const publish = (v: ProfileView | null) => { cache = v; subs.forEach((f) => f(v)); };

export function useProfile() {
  const [pv, setPv] = useState<ProfileView | null>(cache);
  useEffect(() => {
    subs.add(setPv);
    if (!cache) api.getProfile().then(publish).catch(() => {});
    return () => { subs.delete(setPv); };
  }, []);
  const update = async (fn: (p: Profile) => Profile) => {
    const cur = cache ?? await api.getProfile();
    const v = await api.saveProfile(cur.profile.version, fn(structuredClone(cur.profile)));
    publish(v);
    return v;
  };
  const refresh = () => api.getProfile().then(publish);
  return { pv, update, refresh };
}
