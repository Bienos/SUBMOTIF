// LICENSED SKIN (compiled only with SUBMOTIF_LICENSED_SKINS=1). True-scale (mm) CDJ-2000NXS2 multi player top panel.
// Geometry: measured from the official top-down product render (pioneerdj.com product page), scaled to the published
// 320 mm (W) × 414.4 mm (D) size from the operating instructions; part names follow the manual's "Control panel"
// drawing; colours sampled from the same render. No manufacturer logos are drawn. Enabled controls drive the engine;
// controls SUBMOTIF cannot honour stay drawn but disabled with the reason.
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import { api, CueInfo, errText, fmtTime, TrackDetail } from "../../../api";
import { useApp } from "../../../ctx";
import { Waveform } from "../../Waveform";
import { Label, SFader, SJog, SKnob, SPush, SScreen, Unit } from "../../rig/Svg";
import { NA, type PlayerProps } from "./common";

// Hot-cue frame colours as printed around the reference pads (A/E … D/H); both banks share the pad frames.
const PAD = ["#f21a1a", "#43e0e8", "#f2ea1a", "#2a8cf0"];
const RANGES = [6, 10, 16, 50];
const JUMPS = [1, 2, 4, 8, 16, 32, 64];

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

export function Cdj2000Unit({ n, d, tr, color }: PlayerProps) {
  const { notify, go } = useApp() as any;
  const [detail, setDetail] = useState<TrackDetail | null>(null);
  const [shift, setShift] = useState(false); // CALL/DELETE latched: next hot-cue pad deletes
  const [bank, setBank] = useState(0); // hot-cue bank: 0 = A–D, 1 = E–H
  const [quantize, setQuantize] = useState(true);
  const [range, setRange] = useState(10);
  const [jump, setJump] = useState(1);
  const [vinyl, setVinyl] = useState(true);
  const [jogAdj, setJogAdj] = useState(0.5);
  const [zoom, setZoom] = useState(8);
  const [remain, setRemain] = useState(true);
  const [loopIn, setLoopIn] = useState<number | null>(null);
  const [slipRev, setSlipRev] = useState(false);
  const slipRevOwnsSlip = useRef(false);
  const [local, setLocal] = useState<{ v: number; at: number } | null>(null);
  // TEMPO RESET (toggle, as on the unit): while on the deck plays at the original speed and the slider position is held.
  const [resetOn, setResetOn] = useState(false);
  const [held, setHeld] = useState(0);
  const beatDown = useRef(0);
  const reload = () => { if (d?.asset_id) api.trackDetail(d.asset_id).then(setDetail).catch(() => setDetail(null)); else setDetail(null); };
  useEffect(() => { reload(); setLoopIn(null); }, [d?.asset_id]);
  const has = !!d?.has_track;
  const sr = detail?.sample_rate ?? 44100;
  const pos = d?.position_frames ?? 0;
  const g = detail?.grid;
  const fpb = g?.frames_per_beat ?? sr / 2;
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
    setLocal({ v: x, at: Date.now() }); tr(n, { action: "rate", rate: 1 + x / 100 });
  };
  const toggleReset = () => {
    if (!d) return;
    if (!resetOn) { setHeld(engine); setResetOn(true); tr(n, { action: "rate", rate: 1 }); }
    else { setResetOn(false); setLocal({ v: held, at: Date.now() }); tr(n, { action: "rate", rate: 1 + held / 100 }); }
  };
  const cues = detail?.cues ?? [];
  const hot: (CueInfo | undefined)[] = Array.from({ length: 8 }, (_, i) => cues.find((c) => c.hotcue_slot === i));
  const hotFrames = hot.filter(Boolean).map((c) => c!.frame).sort((a, b) => a - b);
  const call = (dir: 1 | -1) => {
    const t = dir > 0 ? hotFrames.find((f) => f > pos + 10) : [...hotFrames].reverse().find((f) => f < pos - 10);
    if (t != null) tr(n, { action: "seek", frame: t });
  };
  const pad = async (i: number, del: boolean) => {
    if (!d?.asset_id) return;
    const c = hot[i];
    try {
      if (c && (del || shift)) { await api.deleteCue(c.id); setShift(false); reload(); }
      else if (c) tr(n, { action: "seek", frame: c.frame });
      else { await api.setHotcue(d.asset_id, i, snap(pos)); reload(); }
    } catch (e) { notify(errText(e), "err"); }
  };
  // Loop length ×½ (cutter / 1/2X) or ×2 (2X) while a loop plays.
  const loopScale = (k: number) => {
    if (!d?.loop_active) return;
    const a = d.loop_start_s * sr, len = (d.loop_end_s - d.loop_start_s) * sr * k;
    if (len > sr * 0.01 && a + len < d.duration_s * sr) tr(n, { action: "loop_set", start: a, end: a + len });
  };
  // 4/8BEAT (LOOP CUTTER): press = 4-beat loop, hold ≥ 1 s = 8-beat loop; while looping it halves the loop.
  const beatUp = () => {
    if (!beatDown.current) return;
    const long = Date.now() - beatDown.current >= 1000;
    beatDown.current = 0;
    if (d?.loop_active) loopScale(0.5); else tr(n, { action: "loop", beats: long ? 8 : 4 });
  };
  const atCue = has && Math.abs((d?.position_s ?? 0) - (d?.cue_s ?? -1)) < 0.02;
  const beatNo = d?.grid_valid ? Math.floor(d.beat) : null;
  // SLIP REV lever (momentary up position): reverse with slip while held, then return to the slip (shadow) position.
  const slipRevDown = () => {
    if (!has) return;
    slipRevOwnsSlip.current = !d?.slip;
    if (!d?.slip) tr(n, { action: "slip", on: true });
    tr(n, { action: "reverse", on: true });
    setSlipRev(true);
  };
  const slipRevUp = () => {
    if (!slipRev) return;
    tr(n, { action: "reverse", on: false });
    if (slipRevOwnsSlip.current) tr(n, { action: "slip", on: false });
    slipRevOwnsSlip.current = false;
    setSlipRev(false);
  };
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
  // Green-ringed screen key (BROWSE …) and the source keys.
  const skey = (x: number, y: number, w: number, label: string, ring: string, extra: Record<string, any> = {}) =>
    <SPush key={label} x={x} y={y} w={w} h={7.1} rx={1} label={label} size={3.5} fill="#030303" ring={ring} ringWidth={0.9} textColor={ring === "#f4f4f4" ? "#f4f4f4" : ring} {...extra} />;
  const zeroLit = resetOn;
  const rangeLabel = range === 50 ? "WIDE" : `±${range}`;
  const loopBeatsNow = d?.loop_active && d.bpm ? ((d.loop_end_s - d.loop_start_s) * d.bpm) / 60 : null;
  const loopTxt = loopBeatsNow == null ? "--" : loopBeatsNow < 0.97 ? `1/${Math.round(1 / loopBeatsNow)}` : `${Math.round(loopBeatsNow)}`;
  const nextHot = hotFrames.find((f) => f > pos + 10);
  const countdown = nextHot != null && d?.grid_valid ? (() => { const b = Math.max(0, Math.floor((nextHot - pos) / fpb)); return `${Math.floor(b / 4)}.${(b % 4) + 1}`; })() : "--.-";
  const lever = slipRev ? 230.6 : d?.reverse ? 241.8 : 236.2;
  const capY = 278.6 + ((Math.max(-range, Math.min(range, pitch)) + range) / (2 * range)) * 100;
  const screenBtn: CSSProperties = { background: "none", border: 0, padding: 0, minHeight: 0, color: "inherit", fontFamily: "inherit", cursor: "pointer", lineHeight: 1 };

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/submotif-asset"); if (id) api.loadDeck(n, id).catch((x) => notify(errText(x), "err")); }}>
      <Unit w={W} h={H} bg={BG} label={`Deck ${n + 1}`} className="lic-unit">
        <Panel />

        {/* source keys (left of the screen) */}
        {skey(55, 17.4, 14.2, "rekordbox", "#f4f4f4", { size: 2.5, ...dead("rekordbox library link — tracks come from the SUBMOTIF Library") })}
        {skey(55, 32.2, 14.2, "LINK", "#3a78ff", { ...dead("Pro DJ Link media sharing") })}
        {skey(55, 47.2, 14.2, "USB", LIME, { ...dead("USB media — tracks come from the Library") })}
        {skey(55, 62.2, 14.2, "SD", LIME, { ...dead("SD card media — tracks come from the Library") })}
        {skey(55, 77.2, 14.2, "DISC", LIME, { ...dead("disc drive — tracks come from the Library") })}
        {dot(62.2, 100.4, 3.9, "", { aria: "Time mode (elapsed / remain)", onClick: () => setRemain((r) => !r), title: "TIME MODE: elapsed / remaining time (auto cue not available)" })}
        {dot(62.4, 118.4, 4, "", { aria: "Quantize", lit: quantize, color: "url(#nxs2-dark)", onClick: () => setQuantize((q) => !q) })}
        <circle cx={62.4} cy={118.4} r={1.3} fill={quantize ? "#ff1a1a" : "#4a0c0c"} filter={quantize ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />

        {/* screen keys (above the screen) */}
        {skey(91.9, 17.5, 28.8, "BROWSE", LIME, { onClick: () => go?.("library"), title: "BROWSE: open the Library" })}
        {skey(127.7, 17.5, 28.8, "TAG LIST", LIME, dead("tag list"))}
        {skey(163.3, 17.5, 29.2, "INFO", LIME, dead("track info / link info screen"))}
        {skey(199.4, 17.5, 28.8, "MENU", LIME, dead("unit settings menu / utility"))}

        {/* touch display */}
        <SScreen x={82.6} y={36.5} w={151.4} h={83}>
          <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 3, color: "#eef0f2", gap: 0.8, padding: "0.8px 0.6px", boxSizing: "border-box" }}>
            {/* track title bar */}
            <div style={{ display: "flex", alignItems: "center", height: 5.6, background: "linear-gradient(90deg,#5a7fd0,#3a5aa8 60%,#1e3a80)", padding: "0 1.4px", gap: 1.4 }}>
              <span style={{ fontSize: 4 }}>♪</span>
              <b style={{ flex: 1, fontSize: 4.2, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d?.title ?? "No track loaded"}{detail?.summary?.artist ? <span style={{ color: "#c8d4f0", fontWeight: 400 }}>{` — ${detail.summary.artist}`}</span> : null}</b>
              <span style={{ background: "#e8ecf4", color: "#1e3a80", fontSize: 2.4, fontWeight: 800, padding: "0 0.6px" }}>KEY</span>
              <b style={{ fontSize: 4.2, fontWeight: 500 }}>{detail?.summary?.camelot ?? "—"}</b>
            </div>
            {/* loop mode / beat jump / phase / countdown */}
            <div style={{ display: "flex", alignItems: "center", height: 9.4, gap: 2 }}>
              <button type="button" style={{ ...screenBtn, width: 13, height: 8.6, background: "#3a3d42", border: "0.3px solid #6a6e74", fontSize: 2.4, fontWeight: 700, color: "#e8e8e8", textAlign: "left", paddingLeft: 1.2, lineHeight: "2.7px" }}
                aria-label={`Beat jump size ${jump}`} title="Beat jump size (click to change)" onClick={() => setJump((j) => JUMPS[(JUMPS.indexOf(j) + 1) % JUMPS.length])}>JUMP<br />SIZE</button>
              <button type="button" disabled={!d?.grid_valid} style={{ ...screenBtn, width: 15, height: 8.6, background: "#26292d", border: "0.3px solid #4a4e54", clipPath: "polygon(20% 0,100% 0,100% 100%,20% 100%,0 50%)", fontSize: 2.8, color: "#e8e8e8" }}
                aria-label={`Jump back ${jump} beats`} onClick={() => tr(n, { action: "beat_jump", beats: -jump })}>{jump} Beat</button>
              <div style={{ width: 13, fontSize: 2.3, fontWeight: 800, lineHeight: "2.5px", color: d?.is_master ? "#ff9a2a" : "#4a4e54" }}>MASTER<br />CLOCK</div>
              <div style={{ flex: 1, height: 7, position: "relative" }} title="Beat position in the bar">
                <div style={{ position: "absolute", left: 0, right: 0, top: 3.4, height: 0.3, background: "#ff9a2a" }} />
                {[0, 1, 2, 3].map((b) => <i key={b} style={{ position: "absolute", left: `${b * 25 + 2}%`, top: 1.4, width: "21%", height: 4.2, borderLeft: "0.3px solid #9aa0a6", background: beatNo != null && ((beatNo % 4) + 4) % 4 === b ? "#ff2d2d" : "transparent", opacity: 0.85 }} />)}
              </div>
              <div style={{ width: 20, lineHeight: 1, color: "#ff9a2a", fontSize: 5.6 }} title="Bars.beats to the next hot cue">{countdown}<small style={{ fontSize: 2.2, fontWeight: 700 }}> Bars</small></div>
              <button type="button" disabled={!d?.grid_valid} style={{ ...screenBtn, width: 15, height: 8.6, background: "#26292d", border: "0.3px solid #4a4e54", clipPath: "polygon(0 0,80% 0,100% 50%,80% 100%,0 100%)", fontSize: 2.8, color: "#e8e8e8" }}
                aria-label={`Jump forward ${jump} beats`} onClick={() => tr(n, { action: "beat_jump", beats: jump })}>{jump} Beat</button>
            </div>
            <div style={{ position: "relative", height: 32, overflow: "hidden" }}>
              <Waveform label={`Deck ${n + 1} beat view`} placeholder={has ? undefined : " "} wf={detail?.waveform ?? null} height={32} resolution={4} beats={g?.beats} beatInBar={g?.beat_in_bar}
                cues={detail?.cues} frames={detail?.frames ?? undefined} position={pos} view={[pos - fpb * zoom, pos + fpb * zoom]} />
              <span style={{ position: "absolute", right: 1, bottom: -0.6, fontSize: 2.1, border: "0.3px solid #9aa0a6", padding: "0 0.8px", color: "#e8e8e8", background: "#000" }}>ZOOM</span>
            </div>
            {/* info row */}
            <div style={{ display: "flex", alignItems: "flex-end", gap: 2.6, height: 12, padding: "0 0.4px" }}>
              <div style={{ border: "0.35px solid #e6e8ea", width: 11.5, height: 10.4, display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1 }}>
                <small style={{ fontSize: 2.1, fontWeight: 700, marginTop: 0.5 }}>PLAYER</small><b style={{ fontSize: 7.2, fontWeight: 300 }}>{n + 1}</b>
              </div>
              <button type="button" onClick={() => setRemain((r) => !r)} aria-label="Time mode" style={{ ...screenBtn, textAlign: "left", flex: 1 }}>
                <small style={{ display: "block", fontSize: 2.2, fontWeight: 700, color: "#d6d8da" }}>{remain ? "REMAIN" : "ELAPSED"}</small>
                <span style={{ fontSize: 9, fontWeight: 300 }}>{remain ? fmtTime(Math.max(0, (d?.duration_s ?? 0) - (d?.position_s ?? 0))) : fmtTime(d?.position_s)}</span>
              </button>
              <div style={{ lineHeight: 1, textAlign: "right" }}>
                <small style={{ display: "flex", gap: 1.2, justifyContent: "flex-end", fontSize: 2.2, fontWeight: 700, color: "#d6d8da", alignItems: "center" }}>TEMPO
                  <span style={{ border: "0.3px solid #ff2a2a", color: d?.keylock ? "#ff2a2a" : "#3a1010", padding: "0 0.8px", background: d?.keylock ? "transparent" : "transparent" }}>MT</span>
                  <span style={{ background: d?.sync ? "#e8e8e8" : "#2a2c30", color: "#000", padding: "0 0.8px" }}>SYNC</span></small>
                <span style={{ fontSize: 7.6, fontWeight: 300 }}>{`${pitch >= 0 ? "+" : "−"}${Math.abs(pitch).toFixed(2)}`}<small style={{ fontSize: 2.8 }}>%</small></span>
              </div>
              <div style={{ border: "0.35px solid #e6e8ea", height: 10.4, padding: "0 1px", display: "flex", flexDirection: "column", lineHeight: 1, minWidth: 19, alignItems: "flex-end", justifyContent: "center" }}>
                <b style={{ fontSize: 7, fontWeight: 300 }}>{d?.bpm ? (d.bpm * (d.rate || 1)).toFixed(1) : "—"}</b><small style={{ fontSize: 2, fontWeight: 700 }}>BPM</small>
              </div>
            </div>
            {/* quantize, overview (needle search), range and loop */}
            <div style={{ display: "flex", gap: 2.2, alignItems: "flex-end", flex: 1 }}>
              <div style={{ width: 13, lineHeight: 1, textAlign: "center", color: quantize ? "#ff2a2a" : "#4a4e54" }}>
                <small style={{ display: "block", fontSize: 2.2, fontWeight: 700, marginBottom: 0.6 }}>QUANTIZE</small>
                <b style={{ display: "block", border: `0.35px solid ${quantize ? "#ff2a2a" : "#4a4e54"}`, fontSize: 4, fontWeight: 400 }}>1</b>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", height: 2.8, marginBottom: 0.3 }}>
                  {hot.map((c, i) => <span key={i} style={{ width: 2.6, height: 2.6, fontSize: 2, fontWeight: 800, lineHeight: "2.6px", textAlign: "center", color: "#000", background: c ? PAD[i % 4] : "transparent" }}>{c ? "ABCDEFGH"[i] : ""}</span>)}
                </div>
                <div style={{ height: 8, overflow: "hidden" }}><Waveform label={`Deck ${n + 1} overview (needle search)`} placeholder={has ? undefined : "No track"} wf={detail?.waveform ?? null} height={8} resolution={4}
                  frames={detail?.frames ?? undefined} position={pos} cues={detail?.cues} onSeek={(f) => tr(n, { action: "seek", frame: f })} /></div>
                <div style={{ height: 2.6, marginTop: 0.4, borderRadius: 1.3, border: "0.3px solid #3a3d42", fontSize: 1.9, fontWeight: 700, color: "#9aa0a6", textAlign: "center", lineHeight: "2.6px" }}>NEEDLE SEARCH</div>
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
        <SPush x={244.6} y={33.4} w={12.2} h={14.6} rx={1} label="" aria="Back" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5} onClick={() => go?.("library")} title="BACK: return to the Library" />
        <rect x={246.4} y={35.2} width={8.6} height={0.7} rx={0.3} fill="#6a6a6a" style={{ pointerEvents: "none" }} />
        <SPush x={259} y={33.4} w={13} h={14.6} rx={1} label="" aria="Tag track / remove" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5} {...dead("tag list")} />
        <SKnob x={258.5} y={63.7} r={10.6} aria="Rotary selector (waveform zoom)" value={zoom} min={2} max={32} def={8} onChange={(x) => setZoom(Math.round(x))}
          format={(x) => `zoom ${Math.round(x)} beats`} skirt="#0a0a0a" ring="#0a0a0a" tick="none" face="url(#nxs2-dark)" capFill="url(#nxs2-cone)" capScale={1.25} pointer="#9a9a9a" />
        <circle cx={258.5} cy={63.7} r={11.2} fill="none" stroke="#f0f0f0" strokeWidth={1.6} style={{ pointerEvents: "none" }} />
        <SPush x={244.6} y={79.6} w={12.2} h={16.2} rx={1} label="" aria="Track filter / edit" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5} {...dead("track filter")} />
        <SPush x={259} y={79.6} w={13} h={16.2} rx={1} label="" aria="Shortcut" fill="url(#nxs2-podkey)" ring="#0a0a0a" ringWidth={0.5} {...dead("shortcut menu")} />

        {/* right column top: standby, disc eject, vinyl speed adjust */}
        <circle cx={296.8} cy={33.2} r={0.65} fill="#5a1010" style={{ pointerEvents: "none" }} />
        <SPush cx={296.8} cy={53.8} r={8.4} label="" aria="Disc eject" fill="url(#nxs2-dark)" ring="#3a3a3a" ringWidth={1.6} {...dead("disc drive — tracks come from the Library")} />
        <path d="M294.3 54.6h5l-2.5-3.4ZM294.3 55.6h5v.8h-5Z" fill="#c8f000" style={{ pointerEvents: "none" }} />
        {[119.8, 147.4].map((y, i) => (
          <SKnob key={y} x={296.8} y={y} r={6.4} aria={i ? "Vinyl speed adjust release / start" : "Vinyl speed adjust touch / brake"} value={0.5} min={0} max={1} def={0.5} disabled
            title={NA("vinyl start/brake time")} skirt="#151515" ring="#2a2a2a" tick="none" face="url(#nxs2-dark)" capFill="#1a1a1a" pointer="#f2f2f2" />
        ))}

        {/* left column: USB stop, hot cues, bank, call/delete */}
        <rect x={5.3} y={23.3} width={20.5} height={18.7} fill="transparent"><title>{NA("USB media — tracks come from the Library")}</title></rect>
        <rect x={5.5} y={61} width={35} height={20} fill="transparent"><title>{NA("SD card media — tracks come from the Library")}</title></rect>
        {chrome(34.1, 46.4, 4.4, "", { aria: "USB stop", ...dead("USB eject — tracks come from the Library") })}
        {[0, 1, 2, 3].map((i) => {
          const y = 103 + i * 25, slot = bank * 4 + i, c = hot[slot], col = PAD[i], letter = "ABCDEFGH"[slot];
          return (
            <g key={i}>
              <SPush x={11.6} y={y} w={22.9} h={12.8} rx={1.4} label="" color="#4a4a4a" fill="url(#nxs2-pad)" ring="#141414" ringWidth={0.8} lit={false} disabled={!has}
                aria={c ? `Hot cue ${letter} (shift deletes)` : `Set hot cue ${letter}`} onClick={(e) => pad(slot, e.shiftKey)} />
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
          title="CALL / DELETE: latch, then press a hot cue pad to delete it" onClick={() => setShift((s) => !s)} />

        {/* DIRECTION lever: SLIP REV (momentary) / FWD / REV */}
        <rect x={10.3} y={lever} width={13} height={6} rx={0.6} fill="url(#nxs2-lever)" stroke="#0a0a0a" strokeWidth={0.4} style={{ pointerEvents: "none" }} />
        <rect x={11.2} y={lever + 1.2} width={11.2} height={3.4} rx={0.4} fill="none" stroke="#7a7a7a" strokeWidth={0.3} style={{ pointerEvents: "none" }} />
        <SPush x={9.2} y={229.8} w={16.8} h={5.4} rx={0.3} label="" aria="Slip reverse (hold)" fill="transparent" ring="transparent" ringWidth={0} color="transparent"
          lit={slipRev} disabled={!has} onDown={slipRevDown} onUp={slipRevUp} title="DIRECTION: SLIP REV (hold)" />
        <SPush x={9.2} y={235.4} w={16.8} h={6.2} rx={0.3} label="" aria="Direction forward" fill="transparent" ring="transparent" ringWidth={0} color="transparent"
          lit={has && !d?.reverse} disabled={!has} onClick={() => tr(n, { action: "reverse", on: false })} title="DIRECTION: FWD" />
        <SPush x={9.2} y={241.8} w={16.8} h={6.6} rx={0.3} label="" aria="Direction reverse" fill="transparent" ring="transparent" ringWidth={0} color="transparent"
          lit={d?.reverse && !slipRev} disabled={!has} onClick={() => tr(n, { action: "reverse", on: true })} title="DIRECTION: REV" />
        <g style={{ pointerEvents: "none" }}>
          <rect x={30.8} y={243.6} width={10.8} height={5} rx={0.6} fill={d?.reverse ? "#e81c1c" : "#3a0c0c"} filter={d?.reverse ? "url(#glow)" : undefined} />
          {T(36.2, 247.2, "REV", 3.4, d?.reverse ? "#2a0000" : "#a02a2a", 600)}
        </g>

        {/* track search / search */}
        {chrome(12.9, 276.3, 6.2, "|◀◀", { aria: "Track search back", disabled: !has, onClick: () => tr(n, { action: "seek", frame: 0 }) })}
        {chrome(33, 276.3, 6.2, "▶▶|", { aria: "Track search forward", ...dead("next track — load from the Library") })}
        {chrome(12.9, 302.8, 6.2, "◀◀", { aria: "Search back", disabled: !has,
          onDown: () => tr(n, { action: "scratch", touch: true, speed: -4 }), onUp: () => tr(n, { action: "scratch", touch: false, speed: 0 }) })}
        {chrome(33, 302.8, 6.2, "▶▶", { aria: "Search forward", disabled: !has,
          onDown: () => tr(n, { action: "scratch", touch: true, speed: 4 }), onUp: () => tr(n, { action: "scratch", touch: false, speed: 0 }) })}

        {/* CUE and PLAY/PAUSE */}
        <SPush cx={22.8} cy={341.3} r={16.1} label="CUE" color="url(#nxs2-bigcone)" ring={atCue || (has && !d?.playing) ? ORANGE : "#5a3018"} ringWidth={3.3} fill="url(#nxs2-bigcone)" textColor="#151515" litText="#151515" size={3.6} aria="Cue"
          disabled={!has} lit={atCue && !d?.playing} blink={has && !d?.playing && !atCue}
          onDown={() => tr(n, { action: "cue_down" })} onUp={() => tr(n, { action: "cue_up" })} />
        <SPush cx={23} cy={387.5} r={16.1} label="▶/❚❚" color="url(#nxs2-bigcone)" ring={has ? "#18e028" : "#0c4a12"} ringWidth={3.3} fill="url(#nxs2-bigcone)" textColor="#151515" litText="#151515" size={3.6} aria={d?.playing ? "Pause" : "Play"}
          disabled={!has} lit={d?.playing} blink={has && !d?.playing}
          onClick={() => tr(n, d?.playing ? { action: "pause" } : { action: "play", quantize })} />
        {[[22.8, 341.3], [23, 387.5]].map(([cx, cy]) => <circle key={cy} cx={cx} cy={cy} r={14.3} fill="none" stroke="#1a1a1a" strokeWidth={0.6} style={{ pointerEvents: "none" }} />)}

        {/* loop section */}
        <SPush cx={59} cy={154.7} r={8.1} label="" aria="Loop in / cue (in adjust)" fill="url(#nxs2-orangedim)" ring="#0c0c0c" ringWidth={2} color="url(#nxs2-orange)"
          disabled={!has} lit={d?.loop_active || loopIn != null} onClick={() => setLoopIn(snap(pos))} />
        <SPush cx={84.6} cy={154.7} r={8.1} label="" aria="Loop out (out adjust)" fill="url(#nxs2-orangedim)" ring="#0c0c0c" ringWidth={2} color="url(#nxs2-orange)"
          disabled={!has || (loopIn == null && !d?.loop_active)} lit={d?.loop_active} onClick={() => {
            if (!d) return;
            const end = snap(pos), start = loopIn ?? d.loop_start_s * sr;
            if (end > start + 16) tr(n, { action: "loop_set", start, end });
          }} />
        {dot(114.8, 154.7, 6.3, "", { aria: "Reloop / exit", ring: "#050505", ringWidth: 1.4, lit: d?.loop_active, color: "url(#nxs2-dark)", disabled: !has || !(d && d.loop_end_s > d.loop_start_s),
          onClick: () => { tr(n, d?.loop_active ? { action: "loop_exit" } : { action: "reloop" }); setLoopIn(null); } })}
        <circle cx={114.8} cy={154.7} r={1.3} fill={d?.loop_active ? "#ff8a1c" : "#5a3010"} filter={d?.loop_active ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        {dot(59, 179.5, 4.5, "", { aria: "4 / 8 beat loop (loop cutter)", ring: "#d4d4d4", ringWidth: 1.1, disabled: !d?.grid_valid,
          onDown: () => { beatDown.current = Date.now(); }, onUp: beatUp, title: "4/8BEAT: press = 4-beat loop, hold 1 s = 8-beat loop; while looping: LOOP CUTTER (halve)" })}
        {dot(59, 199.2, 4.4, "", { aria: "Slip", ring: "#050505", ringWidth: 1, lit: d?.slip, color: "url(#nxs2-dark)", disabled: !has, onClick: () => tr(n, { action: "slip", on: !d?.slip }) })}
        <circle cx={59} cy={199.2} r={1.4} fill={d?.slip ? "#ff1a1a" : "#4a0c0c"} filter={d?.slip ? "url(#glow)" : undefined} className={d?.slip_active ? "blink" : undefined} style={{ pointerEvents: "none" }} />

        {/* cue/loop call, delete, memory */}
        {dot(207.6, 154.7, 3.9, "◀", { aria: "Cue/loop call previous (1/2X while looping)", textColor: ORANGE, size: 2.3,
          disabled: !(d?.loop_active || hotFrames.length), onClick: () => (d?.loop_active ? loopScale(0.5) : call(-1)) })}
        {dot(225.4, 154.7, 3.9, "▶", { aria: "Cue/loop call next (2X while looping)", textColor: ORANGE, size: 2.3,
          disabled: !(d?.loop_active || hotFrames.length), onClick: () => (d?.loop_active ? loopScale(2) : call(1)) })}
        {dot(246.7, 154.7, 6.4, "", { aria: "Delete memory point", ring: "#3a3a3a", ringWidth: 1.2, ...dead("memory cue store") })}
        <circle cx={246.7} cy={154.7} r={4.6} fill="none" stroke="#0a0a0a" strokeWidth={0.6} style={{ pointerEvents: "none" }} />
        {dot(264.8, 154.7, 4.2, "", { aria: "Memory", ...dead("memory cue store") })}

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
          aria="Jog mode (vinyl / CDJ)" fill="url(#nxs2-podkey)" ring="#3a3a3a" ringWidth={0.5} textColor="#e6e6e6" onClick={() => setVinyl((v) => !v)} title="JOG MODE: VINYL / CDJ" />

        {/* beat sync section */}
        {chrome(287, 206.8, 6.6, "", { aria: "Beat sync (inst. doubles)", disabled: !has, lit: d?.sync, onClick: () => tr(n, { action: "sync", on: !d?.sync }) })}
        {chrome(307, 206.8, 6.6, "", { aria: "Beat sync master", disabled: !has, lit: d?.is_master, onClick: () => tr(n, { action: "master" }) })}
        <g style={{ pointerEvents: "none" }}>
          <rect x={281} y={204.6} width={12} height={4.4} rx={0.6} fill={d?.sync ? "#f6f6f6" : "#9a9a9a"} filter={d?.sync ? "url(#glow)" : undefined} />
          {T(287, 208.2, "SYNC", 3.1, "#101010", 600)}
          <rect x={301} y={204.6} width={12} height={4.4} rx={0.6} fill={d?.is_master ? "#ff9a3a" : "#7a4a24"} filter={d?.is_master ? "url(#glow)" : undefined} />
          {T(307, 208.1, "MASTER", 2.8, "#2a1000", 600)}
        </g>

        {/* tempo */}
        {chrome(296.7, 230.6, 3.7, "", { aria: `Tempo range ${rangeLabel}`, onClick: () => setRange((r) => RANGES[(RANGES.indexOf(r) + 1) % RANGES.length]), title: "TEMPO ±6/±10/±16/WIDE (WIDE limited to ±50%)" })}
        {chrome(296.8, 254.6, 4, "", { aria: "Master tempo", disabled: !has, lit: d?.keylock, onClick: () => tr(n, { action: "keylock", on: !d?.keylock }) })}
        <circle cx={296.8} cy={254.6} r={1.5} fill={d?.keylock ? "#ff1a1a" : "#4a0c0c"} filter={d?.keylock ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
        <rect x={276.8} y={327.9} width={3.7} height={1.5} rx={0.4} fill={zeroLit ? "#d8f000" : "#3a4010"} filter={zeroLit ? "url(#glow)" : undefined} style={{ pointerEvents: "none" }} />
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
