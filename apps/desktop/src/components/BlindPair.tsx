import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { api, errText } from "../api";
import { useApp } from "../ctx";
import { Coverage, cover, NO_COVERAGE } from "../landingChoice";

export interface PairItem { id: string; cache_key: string }
export type Choice = "first" | "second" | "both" | "neither" | "unsure";

/** Blind A/B listening: the order is shuffled per mount, both takes must be played before choosing, and the
 *  choice is mapped back to variant ids by id (never by position). Nothing is committed or stored here. */
export function BlindPair({ items, startS, question, master, onChoose, reveal, objective, onObjective, factual, mustHear }: {
  items: [PairItem, PairItem]; startS: number; question: string; master: boolean;
  /** assessed questions (ADR-115): seconds into the takes that differ. A take counts as heard only once the native
   *  preview position has run through this interval without a stop or a jump; pressing play is not enough. */
  mustHear?: [number, number];
  /** the question has a right answer: offer only Take 1, Take 2 and Not sure (no "Both work"/"Neither") */
  factual?: boolean;
  /** optional first step with a correct answer (notice); the preference is asked afterwards */
  objective?: { text: string; answer: string }; onObjective?: (variantId: string | null, correct: boolean | null) => void;
  onChoose?: (variantId: string | null, choice: Choice) => void; reveal: (order: [string, string], chosen: string | null, choice: Choice) => ReactNode;
}) {
  const { notify } = useApp();
  const order = useMemo<[PairItem, PairItem]>(() => (Math.random() < 0.5 ? items : [items[1], items[0]]), [items[0].cache_key, items[1].cache_key]);
  const [heard, setHeard] = useState<[boolean, boolean]>([false, false]);
  const [obj, setObj] = useState<{ chosen: string | null; correct: boolean | null } | null>(null);
  const [done, setDone] = useState<{ chosen: string | null; choice: Choice } | null>(null);
  // a new pair of renders or another output route is a new trial (ADR-114)
  const [current, setCurrent] = useState<0 | 1 | null>(null);
  const cov = useRef<[Coverage, Coverage]>([NO_COVERAGE, NO_COVERAGE]);
  useEffect(() => { setHeard([false, false]); setObj(null); setDone(null); setCurrent(null); cov.current = [NO_COVERAGE, NO_COVERAGE]; }, [items[0].cache_key, items[1].cache_key, master]);
  const play = (i: 0 | 1) => api.audition(order[i].cache_key, master, startS).then(() => {
    if (!mustHear) { setHeard((h) => (i === 0 ? [true, h[1]] : [h[0], true])); return; }
    cov.current[i] = cov.current[i].heard ? cov.current[i] : NO_COVERAGE; setCurrent(i);
  }).catch((e) => notify(errText(e), "err"));
  useEffect(() => {
    if (current == null || !mustHear) return;
    const iv = setInterval(async () => {
      try {
        const t = await api.telemetry();
        // a change that runs to the very end of the take: the last 150 ms may end with the buffer rather than be reported
        const end = t.preview_duration_s ? Math.min(mustHear[1], t.preview_duration_s - 0.15) : mustHear[1];
        const c = cover(cov.current[current], !!t.preview_playing, t.preview_position_s ?? NaN, [Math.min(mustHear[0], end), end]);
        cov.current[current] = c;
        if (c.heard) { setHeard((h) => (current === 0 ? [true, h[1]] : [h[0], true])); setCurrent(null); }
        else if (!t.preview_playing) setCurrent(null);
      } catch { /* telemetry unavailable: the take simply does not count yet */ }
    }, 100);
    return () => clearInterval(iv);
  }, [current, mustHear?.[0], mustHear?.[1]]);
  const stopAll = () => { api.auditionStop(); setCurrent(null); };
  const pick = (choice: Choice) => {
    const chosen = choice === "first" ? order[0].id : choice === "second" ? order[1].id : null;
    setDone({ chosen, choice }); onChoose?.(chosen, choice);
  };
  const both = heard[0] && heard[1];
  const objPick = (c: "first" | "second" | "unsure") => {
    const chosen = c === "first" ? order[0].id : c === "second" ? order[1].id : null;
    const r = { chosen, correct: chosen == null ? null : chosen === objective!.answer };
    setObj(r); onObjective?.(chosen, r.correct);
  };
  return (
    <div role="group" aria-label="Blind comparison">
      <div className="row">
        {([0, 1] as const).map((i) => <button key={i} className="btn" onClick={() => play(i)}>▶ Play take {i + 1}{heard[i] ? " ✓" : ""}</button>)}
        <button className="btn" onClick={stopAll}>■ Stop</button>
      </div>
      {objective && !obj && !done && <>
        <p style={{ margin: "8px 0 4px" }}>{objective.text}</p>
        <div className="row" role="group" aria-label="Which take">
          {([["first", "Take 1"], ["second", "Take 2"], ["unsure", "Not sure"]] as ["first" | "second" | "unsure", string][]).map(([c, l]) => <button key={c} className="btn small" disabled={!both} onClick={() => objPick(c)}>{l}</button>)}
        </div>
        {!both && <p className="muted" style={{ margin: "4px 0 0" }}>{mustHear ? `Play both takes through ${fmt(mustHear[1])} to answer (the part that differs is ${fmt(mustHear[0])}–${fmt(mustHear[1])}).` : "Play both takes to answer."}</p>}
      </>}
      {obj && !done && <p className="muted" role="status" style={{ margin: "8px 0 0" }}>Noted{obj.correct == null ? ": not sure" : ""}. The answer comes after your preference, so it can't steer it. You can replay either take.</p>}
      {(!objective || obj) && !done && <>
        <p style={{ margin: "8px 0 4px" }}>{question}</p>
        <div className="row" role="group" aria-label="Your choice">
          {((factual ? [["first", "Take 1"], ["second", "Take 2"], ["unsure", "Not sure"]] : [["first", "Take 1"], ["second", "Take 2"], ["both", "Both work"], ["neither", "Neither"], ["unsure", "Not sure"]]) as [Choice, string][]).map(([c, l]) =>
            <button key={c} className="btn small" disabled={!both} onClick={() => pick(c)}>{l}</button>)}
        </div>
        {!both && <p className="muted" style={{ margin: "4px 0 0" }}>{mustHear ? `Play both takes through ${fmt(mustHear[1])} to choose (the part that differs is ${fmt(mustHear[0])}–${fmt(mustHear[1])}).` : "Play both takes to choose."}</p>}
      </>}
      {done && <div style={{ marginTop: 8 }}>{reveal([order[0].id, order[1].id], done.chosen, done.choice)}</div>}
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
