import { useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { api, errText, Leaning, Recipe, RECIPE_NAMES } from "../api";
import { useApp } from "../ctx";
import { useProfile } from "./useProfile";

const RECIPES = Object.keys(RECIPE_NAMES) as Recipe[];

/** Explicit preferences only. Nothing is inferred from listening behaviour. */
export default function TastePanel() {
  const { notify } = useApp();
  const { pv, update, refresh } = useProfile();
  const [confirmReset, setConfirmReset] = useState(false);
  const p = pv?.profile;
  const leaning = (r: Recipe): Leaning => p?.recipes.find((x) => x[0] === r)?.[1] ?? "neutral";
  const fail = (e: unknown) => notify(errText(e), "err");
  return (
    <section className="panel" aria-label="Taste profile">
      <h2 style={{ marginTop: 0 }}>Taste profile</h2>
      <p className="text2" style={{ marginTop: 0 }}>Set Maker applies only what you state here: favourites win when options are otherwise equal, “avoid” is respected, and play length sets the minimum bars per track. Nothing is learned from your listening; choices are logged locally so they can be evaluated later.</p>
      <div className="row end">
        <label className="text2" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input type="checkbox" checked={!!p?.neutral} onChange={(e) => update((x) => ({ ...x, neutral: e.target.checked })).catch(fail)} />Neutral mode (keep, but do not apply)</label>
        <label className="field">Play each track<select value={p?.play_length ?? "short"} onChange={(e) => update((x) => ({ ...x, play_length: e.target.value as "short" | "medium" | "long" })).catch(fail)}>
          <option value="short">short (≥ 32 bars)</option><option value="medium">medium (≥ 48 bars)</option><option value="long">long (≥ 64 bars)</option></select></label>
      </div>
      <h3>Techniques</h3>
      <div className="row">
        {RECIPES.map((r) => <label key={r} className="field">{RECIPE_NAMES[r]}<select value={leaning(r)} onChange={(e) => update((x) => {
          const rest = x.recipes.filter((y) => y[0] !== r);
          const v = e.target.value as Leaning;
          return { ...x, recipes: v === "neutral" ? rest : [...rest, [r, v]] };
        }).catch(fail)}><option value="prefer">prefer</option><option value="neutral">neutral</option><option value="avoid">avoid</option></select></label>)}
      </div>
      <h3>Tracks</h3>
      <div className="row">
        <span className="text2">{p?.favourites.length ?? 0} favourites · {p?.avoid.length ?? 0} avoided (mark them in Library → track → Use)</span>
        <button className="btn small" disabled={!p?.favourites.length} onClick={() => update((x) => ({ ...x, favourites: [] })).catch(fail)}>Clear favourites</button>
        <button className="btn small" disabled={!p?.avoid.length} onClick={() => update((x) => ({ ...x, avoid: [] })).catch(fail)}>Clear avoided</button>
      </div>
      <h3>Learned from your choices</h3>
      {([["Transitions (A/B comparisons in the Transition lab)", pv?.learned_transition], ["Sets (which alternative you accept)", pv?.learned_set]] as const).map(([label, m]) =>
        <p key={label} className="text2" style={{ margin: "2px 0" }}>{label}: {m ? `${m.active ? "active" : "not active"} — ${m.reason} (${m.pairs} comparisons)` : "no comparisons yet"}</p>)}
      {pv && [["Transitions", pv.shadow_transition], ["Sets", pv.shadow_set]].map(([label, sh]) => { const h = sh as typeof pv.shadow_set; return h.decided > 0 &&
        <p key={label as string} className="text2" style={{ margin: "2px 0" }}>Check on new choices, {(label as string).toLowerCase()} (does not change rankings): learned model right {(h.learned_credit / h.decided * 100).toFixed(0)}% vs built-in ranking {(h.baseline_credit / h.decided * 100).toFixed(0)}% over {h.decided} decided choices.</p>; })}
      {pv && <p className="muted" style={{ margin: "2px 0" }}>Logged separately from ratings, never used as preferences: {pv.events.set_skip ?? 0} skipped proposals · {pv.events.set_undo ?? 0} undos · {pv.events.edit_apply ?? 0} applied edits.{pv.legacy_observations > 0 ? ` ${pv.legacy_observations} older choices use an earlier feature layout and are kept but not learned from.` : ""}</p>}
      <div className="row" style={{ marginTop: 8 }}>
        <span className="muted">Profile version {p?.version ?? 0} · {pv?.observations ?? 0} recorded choices</span>
        <span className="grow" />
        <button className="btn small" onClick={async () => {
          const dest = await save({ defaultPath: "submotif-taste.json", filters: [{ name: "JSON", extensions: ["json"] }] });
          if (dest) api.tasteExport(dest).then(() => notify("Taste profile and recorded choices exported")).catch(fail);
        }}>Export…</button>
        {confirmReset
          ? <><span className="badge warn" role="status">Delete the profile and all recorded choices?</span>
              <button className="btn small danger" onClick={() => api.tasteReset().then(() => { setConfirmReset(false); refresh(); notify("Taste profile reset"); }).catch(fail)}>Delete</button>
              <button className="btn small" onClick={() => setConfirmReset(false)}>Cancel</button></>
          : <button className="btn small danger" onClick={() => setConfirmReset(true)}>Reset…</button>}
      </div>
    </section>
  );
}
