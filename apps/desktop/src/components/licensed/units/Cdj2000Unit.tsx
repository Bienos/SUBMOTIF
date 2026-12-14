// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) CDJ-2000NXS2 multi player top panel.
// Geometry: measured from the official top-down product render (pioneerdj.com product page), scaled to the published
// 320 mm (W) × 414.4 mm (D) size from the operating instructions; part names follow the manual's "Control panel"
// drawing; colours sampled from the same render. No manufacturer logos are drawn. Enabled controls drive the engine;
// controls SUBMOTIF cannot honour stay drawn but disabled with the reason.
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, DeckView, errText, fmtTime, TrackDetail, TransportCmd } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { NA, type PlayerProps } from "./common";

// Hot-cue frame colours as printed around the reference pads (A/E … D/H); both banks share the pad frames.
const PAD = ["#f21a1a", "#43e0e8", "#f2ea1a", "#2a8cf0"];
const RANGES = [6, 10, 16, 100]; // ±6 / ±10 / ±16 / WIDE (±100 %)

const W = 320, H = 414.4;
const JX = 160, JY = 269.6; // jog centre
const LEG = "#dedede", LIME = "#c6f03c", ORANGE = "#f58147";

// Unit-specific paints (ids prefixed nxs2-).
const BG = `<defs>
<linearGradient id="nxs2-lcol" x1="0" y1="0" x2=".25" y2="1"><stop stop-color="#8e8e8e"/><stop offset=".2" stop-color="#6c6c6c"/><stop offset=".42" stop-color="#474747"/><stop offset=".68" stop-color="#232323"/><stop offset="1" stop-color="#0f0f0f"/></linearGradient>
<linearGradient id="nxs2-rcol" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2e2e2e"/><stop offset=".3" stop-color="#1f1f1f"/><stop offset=".5" stop-color="#131313"/><stop offset=".85" stop-color="#1e1e1e"/><stop offset="1" stop-color="#202020"/></linearGradient>
<radialGradient id="nxs2-main" gradientUnits="userSpaceOnUse" cx="45" cy="138" r="150" gradientTransform="translate(45 138) scale(1 .75) translate(-45 -138)"><stop stop-color="#bcbcbc"/><stop offset=".18" stop-color="#a0a0a0"/><stop offset=".37" stop-color="#707070"/><stop offset=".55" stop-color="#303030"/><stop offset=".75" stop-color="#121212"/><stop offset="1" stop-color="#080808"/></radialGradient>
<pattern id="nxs2-brush" width="3.1" height="40" patternUnits="userSpaceOnUse"><rect width="3.1" height="40" fill="none"/><path d="M.3 0V40" stroke="#fff" stroke-opacity=".05" stroke-width=".25"/><path d="M1.4 0V40" stroke="#000" stroke-opacity=".12" stroke-width=".35"/><path d="M2.3 0V40" stroke="#fff" stroke-opacity=".03" stroke-width=".2"/></pattern>
<linearGradient id="nxs2-mod" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#c2c2c2"/><stop offset=".14" stop-color="#7a7a7a"/><stop offset=".45" stop-color="#333333"/><stop offset=".7" stop-color="#101010"/><stop offset="1" stop-color="#000"/></linearGradient>
<linearGradient id="nxs2-cap" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#555"/><stop offset=".4" stop-color="#2a2a2a"/><stop offset="1" stop-color="#050505"/></linearGradient>
<linearGradient id="nxs2-inset" x1="0" y1="0" x2=".3" y2="1"><stop stop-color="#b4b4b4"/><stop offset=".18" stop-color="#7c7c7c"/><stop offset=".4" stop-color="#484848"/><stop offset=".7" stop-color="#2a2a2a"/><stop offset="1" stop-color="#1d1d1d"/></linearGradient>
<linearGradient id="nxs2-front" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8a8a8a"/><stop offset=".15" stop-color="#6e6e6e"/><stop offset=".42" stop-color="#1a1a1a"/><stop offset="1" stop-color="#050505"/></linearGradient>
<linearGradient id="nxs2-slope" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#a8a8a8"/><stop offset=".25" stop-color="#5a5a5a"/><stop offset=".55" stop-color="#1c1c1c"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
<linearGradient id="nxs2-key" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a3a3a"/><stop offset=".5" stop-color="#262626"/><stop offset="1" stop-color="#1a1a1a"/></linearGradient>
<linearGradient id="nxs2-pad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#484848"/><stop offset="1" stop-color="#383838"/></linearGradient>
<linearGradient id="nxs2-podkey" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3c3c3c"/><stop offset=".45" stop-color="#262626"/><stop offset="1" stop-color="#151515"/></linearGradient>
<linearGradient id="nxs2-cone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#262626"/><stop offset=".25" stop-color="#c4c4c4"/><stop offset=".42" stop-color="#3a3a3a"/><stop offset=".58" stop-color="#e4e4e4"/><stop offset=".78" stop-color="#383838"/><stop offset="1" stop-color="#9a9a9a"/></linearGradient>
<linearGradient id="nxs2-bigcone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8a8a8a"/><stop offset=".22" stop-color="#f4f4f4"/><stop offset=".42" stop-color="#8c8c8c"/><stop offset=".6" stop-color="#e8e8e8"/><stop offset=".8" stop-color="#7a7a7a"/><stop offset="1" stop-color="#d0d0d0"/></linearGradient>
<radialGradient id="nxs2-dark" cx="38%" cy="30%" r="75%"><stop stop-color="#5a5a5a"/><stop offset=".35" stop-color="#1c1c1c"/><stop offset="1" stop-color="#050505"/></radialGradient>
<radialGradient id="nxs2-orange" cx="40%" cy="38%" r="70%"><stop stop-color="#ffe070"/><stop offset=".45" stop-color="#ffb050"/><stop offset="1" stop-color="#f07028"/></radialGradient>
<radialGradient id="nxs2-orangedim" cx="40%" cy="38%" r="70%"><stop stop-color="#b8844a"/><stop offset=".5" stop-color="#8e5a2e"/><stop offset="1" stop-color="#6a3a1a"/></radialGradient>
<linearGradient id="nxs2-rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f6f6f6"/><stop offset=".3" stop-color="#9a9a9a"/><stop offset=".5" stop-color="#5a5a5a"/><stop offset=".7" stop-color="#d8d8d8"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
<linearGradient id="nxs2-ring" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#4c4c4c"/><stop offset=".45" stop-color="#333"/><stop offset="1" stop-color="#262626"/></linearGradient>
<radialGradient id="nxs2-dimple" cx="42%" cy="38%" r="62%"><stop stop-color="#1e1e1e"/><stop offset=".65" stop-color="#2a2a2a"/><stop offset="1" stop-color="#474747"/></radialGradient>
<radialGradient id="nxs2-platter" cx="50%" cy="50%" r="50%"><stop stop-color="#0c0c0c"/><stop offset=".9" stop-color="#0a0a0a"/><stop offset="1" stop-color="#141414"/></radialGradient>
<linearGradient id="nxs2-sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="nxs2-fcap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".2" stop-color="#3a3a3a"/><stop offset=".35" stop-color="#2a2a2a"/><stop offset=".5" stop-color="#4a4a4a"/><stop offset=".75" stop-color="#262626"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="nxs2-lever" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6a6a6a"/><stop offset=".5" stop-color="#4a4a4a"/><stop offset="1" stop-color="#2a2a2a"/></linearGradient>
</defs>`;

const T = (x: number, y: number, s: string, size = 2.9, fill = LEG, weight = 500, anchor: "start" | "middle" | "end" = "middle") =>
  <Label x={x} y={y} size={size} fill={fill} weight={weight} anchor={anchor}>{s}</Label>;

/** Static, non-interactive artwork of the panel (body, module, printed legends and housings). */
function Panel() {
  const pads = [103, 128, 153, 178];
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* side columns, main panel, front lip */}
      <rect x={0} y={404} width={318.5} height={10.4} rx={2} fill="#343434" />
      <path d="M70 414.4L76 402.6Q76.8 401.4 78.4 401.4H241.6Q243.2 401.4 244 402.6L250 414.4Z" fill="#0b0b0b" stroke="#2c2c2c" strokeWidth={0.5} />
      <rect x={0} y={17} width={45.2} height={391} rx={3} fill="url(#nxs2-lcol)" stroke="#0a0a0a" strokeWidth={0.4} />
      <rect x={275.4} y={17} width={44.6} height={391} rx={3} fill="url(#nxs2-rcol)" stroke="#0a0a0a" strokeWidth={0.4} />
      <rect x={286} y={14} width={20.5} height={4} rx={0.8} fill="#141414" stroke="#2e2e2e" strokeWidth={0.3} />
      <rect x={45.2} y={138.5} width={230.2} height={268} fill="#070707" />
      <rect x={45.2} y={138.5} width={230.2} height={268} rx={1.5} fill="url(#nxs2-main)" />
      <rect x={45.2} y={138.5} width={230.2} height={268} fill="url(#nxs2-brush)" />
      <path d="M45.2 139H275.4" stroke="#c8c8c8" strokeWidth={0.4} opacity={0.6} />

      {/* screen module */}
      <rect x={45.2} y={0} width={230.2} height={138.5} fill="#050505" />
      <rect x={45.6} y={0.2} width={229.4} height={8.2} rx={1} fill="url(#nxs2-cap)" />
      <rect x={45.6} y={8.4} width={229.4} height={122.4} fill="url(#nxs2-mod)" />
      <path d="M45.6 8.6H275" stroke="#d0d0d0" strokeWidth={0.4} opacity={0.5} />
      <rect x={47.3} y={9.8} width={31.4} height={118.8} rx={0.8} fill="url(#nxs2-inset)" stroke="#0c0c0c" strokeWidth={0.5} />
      <rect x={45.6} y={130.8} width={229.4} height={0.9} fill="#020202" />
      <rect x={45.6} y={131.6} width={229.4} height={6.3} fill="url(#nxs2-front)" />
      <path d="M45.6 137.8H275" stroke="#1a1a1a" strokeWidth={0.7} />
      {/* screen bezel */}
      <rect x={78.7} y={31.4} width={162} height={97.8} rx={0.8} fill="#000" stroke="#151515" strokeWidth={0.5} />
      <path d="M79 31.6V121" stroke="#a8a8a8" strokeWidth={0.5} opacity={0.8} />
      <path d="M79.6 129L86 121.8H240.4V129Z" fill="url(#nxs2-slope)" />
      <rect x={82.4} y={36.3} width={151.8} height={83.4} fill="#000" stroke="#1c1c1c" strokeWidth={0.4} />
      {/* rotary pod */}
      <circle cx={258.5} cy={63.7} r={19} fill="#101010" stroke="#2e2e2e" strokeWidth={0.6} />
      <rect x={242.2} y={31.6} width={32.4} height={70} rx={3} fill="#101010" stroke="#2e2e2e" strokeWidth={0.6} />
      <circle cx={258.5} cy={63.7} r={18.7} fill="#101010" />
      <rect x={242.5} y={31.9} width={31.8} height={69.4} rx={2.8} fill="#101010" />
      <circle cx={258.5} cy={63.7} r={17.4} fill="url(#nxs2-dark)" stroke="#2a2a2a" strokeWidth={0.4} />
      <circle cx={258.5} cy={63.7} r={11.8} fill="#0a0a0a" />

      {/* source column legends and links */}
      {[25.4, 40.4, 55.4, 70.4].map((y) => <path key={y} d={`M62.1 ${y}v4.6`} stroke="#d8d8d8" strokeWidth={0.45} />)}
      <rect x={52.5} y={96.6} width={0.9} height={0.9} fill={LEG} />
      {T(52.6, 100.9, "TIME", 2.8)}{T(52.6, 103.7, "MODE", 2.8)}
      <rect x={70.6} y={96.8} width={3.2} height={0.7} fill={LEG} />
      {T(72.2, 100.9, "AUTO", 2.8)}{T(72.2, 103.7, "CUE", 2.8)}
      {T(62.4, 126, "QUANTIZE", 2.8)}
      {/* screen-key legends */}
      {([[106.3, "SEARCH"], [177.9, "LINK INFO"], [213.8, "UTILITY"]] as [number, string][]).map(([x, s]) => (
        <g key={s}><rect x={x - s.length * 0.98 - 3.2} y={13.3} width={2.6} height={0.7} fill={LEG} />{T(x + 1.4, 14.7, s, 3.1)}</g>
      ))}
      {/* pod legends */}
      <path d="M247.2 24.4h3.3a1.1 1.1 0 0 0 0-2.2h-3.3M248.4 21.2l-1.2 1-1.2-1" stroke={LEG} strokeWidth={0.4} fill="none" transform="translate(1 0)" />
      {T(249.5, 29, "BACK", 2.8)}
      {T(264.3, 26.2, "TAG TRACK", 2.8)}{T(264.3, 28.9, "/ REMOVE", 2.8)}
      <rect x={242.6} y={99.2} width={0.8} height={0.8} fill={LEG} />
      {T(251.4, 100.8, "TRACK FILTER", 2.35)}
      <rect x={245} y={102.3} width={2.6} height={0.6} fill={LEG} />
      {T(251.4, 103.5, "EDIT", 2.4)}
      {T(267.4, 100.8, "SHORT", 2.6)}{T(267.4, 103.5, "CUT", 2.6)}
      <text x={257.6} y={121.2} fontSize={2.7} fontStyle="italic" fill="#c8c8c8" textAnchor="middle" fontWeight={600}>MP3/AAC/WAV</text>
      <text x={257.6} y={124.8} fontSize={2.7} fontStyle="italic" fill="#c8c8c8" textAnchor="middle" fontWeight={600}>AIFF/FLAC/ALAC</text>

      {/* left column: USB, SD, legends */}
      <rect x={5.3} y={23.3} width={20.5} height={18.7} rx={1} fill="#1a1a1a" stroke="#e4f6fb" strokeWidth={0.7} />
      <rect x={6.6} y={24.6} width={17.9} height={14.2} rx={0.6} fill="url(#nxs2-key)" />
      <path d="M11.4 38.8a4.2 3 0 0 1 8.4 0Z" fill="#2a2a2a" />
      <rect x={33.8} y={18.8} width={1} height={3.4} fill="#e8e8e8" />
      <g stroke="#e8e8e8" strokeWidth={0.4} fill="none"><rect x={31.9} y={23.2} width={4.8} height={3.1} rx={0.3} /><path d="M30.9 27.1h6.8" /></g>
      <rect x={32.9} y={31.7} width={2.8} height={0.7} fill="#e8e8e8" />
      {T(34.3, 35.6, "USB", 3.6, "#f0f0f0")}{T(34.3, 39.1, "STOP", 3.6, "#f0f0f0")}
      {T(15.6, 46.5, "5V ⎓ 2.1A", 2.6, "#f0f0f0")}
      <g stroke="#f0f0f0" strokeWidth={0.35} fill="none"><path d="M12.6 49.7H19.6M15 49.7l1.2-1.3h1.2M16.4 49.7l1 1.2h1" /><path d="M19.2 49.1l.9.6-.9.6Z" fill="#f0f0f0" /></g>
      <circle cx={12.4} cy={49.7} r={0.6} fill="#f0f0f0" />
      <rect x={5.5} y={61} width={35} height={20} rx={1.2} fill="#1c1c1c" stroke="#101010" strokeWidth={0.5} />
      <rect x={6.6} y={62.1} width={32.8} height={14.6} rx={0.6} fill="url(#nxs2-key)" />
      <path d="M6.6 76.7H39.4" stroke="#0a0a0a" strokeWidth={0.5} />
      <rect x={11.5} y={78.6} width={23.2} height={1.1} rx={0.3} fill="#e6f8fc" />
      <path d="M19.3 84.2h2.6l1.4 1.4v3.6h-4Z" stroke="#f0f0f0" strokeWidth={0.35} fill="none" />
      <path d="M21.2 85.7l.6 1h-1.2Z" fill="#f0f0f0" />
      {T(29.4, 88.5, "SD", 3.7, "#f0f0f0")}
      {T(23, 101.9, "HOT  CUE", 3.5, "#f2f2f2")}
      {pads.slice(0, 3).map((y) => <path key={y} d={`M8.8 ${y + 13.8}v10.6M37.6 ${y + 13.8}v10.6`} stroke="#d8d8d8" strokeWidth={0.4} />)}
      <path d="M8.8 192v9.6M37.6 192v9.6" stroke="#d8d8d8" strokeWidth={0.4} />
      <rect x={11.2} y={199.6} width={0.8} height={0.8} fill="#e6e6e6" />
      <Label x={12.8} y={201.1} size={2.9} fill="#e6e6e6" anchor="start">CALL /</Label>
      <rect x={22.4} y={198.3} width={12.8} height={3.3} rx={0.6} fill="none" stroke="#d8d8d8" strokeWidth={0.3} />
      {T(28.8, 201.1, "DELETE", 2.8, "#e6e6e6")}
      <rect x={4} y={203} width={38.2} height={12.2} rx={6.1} fill="#1d1d1d" stroke="#333" strokeWidth={0.4} />
      <path d="M8.8 215.8V217.7H16.4M29.9 217.7H37.6V215.8" stroke="#d8d8d8" strokeWidth={0.4} fill="none" />
      {T(23.2, 218.9, "BANK", 3.7, "#e6e6e6")}
      {T(23.4, 227.6, "DIRECTION", 3.6, "#e6e6e6")}
      <rect x={9.2} y={229.8} width={16.8} height={18.7} rx={0.6} fill="#060606" stroke="#262626" strokeWidth={0.4} />
      {T(36.5, 232.6, "SLIP", 3.6, "#e6e6e6")}{T(36.5, 235.4, "REV", 3.6, "#e6e6e6")}
      {T(36.5, 240.8, "FWD", 3.6, "#e6e6e6")}
      {T(23.4, 266.6, "TRACK  SEARCH", 3.7, "#e6e6e6")}
      {T(23.4, 293.4, "SEARCH", 3.7, "#e6e6e6")}
      {[268.6, 295.2].map((y) => <rect key={y} x={4.4} y={y} width={37.4} height={15.4} rx={7.7} fill="#121212" stroke="#262626" strokeWidth={0.4} />)}
      {T(23.2, 368.2, "PLAY / PAUSE", 3.5, "#e6e6e6")}

      {/* main panel legends */}
      {T(59, 145, "IN/CUE", 3.6, "#eaeaea")}{T(84.6, 145, "OUT", 3.6, "#eaeaea")}{T(114.8, 145, "RELOOP/EXIT", 3.6, "#eaeaea")}
      {T(100.4, 151.2, "LOOP", 3.5, "#eaeaea")}
      <path d="M69 154.7H74.4M94.6 154.7H96.6" stroke="#d8d8d8" strokeWidth={0.45} />
      {([[58.9, 16.8, "IN ADJUST"], [84.3, 19.7, "OUT ADJUST"], [59, 21.6, "LOOP CUTTER"]] as [number, number, string][]).map(([x, w, s], i) => (
        <g key={s}><rect x={x - w / 2} y={i < 2 ? 164.8 : 186.2} width={w} height={3.7} rx={0.8} fill="#cacaca" />{T(x, i < 2 ? 167.6 : 189, s, 2.9, "#3a3a3a", 600)}</g>
      ))}
      <rect x={47.7} y={171.2} width={0.8} height={0.8} fill="#eaeaea" />
      {T(50.9, 173.1, "4", 3.7, "#eaeaea")}{T(53.5, 173.1, "/", 3.7, "#eaeaea")}
      <rect x={55.4} y={171.4} width={3} height={0.7} fill="#eaeaea" />
      {T(64.4, 173.1, "8BEAT", 3.7, "#eaeaea")}
      {T(59, 193.6, "SLIP", 3.7, "#eaeaea")}
      {T(216.5, 145.3, "CUE/LOOP", 3.6)}{T(216.5, 150.3, "CALL", 3.6)}
      {T(206.2, 163.6, "1/2X", 2.9)}{T(225.4, 163.6, "2X", 2.9)}
      <rect x={212} y={161.2} width={9} height={3.2} rx={0.6} fill="#cacaca" />
      {T(216.5, 163.6, "LOOP", 2.2, "#1a1a1a", 700)}
      <path d="M231.3 154.7H238M255.2 154.7H258.8" stroke="#bdbdbd" strokeWidth={0.45} />
      {T(246.7, 145.5, "DELETE", 3.7)}{T(265, 145.5, "MEMORY", 3.7)}
      {T(250.8, 170.6, "JOG ADJUST", 3.7)}
      {T(240.4, 191.9, "LIGHT", 2.1, "#bdbdbd")}{T(261.4, 191.9, "HEAVY", 2.1, "#bdbdbd")}
      <path d="M243.6 190.4l1-1.6M258.2 190.4l-1-1.6" stroke="#d0d0d0" strokeWidth={0.4} />
      {Array.from({ length: 9 }, (_, i) => -135 + i * 33.75).map((a) => {
        const r = 8.6, x = 251 + r * Math.sin((a * Math.PI) / 180), y = 182.1 - r * Math.cos((a * Math.PI) / 180);
        return <circle key={a} cx={x} cy={y} r={a === 0 ? 0.55 : 0.3} fill="#e0e0e0" />;
      })}
      {/* jog direction arrows */}
      <path d="M73 342.2Q81 354 92.8 361" stroke="#d8d8d8" strokeWidth={0.45} fill="none" />
      <path d="M94.8 362.2L90.4 361.6L92.1 359.6Z" fill="#d8d8d8" />
      <path d="M78.2 355.8H81.4" stroke="#d8d8d8" strokeWidth={0.4} />
      {T(79.8, 360.7, "REV", 3.5)}
      <path d="M247 342.2Q239 354 227.2 361" stroke="#d8d8d8" strokeWidth={0.45} fill="none" />
      <path d="M225.2 362.2L229.6 361.6L227.9 359.6Z" fill="#d8d8d8" />
      <path d="M238.2 355.8H241.4M239.8 354.2V357.4" stroke="#d8d8d8" strokeWidth={0.4} />
      {T(239.8, 360.7, "FWD", 3.5)}
      {T(264.9, 339.3, "TEMPO", 3.2)}{T(264.9, 342.5, "RESET", 3.2)}

      {/* right column legends */}
      <path d="M288.2 20.2a2.6 2.6 0 1 0 2.6 0M289.5 18.6v3.2" stroke="#e0e0e0" strokeWidth={0.45} fill="none" strokeLinecap="round" />
      <path d="M292.6 23.6H296V19.6" stroke="#e0e0e0" strokeWidth={0.45} fill="none" />
      {T(296.8, 30.8, "STANDBY", 2.7)}
      {T(296.8, 40.3, "DISC EJECT", 3.8)}
      <circle cx={296.8} cy={53.8} r={10.8} fill="#0a0a0a" stroke="#262626" strokeWidth={0.5} />
      {T(296.8, 100.6, "VINYL", 3.6)}{T(296.8, 103.8, "SPEED ADJUST", 3.6)}
      {T(296.8, 109.6, "TOUCH / BRAKE", 2.9)}
      {T(296.8, 136.6, "RELEASE / START", 2.9)}
      {[119.8, 147.4].map((cy) => [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map((a) => {
        const s = Math.sin((a * Math.PI) / 180), c = Math.cos((a * Math.PI) / 180);
        return <path key={`${cy}${a}`} d={`M${296.8 + 7.4 * s} ${cy - 7.4 * c}L${296.8 + 8.8 * s} ${cy - 8.8 * c}`} stroke="#e0e0e0" strokeWidth={0.35} />;
      }))}
      <path d="M286.4 125.8H289.8V130.4H292.4M301.2 125.8H303.6L307.2 130.4H309.6" stroke="#e0e0e0" strokeWidth={0.4} fill="none" />
      <path d="M285.4 159.2H288.8V154.4H291.4M300.6 159.2H302.8L306.4 154.4H308.6" stroke="#e0e0e0" strokeWidth={0.4} fill="none" />
      <rect x={277.5} y={165} width={38.7} height={18.4} rx={1.6} fill="#0c0c0c" stroke="#303030" strokeWidth={0.5} />
      {T(297.3, 192.3, "BEAT SYNC", 3.8)}
      <path d="M280.9 198.8V195.6H283" stroke={LEG} strokeWidth={0.6} fill="none" />
      <rect x={284} y={195.6} width={2.6} height={0.6} fill={LEG} />
      {T(300, 197.3, "INST. DOUBLES", 3.4)}
      <rect x={279.3} y={199.1} width={36.4} height={15.6} rx={7.8} fill="#141414" stroke="#2c2c2c" strokeWidth={0.4} />
      {T(296.7, 221.2, "TEMPO", 3.7)}
      {T(296.6, 225, "±6/±10/±16/WIDE", 3.0, "#cfcfcf")}
      {T(296.8, 244.8, "MASTER", 3.8)}{T(296.8, 248.5, "TEMPO", 3.7)}
      {/* tempo fader housing and scale */}
      <rect x={286.3} y={265.8} width={21.2} height={125.7} rx={2} fill="#151515" stroke="#080808" strokeWidth={0.8} />
      <rect x={287.4} y={267} width={19} height={123.3} rx={1.6} fill="#222" stroke="#333" strokeWidth={0.35} />
      {Array.from({ length: 51 }, (_, k) => {
        const y = 278.6 + k * 2, major = k % 5 === 0;
        return <path key={k} d={major ? `M288.1 ${y}H295.2M298.2 ${y}H305.6` : `M289.2 ${y}H295M298.4 ${y}H304.4`} stroke={major ? "#e6e6e6" : "#8a8a8a"} strokeWidth={major ? 0.4 : 0.25} />;
      })}
      {Array.from({ length: 49 }, (_, k) => 280.6 + k * 2).filter((y) => Math.abs(y - 328.6) > 1.5).map((y) => <circle key={y} cx={282.9} cy={y} r={0.3} fill="#d8d8d8" />)}
      <path d="M281.6 278.6H284.2M281.6 378.6H284.2M282.9 377.3V379.9" stroke="#e6e6e6" strokeWidth={0.4} />
      {T(283.6, 329.7, "0", 3.4)}
      {T(296.7, 387, "TEMPO", 3.7)}
      {T(296.6, 399.2, "MULTI PLAYER", 3.0, "#cfcfcf")}
      {T(296.6, 405.6, "CDJ-2000NXS2", 5.1, "#d2d2d2", 600)}
    </g>
  );
}

/** Dimpled jog ring, chrome edges and the on-jog display, drawn above SJog (pointer-transparent). */
function JogFace({ vinyl, rot, frac, cueRot }: { vinyl: boolean; rot: number; frac: number; cueRot: number | null }) {
  const at = (r: number, a: number) => [JX + r * Math.sin((a * Math.PI) / 180), JY - r * Math.cos((a * Math.PI) / 180)];
  const n = 24;
  const seg = (r: number) => { const c = 2 * Math.PI * r; return `${(c * 2.3) / 360} ${(c * 0.9) / 360}`; };
  const lit = 1 - frac; // remaining part of the track as the lit share of the ring
  return (
    <g style={{ pointerEvents: "none" }}>
      <circle cx={JX} cy={JY} r={106.1} fill="none" stroke="url(#nxs2-rim)" strokeWidth={4.2} />
      <circle cx={JX} cy={JY} r={108.2} fill="none" stroke="#000" strokeWidth={0.3} />
      <circle cx={JX} cy={JY} r={103.2} fill="none" stroke="#000" strokeWidth={1.8} />
      <circle cx={JX} cy={JY} r={95.3} fill="none" stroke="url(#nxs2-ring)" strokeWidth={14.2} />
      {Array.from({ length: n }, (_, i) => {
        const a = (i * 360) / n;
        const [x, y] = at(95.2, a);
        return (
          <g key={i}>
            <ellipse cx={x} cy={y} rx={8.2} ry={6.6} transform={`rotate(${a} ${x} ${y})`} fill="url(#nxs2-dimple)" stroke="#1c1c1c" strokeWidth={0.3} />
            {[90.2, 95, 99.8].map((r) => { const [dx, dy] = at(r, a + 7.5); return <circle key={r} cx={dx} cy={dy} r={0.85} fill="#3a3a3a" stroke="#121212" strokeWidth={0.3} />; })}
          </g>
        );
      })}
      <circle cx={JX} cy={JY} r={85.8} fill="none" stroke="#0a0a0a" strokeWidth={4.8} />
      <circle cx={JX} cy={JY} r={85.8} fill="none" stroke="url(#nxs2-rim)" strokeWidth={3.4} opacity={0.55} />
      <circle cx={JX} cy={JY} r={86.1} fill="none" stroke="#000" strokeWidth={0.5} />
      <circle cx={JX} cy={JY} r={83.6} fill="url(#nxs2-platter)" stroke="#050505" strokeWidth={0.6} />
      {Array.from({ length: 14 }, (_, i) => <circle key={i} cx={JX} cy={JY} r={44 + i * 2.8} fill="none" stroke="#151515" strokeWidth={0.3} opacity={0.6} />)}
      <circle cx={JX} cy={JY} r={83.4} fill="url(#nxs2-sheen)" />
      <circle cx={JX} cy={JY} r={39.9} fill="#000" stroke="#3c3c3c" strokeWidth={0.35} />
      {/* on-jog display: segmented ring, rotating gap marks the playing position */}
      <g transform={`rotate(${rot} ${JX} ${JY})`}>
        {[13, 14.3, 15.6, 16.9, 18.2, 19.4].map((r) => <circle key={r} cx={JX} cy={JY} r={r} fill="none" stroke="#f2f2f2" strokeWidth={0.95} strokeDasharray={seg(r)} />)}
        <path d={`M${JX} ${JY}L${at(21, 34)[0]} ${at(21, 34)[1]}A21 21 0 0 1 ${at(21, 46)[0]} ${at(21, 46)[1]}Z`} fill="#000" />
        <path d={`M${at(10.6, 38)[0]} ${at(10.6, 38)[1]}L${at(12.6, 40.5)[0]} ${at(12.6, 40.5)[1]}M${at(10.6, 41.6)[0]} ${at(10.6, 41.6)[1]}L${at(12.6, 44.1)[0]} ${at(12.6, 44.1)[1]}`} stroke="#ff2a2a" strokeWidth={0.7} />
      </g>
      {cueRot != null && <g transform={`rotate(${cueRot} ${JX} ${JY})`}><path d={`M${JX - 0.9} ${JY - 21.4}h1.8l-.9 1.4Z`} fill="#ff8a1c" /></g>}
      <circle cx={JX} cy={JY} r={8.6} fill="none" stroke="#f2f2f2" strokeWidth={1.1} strokeDasharray={`${(2 * Math.PI * 8.6 * lit).toFixed(2)} 999`} transform={`rotate(-90 ${JX} ${JY})`} />
      <circle cx={JX} cy={JY} r={6.8} fill="none" stroke="#f2f2f2" strokeWidth={0.6} strokeDasharray="2.2 0.9" />
      <circle cx={JX} cy={JY} r={5.4} fill={vinyl ? "#8cb8e8" : "#c7dd5f"} stroke="#3a6aa8" strokeWidth={0.3} />
      {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${JX - 5.2} ${JY - 4 + i}H${JX + 5.2}`} stroke="#ffffff" strokeWidth={0.25} opacity={0.5} />)}
      <text x={JX} y={JY + 0.9} fontSize={2.6} fontStyle="italic" fontWeight={800} fill="#0a1a3a" textAnchor="middle">{vinyl ? "Vinyl" : "CDJ"}</text>
    </g>
  );
}

type Page = "play" | "info" | "link" | "history" | "shortcut";
type Adjust = { which: "in" | "out"; origin: number; at: number } | null;
const BEATSEL = [1 / 4, 1 / 2, 1, 2, 4, 8, 16];
const beatTxt = (b: number) => (b < 1 ? `1/${Math.round(1 / b)}` : `${b}`);
/** VINYL SPEED ADJUST: clockwise = faster stop/start. Fully clockwise = instant (engine default 0 s), fully anticlockwise = 6 s. */
const vinylTime = (v: number) => (v >= 0.995 ? 0 : Math.min(6, 0.05 * Math.pow(120, 1 - v)));
// ACTIVE LOOP (CDJ-2000NXS2 Operating Instructions p.24, "Using active loops": load a track for which an active loop has been set with
// rekordbox, "One loop stored in rekordbox can be set as the active loop. The set active loop points are indicated on the waveform
// display as shown below. When the set point is reached, the loop is set automatically and loop playback begins."). The flag is the
// library flag `cues[i].active` (written with api.setCueActive by the units that can set it); this player only reads it. Older builds
// kept the flags in localStorage (`activeloops.<asset>`): migrated once when the track detail loads. A change is announced with the
// window event ACTIVE_EVT (detail = asset id) so every unit showing that track reloads its detail. The first active loop ahead of the
// playhead is armed in the engine (`loop_arm`): it engages sample-accurately when playback reaches it.
// DISPLAY: the figure has no callout; the marker drawn is the one the XDJ-XZ manual's callout names for the same screen (a thin red
// vertical line with a small red ▼ above it, ahead of the playing position) — see ActiveLoopMarks.
const ACTIVE_EVT = "submotif:active-loops";
const legacyActiveKey = (asset: string) => `activeloops.${asset}`;
async function migrateActiveLoops(det: TrackDetail): Promise<boolean> {
  const asset = det.summary?.id;
  if (!asset) return false;
  let raw: string | null = null;
  try { raw = localStorage.getItem(legacyActiveKey(asset)); } catch { return false; }
  if (raw == null) return false;
  let ids: string[] = [];
  try { const j = JSON.parse(raw); if (Array.isArray(j)) ids = j.filter((x): x is string => typeof x === "string"); } catch { /* unreadable: dropped */ }
  const loops = new Set((det.cues ?? []).filter((c) => c.loop_end_frame != null && !c.active).map((c) => c.id));
  let changed = false;
  for (const id of ids) if (loops.has(id)) { try { await api.setCueActive(id, true); changed = true; } catch { /* no longer a saved loop */ } }
  try { localStorage.removeItem(legacyActiveKey(asset)); } catch { /* storage unavailable */ }
  return changed;
}
/** Ids of the loaded track's active loops (library flag); runs the one-time migration and reloads the detail when a flag
 *  of this track changes (ACTIVE_EVT). */
function useActiveIds(det: TrackDetail | null, reload: () => void): Set<string> {
  const rl = useRef(reload);
  rl.current = reload;
  const asset = det?.summary?.id ?? null;
  useEffect(() => {
    if (det) migrateActiveLoops(det).then((c) => { if (c) window.dispatchEvent(new CustomEvent(ACTIVE_EVT, { detail: det.summary.id })); });
  }, [det]);
  useEffect(() => {
    if (!asset) return;
    const on = (e: Event) => { if ((e as CustomEvent).detail === asset) rl.current(); };
    window.addEventListener(ACTIVE_EVT, on);
    return () => window.removeEventListener(ACTIVE_EVT, on);
  }, [asset]);
  return new Set((det?.cues ?? []).filter((c) => c.active && c.loop_end_frame != null).map((c) => c.id));
}
/** Arms (transport `loop_arm`) the first active loop ahead of the playhead — on load and after each one engages / exits;
 *  the engine engages it sample-accurately when forward playback reaches its start. */
function useActiveLoopArm(d: DeckView | null | undefined, loops: { start: number; end: number }[], send: (c: TransportCmd) => void) {
  const armed = useRef({ key: "", start: 0, end: 0 });
  const pos = d?.position_frames ?? 0;
  const next = d?.has_track ? loops.filter((l) => l.end > l.start + 16 && l.start > pos + 1).sort((a, b) => a.start - b.start)[0] : undefined;
  const key = next ? `${d?.asset_id}:${Math.round(next.start)}:${Math.round(next.end)}` : "";
  useEffect(() => {
    if (!d?.has_track || d.loop_active) return;
    const a = armed.current;
    if (d.loop_armed && a.key && pos >= a.start && pos < a.end) return;  // reached: the engine engages it on its next tick
    if (key === a.key && (key === "" || d.loop_armed)) return;
    armed.current = next ? { key, start: next.start, end: next.end } : { key: "", start: 0, end: 0 };
    send(next ? { action: "loop_arm", start: next.start, end: next.end } : { action: "loop_arm", start: 0, end: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, d?.asset_id, d?.has_track, d?.loop_active, d?.loop_armed]);
}
/** Active-loop point markers over the overall waveform (position = frame / track length), mm-scaled. */
function ActiveLoopMarks({ det }: { det: TrackDetail | null | undefined }) {
  const total = det?.frames ?? (det?.waveform ? det.waveform.bins * det.waveform.frames_per_bin : 0);
  if (!det || !(total > 0)) return null;
  const marks = det.cues.filter((c) => c.active && c.loop_end_frame != null && c.loop_end_frame > c.frame);
  if (!marks.length) return null;
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {marks.map((c) => (
        <div key={c.id} data-active-loop-mark={c.id} style={{ position: "absolute", left: `${Math.min(100, Math.max(0, (c.frame / total) * 100))}%`, top: 0, bottom: 0, width: 0 }}>
          <i style={{ position: "absolute", left: -1.1, top: 0, width: 0, height: 0, borderLeft: "1.1px solid transparent", borderRight: "1.1px solid transparent", borderTop: "1.7px solid #ee2a26" }} />
          <i style={{ position: "absolute", left: -0.25, top: 2.3, bottom: 0, width: 0.5, background: "#ee2a26" }} />
        </div>
      ))}
    </div>
  );
}
/** First audible bin of the analysed peak envelope (≈ −36 dB) — AUTO CUE places the cue just before it. */
const firstSound = (det: TrackDetail | null) => {
  const w = det?.waveform;
  if (!w) return 0;
  try { const b = atob(w.peak); for (let i = 0; i < b.length; i++) if (b.charCodeAt(i) > 4) return Math.max(0, i - 1) * w.frames_per_bin; } catch { /* */ }
  return 0;
};

export function Cdj2000Unit({ n, d, tr, color, decks }: PlayerProps) {
  const { notify, go } = useApp() as any;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [shift, setShift] = useState(false); // CALL/DELETE latched: next hot-cue pad deletes; stored pads flash
  const [bank, setBank] = useState(0); // hot-cue bank: 0 = A–D, 1 = E–H
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(10); // ±10 % at power-on (manual)
  const [vinyl, setVinyl] = useState(true);
  const [jogAdj, setJogAdj] = useState(0.5);
  const [zoom, setZoom] = useState(8);
  const [gridMode, setGridMode] = useState(false); // rotary selector pressed > 1 s: ZOOM <-> GRID ADJUST (manual p.28)
  const [gridShown, setGridShown] = useState(0);
  const [remain, setRemain] = useState(true);
  const [autoCue, setAutoCue] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [page, setPage] = useState<Page>("play");
  const [beatSel, setBeatSel] = useState(false);
  const [adjust, setAdjust] = useState<Adjust>(null);
  const [lever, setLever] = useState<"fwd" | "rev">("fwd");
  const [revCancelled, setRevCancelled] = useState(false);
  const [brake, setBrake] = useState(1);
  const [start, setStart] = useState(1);
  const [msg, setMsg] = useState<{ text: string; at: number } | null>(null);
  const [history, setHistory] = useState<{ id: string; title: string }[]>([]);
  const [lib, setLib] = useState<string[]>([]);
  const [tagged, setTagged] = useState(false);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [slipRev, setSlipRev] = useState(false);
  const slipRevOwnsSlip = useRef(false);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  // TEMPO RESET (toggle, as on the unit): while on the deck plays at the original speed and the slider position is held.
  const [resetOn, setResetOn] = useState(false);
  const [held, setHeld] = useState(0);
  const downAt = useRef<Record<string, number>>({});
  const slipPad = useRef<null | "cue" | "loop">(null);   // Slip Hot Cue / hot loop held
  const shiftKey = useRef(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { shiftKey.current = e.shiftKey; };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);
  const pendingPlay = useRef<string | null>(null);
  const pendingDouble = useRef<{ asset: string; p0: number; t0: number; r: number } | null>(null);
  const autoDone = useRef<string | null>(null);
  const prevAsset = useRef<string | null | undefined>(undefined);
  const lastBack = useRef(0);
  const scanT = useRef<number | null>(null);
  const scanning = useRef(false);
  const endDone = useRef<string | null>(null);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? sr / 2;
  const HALF = sr / 150; // ½ CD frame (≈ 6.7 ms), the unit's fine-adjust step
  const flash = (text: string) => setMsg({ text, at: Date.now() });
  const fail = (e: unknown) => notify(errText(e), "err");
  // USB STOP: stops the medium the track came from, i.e. unloads the deck; not during playback (the Library stands in for the USB device).
  const eject = async () => { if (!has) return; if (d?.playing) { flash("USB STOP: PAUSE FIRST"); return; } try { await api.unloadDeck(n); } catch (e) { fail(e); } };
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };

  // ---- GRID ADJUST (manual p.28: "Press the rotary selector for at least 1 second. The mode switches to the [GRID ADJUST] mode. When
  // the rotary selector is turned, the beat grid is adjusted."; MENU/UTILITY: [RESET] "Resets the adjusted beat grid", [SNAP GRID(CUE)]
  // "Moves the first beat to the position of the currently set cue", [SHIFT GRID] "Reflects the results adjusted during synchronization
  // (pitch bend, etc.) on the beat grid"). Every change is a new grid revision of the track (api.correctGrid, base-revision CAS).
  type GOp = { op: "shift"; frames: number } | { op: "set_downbeat"; frame: number };
  const gridLog = useRef<GOp[]>([]);                                    // inverse operations of this GRID ADJUST session (for RESET)
  const gridPend = useRef<{ frames: number; timer: number | null }>({ frames: 0, timer: null });
  const knobRef = useRef({ last: 0, acc: 0, rebase: false });
  useEffect(() => { gridLog.current = []; }, [d?.asset_id]);
  useEffect(() => { if (!gridMode) gridLog.current = []; }, [gridMode]);
  const gridOp = async (op: GOp) => {
    const det = detail, id = d?.asset_id;
    if (!det?.grid || !id) { flash("NO BEATGRID"); return; }
    const bib = det.grid.beat_in_bar, bi = bib.findIndex((x) => x === 0);
    const inverse: GOp = op.op === "shift" ? { op: "shift", frames: -op.frames } : { op: "set_downbeat", frame: det.grid.beats[bi >= 0 ? bi : 0] ?? 0 };
    try { await api.correctGrid(id, det.grid.id, op); gridLog.current.push(inverse); reload(); } catch (e) { fail(e); }
  };
  const gridReset = async () => {
    const det = detail, id = d?.asset_id, ops = gridLog.current.splice(0).reverse();
    if (!det?.grid || !id || !ops.length) { flash("NOTHING TO RESET"); return; }
    let base = det.grid.id;
    try { for (const op of ops) base = (await api.correctGrid(id, base, op)).id; reload(); } catch (e) { fail(e); }
  };
  const gridShiftToMaster = () => {
    const m = (decks ?? []).find((x, i) => i !== n && x?.is_master && x.has_track), fpbG = detail?.grid?.frames_per_beat;
    if (!d || !m || !fpbG) { flash("SHIFT GRID: NO SYNC MASTER"); return; }
    let dl = (((d.beat - m.beat) % 1) + 1) % 1; if (dl >= 0.5) dl -= 1;
    if (Math.abs(dl) > 0.001) gridOp({ op: "shift", frames: dl * fpbG });
  };
  const gridTurn = (dd: number) => {
    const p = gridPend.current;
    p.frames += dd * Math.round(sr / 1000);   // 1 ms per detent
    setGridShown(p.frames);
    if (p.timer) window.clearTimeout(p.timer);
    p.timer = window.setTimeout(() => { const fr = p.frames; p.frames = 0; p.timer = null; setGridShown(0); if (fr) gridOp({ op: "shift", frames: fr }); }, 700);
  };
  // Rotary selector: held >= 1 s toggles ZOOM / GRID ADJUST; turned: zoom, or (GRID ADJUST) the grid by 1 ms per detent. In GRID ADJUST the
  // knob is held at its middle so each drag/key step is an increment.
  const KNOB_MID = 17;
  const knobChange = (x: number) => {
    if (!gridMode) { setZoom(Math.round(x)); return; }
    const k = knobRef.current;
    if (k.rebase) { k.rebase = false; k.last = x; return; }   // drag continued across the 1 s hold: the knob value jumped to its middle
    k.acc += x - k.last; k.last = x;
    const stp = Math.trunc(k.acc);
    if (stp) { k.acc -= stp; gridTurn(stp); }
  };
  const holdT = useRef<{ timer: number | null; x: number; y: number }>({ timer: null, x: 0, y: 0 });
  const holdEnd = () => { if (holdT.current.timer) window.clearTimeout(holdT.current.timer); holdT.current.timer = null; };
  const holdStart = (e: { clientX: number; clientY: number }) => {
    knobRef.current = { last: KNOB_MID, acc: 0, rebase: false };
    holdEnd();
    holdT.current = { x: e.clientX, y: e.clientY, timer: window.setTimeout(() => { holdT.current.timer = null; knobRef.current.rebase = true; setGridMode((g) => { flash(g ? "ZOOM" : "GRID ADJUST"); return !g; }); }, 1000) };
  };
  const holdMove = (e: { clientX: number; clientY: number }) => { if (holdT.current.timer && Math.hypot(e.clientX - holdT.current.x, e.clientY - holdT.current.y) > 4) holdEnd(); };

  // Track loaded: new detail, loop/beat-select/adjust cleared, slip cancelled (manual), history + tag state + track number.
  useEffect(() => {
    reload(); setLoopIn(null); setBeatSel(false); setAdjust(null);
    const id = d?.asset_id ?? null;
    if (prevAsset.current !== undefined && prevAsset.current !== id && d?.slip) tr(n, { action: "slip", on: false });
    prevAsset.current = id;
    if (!id) { setTagged(false); return; }
    setHistory((h) => [{ id, title: d?.title ?? id }, ...h.filter((x) => x.id !== id)].slice(0, 8));
    api.listCrates().then((cs) => setTagged(!!(cs ?? []).find((c) => c.name === "Tag list")?.members.includes(id))).catch(() => setTagged(false));
    api.listTracks("").then((ts) => setLib((ts ?? []).map((t) => t.id))).catch(() => setLib([]));
  }, [d?.asset_id]);
  // After the detail of a newly loaded track arrives: AUTO CUE, INSTANT DOUBLES, continue playing after a track search.
  useEffect(() => {
    if (!detail || !d?.asset_id || detail.summary?.id !== d.asset_id || autoDone.current === d.asset_id) return;
    autoDone.current = d.asset_id;
    const dbl = pendingDouble.current;
    if (dbl && dbl.asset === d.asset_id) {
      pendingDouble.current = null;
      tr(n, { action: "seek", frame: (dbl.p0 + ((Date.now() - dbl.t0) / 1000) * dbl.r) * sr });
      tr(n, { action: "sync", on: true });
      if (dbl.r > 0) tr(n, { action: "play", quantize: false });
      return;
    }
    if (autoCue) { const f = firstSound(detail); tr(n, { action: "set_cue", frame: f }); if (!d.playing) tr(n, { action: "seek", frame: f }); }
    if (pendingPlay.current === d.asset_id) { pendingPlay.current = null; tr(n, { action: "play", quantize: false }); }
  }, [detail]);
  // CONTINUE play mode: at the end of the track the next library track is loaded and played.
  useEffect(() => {
    if (continuous && d?.end_reached && d.asset_id && endDone.current !== d.asset_id) { endDone.current = d.asset_id; trackStep(1, true); }
  }, [d?.end_reached, continuous]);
  // IN/OUT ADJUST returns to normal loop playback after 10 s without operation (manual).
  useEffect(() => { if (!adjust) return; const t = window.setTimeout(() => setAdjust(null), 10000 - (Date.now() - adjust.at)); return () => window.clearTimeout(t); }, [adjust]);
  useEffect(() => { if (adjust && !d?.loop_active) setAdjust(null); }, [d?.loop_active]);
  useEffect(() => { if (!msg) return; const t = window.setTimeout(() => setMsg(null), 3000); return () => window.clearTimeout(t); }, [msg]);
  // Lever follows a reverse started elsewhere (keyboard/MIDI).
  useEffect(() => { if (d?.reverse && !slipRev && lever === "fwd") setLever("rev"); }, [d?.reverse]);
  // Slip reverse: with SLIP on, reverse play is cancelled 8 beats after the lever went to REV; the REV indicator then flashes.
  useEffect(() => {
    if (lever !== "rev" || !d?.slip || !d.reverse || slipRev || !d.bpm) return;
    const t = window.setTimeout(() => { tr(n, { action: "reverse", on: false }); setRevCancelled(true); }, (8 * 60000) / (d.bpm * (d.rate || 1)));
    return () => window.clearTimeout(t);
  }, [lever, d?.slip, d?.reverse, slipRev]);

  const snap = (f: number) => {
    if (!quantize || !g?.beats?.length) return f;
    let best = g.beats[0];
    for (const b of g.beats) if (Math.abs(b - f) < Math.abs(best - f)) best = b;
    return best;
  };
  const engine = local && Date.now() - local.at < 500 ? local.v : d ? (d.rate - 1) * 100 : 0;
  const pitch = resetOn ? held : engine;
  const setPitch = (x: number) => {
    if (resetOn) { setHeld(x); return; }
    setLocal({ v: x, at: Date.now() });
    if (range === 100 && x <= -99.5) { tr(n, { action: "pause" }); return; }  // WIDE −100 %: the track stops
    tr(n, { action: "rate", rate: Math.max(0.25, 1 + x / 100) });             // engine minimum 0.25× (−75 … −99.5 %)
  };
  const toggleReset = () => {
    if (!d) return;
    if (!resetOn) { setHeld(engine); setResetOn(true); tr(n, { action: "rate", rate: 1 }); }
    else { setResetOn(false); setLocal({ v: held, at: Date.now() }); tr(n, { action: "rate", rate: Math.max(0.25, 1 + held / 100) }); }
  };
  /** Press helper: short press vs press-and-hold (default 1 s), as the manual's "press for over 1 second". */
  const press = (key: string, short: () => void, long?: () => void, ms = 1000) => ({
    onDown: () => { downAt.current[key] = Date.now(); },
    onUp: () => { const t = downAt.current[key]; if (!t) return; delete downAt.current[key]; (long && Date.now() - t >= ms ? long : short)(); },
  });
  const cues = detail?.cues ?? [];
  // ACTIVE LOOP: the loops flagged active in the library; the first one ahead of the playhead is armed in the engine.
  const activeIds = useActiveIds(detail, reload);
  useActiveLoopArm(d, cues.filter((c) => activeIds.has(c.id) && c.loop_end_frame != null).map((c) => ({ start: c.frame, end: c.loop_end_frame! })), (c) => tr(n, c));
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const mems = cues.filter((c) => c.role === "memory" && c.hotcue_slot == null).sort((a, b) => a.frame - b.frame);
  const loopEndOf = (c?: CueInfo) => (c?.loop_end_frame != null && c.loop_end_frame > c.frame ? c.loop_end_frame : null);  // saved hot/memory loop
  // HOT CUE: empty pad stores the point (during loop playback: the loop, kept with the track); a stored pad calls it (a stored loop
  // starts looping). With SLIP on during playback the call is a Slip Hot Cue: the background keeps running while held and playback
  // returns there on release.
  const pad = async (i: number, del: boolean) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (c && (del || shift)) { await api.deleteCue(c.id); setShift(false); reload(); return; }
      if (!c) {
        await api.setHotcue(d.asset_id, i, d.loop_active ? d.loop_start_s * sr : snap(pos), d.loop_active ? d.loop_end_s * sr : undefined);
        if (d.loop_active) flash("↺ HOT LOOP");
        reload(); return;
      }
      const end = loopEndOf(c), slipHeld = !!d.slip && !!d.playing;
      if (end != null) { tr(n, { action: "loop_set", start: c.frame, end }); if (slipHeld) slipPad.current = "loop"; return; }
      if (d.loop_active) tr(n, { action: "loop_exit" });
      if (slipHeld) { tr(n, { action: "slip_jump", frame: c.frame, hold: true }); slipPad.current = "cue"; } else tr(n, { action: "seek", frame: c.frame });
    } catch (e) { fail(e); }
  };
  const padUp = () => {
    const s = slipPad.current;
    if (!s) return;
    slipPad.current = null;
    if (s === "loop") tr(n, { action: "loop_exit" }); else tr(n, { action: "slip_jump", frame: 0, hold: false });
  };
  // CUE/LOOP CALL: cue to the previous/next stored (memory) point and pause; during loop playback LOOP 1/2X / 2X.
  const callMem = (dir: 1 | -1) => {
    const t = dir > 0 ? mems.find((c) => c.frame > pos + HALF) : [...mems].reverse().find((c) => c.frame < pos - HALF);
    if (!t) return;
    const end = loopEndOf(t);
    if (end != null) { tr(n, { action: "set_cue", frame: t.frame }); tr(n, { action: "loop_set", start: t.frame, end }); return; }  // memory loop: loop playback
    if (d?.playing) tr(n, { action: "pause" });
    tr(n, { action: "seek", frame: t.frame });
    tr(n, { action: "set_cue", frame: t.frame });
  };
  const memory = async () => {
    if (!d?.asset_id) return;
    const f = d.loop_active ? d.loop_start_s * sr : d.cue_s * sr;
    try { await api.addMemoryCue(d.asset_id, f, d.loop_active ? d.loop_end_s * sr : undefined); flash(d.loop_active ? "↺ MEMORY" : "◆ MEMORY"); reload(); } catch (e) { fail(e); }
  };
  const memAtPos = mems.find((c) => Math.abs(c.frame - pos) <= Math.max(HALF * 2, sr * 0.02));
  const delMem = async () => {
    if (!memAtPos) return;
    try { await api.deleteCue(memAtPos.id); flash("◆ DELETE"); reload(); } catch (e) { fail(e); }
  };
  // Loop length ×½ (cutter / 1/2X) or ×2 (2X) while a loop plays.
  const loopScale = (k: number) => {
    if (!d?.loop_active) return;
    const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * k;
    if (len > sr * 0.01 && a + len < d.duration_s * sr) tr(n, { action: "loop_set", start: a, end: a + len });
  };
  // IN/OUT ADJUST: SEARCH steps the selected loop point by ½ frame, within ±30 frames of where it was.
  const stepAdjust = (dir: 1 | -1) => {
    if (!adjust || !d) return;
    const a = d.loop_start_s * sr, b = d.loop_end_s * sr, lim = (30 * sr) / 75;
    const clampTo = (x: number) => Math.max(adjust.origin - lim, Math.min(adjust.origin + lim, x));
    if (adjust.which === "in") { const na = clampTo(a + dir * HALF); if (na < b - 16 && na >= 0) tr(n, { action: "loop_set", start: na, end: b }); flash(`LOOP IN ${fmtTime(na / sr)}`); }
    else { const nb = clampTo(b + dir * HALF); if (nb > a + 16) tr(n, { action: "loop_set", start: a, end: nb }); flash(`LOOP OUT ${fmtTime(nb / sr)}`); }
    setAdjust({ ...adjust, at: Date.now() });
  };
  const inCue = press("in", () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((x) => (x?.which === "in" ? null : { which: "in", origin: d.loop_start_s * sr, at: Date.now() })); return; }
    const f = snap(pos);
    setLoopIn(f);
    if (d.playing) tr(n, { action: "set_cue", frame: f }); // Real Time Cue
  }, () => { if (d?.grid_valid) tr(n, { action: "loop", beats: 4 }); });
  const loopOut = () => {
    if (!d) return;
    if (d.loop_active) { setAdjust((x) => (x?.which === "out" ? null : { which: "out", origin: d.loop_end_s * sr, at: Date.now() })); return; }
    const end = snap(pos), st = loopIn ?? d.cue_s * sr;
    if (end > st + 16) tr(n, { action: "loop_set", start: st, end });
  };
  // 4/8BEAT (LOOP CUTTER): press = 4-beat loop, hold ≥ 1 s = 8-beat loop; while looping it halves the loop.
  const beat48 = press("48", () => (d?.loop_active ? loopScale(0.5) : tr(n, { action: "loop", beats: 4 })), () => (d?.loop_active ? loopScale(0.5) : tr(n, { action: "loop", beats: 8 })));
  // SEARCH: adjust mode → step the loop point; paused → ½-frame step (cue adjust / frame search), held → scan; playing → scan while held.
  const searchDown = (dir: 1 | -1) => {
    if (adjust) { stepAdjust(dir); return; }
    const scan = () => { scanning.current = true; tr(n, { action: "scratch", touch: true, speed: 4 * dir }); };
    if (d?.playing) { scan(); return; }
    tr(n, { action: "seek", frame: Math.max(0, pos + dir * HALF) });
    scanT.current = window.setTimeout(scan, 450);
  };
  const searchUp = () => {
    if (scanT.current) { window.clearTimeout(scanT.current); scanT.current = null; }
    if (scanning.current) { scanning.current = false; tr(n, { action: "scratch", touch: false, speed: 0 }); }
  };
  // TRACK SEARCH: ▶▶| next track of the Library order; |◀◀ start of this track, twice in a row = previous track.
  const trackStep = async (dir: 1 | -1, play = !!d?.playing) => {
    try {
      const ids = ((await api.listTracks("")) ?? []).map((t) => t.id);
      setLib(ids);
      const i = ids.indexOf(d?.asset_id ?? ""), j = i < 0 ? (dir > 0 ? 0 : ids.length - 1) : i + dir;
      if (j < 0 || j >= ids.length) { flash(dir > 0 ? "LAST TRACK" : "FIRST TRACK"); return; }
      pendingPlay.current = play ? ids[j] : null;
      await api.loadDeck(n, ids[j]);
    } catch (e) { fail(e); }
  };
  const trackBack = () => {
    const now = Date.now(), twice = now - lastBack.current < 1500;
    lastBack.current = now;
    if (twice) { lastBack.current = 0; trackStep(-1); } else tr(n, { action: "seek", frame: autoCue ? firstSound(detail) : 0 });
  };
  const toggleTag = async () => {
    const id = d?.asset_id;
    if (!id) return;
    try {
      let c = ((await api.listCrates()) ?? []).find((x) => x.name === "Tag list");
      if (!c) c = { id: await api.createCrate("Tag list"), name: "Tag list", members: [] };
      const on = c.members.includes(id);
      await api.setCrateMembers(c.id, on ? c.members.filter((x) => x !== id) : [...c.members, id]);
      setTagged(!on); flash(on ? "REMOVED FROM TAG LIST" : "ADDED TO TAG LIST");
    } catch (e) { fail(e); }
  };
  const pushVinyl = (mode: boolean, b: number, s: number) => {
    api.setControl("vinyl_brake", n, mode ? vinylTime(b) : 0).catch(fail);
    api.setControl("vinyl_start", n, mode ? vinylTime(s) : 0).catch(fail);
  };
  const others = (decks ?? []).map((x, i) => ({ x, i })).filter((o) => o.i !== n && o.x?.has_track);
  const masterDeck = (decks ?? []).find((x, i) => i !== n && x?.is_master);
  // INSTANT DOUBLES (BEAT SYNC held ≥ 1 s): start from the sync master's track and position.
  const instDoubles = async () => {
    const m = masterDeck;
    if (!m?.asset_id) { flash("NO SYNC MASTER"); return; }
    const dbl = { asset: m.asset_id, p0: m.position_s, t0: Date.now(), r: m.playing ? m.rate : 0 };
    if (m.asset_id === d?.asset_id) {
      tr(n, { action: "seek", frame: (dbl.p0 + ((Date.now() - dbl.t0) / 1000) * dbl.r) * sr });
      tr(n, { action: "sync", on: true });
      if (dbl.r > 0 && !d?.playing) tr(n, { action: "play", quantize: false });
      return;
    }
    pendingDouble.current = dbl;
    autoDone.current = null;
    try { await api.loadDeck(n, m.asset_id); } catch (e) { pendingDouble.current = null; fail(e); }
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  // SLIP REV lever (momentary up position): reverse with slip while held, regardless of SLIP, then back to the background position.
  const slipRevDown = () => {
    if (!has) return;
    slipRevOwnsSlip.current = !d?.slip;
    if (!d?.slip) tr(n, { action: "slip", on: true });
    tr(n, { action: "reverse", on: true });
    setSlipRev(true);
  };
  const slipRevUp = () => {
    if (!slipRev) return;
    tr(n, { action: "reverse", on: lever === "rev" && !revCancelled });
    if (slipRevOwnsSlip.current) tr(n, { action: "slip", on: false });
    slipRevOwnsSlip.current = false;
    setSlipRev(false);
  };
  const setDir = (rev: boolean) => { setLever(rev ? "rev" : "fwd"); setRevCancelled(false); tr(n, { action: "reverse", on: rev }); };
  const dead = (why: string) => ({ disabled: true, title: NA(why) });
  const frac = Math.min(1, (d?.position_s ?? 0) / Math.max(1, d?.duration_s ?? 1));
  const rot = ((d?.position_s ?? 0) * 200) % 360;
  const cueRot = has && d && d.duration_s > 0 ? (((d.cue_s - d.position_s) * 200) % 360) + rot : null;
  // Small round button with a dark cap and a metal/black ring.
  const dot = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={cx} cy={cy} r={r} label={label} size={r * 0.6} fill="url(#nxs2-dark)" ring="#050505" ringWidth={0.9} textColor="#eaeaea" color="#e9f2ff" {...extra} />;
  // Chrome round button (track search / search / sync / master …).
  const chrome = (cx: number, cy: number, r: number, label: ReactNode, extra: Record<string, any> = {}) =>
    <SPush key={`${cx},${cy}`} cx={cx} cy={cy} r={r} label={label} size={r * 0.55} fill="url(#nxs2-cone)" ring="#060606" ringWidth={1.3} textColor="#f5a623" color="url(#nxs2-cone)" litText="#f5a623" {...extra} />;
  // Ringed screen key (BROWSE …) and the source keys; lit = ring colour fills the key.
  const skey = (x: number, y: number, w: number, label: string, ring: string, extra: Record<string, any> = {}) =>
    <SPush key={label} x={x} y={y} w={w} h={7.1} rx={1} label={label} size={3.5} fill="#030303" ring={ring} ringWidth={0.9} color={ring} litText="#050505" textColor={ring === "#f4f4f4" ? "#f4f4f4" : ring} {...extra} />;
  const togglePage = (p: Page) => setPage((x) => (x === p ? "play" : p));
  const rangeLabel = range === 100 ? "WIDE" : `±${range}`;
  const loopBeatsNow = d?.loop_active && d.bpm ? ((d.loop_end_s - d.loop_start_s) * d.bpm) / 60 : null;
  const loopTxt = loopBeatsNow == null ? "--" : loopBeatsNow < 0.97 ? `1/${Math.round(1 / loopBeatsNow)}` : `${Math.round(loopBeatsNow)}`;
  const nextMem = mems.find((c) => c.frame > pos + 10);
  const countdown = nextMem && d?.grid_valid ? (() => { const b = Math.max(0, Math.floor((nextMem.frame - pos) / fpb)); return `${Math.floor(b / 4)}.${(b % 4) + 1}`; })() : "--.-";
  const leverY = slipRev ? 230.6 : lever === "rev" ? 241.8 : 236.2;
  const capY = 278.6 + ((Math.max(-range, Math.min(range, pitch)) + range) / (2 * range)) * 100;
  const sum = detail?.summary;
  const trackNo = d?.asset_id ? lib.indexOf(d.asset_id) + 1 : 0;
  const inBar = (x?: { beat: number; grid_valid: boolean }) => (x?.grid_valid ? ((x.beat % 4) + 4) % 4 : null);
  const screenBtn: CSSProperties = { background: "none", border: 0, padding: 0, minHeight: 0, color: "inherit", fontFamily: "inherit", cursor: "pointer", lineHeight: 1 };
  const row: CSSProperties = { display: "flex", gap: 2, alignItems: "baseline", borderBottom: "0.25px solid #2a2d31", padding: "0.6px 0", whiteSpace: "nowrap", overflow: "hidden" };
  const tog = (label: string, on: boolean, f: () => void, val?: string) => (
    <button type="button" aria-pressed={on} aria-label={label} onClick={f} style={{ ...screenBtn, border: `0.3px solid ${on ? "#c6f03c" : "#4a4e54"}`, color: on ? "#c6f03c" : "#9aa0a6", padding: "1px 1.4px", fontSize: 2.6, fontWeight: 700 }}>{label}{val ? ` ${val}` : ""}</button>
  );
  const meter = (b: number | null, col: string, label: string) => (
    <div style={{ position: "relative", height: 2.6 }} aria-label={label}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1.2, height: 0.3, background: col }} />
      {[0, 1, 2, 3].map((k) => <i key={k} style={{ position: "absolute", left: `${k * 25}%`, top: 0.2, width: 0.3, height: 2.2, background: "#9aa0a6" }} />)}
      {b != null && <i style={{ position: "absolute", left: `calc(${(b / 4) * 100}% - 0.6px)`, top: 0, width: 1.2, height: 2.6, background: "#ff2d2d" }} />}
    </div>
  );

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch(fail); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Panel />

        {/* source keys (left of the screen): the key of the source the loaded track came from flashes */}
        {skey(55, 17.4, 14.2, "rekordbox", "#f4f4f4", { size: 2.5, blink: has, aria: "rekordbox (Library)", onClick: () => go?.("library"), title: "rekordbox: browse the SUBMOTIF Library (flashes while a Library track is loaded)" })}
        {skey(55, 32.2, 14.2, "LINK", "#3a78ff", { ...dead("USB/SD media on other players (PRO DJ LINK)") })}
        {skey(55, 47.2, 14.2, "USB", LIME, { ...dead("USB media slot") })}
        {skey(55, 62.2, 14.2, "SD", LIME, { ...dead("SD card slot") })}
        {skey(55, 77.2, 14.2, "DISC", LIME, { ...dead("disc drive") })}
        {dot(62.2, 100.4, 3.9, "", { aria: `Time mode (${remain ? "remain" : "elapsed"}); hold for auto cue (${autoCue ? "on" : "off"})`, lit: autoCue, color: "url(#nxs2-dark)",
          ...press("time", () => setRemain((r) => !r), () => { setAutoCue((a) => !a); flash(autoCue ? "AUTO CUE OFF" : "AUTO CUE ON"); }),
          title: "TIME MODE: elapsed / remaining time; hold 1 s: AUTO CUE on/off" })}
        {dot(62.4, 118.4, 4, "", { aria: "Quantize", lit: quantize, color: "url(#nxs2-dark)", onClick: () => setQuantize((q) => !q) })}
        <circle cx={62.4} cy={118.4} r={1.3} fill={quantize ? "#ff1a1a" : "#4a0c0c"} filter={quantize ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />

        {/* screen keys (above the screen) */}
        {skey(91.9, 17.5, 28.8, "BROWSE", LIME, { aria: "Browse (hold: search)", ...press("browse", () => go?.("library"), () => go?.("library")), title: "BROWSE: open the Library; hold 1 s: SEARCH (Library search)" })}
        {skey(127.7, 17.5, 28.8, "TAG LIST", LIME, { onClick: () => go?.("library"), title: "TAG LIST: the \"Tag list\" crate in the Library" })}
        {skey(163.3, 17.5, 29.2, "INFO", LIME, { aria: "Info (hold: link info)", lit: page === "info" || page === "link", ...press("info", () => togglePage("info"), () => togglePage("link")), title: "INFO: loaded track details; hold 1 s: LINK INFO (tracks on the other players)" })}
        {skey(199.4, 17.5, 28.8, "MENU", LIME, { aria: "Menu (previous tracks; hold: utility)", lit: page === "history", ...press("menu", () => togglePage("history"), () => flash("UTILITY: N/A")), title: `MENU: load previous tracks (last eight); hold 1 s: ${NA("UTILITY unit settings")}` })}

        {/* touch display */}
        <SScreen x={82.6} y={36.5} w={151.4} h={83}>
          <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 3, color: "#eef0f2", gap: 0.8, padding: "0.8px 0.6px", boxSizing: "border-box" }}>
            {/* track title bar (messages such as MEMORY / DELETE appear here for a few seconds) */}
            <div style={{ display: "flex", alignItems: "center", height: 5.6, background: "linear-gradient(90deg,#5a7fd0,#3a5aa8 60%,#1e3a80)", padding: "0 1.4px", gap: 1.4 }}>
              <span style={{ fontSize: 4 }}>♪</span>
              <b style={{ flex: 1, fontSize: 4.2, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{msg ? <span style={{ color: "#ffe07a" }}>{msg.text}</span> : <>{d?.title ?? "No track loaded"}{detail?.summary?.artist ? <span style={{ color: "#c8d4f0", fontWeight: 400 }}>{` — ${detail.summary.artist}`}</span> : null}</>}</b>
              {tagged && <span title="In the Tag list" style={{ fontSize: 3.4, color: "#ffe07a" }}>●</span>}
              <span style={{ background: "#e8ecf4", color: "#1e3a80", fontSize: 2.4, fontWeight: 800, padding: "0 0.6px" }}>KEY</span>
              <b style={{ fontSize: 4.2, fontWeight: 500 }}>{detail?.summary?.key ?? detail?.summary?.camelot ?? "—"}</b>
            </div>
            {page === "play" ? <>
              {/* loop mode / beat jump / phase meter / beat countdown — or the beat select screen */}
              <div style={{ display: "flex", alignItems: "center", height: 9.4, gap: 2 }}>
                <button type="button" aria-pressed={beatSel} aria-label="Loop mode (beat select)" onClick={() => setBeatSel((b) => !b)}
                  style={{ ...screenBtn, width: 13, height: 8.6, background: beatSel ? "#c8c8c8" : "#3a3d42", border: "0.3px solid #6a6e74", fontSize: 2.4, fontWeight: 700, color: beatSel ? "#000" : "#e8e8e8", textAlign: "left", paddingLeft: 1.2, lineHeight: "2.7px" }}>LOOP<br />MODE</button>
                {beatSel ? BEATSEL.map((b) => (
                  <button key={b} type="button" disabled={!d?.grid_valid} aria-label={`Beat loop ${beatTxt(b)}`} aria-pressed={!!loopBeatsNow && Math.abs(loopBeatsNow - b) < 0.02}
                    onPointerDown={() => tr(n, { action: "loop", beats: b })} onPointerUp={() => { if (d?.slip) tr(n, { action: "loop_exit" }); }}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!e.repeat) tr(n, { action: "loop", beats: b }); } }}
                    onKeyUp={(e) => { if ((e.key === "Enter" || e.key === " ") && d?.slip) tr(n, { action: "loop_exit" }); }}
                    style={{ ...screenBtn, flex: 1, height: 8.6, background: loopBeatsNow && Math.abs(loopBeatsNow - b) < 0.02 ? "#ff9a2a" : "#26292d", color: loopBeatsNow && Math.abs(loopBeatsNow - b) < 0.02 ? "#000" : "#e8e8e8", border: "0.3px solid #4a4e54", fontSize: 3.4 }}>{beatTxt(b)}</button>
                )) : <>
                  <button type="button" disabled={!d?.grid_valid} style={{ ...screenBtn, width: 15, height: 8.6, background: "#26292d", border: "0.3px solid #4a4e54", clipPath: "polygon(20% 0,100% 0,100% 100%,20% 100%,0 50%)", fontSize: 2.8, color: "#e8e8e8" }}
                    aria-label="Beat jump back 1 beat (moves the loop while looping)" onClick={() => tr(n, { action: "beat_jump", beats: -1 })}>1 Beat</button>
                  <div style={{ width: 13, fontSize: 2.3, fontWeight: 800, lineHeight: "2.5px", color: masterDeck || d?.is_master ? "#ff9a2a" : "#4a4e54" }}>MASTER<br />CLOCK</div>
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 0.8 }} title="Phase meter: sync master (top) and this player (bottom), beat in the bar">
                    {meter(inBar(masterDeck ?? (d?.is_master ? d : undefined)), "#ff9a2a", "Sync master beat position")}
                    {meter(inBar(d), "#3aa0ff", "This player's beat position")}
                  </div>
                  <div style={{ width: 20, lineHeight: 1, color: "#ff9a2a", fontSize: 5.6 }} title="Beat countdown: bars.beats to the next stored (memory) cue">{countdown}<small style={{ fontSize: 2.2, fontWeight: 700 }}> Bars</small></div>
                  <button type="button" disabled={!d?.grid_valid} style={{ ...screenBtn, width: 15, height: 8.6, background: "#26292d", border: "0.3px solid #4a4e54", clipPath: "polygon(0 0,80% 0,100% 50%,80% 100%,0 100%)", fontSize: 2.8, color: "#e8e8e8" }}
                    aria-label="Beat jump forward 1 beat (moves the loop while looping)" onClick={() => tr(n, { action: "beat_jump", beats: 1 })}>1 Beat</button>
                </>}
              </div>
              <div style={{ position: "relative", height: 32, overflow: "hidden" }}>
                <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={32} resolution={4} beats={g?.beats} beatInBar={g?.beat_in_bar}
                  cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={[pos - fpb * zoom, pos + fpb * zoom]} />
                <span style={{ position: "absolute", right: 1, bottom: -0.6, fontSize: 2.1, border: "0.3px solid #9aa0a6", padding: "0 0.8px", color: "#e8e8e8", background: "#000" }}>{gridMode ? `GRID ADJUST${gridShown ? ` ${gridShown > 0 ? "+" : ""}${gridShown} fr` : ""}` : "ZOOM"}</span>
              </div>
            </> : (
              <div style={{ height: 42.2, overflow: "auto", fontSize: 3, padding: "0 0.8px" }} aria-label={`${page} screen`}>
                {page === "info" && (detail?.summary || d?.has_track ? <>
                  {([["TITLE", sum?.title ?? d?.title ?? "—"], ["ARTIST", sum?.artist ?? "—"], ["BPM", (sum?.bpm ?? d?.bpm)?.toFixed(2) ?? "—"], ["KEY", `${sum?.key ?? "—"} ${sum?.camelot ? `(${sum.camelot})` : ""}`],
                    ["TIME", fmtTime(sum?.duration_s ?? d?.duration_s)], ["FORMAT", `${sum?.format ?? "—"} ${sum?.source_rate ? `${(sum.source_rate / 1000).toFixed(1)} kHz` : ""}`],
                    ["LOUDNESS", sum?.lufs != null ? `${sum.lufs.toFixed(1)} LUFS` : "—"], ["CUES", `${hot.filter(Boolean).length} hot · ${mems.length} memory`], ["TAG", tagged ? "in Tag list" : "—"]] as [string, string][]).map(([k, v]) =>
                    <div key={k} style={row}><small style={{ width: 18, color: "#9aa0a6", fontSize: 2.4 }}>{k}</small><span>{v}</span></div>)}
                </> : <div style={row}>No track loaded</div>)}
                {page === "link" && (others.length ? others.map(({ x, i }) =>
                  <div key={i} style={row}><small style={{ width: 14, color: "#9aa0a6", fontSize: 2.4 }}>PLAYER {i + 1}</small><span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{x!.title ?? "—"}</span>
                    <span>{x!.bpm ? (x!.bpm * (x!.rate || 1)).toFixed(1) : "—"}</span><small style={{ color: x!.is_master ? "#ff9a2a" : x!.playing ? "#30d158" : "#9aa0a6", fontSize: 2.4 }}>{x!.is_master ? "MASTER" : x!.playing ? "PLAY" : "PAUSE"}</small></div>)
                  : <div style={row}>No track on the other players</div>)}
                {page === "history" && gridMode && <div style={{ display: "flex", gap: 1.4, paddingBottom: 1 }}>
                  <button type="button" aria-label="Grid adjust: reset the adjusted beat grid" onClick={gridReset} style={{ ...screenBtn, ...row, fontSize: 2.8 }}>RESET</button>
                  <button type="button" aria-label="Grid adjust: snap grid to the cue point" onClick={() => { if (has) gridOp({ op: "set_downbeat", frame: d!.cue_s * sr }); }} style={{ ...screenBtn, ...row, fontSize: 2.8 }}>SNAP GRID(CUE)</button>
                  <button type="button" aria-label="Grid adjust: shift grid (reflect the sync adjustment)" onClick={gridShiftToMaster} style={{ ...screenBtn, ...row, fontSize: 2.8 }}>SHIFT GRID</button>
                </div>}
                {page === "history" && (history.length ? history.map((h, i) =>
                  <button key={h.id} type="button" aria-label={`Load previous track ${h.title}`} onClick={() => { api.loadDeck(n, h.id).catch(fail); setPage("play"); }}
                    style={{ ...screenBtn, ...row, width: "100%", textAlign: "left", fontSize: 3 }}><small style={{ width: 5, color: "#9aa0a6" }}>{i + 1}</small>{h.title}</button>)
                  : <div style={row}>No previous tracks</div>)}
                {page === "shortcut" && <div style={{ display: "flex", flexWrap: "wrap", gap: 1.4, paddingTop: 1 }}>
                  {tog("QUANTIZE", quantize, () => setQuantize((q) => !q))}
                  {tog("AUTO CUE", autoCue, () => setAutoCue((a) => !a))}
                  {tog(continuous ? "CONTINUE" : "SINGLE", continuous, () => setContinuous((c) => !c))}
                  {tog("JOG MODE", vinyl, () => { const v = !vinyl; setVinyl(v); pushVinyl(v, brake, start); }, vinyl ? "VINYL" : "CDJ")}
                  {tog("TEMPO RANGE", true, () => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]), rangeLabel)}
                  {tog("MASTER TEMPO", !!d?.keylock, () => has && tr(n, { action: "keylock", on: !d?.keylock }))}
                  {tog("TRACK / PLAYLIST / SEARCH", false, () => go?.("library"))}
                </div>}
              </div>
            )}
            {/* info row */}
            <div style={{ display: "flex", alignItems: "flex-end", gap: 2.2, height: 12, padding: "0 0.4px" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0.3, height: 11.8, justifyContent: "flex-end", lineHeight: 1 }}>
                <div style={{ border: "0.35px solid #e6e8ea", width: 11.5, height: 8, flexShrink: 0, boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1 }}>
                  <small style={{ display: "block", fontSize: 2, lineHeight: "2.2px", fontWeight: 700, marginTop: 0.3 }}>PLAYER</small><b style={{ display: "block", fontSize: 5, lineHeight: "5.2px", fontWeight: 300 }}>{n + 1}</b>
                </div>
                <span role="button" tabIndex={0} aria-label={`Play mode ${continuous ? "continue" : "single"}`} aria-pressed={continuous} onClick={() => setContinuous((c) => !c)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setContinuous((c) => !c); } }}
                  style={{ display: "block", cursor: "pointer", fontSize: 2, lineHeight: "2.4px", fontWeight: 700, height: 2.4, flexShrink: 0 }}>{continuous ? "CONTINUE" : "SINGLE"}</span>
              </div>
              <div style={{ lineHeight: 1, width: 9 }}>
                <small style={{ display: "block", fontSize: 2.1, fontWeight: 700 }}>TRACK</small>
                <span style={{ fontSize: 6, fontWeight: 300 }}>{trackNo > 0 ? String(trackNo).padStart(2, "0") : "--"}</span>
              </div>
              <span style={{ fontSize: 2.2, fontWeight: 700, border: `0.3px solid ${autoCue ? "#ff2a2a" : "#3a1010"}`, color: autoCue ? "#ff2a2a" : "#3a1010", padding: "0 0.6px", marginBottom: 6 }}>A.CUE</span>
              <button type="button" onClick={() => setRemain((r) => !r)} aria-label="Time mode" style={{ ...screenBtn, textAlign: "left", flex: 1 }}>
                <small style={{ display: "block", fontSize: 2.2, fontWeight: 700, color: "#d6d8da" }}>{remain ? "REMAIN" : "ELAPSED"}</small>
                <span style={{ fontSize: 8.4, fontWeight: 300 }}>{remain ? fmtTime(Math.max(0, (d?.duration_s ?? 0) - (d?.position_s ?? 0))) : fmtTime(d?.position_s)}</span>
              </button>
              <div style={{ lineHeight: 1, textAlign: "right" }}>
                <small style={{ display: "flex", gap: 1.2, justifyContent: "flex-end", fontSize: 2.2, fontWeight: 700, color: "#d6d8da", alignItems: "center" }}>TEMPO
                  <span style={{ border: "0.3px solid #ff2a2a", color: d?.keylock ? "#ff2a2a" : "#3a1010", padding: "0 0.8px" }}>MT</span>
                  <span style={{ background: d?.sync ? "#e8e8e8" : "#2a2c30", color: "#000", padding: "0 0.8px" }}>SYNC</span></small>
                <span style={{ fontSize: 7.2, fontWeight: 300, color: d?.sync ? "#9aa0a6" : undefined }}>{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(2)}`}<small style={{ fontSize: 2.8 }}>%</small></span>
              </div>
              <div style={{ border: "0.35px solid #e6e8ea", height: 10.4, padding: "0 1px", display: "flex", flexDirection: "column", lineHeight: 1, minWidth: 19, alignItems: "flex-end", justifyContent: "center", color: d?.is_master ? "#ff9a2a" : undefined }}>
                <b style={{ fontSize: 7, fontWeight: 300 }}>{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}</b><small style={{ fontSize: 2, fontWeight: 700 }}>BPM</small>
              </div>
            </div>
            {/* quantize, overview (needle search in pause), range and loop */}
            <div style={{ display: "flex", gap: 2.2, alignItems: "flex-end", flex: 1 }}>
              <div style={{ width: 13, lineHeight: 1, textAlign: "center", color: quantize ? "#ff2a2a" : "#4a4e54" }}>
                <small style={{ display: "block", fontSize: 2.2, fontWeight: 700, marginBottom: 0.6 }}>QUANTIZE</small>
                <b style={{ display: "block", border: `0.35px solid ${quantize ? "#ff2a2a" : "#4a4e54"}`, fontSize: 4, fontWeight: 400 }}>1</b>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", height: 2.8, marginBottom: 0.3 }}>
                  {hot.map((c, i) => <span key={i} style={{ width: 2.6, height: 2.6, fontSize: 2, fontWeight: 800, lineHeight: "2.6px", textAlign: "center", color: "#000", background: c ? PAD[i % 4] : "transparent" }}>{c ? "ABCDEFGH"[i] : ""}</span>)}
                </div>
                <div style={{ height: 8, overflow: "hidden", position: "relative" }} title="Needle search: touch the overall waveform while paused"><Waveform label={`Deck ${n + 1} overview (needle search while paused)`} placeholder={has ? undefined : "No track"} wf={detail?.waveform ?? null} height={8} resolution={4}
                  frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues} onSeek={(f) => { if (!d?.playing) tr(n, { action: "seek", frame: f }); else flash("NEEDLE SEARCH: PAUSE FIRST"); }} />
                  {detail?.waveform && <ActiveLoopMarks det={detail} />}</div>
                <div style={{ height: 2.6, marginTop: 0.4, borderRadius: 1.3, border: "0.3px solid #3a3d42", fontSize: 1.9, fontWeight: 700, color: "#9aa0a6", textAlign: "center", lineHeight: "2.6px" }}>NEEDLE COUNT DOWN</div>
              </div>
              <div style={{ width: 13, lineHeight: 1, textAlign: "center" }}>
                <b style={{ display: "block", background: "#ff2a2a", color: "#fff", fontSize: 3.6, fontWeight: 500, marginBottom: 1.2 }}>{rangeLabel}</b>
                <small style={{ display: "block", fontSize: 2.2, fontWeight: 700, color: d?.loop_active ? "#ff9a2a" : "#4a4e54" }}>↺ LOOP</small>
                <b style={{ display: "block", border: `0.35px solid ${d?.loop_active ? "#ff9a2a" : "#4a4e54"}`, color: d?.loop_active ? "#ff9a2a" : "#4a4e54", fontSize: 3.8, fontWeight: 400 }}>{loopTxt}</b>
              </div>
            </div>
          </div>
        </SScreen>

        {/* rotary pod: BACK, TAG TRACK, rotary selector, TRACK FILTER, SHORTCUT */}
        <SPush x={244.6} y={33.4} w={12.2} h={14.6} rx={1} label="" aria="Back" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5}
          onClick={() => { if (page !== "play" || beatSel) { setPage("play"); setBeatSel(false); } else go?.("library"); }} title="BACK: close the current screen (from the playback screen: the Library browser)" />
        <rect x={246.4} y={35.2} width={8.6} height={0.7} rx={0.3} fill="#6a6a6a" style={{ pointerEvents: "none" }} />
        <SPush x={259} y={33.4} w={13} h={14.6} rx={1} label="" aria={tagged ? "Tag track / remove (tagged)" : "Tag track / remove"} lit={tagged} color="url(#nxs2-podkey)" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5}
          disabled={!has} onClick={toggleTag} title="TAG TRACK / REMOVE: add the loaded track to the “Tag list” crate, or remove it" />
        <g onPointerDown={holdStart} onPointerMove={holdMove} onPointerUp={holdEnd} onPointerCancel={holdEnd}
          onKeyDownCapture={(e) => { if (gridMode && (e.key === "ArrowUp" || e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft")) { e.stopPropagation(); e.preventDefault(); gridTurn(e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : -1); } }}>
          <SKnob x={258.5} y={63.7} r={10.6} aria={gridMode ? "Rotary selector (grid adjust, 1 ms per step; press 1 s: zoom)" : "Rotary selector (waveform zoom; press 1 s: grid adjust)"}
            value={gridMode ? KNOB_MID : zoom} min={2} max={32} def={gridMode ? KNOB_MID : 8} onChange={knobChange}
            format={(x) => (gridMode ? "grid adjust: 1 ms per step" : `zoom ${Math.round(x)} beats`)} skirt="#0a0a0a" ring="#0a0a0a" tick="none" face="url(#nxs2-dark)" capFill="url(#nxs2-cone)" capScale={1.25} pointer="#9a9a9a" />
        </g>
        <circle cx={258.5} cy={63.7} r={11.2} fill="none" stroke="#f0f0f0" strokeWidth={1.6} style={{ pointerEvents: "none" }} />
        <SPush x={244.6} y={79.6} w={12.2} h={16.2} rx={1} label="" aria="Track filter / edit" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5}
          onClick={() => go?.("library")} title="TRACK FILTER / EDIT: filter tracks (BPM, key …) in the Library browser" />
        <SPush x={259} y={79.6} w={13} h={16.2} rx={1} label="" aria="Shortcut" lit={page === "shortcut"} color="url(#nxs2-podkey)" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5}
          onClick={() => togglePage("shortcut")} title="SHORTCUT: player settings screen (quantize, auto cue, single/continue, jog mode, tempo range, master tempo, Library categories)" />

        {/* right column top: standby, disc eject, vinyl speed adjust */}
        <circle cx={296.8} cy={33.2} r={0.65} fill="#5a1010" style={{ pointerEvents: "none" }}><title>STANDBY indicator (lights only in auto standby; never in SUBMOTIF)</title></circle>
        <SPush cx={296.8} cy={53.8} r={8.4} label="" aria="Disc eject" fill="url(#nxs2-dark)" ring="#3a3a3a" ringWidth={1.6} {...dead("disc drive")} />
        <path d="M294.3 54.6h5l-2.5-3.4ZM294.3 55.6h5v.8h-5Z" fill="#c8f000" style={{ pointerEvents: "none" }} />
        {([[119.8, "Vinyl speed adjust touch / brake", brake, (x: number) => { setBrake(x); if (vinyl) api.setControl("vinyl_brake", n, vinylTime(x)).catch(fail); }],
          [147.4, "Vinyl speed adjust release / start", start, (x: number) => { setStart(x); if (vinyl) api.setControl("vinyl_start", n, vinylTime(x)).catch(fail); }]] as [number, string, number, (x: number) => void][]).map(([y, aria, val, on]) => (
          <SKnob key={y} x={296.8} y={y} r={6.4} aria={aria} value={val} min={0} max={1} def={1} onChange={on} disabled={!vinyl}
            title={vinyl ? undefined : "VINYL SPEED ADJUST works in VINYL jog mode only"} format={(x) => { const t = vinylTime(x); return t === 0 ? "instant" : `${t.toFixed(2)} s`; }}
            skirt="#151515" ring="#2a2a2a" tick="none" face="url(#nxs2-dark)" capFill="#1a1a1a" pointer="#f2f2f2" />
        ))}

        {/* left column: USB stop, hot cues, bank, call/delete */}
        <rect x={5.3} y={23.3} width={20.5} height={18.7} fill="transparent"><title>{NA("USB media slot")}</title></rect>
        <rect x={5.5} y={61} width={35} height={20} fill="transparent"><title>{NA("SD card slot")}</title></rect>
        {chrome(34.1, 46.4, 4.4, "", { aria: "USB stop (unload the track)", disabled: !has || !!d?.playing, onClick: eject,
          title: d?.playing ? "USB STOP: not during playback" : "USB STOP: stop the medium and unload the track (the Library stands in for the USB device)" })}
        {[0, 1, 2, 3].map((i) => {
          const y = 103 + i * 25, slot = bank * 4 + i, c = hot[slot], col = PAD[i], letter = "ABCDEFGH"[slot];
          return (
            <g key={i}>
              <SPush x={11.6} y={y} w={22.9} h={12.8} rx={1.4} label="" color="#4a4a4a" fill="url(#nxs2-pad)" ring="#141414" ringWidth={0.8} lit={!!c} blink={shift && !!c} disabled={!has}
                aria={c ? `Hot cue ${letter}${shift ? " (delete)" : " (shift deletes)"}` : `Set hot cue ${letter}`} onDown={() => pad(slot, shiftKey.current)} onUp={padUp} />
              <rect x={13.8} y={y + 2.2} width={18.3} height={8.4} rx={0.3} fill="none" stroke={col} strokeWidth={0.8} opacity={c ? 1 : 0.5} filter={c ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
              {T(8.8, y + 7.6, "ABCD"[i], 3.6, bank ? "#bdbdbd" : "#f4f4f4")}
              {T(37.6, y + 7.6, "EFGH"[i], 3.6, bank ? "#f4f4f4" : "#bdbdbd")}
            </g>
          );
        })}
        {dot(10, 209.1, 4.3, "", { aria: "Hot cue bank A–D", fill: "url(#nxs2-cone)", ring: "#060606", ringWidth: 1, lit: bank === 0, color: "url(#nxs2-cone)", onClick: () => setBank(0) })}
        {dot(36.2, 209.1, 4.3, "", { aria: "Hot cue bank E–H", fill: "url(#nxs2-cone)", ring: "#060606", ringWidth: 1, lit: bank === 1, color: "url(#nxs2-cone)", onClick: () => setBank(1) })}
        {[10, 36.2].map((x, i) => <circle key={x} cx={x} cy={209.1} r={1.3} fill={bank === i ? "#2a6aff" : "#0c1a3a"} filter={bank === i ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />)}
        <SPush x={19.4} y={204.6} w={7.4} h={9} rx={0.8} label="" aria="Call / delete (next hot cue pad deletes)" lit={shift} color="#d8d8d8" fill="url(#nxs2-dark)" ring="#060606" ringWidth={0.6}
          title="CALL / DELETE: latch (stored hot cues flash), then press a hot cue pad to delete it; press again to cancel" onClick={() => setShift((s) => !s)} />

        {/* DIRECTION lever: SLIP REV (momentary) / FWD / REV */}
        <rect x={10.3} y={leverY} width={13} height={6} rx={0.6} fill="url(#nxs2-lever)" stroke="#0a0a0a" strokeWidth={0.4} style={{ pointerEvents: "none" }} />
        <rect x={11.2} y={leverY + 1.2} width={11.2} height={3.4} rx={0.4} fill="none" stroke="#7a7a7a" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
        <SPush x={9.2} y={229.8} w={16.8} h={5.4} rx={0.3} label="" aria="Slip reverse (hold)" fill="transparent" ring="transparent" ringWidth={0} color="transparent"
          lit={slipRev} disabled={!has} onDown={slipRevDown} onUp={slipRevUp} title="DIRECTION: SLIP REV (hold) — slip reverse while held, regardless of SLIP" />
        <SPush x={9.2} y={235.4} w={16.8} h={6.2} rx={0.3} label="" aria="Direction forward" fill="transparent" ring="transparent" ringWidth={0} color="transparent"
          lit={lever === "fwd" && !slipRev} disabled={!has} onClick={() => setDir(false)} title="DIRECTION: FWD" />
        <SPush x={9.2} y={241.8} w={16.8} h={6.6} rx={0.3} label="" aria="Direction reverse" fill="transparent" ring="transparent" ringWidth={0} color="transparent"
          lit={lever === "rev" && !slipRev} disabled={!has} onClick={() => setDir(true)} title="DIRECTION: REV (with SLIP on: slip reverse, cancelled after 8 beats)" />
        <g style={{ pointerEvents: "none" }} className={revCancelled && lever === "rev" && !d?.reverse ? "blink" : undefined} aria-label={`REV indicator ${d?.reverse ? "lit" : revCancelled && lever === "rev" ? "flashing" : "off"}`}>
          <rect x={30.8} y={243.6} width={10.8} height={5} rx={0.6} fill={d?.reverse || (revCancelled && lever === "rev") ? "#e81c1c" : "#3a0c0c"} filter={d?.reverse ? "url(#glow)" : undefined} />
          {T(36.2, 247.2, "REV", 3.4, d?.reverse || (revCancelled && lever === "rev") ? "#2a0000" : "#a02a2a", 600)}
        </g>

        {/* track search / search */}
        {chrome(12.9, 276.3, 6.2, "|◀◀", { aria: "Track search back (twice: previous track)", disabled: !has, onClick: trackBack })}
        {chrome(33, 276.3, 6.2, "▶▶|", { aria: "Track search forward (next track)", onClick: () => trackStep(1) })}
        {chrome(12.9, 302.8, 6.2, "◀◀", { aria: adjust ? `Search back (${adjust.which} adjust)` : "Search back", disabled: !has, onDown: () => searchDown(-1), onUp: searchUp })}
        {chrome(33, 302.8, 6.2, "▶▶", { aria: adjust ? `Search forward (${adjust.which} adjust)` : "Search forward", disabled: !has, onDown: () => searchDown(1), onUp: searchUp })}

        {/* CUE and PLAY/PAUSE */}
        <SPush cx={22.8} cy={341.3} r={16.1} label="CUE" color="url(#nxs2-bigcone)" ring={atCue || (has && !d?.playing) ? ORANGE : "#5a3018"} ringWidth={3.3} fill="url(#nxs2-bigcone)" textColor="#151515" litText="#151515" size={3.6} aria="Cue"
          disabled={!has} lit={atCue && !d?.playing} blink={has && !d?.playing && !atCue}
          onDown={() => tr(n, { action: "cue_down" })} onUp={() => tr(n, { action: "cue_up" })} />
        <SPush cx={23} cy={387.5} r={16.1} label="▶/❚❚" color="url(#nxs2-bigcone)" ring={has ? "#18e028" : "#0c4a12"} ringWidth={3.3} fill="url(#nxs2-bigcone)" textColor="#151515" litText="#151515" size={3.6} aria={d?.playing ? "Pause" : "Play"}
          disabled={!has} lit={d?.playing} blink={has && !d?.playing}
          onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize })} />
        {[[22.8, 341.3], [23, 387.5]].map(([cx, cy]) => <circle key={cy} cx={cx} cy={cy} r={14.3} fill="none" stroke="#1a1a1a" strokeWidth={0.6} style={{ pointerEvents: "none" }} />)}

        {/* loop section */}
        <SPush cx={59} cy={154.7} r={8.1} label="" aria={adjust?.which === "in" ? "Loop in (adjusting)" : "Loop in / cue (in adjust; hold: 4-beat loop)"} fill="url(#nxs2-orangedim)" ring="#0c0c0c" ringWidth={2} color="url(#nxs2-orange)"
          disabled={!has} lit={adjust?.which === "out" ? false : !!(d?.loop_active || loopIn != null)} blink={adjust?.which === "in"} {...inCue}
          title="IN/CUE: loop in + real-time cue; hold 1 s: 4-beat loop; during a loop: IN ADJUST (SEARCH ◀◀ ▶▶ move the point ½ frame)" />
        <SPush cx={84.6} cy={154.7} r={8.1} label="" aria={adjust?.which === "out" ? "Loop out (adjusting)" : "Loop out (out adjust)"} fill="url(#nxs2-orangedim)" ring="#0c0c0c" ringWidth={2} color="url(#nxs2-orange)"
          disabled={!has} lit={adjust?.which === "in" ? false : d?.loop_active} blink={adjust?.which === "out"} onClick={loopOut}
          title="LOOP OUT: set the loop out point and start the loop (loop in = IN/CUE point or the cue point); during a loop: OUT ADJUST" />
        {dot(114.8, 154.7, 6.3, "", { aria: "Reloop / exit", ring: "#050505", ringWidth: 1.4, lit: d?.loop_active, color: "url(#nxs2-dark)", disabled: !has || !(d && d.loop_end_s > d.loop_start_s),
          onClick: () => { tr(n, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); setAdjust(null); } })}
        <circle cx={114.8} cy={154.7} r={1.3} fill={d?.loop_active ? "#ff8a1c" : "#5a3010"} filter={d?.loop_active ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        {dot(59, 179.5, 4.5, "", { aria: "4 / 8 beat loop (loop cutter)", ring: "#d4d4d4", ringWidth: 1.1, disabled: !d?.grid_valid, ...beat48,
          title: "4/8BEAT: press = 4-beat loop, hold 1 s = 8-beat loop; while looping: LOOP CUTTER (halve)" })}
        {dot(59, 199.2, 4.4, "", { aria: "Slip", ring: "#050505", ringWidth: 1, lit: d?.slip, color: "url(#nxs2-dark)", disabled: !has, onClick: () => tr(n, { action: "slip", on: !d?.slip }) })}
        <circle cx={59} cy={199.2} r={1.4} fill={d?.slip ? "#ff1a1a" : "#4a0c0c"} filter={d?.slip ? "url(#glow)" : undefined} className={d?.slip_active ? "blink" : undefined} style={{ pointerEvents: "none" }} />

        {/* cue/loop call, delete, memory */}
        {dot(207.6, 154.7, 3.9, "◀", { aria: d?.loop_active ? "Loop 1/2X" : "Cue/loop call previous", textColor: ORANGE, size: 2.3,
          disabled: !(d?.loop_active || mems.some((c) => c.frame < pos - HALF)), onClick: () => (d?.loop_active ? loopScale(0.5) : callMem(-1)) })}
        {dot(225.4, 154.7, 3.9, "▶", { aria: d?.loop_active ? "Loop 2X" : "Cue/loop call next", textColor: ORANGE, size: 2.3,
          disabled: !(d?.loop_active || mems.some((c) => c.frame > pos + HALF)), onClick: () => (d?.loop_active ? loopScale(2) : callMem(1)) })}
        {dot(246.7, 154.7, 6.4, "", { aria: "Delete memory point", ring: "#3a3a3a", ringWidth: 1.2, disabled: !memAtPos, onClick: delMem,
          title: "DELETE: delete the stored point called out with CUE/LOOP CALL (the memory point at the current position)" })}
        <circle cx={246.7} cy={154.7} r={4.6} fill="none" stroke="#0a0a0a" strokeWidth={0.6} style={{ pointerEvents: "none" }} />
        {dot(264.8, 154.7, 4.2, "", { aria: "Memory", disabled: !has, onClick: memory, title: "MEMORY: store the cue point (during loop playback: the loop in point) as a memory point" })}

        {/* jog: SJog handles touch (platter = scratch in VINYL, ring = bend); ring and on-jog display drawn above */}
        <SJog cx={JX} cy={JY} r={104} innerR={40} n={n} d={d} tr={tr} vinyl={vinyl} sensitivity={0.5 + jogAdj} color={color} />
        <JogFace vinyl={vinyl} rot={rot} frac={frac} cueRot={cueRot} />

        <SKnob x={251} y={182.1} r={5.8} aria="Jog adjust" value={jogAdj} min={0} max={1} def={0.5} onChange={setJogAdj} format={(x) => (x < 0.33 ? "light" : x > 0.66 ? "heavy" : "normal")}
          skirt="#0c0c0c" ring="#0c0c0c" tick="none" face="url(#nxs2-cone)" capFill="url(#nxs2-cone)" pointer="#f8f8f8" />
        {dot(264.9, 328.6, 5.2, "", { aria: "Tempo reset", ring: "#3a3a3a", ringWidth: 1.2, lit: resetOn, color: "url(#nxs2-dark)", disabled: !has || d?.sync, onClick: toggleReset,
          title: "TEMPO RESET: play at the original tempo regardless of the slider (press again to return to the slider)" })}

        {/* VINYL / CDJ indicators + JOG MODE */}
        <g style={{ pointerEvents: "none" }}>
          <rect x={280} y={168.2} width={13} height={4.6} rx={0.4} fill={vinyl ? "#3a5cff" : "#121a3a"} filter={vinyl ? "url(#glow)" : undefined} />
          {T(286.5, 171.8, "VINYL", 3.3, vinyl ? "#0a0a3a" : "#3a5cff", 700)}
          <rect x={280} y={175.6} width={13} height={4.6} rx={0.4} fill={!vinyl ? "#9ad42a" : "#1e2a0a"} filter={!vinyl ? "url(#glow)" : undefined} />
          {T(286.5, 179.2, "CDJ", 3.3, !vinyl ? "#102000" : "#8ac42a", 700)}
        </g>
        <SPush x={298.4} y={168.6} w={13.4} h={11.6} rx={0.8} label={<><tspan x={305.1} dy={-1.5}>JOG</tspan><tspan x={305.1} dy={3.1}>MODE</tspan></>} size={2.7}
          aria={`Jog mode (${vinyl ? "vinyl" : "CDJ"})`} fill="url(#nxs2-podkey)" ring="#3a3a3a" ringWidth={0.5} textColor="#e6e6e6"
          onClick={() => { const v = !vinyl; setVinyl(v); pushVinyl(v, brake, start); }} title="JOG MODE: VINYL (scratch, vinyl speed adjust) / CDJ" />

        {/* beat sync section */}
        {chrome(287, 206.8, 6.6, "", { aria: "Beat sync (hold: instant doubles)", disabled: !has, lit: d?.sync, ...press("sync", () => tr(n, { action: "sync", on: !d?.sync }), instDoubles),
          title: "BEAT SYNC: sync to the master player; hold 1 s: INST. DOUBLES (play the master's track from the same position)" })}
        {chrome(307, 206.8, 6.6, "", { aria: "Beat sync master", disabled: !has, lit: d?.is_master, onClick: () => tr(n, { action: "master" }) })}
        <g style={{ pointerEvents: "none" }}>
          <rect x={281} y={204.6} width={12} height={4.4} rx={0.6} fill={d?.sync ? "#f6f6f6" : "#9a9a9a"} filter={d?.sync ? "url(#glow)" : undefined} />
          {T(287, 208.2, "SYNC", 3.1, "#101010", 600)}
          <rect x={301} y={204.6} width={12} height={4.4} rx={0.6} fill={d?.is_master ? "#ff9a3a" : "#7a4a24"} filter={d?.is_master ? "url(#glow)" : undefined} />
          {T(307, 208.1, "MASTER", 2.8, "#2a1000", 600)}
        </g>

        {/* tempo */}
        {chrome(296.7, 230.6, 3.7, "", { aria: `Tempo range ${rangeLabel}`, onClick: () => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]), title: "TEMPO ±6/±10/±16/WIDE (±100 %; −100 % stops the track)" })}
        {chrome(296.8, 254.6, 4, "", { aria: "Master tempo", disabled: !has, lit: d?.keylock, onClick: () => tr(n, { action: "keylock", on: !d?.keylock }) })}
        <circle cx={296.8} cy={254.6} r={1.5} fill={d?.keylock ? "#ff1a1a" : "#4a0c0c"} filter={d?.keylock ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        <rect x={276.8} y={327.9} width={3.7} height={1.5} rx={0.4} fill={resetOn ? "#d8f000" : "#3a4010"} filter={resetOn ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        <SFader x={295.8} y={278.6} w={1.8} h={100} aria={`Deck ${n + 1} tempo`} value={Math.max(-range, Math.min(range, pitch))} min={-range} max={range} def={0} invert centerDetent
          onChange={has && !d?.sync ? setPitch : undefined} format={(x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} percent`} capw={17.8} caph={19.4} tickSide="none"
          capFill="url(#nxs2-fcap)" capLine="#f6f6f6" slotFill="#000" />
        <g style={{ pointerEvents: "none" }} transform={`translate(0 ${capY})`}>
          <rect x={288.1} y={-9.7} width={17.6} height={4.6} rx={0.8} fill="#4a4a4a" opacity={0.85} />
          <path d="M288.3 -5H305.5M288.3 5.2H305.5" stroke="#0c0c0c" strokeWidth={0.5} />
        </g>
      </Unit>
    </div>
  );
}
