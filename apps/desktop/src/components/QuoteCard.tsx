import { useRef, useState } from "react";
import { api, errText, GoogleStatus, MusicQuote } from "../api";
import { useApp } from "../ctx";

/** A priced request (new take or edit). Generating needs an explicit press; the request id is made once per card,
 *  so a double click buys once. */
export function QuoteCard({ q, g, projectId, onJob, children }: {
  q: MusicQuote; g: GoogleStatus | null; projectId: string | null; onJob: () => void; children?: React.ReactNode;
}) {
  const { notify } = useApp();
  const [sending, setSending] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  const left = g ? g.budget_usd - g.session_spent_usd : 0;
  const allowed = !!g?.music_allowed && (!q.editable || !!g?.edit_allowed);
  const go = async () => {
    setSending(true);
    try { await api.musicGenerate(q.quote_id, requestId.current, projectId); notify("Making the take in the background. It appears under Generated takes.", "ok"); onJob(); }
    catch (e) { notify(errText(e), "err"); setSending(false); }
  };
  return (
    <div className="panel" style={{ marginTop: 8 }} aria-label={q.parent_id ? "Edit draft" : "New take draft"}>
      <dl className="kv">
        <dt>Model</dt><dd>{q.model}</dd>
        {q.parent_id ? <><dt>Edit</dt><dd>a new version of the take; the original stays</dd></>
          : <><dt>Asks for</dt><dd>about {q.seconds.toFixed(0)} s ({q.brief.bars} usable bars + margin at {q.brief.bpm.toFixed(0)} BPM)</dd></>}
        <dt>Exact text sent</dt><dd className="text2">{q.prompt}</dd>
        <dt>What leaves this computer</dt><dd className="text2">{q.sends}</dd>
        <dt>Price</dt><dd>US${q.price_usd.toFixed(2)} if a take is returned (blocked requests are not billed)</dd>
      </dl>
      {children}
      {!allowed
        ? <div className="notice warn">{q.editable && g?.music_allowed ? "Editable takes are off." : "New music is off."} Set it up in Settings → Talk and generated music.</div>
        : <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" disabled={sending || left < q.price_usd - 1e-9} onClick={go}>{sending ? "Sending…" : `Generate for US$${q.price_usd.toFixed(2)}`}</button>
            <span className="muted">Budget left this session: US${Math.max(0, left).toFixed(2)}. The result is checked before you can use it.</span>
          </div>}
    </div>
  );
}
