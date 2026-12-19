import { useEffect, useRef, useState } from "react";

// MOCK-UP of the sign-in and licence pop-up proposed in ADR-121 (prototype: prototypes/macos-onboarding).
// Nothing here talks to a server. The fields are never read, stored or sent; the "demo state" picker decides which
// result you see. A real version needs an account service, signed entitlements and a payments provider (ADR-121).
// The app is never locked: "Skip for now" always opens it, as the ADR requires.

export const GATE_KEY = "submotif.mock.licence";
export const GATE_EVENT = "submotif:show-licence-gate";
export type GateResult = "active" | "none" | "limit" | "skipped";
type View = "signin" | "create" | "activating" | GateResult;
const SAMPLE = "demo@submotif.example";

export function LicenseGate({ onClose }: { onClose: (r: GateResult) => void }) {
  const [view, setView] = useState<View>("signin");
  const [demo, setDemo] = useState<"active" | "none" | "limit">("active");
  const [showPw, setShowPw] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, [view]);
  useEffect(() => {
    if (view !== "activating") return;
    const id = setTimeout(() => setView(demo), 1400);
    return () => clearTimeout(id);
  }, [view, demo]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose("skipped"); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (e: React.FormEvent) => { e.preventDefault(); setView("activating"); };
  const auth = view === "signin" || view === "create";

  return (
    <div className="gate-back" role="presentation">
      <section className="gate-card" role="dialog" aria-modal="true" aria-labelledby="gate-h">
        <div className="gate-brand">
          <img src="/logo.svg" alt="" width="44" height="44" />
          <span className="gate-word">SUBMOTIF</span>
          <span className="gate-tag">Mock-up</span>
        </div>

        {auth && <>
          <div className="seg" role="group" aria-label="Sign in or create account">
            <button type="button" aria-pressed={view === "signin"} onClick={() => setView("signin")}>Sign in</button>
            <button type="button" aria-pressed={view === "create"} onClick={() => setView("create")}>Create account</button>
          </div>
          <h1 id="gate-h" ref={head} tabIndex={-1}>{view === "signin" ? "Sign in" : "Create your account"}</h1>
          <p className="text2">{view === "signin" ? "Use the account that has your licence. Your music and projects never leave this computer." : "The account only holds your email, your licence and which computers use it."}</p>
          <form onSubmit={submit} noValidate>
            <label className="gate-f">Email<input type="email" defaultValue={SAMPLE} autoComplete="off" spellCheck={false} /></label>
            <label className="gate-f">Password
              <span className="gate-pw"><input type={showPw ? "text" : "password"} defaultValue="sample-password" autoComplete="off" />
                <button type="button" className="btn" onClick={() => setShowPw((s) => !s)} aria-pressed={showPw}>{showPw ? "Hide" : "Show"}</button></span>
            </label>
            <button className="btn primary hero-cta gate-go" type="submit">{view === "signin" ? "Sign in" : "Create account"}</button>
          </form>
          <button type="button" className="btn gate-alt" onClick={submit}>Sign in with Touch ID or a passkey</button>
          <p className="gate-note">Mock-up: whatever you type is ignored and nothing is sent. Please don't enter a real password.</p>
          <fieldset className="gate-demo"><legend>Demo state after signing in</legend>
            {([["active", "Licence active"], ["none", "No licence yet"], ["limit", "Already on 2 computers"]] as const).map(([k, l]) =>
              <label key={k}><input type="radio" name="demo" checked={demo === k} onChange={() => setDemo(k)} /> {l}</label>)}
          </fieldset>
          <div className="gate-foot"><button type="button" className="linkbtn" onClick={() => onClose("skipped")}>Skip for now</button><span className="muted">Free local use always works.</span></div>
        </>}

        {view === "activating" && <div className="gate-center" role="status">
          <h1 id="gate-h" ref={head} tabIndex={-1}>Activating on this computer…</h1>
          <div className="gate-bar" aria-hidden><i /></div>
          <p className="text2">Registering this computer and checking the licence (simulated).</p>
        </div>}

        {view === "active" && <div className="gate-center">
          <h1 id="gate-h" ref={head} tabIndex={-1}>Licence active</h1>
          <p className="text2">Sample licence on this computer · 1 of 2 slots used. You can use SUBMOTIF offline.</p>
          <button className="btn primary hero-cta gate-go" onClick={() => onClose("active")}>Open SUBMOTIF</button>
        </div>}

        {view === "none" && <div className="gate-center">
          <h1 id="gate-h" ref={head} tabIndex={-1}>Signed in — no licence yet</h1>
          <p className="text2">That's a normal state, not an error. The website checkout is only a mock-up and isn't live, so there is nothing to buy yet.</p>
          <button className="btn primary hero-cta gate-go" onClick={() => onClose("none")}>Continue with free local use</button>
          <button className="btn gate-alt" disabled>Buy a licence (not available yet)</button>
        </div>}

        {view === "limit" && <div className="gate-center">
          <h1 id="gate-h" ref={head} tabIndex={-1}>This licence is already on 2 computers</h1>
          <p className="text2">In a real version you could remove one of them from your account page and activate this one.</p>
          <button className="btn primary hero-cta gate-go" onClick={() => onClose("limit")}>Continue with free local use</button>
          <button className="btn gate-alt" onClick={() => setView("signin")}>Back to sign in</button>
        </div>}
      </section>
    </div>
  );
}
