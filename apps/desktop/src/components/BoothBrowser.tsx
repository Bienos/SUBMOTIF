import { useEffect, useMemo, useState } from "react";
import { api, Crate, DeckView, errText, fmtTime, Match, Placement, TrackSummary } from "../api";
import { useApp } from "../ctx";

const REL: Record<string, string> = { same: "same key", adjacent: "next key", relative: "relative key", diagonal: "energy shift", distant: "key clash", unknown: "key ?" };

/** Track browser under the decks: library, crates or the planned set in order, with "mixes next"
 *  suggestions for the playing deck. Rows drag onto any deck; buttons load directly (ADR-068). */
export function BoothBrowser({ decks, n, colors }: { decks: (DeckView | undefined)[]; n: number; colors: string[] }) {
  const { notify, libraryVersion, go } = useApp();
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [crates, setCrates] = useState<Crate[]>([]);
  const [src, setSrc] = useState<string>(() => localStorage.getItem("booth.setProject") ? "set" : "all");
  const [setInfo, setSetInfo] = useState<{ name: string; placements: Placement[] } | null>(null);
  const [q, setQ] = useState("");
  const [next, setNext] = useState<Match[] | null>(null);
  const [open, setOpen] = useState(() => localStorage.getItem("booth.browser") !== "closed");
  useEffect(() => { api.listTracks("").then((t) => setTracks(t.filter((x) => x.status === "ready" && !x.stem_of))).catch(() => {}); api.listCrates().then(setCrates).catch(() => {}); }, [libraryVersion]);
  useEffect(() => {
    const pid = localStorage.getItem("booth.setProject");
    if (!pid) return;
    api.getProject(pid).then((p) => setSetInfo({ name: p.snapshot.name, placements: p.snapshot.placements })).catch(() => { localStorage.removeItem("booth.setProject"); setSetInfo(null); });
  }, []);

  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  // seed for suggestions: the master deck if one is playing, else any playing deck
  const live = decks.slice(0, n).map((d, i) => ({ d, i })).filter((x) => x.d?.has_track && x.d.playing);
  const seed = live.find((x) => x.d!.is_master) ?? live[0];
  const seedId = seed?.d?.asset_id ?? null;
  const seedBpm = seed?.d?.bpm ?? null;
  useEffect(() => {
    if (!seedId) { setNext(null); return; }
    const t = byId.get(seedId);
    api.discover({ target_bpm: seedBpm ?? t?.bpm ?? undefined, max_rate_change: 0.06, harmonic_with: t?.camelot ?? undefined, grid_qualified_only: false })
      .then((m) => setNext(m.filter((x) => x.id !== seedId && !decks.some((d) => d?.asset_id === x.id)).slice(0, 6))).catch(() => setNext(null));
  }, [seedId, Math.round((seedBpm ?? 0) * 10), byId.size]);

  const freeDeck = (): number => {
    const order = Array.from({ length: n }, (_, i) => i);
    return order.find((i) => !decks[i]?.has_track) ?? order.find((i) => !decks[i]?.playing) ?? (seed ? (seed.i + 1) % n : 0);
  };
  const load = (deck: number, id: string) => api.loadDeck(deck, id).then(() => notify(`Deck ${deck + 1}: ${byId.get(id)?.title ?? "loaded"}`)).catch((e) => notify(errText(e), "err"));

  const rows: TrackSummary[] = useMemo(() => {
    let v: TrackSummary[];
    if (src === "set" && setInfo) v = setInfo.placements.map((p) => byId.get(p.asset_id)).filter((t): t is TrackSummary => !!t);
    else if (src.startsWith("crate:")) { const c = crates.find((x) => `crate:${x.id}` === src); v = (c?.members ?? []).map((id) => byId.get(id)).filter((t): t is TrackSummary => !!t); }
    else v = tracks;
    const s = q.trim().toLowerCase();
    return s ? v.filter((t) => `${t.title} ${t.artist ?? ""}`.toLowerCase().includes(s)) : v;
  }, [src, setInfo, crates, tracks, byId, q]);
  const onDeck = (id: string) => decks.slice(0, n).findIndex((d) => d?.asset_id === id);

  const row = (t: TrackSummary, i: number | null, extra?: React.ReactNode) => {
    const deck = onDeck(t.id);
    const rate = seedBpm && t.bpm ? seedBpm / t.bpm - 1 : null;
    return <tr key={`${t.id}-${i}`} draggable onDragStart={(e) => e.dataTransfer.setData("text/submotif-asset", t.id)} className={deck >= 0 ? "ondeck" : ""}>
      {i != null && <td className="num muted" style={{ width: 28 }}>{i + 1}</td>}
      <td title={t.title}>{deck >= 0 && <span className="deckpip" style={{ background: colors[deck] }} title={`On deck ${deck + 1}`} />}<b>{t.title}</b> <span className="text2">{t.artist ?? ""}</span></td>
      <td className="num">{t.bpm?.toFixed(1) ?? "–"}</td>
      <td className="num">{t.camelot ?? "–"}</td>
      <td className="num">{fmtTime(t.duration_s)}</td>
      <td className="num muted" title="Tempo change needed to match the playing deck">{rate != null ? `${rate >= 0 ? "+" : ""}${(rate * 100).toFixed(1)}%` : ""}</td>
      {extra ?? <td />}
      <td className="loadbtns">{Array.from({ length: n }, (_, k) => <button key={k} className="btn small" style={{ borderColor: colors[k] }} aria-label={`Load ${t.title} on deck ${k + 1}`} disabled={decks[k]?.playing} title={decks[k]?.playing ? "Deck is playing" : `Load on deck ${k + 1}`} onClick={() => load(k, t.id)}>{k + 1}</button>)}</td>
    </tr>;
  };

  return (
    <section className={`booth-browser${open ? "" : " closed"}`} aria-label="Track browser">
      <div className="row bb-head">
        <button className="btn small" aria-expanded={open} onClick={() => { setOpen(!open); localStorage.setItem("booth.browser", open ? "closed" : "open"); }}>{open ? "▾" : "▸"} Browser</button>
        {open && <>
          <div className="seg" role="group" aria-label="Browser source">
            {setInfo && <button aria-pressed={src === "set"} onClick={() => setSrc("set")} title={setInfo.name}>Your set</button>}
            <button aria-pressed={src === "all"} onClick={() => setSrc("all")}>All tracks</button>
            {crates.map((c) => <button key={c.id} aria-pressed={src === `crate:${c.id}`} onClick={() => setSrc(`crate:${c.id}`)}>{c.name}</button>)}
          </div>
          <input type="search" aria-label="Search tracks in the browser" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
          <span className="muted">Drag a row onto a deck, or press a deck number.</span>
        </>}
      </div>
      {open && <div className="bb-body">
        <div className="bb-list">
          {tracks.length === 0 ? <div className="empty">No analysed tracks yet. <button className="linkbtn" onClick={() => go("get")}>Get music →</button></div> :
            <table className="data compact"><thead><tr>{src === "set" && <th>#</th>}<th>Track</th><th>BPM</th><th>Key</th><th>Time</th><th>Δ tempo</th><th /><th>Load</th></tr></thead>
              <tbody>{rows.map((t, i) => row(t, src === "set" ? i : null))}</tbody></table>}
        </div>
        <aside className="bb-next" aria-label="Mixes next">
          <h3 style={{ marginTop: 0 }}>Mixes next</h3>
          {!seedId ? <p className="muted">Play a deck to see what mixes into it: tempo within 6 %, no key clash.</p>
            : !next?.length ? <p className="muted">Nothing in your library mixes into this track within 6 %.</p>
            : <ul className="nextlist">{next.map((m) => { const t = byId.get(m.id); return <li key={m.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/submotif-asset", m.id)}>
              <div className="grow"><b>{m.title}</b><div className="muted">{m.bpm?.toFixed(1)} BPM · {t?.camelot ?? "?"} · {REL[m.key_relation] ?? m.key_relation} · {m.rate != null ? `${((m.rate - 1) * 100).toFixed(1)}%` : ""}</div></div>
              <button className="btn small primary" onClick={() => load(freeDeck(), m.id)} title={`Load on deck ${freeDeck() + 1}`}>Load {freeDeck() + 1}</button></li>; })}</ul>}
        </aside>
      </div>}
    </section>
  );
}
