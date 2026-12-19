// Small stroke icon set (24×24, currentColor). Decorative: always aria-hidden; the label is the text beside it.
const P: Record<string, string> = {
  home: "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 19h14",
  library: "M5 4v16M9 4v16M13 5l4 15M17 4l3 .5",
  compass: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm3.5 5.5-2 5-5 2 2-5 5-2Z",
  wand: "M5 19 15 9m2-5v3m-1.5-1.5h3M19 11v2m-1-1h2M10 4v2M9 5h2",
  flask: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9",
  decks: "M7 12a4 4 0 1 0 0 .01M17 12a4 4 0 1 0 0 .01M7 12h.01M17 12h.01M2 5h20v14H2z",
  book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Zm0 14a2 2 0 0 1 2-2h13",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 4.5 1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.6.9L15 20h-4l-.5-1.7a7 7 0 0 1-1.6-.9l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-1.9L5 10.3l2-3.4 1.9.7a7 7 0 0 1 1.6-.9L11 5h4l.5 1.7a7 7 0 0 1 1.6.9l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 2Z",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6",
  folder: "M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6Z",
  cloud: "M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9H7Z",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9Z",
  play: "M8 5v14l11-7L8 5Z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4 4",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  wave: "M2 12h2l2-6 3 12 3-14 3 16 3-10 2 4h2",
  list: "M8 6h12M8 12h12M8 18h8M4 6h.01M4 12h.01M4 18h.01",
};
export function Icon({ name, size = 22 }: { name: keyof typeof P | string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d={P[name] ?? P.spark} /></svg>;
}
