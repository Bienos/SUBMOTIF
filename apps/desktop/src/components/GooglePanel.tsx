import { useEffect, useState } from "react";
import { api, errText, GoogleStatus } from "../api";
import { useApp } from "../ctx";

/** Your own Google Gemini API key (ADR-098). Off by default; each use is a separate switch. The key is kept in the
 *  operating system's keychain and is never shown again. Costs are billed to your Google account. */
export default function GooglePanel() {
  const { notify } = useApp();
  const [st, setSt] = useState<GoogleStatus | null>(null);
  const [key, setKey] = useState("");
  const [budget, setBudget] = useState("");
  const [daily, setDaily] = useState("");
  const load = () => api.googleStatus().then((s) => { setSt(s); setBudget(s.budget_usd.toFixed(2)); setDaily(s.daily_cap_usd.toFixed(2)); }).catch((e) => notify(errText(e), "err"));
  useEffect(() => { load(); }, []);
  const apply = (p: Promise<GoogleStatus>, ok?: string) => p.then((s) => { setSt(s); setBudget(s.budget_usd.toFixed(2)); setDaily(s.daily_cap_usd.toFixed(2)); if (ok) notify(ok, "ok"); }).catch((e) => notify(errText(e), "err"));
  if (!st) return null;
  return (
    <section className="panel" aria-label="Google voice and music">
      <h2 style={{ marginTop: 0 }}>Talk and generated music (Google, your own key)</h2>
      <p className="text2" style={{ marginTop: 0 }}>
        Typed requests are understood on this computer. Spoken requests and new music use Google's Gemini API with <b>your own</b> paid-tier key,
        billed to your Google account. Google requires users to be 18 or over.
      </p>
      {!st.online && <div className="notice warn">Online services are off above; nothing is sent to Google until you allow them.</div>}
      {st.keychain_error && <div className="notice warn">{st.keychain_error}</div>}
      <div className="row end">
        {st.has_key
          ? <><span className="badge ok">API key saved in the system keychain</span>
              <button className="btn" onClick={() => { if (confirm("Remove the saved Google API key from this computer?")) apply(api.googleForgetKey(), "Key removed"); }}>Remove key</button></>
          : <><label className="field" style={{ flex: 1 }}>Google AI Studio API key
                <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the key" />
                <span className="muted">Create one at aistudio.google.com/app/apikey (billing must be on for music).</span></label>
              <button className="btn primary" disabled={key.trim().length < 20} onClick={() => apply(api.googleSetKey(key).finally(() => setKey("")), "Key saved in the system keychain")}>Save key</button></>}
      </div>
      {st.has_key && !(st.online && st.voice_enabled && st.music_enabled) && <div className="row" style={{ marginTop: 8 }}>
        <button className="btn primary" onClick={async () => {
          try { if (!st.online) await api.setOnline(true); await api.googleSetCapability("voice_command", true); await apply(api.googleSetCapability("music_generation", true), "Google is on: spoken requests and new music. Every take still asks you to approve its price."); }
          catch (e) { notify(errText(e), "err"); }
        }}>Turn on Google (voice and music)</button>
        <span className="muted">Allows online services and switches on spoken requests and new music. Spending still needs your approval each time, within the budget below.</span>
      </div>}
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
        <input type="checkbox" checked={st.voice_enabled} onChange={(e) => apply(api.googleSetCapability("voice_command", e.target.checked))} />
        Spoken requests: while you hold Talk, your microphone (at most 20 s) is sent once to {st.understand_model}, which proposes one command. Not kept by SUBMOTIF; a fraction of a cent per request.
      </label>
      <label className="field" style={{ marginLeft: 24 }}>Microphone
        <select value={st.input_index} onChange={(e) => apply(api.talkSetInput(Number(e.target.value)))}>
          <option value={-1}>System default input</option>
          {st.inputs.map((d) => <option key={d.index} value={d.index}>{d.name}{d.is_default ? " (default)" : ""}</option>)}
        </select></label>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
        <input type="checkbox" checked={st.music_enabled} onChange={(e) => apply(api.googleSetCapability("music_generation", e.target.checked))} />
        New music: an approved text brief is sent to {st.music_model} (US${st.music_price_usd.toFixed(2)} per successful request). You confirm the price every time.
      </label>
      <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
        <input type="checkbox" checked={st.edit_enabled} onChange={(e) => apply(api.googleSetCapability("music_edit_stored", e.target.checked))} />
        Editable takes: when you choose it for a take, Google keeps that take for up to 55 days so you can edit it (“replace the ride between 0:32 and 0:48”). Each edit is a new US${st.music_price_usd.toFixed(2)} request and a new version.
      </label>
      <div className="row end" style={{ marginLeft: 24 }}>
        <label className="field">Music budget per session (US$)
          <input type="number" min={0} max={20} step={0.1} value={budget} onChange={(e) => setBudget(e.target.value)} style={{ width: 90 }} /></label>
        <button className="btn" onClick={() => apply(api.musicSetBudget(Number(budget)), "Budget saved")}>Set</button>
        <span className="muted">Committed this session: US${st.session_spent_usd.toFixed(2)}</span>
      </div>
      <div className="row end" style={{ marginLeft: 24 }}>
        <label className="field">Daily limit (US$, UTC day)
          <input type="number" min={0} max={50} step={0.1} value={daily} onChange={(e) => setDaily(e.target.value)} style={{ width: 90 }} /></label>
        <button className="btn" onClick={() => apply(api.musicSetDailyCap(Number(daily)), "Daily limit saved")}>Set</button>
        <span className="muted">Committed today: US${st.today_committed_usd.toFixed(2)}. Every take still needs its own approval.</span>
      </div>
      <p className="muted">
        Status: spoken requests {st.voice_allowed ? "ready" : "off"} · new music {st.music_allowed ? "ready" : "off"} · editable takes {st.edit_allowed ? "ready" : "off"}.
        Generated music is yours to use under Google's terms, but that doesn't clear third-party rights or public performance. Results carry Google's SynthID watermark.
      </p>
    </section>
  );
}
