// LICENSED SKINS entry point — only reachable when __LICENSED_SKINS__ is true at build time.
import "./skins.css";
export { CdjPlayer } from "./CdjPlayer";
export { DjmMixer, XoneMixer } from "./ClubMixers";
export const LICENSED_PLAYERS = [{ id: "lic-cdj3000x", name: "CDJ-3000X (licensed skin)" }];
export const LICENSED_MIXERS = [
  { id: "lic-djma9", name: "DJM-A9 (licensed skin)", eq: [2, 1] },
  { id: "lic-xone96", name: "XONE:96 (licensed skin)", eq: [0] },
];
