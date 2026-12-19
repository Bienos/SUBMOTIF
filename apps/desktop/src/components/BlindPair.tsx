import { ReactNode, useMemo, useState } from "react";
import { api, errText } from "../api";
import { useApp } from "../ctx";

export interface PairItem { id: string; cache_key: string }
export type Choice = "first" | "second" | "both" | "neither" | "unsure";

/** Blind A/B listening: the order is shuffled per mount, both takes must be played before choosing, and the
 *  choice is mapped back to variant ids by id (never by position). Nothing is committed or stored here. */
export function BlindPair({ items, startS, question, master, onChoose, reveal }: {
  items: [PairItem, PairItem]; startS: number; question: string; master: boolean;
  onChoose?: (variantId: string | null, choice: Choice) => void; reveal: (order: [string, string], chosen: string | null, choice: Choice) => ReactNode;
}) {
  const { notify } = useApp();
  const order = useMemo<[PairItem, PairItem]>(() => (Math.random() < 0.5 ? items : [items[1], items[0]]), [items[0].cache_key, items[1].cache_key]);
  const [heard, setHeard] = useState<[boolean, boolean]>([false, false]);
  const [done, setDone] = useState<{ chosen: string | null; choice: Choice } | null>(null);
  const play = (i: 0 | 1) => api.audition(order[i].cache_key, master, startS).then(() => setHeard((h) => (i === 0 ? [true, h[1]] : [h[0], true]))).catch((e) => notify(errText(e), "err"));
  const pick = (choice: Choice) => {
    const chosen = choice === "first" ? order[0].id : choice === "second" ? order[1].id : null;
    setDone({ chosen, choice }); onChoose?.(chosen, choice);
  };
  const both = heard[0] && heard[1];
  return (
    <div role="group" aria-label="Blind comparison">
      <div className="row">
        {([0, 1] as const).map((i) => <button key={i} className="btn" onClick={() => play(i)}>▶ Play take {i + 1}{heard[i] ? " ✓" : ""}</button>)}
        <button className="btn" onClick={() => api.auditionStop()}>■ Stop</button>
      </div>
      {!done && <>
        <p style={{ margin: "8px 0 4px" }}>{question}</p>
        <div className="row" role="group" aria-label="Your choice">
          {([["first", "Take 1"], ["second", "Take 2"], ["both", "Both work"], ["neither", "Neither"], ["unsure", "Not sure"]] as [Choice, string][]).map(([c, l]) =>
            <button key={c} className="btn small" disabled={!both} onClick={() => pick(c)}>{l}</button>)}
        </div>
        {!both && <p className="muted" style={{ margin: "4px 0 0" }}>Play both takes to choose.</p>}
      </>}
      {done && <div style={{ marginTop: 8 }}>{reveal([order[0].id, order[1].id], done.chosen, done.choice)}</div>}
    </div>
  );
}
