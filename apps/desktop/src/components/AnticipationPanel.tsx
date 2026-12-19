import type { BoothAnticipation, DeckView, Intent } from "../api";

const INTENTS: { id: Intent; label: string; title: string }[] = [
  { id: "keep", label: "Keep it rolling", title: "Low surprise: stay with the groove" },
  { id: "lift", label: "Lift", title: "A clear surprise on the phrase" },
  { id: "reset", label: "Reset", title: "A big change" },
];
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** "bars.beats" countdown, like a player's beat counter */
export const countdown = (beats: number) => `${Math.floor(beats / 4)}.${Math.floor(beats % 4) + 1}`;

/** Anticipation in the Booth (ADR-068), above the rig: intent, the live model's view and suggested entries.
 *  Advisory only: nothing here moves a fader, starts a deck or changes the master. */
export function AnticipationPanel({ a, on, setOn, intent, setIntent, reset, colors }: {
  a: BoothAnticipation | null; on: boolean; setOn: (on: boolean) => void; intent: Intent; setIntent: (i: Intent) => void; reset: () => void; colors: string[];
}) {
  return (
    <section className="ant-panel" aria-label="Anticipation">
      <div className="row">
        <h2 style={{ margin: 0, fontSize: 15 }}>Anticipation</h2>
        <label className="row text2"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Show</label>
        {on && <div className="row" role="group" aria-label="Intent">
          {INTENTS.map((x) => <button key={x.id} className="btn small" aria-pressed={intent === x.id} title={x.title} onClick={() => setIntent(x.id)}>{x.label}</button>)}
        </div>}
        <span className="grow" />
        {on && <button className="btn small" onClick={reset} title="Forget what the model has heard, e.g. for a new set">Reset model</button>}
      </div>
      {on && <>
        <p className="muted" style={{ fontSize: 12, margin: "4px 0" }}>Model estimates of musical expectation from the analysed audio. Not measurements of listeners. Advisory only.</p>
        {/* one fixed-height status line (no layout shift under the pointer: the rig below must not move while playing) */}
        {!a?.now && <div className="row ant-now muted" title={a?.note ?? undefined}>{a?.note ?? "Waiting for a playing deck…"}</div>}
        {a?.now && <div className="row ant-now" title={a.note ?? undefined}>
          <span>Surprise <b className="num">{pct(a.now.surprise)}</b></span>
          <span>Uncertainty <b className="num">{pct(a.now.uncertainty)}</b></span>
          <span>This groove has run <b className="num">{a.now.groove_bars}</b> bars</span>
          {a.now.bars_to_phrase != null && <span>Phrase in <b className="num">{a.now.bars_to_phrase}</b></span>}
          <span className="muted">{a.now.warming_up ? "warming up: the model has heard only a few bars" : a.now.cause === "settled" ? "settled" : `change in ${a.now.cause}`}</span>
        </div>}
        {a?.entry.map((e) => {
          const m = e.suggestion != null ? e.moments[e.suggestion] : null;
          return <div key={e.deck} className="row ant-entry" style={{ borderLeft: `3px solid ${colors[e.deck]}` }} title={e.reason}>
            <b>Deck {e.deck + 1}</b>
            {m ? <><span className="ant-count num">enter in {countdown(m.beats_until)}</span>
              <span className="muted">bar {m.exit_bar + 1} of deck {e.outgoing_deck + 1}</span>
              <span className="muted">· other options: {e.moments.filter((_, i) => i !== e.suggestion).map((x) => `in ${x.bars_until} bars`).join(", ") || "none"}</span></>
              : <span className="muted">no suggestion</span>}
            <span className="text2" style={{ fontSize: 12 }}>{e.reason}</span>
          </div>;
        })}
      </>}
    </section>
  );
}

/** Next-track list for right now (below the rig). */
export function AnticipationNext({ a, intent, decks, nDecks, load }: {
  a: BoothAnticipation | null; intent: Intent; decks: (DeckView | undefined)[]; nDecks: number; load: (deck: number, id: string) => void;
}) {
  if (!a) return null;
  const free = Array.from({ length: nDecks }, (_, i) => i).find((i) => !decks[i]?.has_track && !decks[i]?.playing);
  return (
    <section className="ant-panel ant-next" aria-label="Next track">
      <div className="text2" style={{ fontSize: 12, margin: "0 0 2px" }}>Next track, for right now ({INTENTS.find((x) => x.id === intent)?.label.toLowerCase()}). Model estimates; advisory only.</div>
      {a.next.length > 0 ? <ol>
        {a.next.map((n) => <li key={n.id} className="row">
          <span className="grow"><b>{n.title}</b>{n.artist && <span className="muted"> · {n.artist}</span>}<br />
            <span className="text2" style={{ fontSize: 12 }}>{n.reason}; surprise {pct(n.surprise)}, clash risk {pct(n.risk)}, {n.rate >= 1 ? "+" : ""}{((n.rate - 1) * 100).toFixed(1)}% tempo</span></span>
          <button className="btn small" disabled={free == null} title={free == null ? "No free deck" : `Load to deck ${free + 1}`}
            onClick={() => free != null && load(free, n.id)}>{free == null ? "No free deck" : `Load to ${free + 1}`}</button>
        </li>)}
      </ol> : <p className="muted" style={{ fontSize: 12, margin: 0 }}>No ranked suggestions yet: play a deck. Tracks need analysis v2, a reachable tempo and a compatible key.</p>}
      {a.too_risky > 0 && <p className="muted" style={{ fontSize: 12, margin: "4px 0 0" }}>{a.too_risky} mixable tracks left out: no entry in the next three phrases clears the clash-risk check.</p>}
      {a.not_analysed > 0 && <p className="muted" style={{ fontSize: 12, margin: "4px 0 0" }}>{a.not_analysed} tracks not analysed for Anticipation (re-analysis adds the data); they are never ranked.</p>}
    </section>
  );
}
