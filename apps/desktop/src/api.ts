// Typed wrappers over the native host commands. The UI holds no authority over
// audio state: everything here is a request validated by the host.
import { invoke } from "@tauri-apps/api/core";

export interface HostError { code: string; message: string; retryable: boolean }
export function errText(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as HostError).message);
  return String(e);
}

export interface ControlDef { id: string; label: string; scope: "channel" | "filter" | "global" | "fx_unit"; min: number; max: number; default: number; unit: string }
export interface RecipeInfo { id: Recipe; name: string; summary: string; overlaps: number[] }
export type Recipe = "blend" | "bass_swap" | "percussion_first" | "filter_out" | "breakdown" | "staggered";
export interface AppInfo { research_stems: boolean; engine: string; sqlite: string; data_dir: string; analyzer_found: boolean; planner: string; audio_warning: string | null; controls: ControlDef[]; recipes: RecipeInfo[]; eq_profiles: EqProfile[] }
export interface EqProfile { id: number; name: string; summary: string; bands: { control: string; label: string; min: number; max: number; kill: boolean; hz: number }[] }

export interface TrackSummary {
  id: string; title: string; artist: string | null; format: string | null; status: string; error: string | null;
  duration_s: number | null; source_rate: number | null; bpm: number | null; grid_status: string | null; grid_confidence: number | null;
  key: string | null; camelot: string | null; key_confidence: number | null; lufs: number | null; energy_db: number | null; kick_ratio: number | null; labels: string[]; stem_of: string | null; stem_kind: string | null;
}
export interface ImportReport { scanned: number; added: string[]; duplicates: string[]; relinked: number; unsupported: number; errors: string[] }
export interface GridInfo { id: string; status: string; bpm: number | null; frames_per_beat: number | null; first_beat_frame: number | null; bar_phase: number | null; confidence: number; beats: number[]; beat_in_bar: number[] }
export interface CueInfo { id: string; frame: number; role: string; label: string | null; score: number | null; origin: string; protected: boolean; hotcue_slot: number | null; loop_end_frame?: number | null; active?: boolean }
export interface Waveform { frames_per_bin: number; bins: number; peak: string; low: string; mid: string; high: string }
export interface Segment { start_bar: number; end_bar: number; start_frame: number; end_frame: number; label: string; energy_db: number }
export interface TrackDetail { summary: TrackSummary; sample_rate: number | null; frames: number | null; grid: GridInfo | null; cues: CueInfo[]; analysis: any; waveform: Waveform | null }
export type GridOp = { op: "shift"; frames: number } | { op: "set_bpm"; bpm: number } | { op: "double" } | { op: "halve" } | { op: "set_downbeat"; frame: number } | { op: "confirm" };
export interface Crate { id: string; name: string; members: string[] }

export type KeyRelation = "same" | "adjacent" | "relative" | "diagonal" | "distant" | "unknown";
export interface Match { id: string; title: string; artist: string | null; bpm: number | null; rate: number | null; key_relation: KeyRelation; energy_db: number | null }
export interface Similar { id: string; title: string; distance: number; contributions: [string, number][]; missing: string[]; key_relation: KeyRelation }
export interface Filter { bpm_min?: number; bpm_max?: number; target_bpm?: number; max_rate_change?: number; harmonic_with?: string; energy_min_db?: number; energy_max_db?: number; label?: string; grid_qualified_only?: boolean; members?: string[] }

export interface Issue { severity: string; code: string; message: string }
export interface Junction { recipe: Recipe; exit_bar: number; entry_bar: number; overlap_bars: number; reveal?: Reveal }
/** Key judged on the overlapping bars (pitch-class consonance, 0 = the most consonant alignment of the pair, 1 = the least) */
export interface Tonal { excess_dissonance: number; position: number; tonal_share: [number, number]; best_shift: number; risk: number }
/** lead/vocal-like activity sounding together over an overlap (analyser 0.4 heuristic: one dominant harmonic line; not a singing-voice detector) */
export interface LeadReport { seconds_both: number; seconds_a: number; seconds_b: number; overlap_s: number }
export interface Estimate { families: [string, number][]; missing: string[]; key_relation: KeyRelation; tonal?: Tonal | null; tonal_basis?: "overlap" | "whole_track_label" | "abstained"; lead?: LeadReport | null; rate_in: number; pitch_shift_semitones: number; alignment_p95_ms: number | null; low_clash: number | null; energy_step_db: number | null; score: number; worst: number; notes: string[];
  masking: { mutual_masking: number; collision: number; outgoing_presence: number; risk: number } | null;
  groove: { pulse_agreement: number; high_collision: number; combined_density: number; risk: number } | null;
  anticipation: { phrase_fit: number; build_release: boolean; risk: number } | null }
export interface Development { novelty: (number | null)[]; familiarity: (number | null)[]; tension: (number | null)[]; repeat_1?: (number | null)[]; repeat_2?: (number | null)[]; repeat_4?: (number | null)[]; notes: string[] }
export interface Proposal { junction: Junction; rate_out: number; rate_in: number; estimate: Estimate; issues: Issue[] }
export interface StepInsight { placement_id: string; score: number | null; notes: string[] }
export interface Insight { development: Development | null; steps: StepInsight[] }
export interface LessonExample { label: string; from_id: string; to_id: string; from_title: string; to_title: string; proposal: Proposal; listen_for: string }
export interface LessonMeasure { name: string; a: number | null; b: number | null; better: "lower" | "higher" | "neither"; explain: string }
export interface Lesson { id: string; title: string; idea: string; examples: LessonExample[]; measures: LessonMeasure[]; unavailable: string | null }
export interface Metrics { peak_dbfs: number; clipped_samples: number; nonfinite_samples: number; bar_rms_db: number[]; bar_low_db: number[]; overlap_bars: [number, number]; max_bar_step_db: number; loudness_change_db: number; low_excess_db: number; dip_db: number; flatness_db: number | null; band_flatness_db: (number | null)[]; stereo_correlation: number; alignment_p95_ms: number | null; gates: Issue[]; status: string }
export interface DeckSegment { /** the source span is played this many times back to back (looped layer); absent = 1 */ repeats?: number; id: string; deck: number; asset_id: string; source_start: number; source_end: number; source_rate: number; out_start: number; out_end: number; rate: number }
export interface Automation { frame: number; target: number; control: string; value: number; owner: string }
export interface Schedule { rate_hz: number; total_frames: number; segments: DeckSegment[]; automation: Automation[] }
export interface LandingVariant { variant_id: "scheduled" | "earlier_low_exit"; path: string; cache_key: string; gain_db: number; metrics: Metrics }
export interface ChangedControl { owner: string; control: string; deck: number; from_frame: number; to_frame: number; baseline_from_frame: number; baseline_to_frame: number }
export type LandingMode = "context" | "level_matched";
export interface LandingComparison { mode: LandingMode; window_start_frame: number; landing_frame: number; rate_hz: number; advance_beats: number; versions: [LandingVariant, LandingVariant]; changed_controls: ChangedControl[]; same_from_frame: number | null; same_suffix: boolean; warnings: string[] }
export type LessonVoice = "kick" | "bass" | "clap" | "hat" | "perc" | "rim";
export interface LessonVersion { id: string; label: string; path: string; cache_key: string; lanes: { voice: LessonVoice; steps: boolean[] }[]; trim_db: number }
export interface LessonManifest { lesson_id: string; title: string; bpm: number; bars: number; rate_hz: number; frames_per_bar: number; shared_from_bar: number | null; versions: [LessonVersion, LessonVersion]; changed_voice: LessonVoice; changed: string; question: string; objective_question: string; objective_answer: string; explanation: string; limit: string; level_policy: string; transfer: string; has_transfer_step: boolean }
export interface TransferCandidate { from_id: string; to_id: string; from_title: string; to_title: string; proposal: Proposal; advance_beats: number[]; mixer_action: string; limits: string[] }
export interface TransferProgress { exposures: number; repeats: number; correct: number; unsure: number; last_exposure_at: string | null; can_repeat: boolean }
export interface Preview { path: string; schedule: Schedule; overlap: [number, number]; metrics: Metrics; cache_key: string; cached: boolean }

/** what a layer is: percussion prefers deck 3, texture and vocal/lead deck 4 */
export type LayerRole = "percussion" | "texture" | "vocal";
export interface Layer { role?: LayerRole; /** 0 = played through; otherwise this many bars repeated across `bars` */ loop_bars?: number; kind: string; bridge_to: string | null; segment_id: string; deck: number; asset_id: string; sha256: string; title: string; over_asset_id: string; source_bar: number; bars: number; out_start: number; out_end: number; gain_db: number; mid_cut_db: number; complement: number; risk: number; reasons: string[]; refresh?: boolean; model_surprise?: number | null }
export type ChapterLane = "low_pulse" | "upper_density" | "brightness" | "repeat_2";
export interface Chapter { id: string; from_frame: number; until_frame: number; intent: "hold" | "build" | "space" | "return"; goals: Partial<Record<ChapterLane, { min: number; max: number; weight: number }>>; reference_placement_id?: string | null; fixed_landing_frame?: number | null }
export interface LaneResult { chapter_id: string; lane: ChapterLane; target_min: number; target_max: number; weight: number; achieved: number | null; distance: number | null; coverage: number }
export interface Brief {
  duration_s: number; tolerance_s: number; pool?: string[] | null; start?: string | null; end?: string | null; exclude: string[];
  master_bpm?: number | null; max_rate_change: number; recipes?: Recipe[] | null; energy_corridor: [number, number, number][]; seed: number;
  beam_width: number; alternatives: number; min_play_bars: number; time_budget_ms: number; project_rate: number; max_decks?: number; hardgroove?: boolean; chapters?: Chapter[];
  /** soft pace: desired bars per track (null = no preference) */
  target_play_bars?: number | null;
  /** allow closing with a phrase-aligned fade when the last track's natural end overshoots */
  fade_end?: boolean;
  /** let percussion/texture tools (no low-end foundation) into the main sequence; default off: they are layer material */
  tools_in_main?: boolean;
  /** tempo ride: BPM the master tempo moves per transition (0 / absent = constant master tempo; |x| ≤ 2) */
  tempo_ride?: number;
  /** vocal/lead veto: seconds of lead/vocal-like lines sounding on both tracks above which a transition or layer is dropped (absent = 2 s default, null = no veto) */
  lead_overlap_max_s?: number | null;
  /** with 3–4 decks: offer short loops (1–8 bars repeated) besides played-through passages (absent = true) */
  layer_loops?: boolean;
  /** drawn Anticipation shape (ADR-099 E4) */
  expectation_target?: ExpectationTarget | null;
  /** model stream weights: rhythm, timbre, density, key (E5); null = defaults */
  stream_weights?: [number, number, number, number] | null;
}
export interface Gap { kind: "pool" | "bridge"; before_step: number | null; tracks_needed: number | null; bpm_min: number; bpm_max: number; keys: string[]; wants: string[]; reason: string; library_fits: [string, string][] }
export type Ending = { kind: "play_out" } | { kind: "fade_out"; bar: number; bars: number };
export interface Step { asset_id: string; title: string; entry_bar: number; junction: Junction | null; estimate: Estimate | null; rate: number; start_s: number; locked_id?: string }
export interface Candidate { id: string; status: string; steps: Step[]; duration_s: number; master_bpm: number; end_master_bpm?: number; transition_mean: number; worst_transition: number; journey_penalty: number; score: number; schedule: Schedule; issues: Issue[]; development: Development; layers: Layer[]; ending: Ending; shared_with_first: number; mean_play_bars: number; anticipation?: (StepWhy | null)[]; chapter_lanes?: LaneResult[]; chapter_penalty?: number }
export interface PlanResult { status: string; candidates: Candidate[]; expanded_states: number; elapsed_ms: number; planner: string; diagnostics: string[] }
export type Leaning = "prefer" | "neutral" | "avoid";
export interface Profile { version: number; updated_at: string; neutral: boolean; favourites: string[]; avoid: string[]; recipes: [Recipe, Leaning][]; play_length: "short" | "medium" | "long" }
export interface LearnedModel { kind: "transition" | "set"; trained_at: string; pairs: number; holdout_pairs: number; holdout_accuracy: number | null; baseline_accuracy: number | null; active: boolean; reason: string }
export interface ProfileView { profile: Profile; observations: number; learned_transition: LearnedModel | null; learned_set: LearnedModel | null; shadow_transition: Shadow; shadow_set: Shadow; events: Record<string, number>; legacy_observations: number }
export interface Shadow { feature_version: number; decided: number; learned_credit: number; baseline_credit: number }
export interface CompareSide { junction: Junction; families: [string, number][]; score: number }
export interface ProfileApplied { version: number; neutral: boolean; excluded: number; favourites: number; avoided_recipes: Recipe[]; preferred_recipes: Recipe[]; min_play_bars: number; notes: string[] }
export interface PlanView { token: string; result: PlanResult; profile: ProfileApplied | null }
export interface ProjectInfo { id: string; name: string; head_revision_id: string | null; created_at: string }
export interface Placement { id: string; asset_id: string; sha256: string; entry_bar: number; junction: Junction | null; rate: number; title: string; start_s: number }
export interface Lock { id: string; placement_ids: string[]; protected_hash: string }
export interface Snapshot { schema_version: number; project_id: string; name: string; project_rate_hz: number; master_bpm: number | null; brief: Brief | null; placements: Placement[]; locks: Lock[]; schedule: Schedule; duration_frames: number; generator: any; render_status: string; layers?: Layer[] }
export interface Revision { id: string; parent_id: string | null; hash: string; author: string; reason: string; created_at: string }
export interface ProjectView { revision_id: string; snapshot: Snapshot; revisions: Revision[] }
export interface RenderReport { path: string; frames: number; peak_dbfs: number; clipped_samples: number; nonfinite_samples: number; status: string; issues: Issue[] }

export interface DeviceInfo { index: number; name: string; is_default: boolean; max_channels: number; native_rate: number; backend: string }
export interface DeckView { asset_id: string | null; title: string | null; playing: boolean; keylock: boolean; keylock_latency_ms: number; reverse: boolean; slip: boolean; slip_active: boolean; slip_position_s: number; loop_armed?: boolean; has_track: boolean; sync: boolean; is_master: boolean; loop_active: boolean; end_reached: boolean; grid_valid: boolean; position_s: number; duration_s: number; position_frames: number; rate: number; bpm: number; beat: number; cue_s: number; loop_start_s: number; loop_end_s: number; peak: number }
export interface Telemetry {
  controls?: Record<string, number>;
  frame?: number; sample_rate?: number; output_channels?: number; output_mode?: number; master_peak?: [number, number]; cue_peak?: [number, number]; submix_peak?: [number, number];
  /** ABI 4: mix bus before the master level/attenuator/balance/limiter/mono, and the cue bus before CUE/MIX and the phones level. */
  mix_peak?: [number, number]; cue_bus_peak?: [number, number];
  preview_playing?: boolean; preview_swap_pending?: boolean; preview_position_s?: number; preview_duration_s?: number; command_overflows?: number; late_commands?: number; nonfinite_samples?: number;
  decks?: DeckView[]; device?: DeviceInfo | null; device_is_null?: boolean; over_deadline?: number; callbacks?: number; rejections: string[]; analysis_pending: number;
}
export type TransportCmd =
  | { action: "play"; quantize: boolean } | { action: "pause" } | { action: "cue_down" } | { action: "cue_up" } | { action: "set_cue"; frame: number }
  | { action: "seek"; frame: number } | { action: "rate"; rate: number } | { action: "nudge"; amount: number } | { action: "sync"; on: boolean } | { action: "master" }
  | { action: "loop"; beats: number } | { action: "loop_exit" } | { action: "reloop" } | { action: "beat_jump"; beats: number } | { action: "keylock"; on: boolean }
  | { action: "scratch"; touch: boolean; speed: number } | { action: "loop_set"; start: number; end: number }
  | { action: "reverse"; on: boolean } | { action: "slip"; on: boolean } | { action: "slip_jump"; frame: number; hold: boolean } | { action: "loop_arm"; start: number; end: number };

export type DeckAction = { action: "play_pause" } | { action: "cue" } | { action: "sync" } | { action: "keylock" } | { action: "master" }
  | { action: "loop"; beats: number } | { action: "loop_exit" } | { action: "beat_jump"; beats: number };
export type MidiTarget = { type: "control"; id: string; target: number } | ({ type: "deck"; deck: number } & DeckAction) | { type: "talk" };
export interface MidiBinding { source: { kind: "cc" | "note"; channel: number; number: number }; target: MidiTarget; mode: "absolute" | "relative" }
export interface MidiStatus { available: boolean; error: string | null; ports: string[]; bindings: MidiBinding[]; learning: MidiTarget | null }
export interface MidiActivity { port: string; event: { kind: "cc" | "note"; channel: number; number: number; value: number }; applied: number; error: string | null }

export interface ProviderCap { id: string; status: "available" | "opt_in" | "needs_user_credential" | "needs_agreement" | "not_permitted" | "not_built"; note: string }
export interface Provider { id: string; name: string; capabilities: ProviderCap[]; outstanding: string }
export interface ExternalMatch { id: string; provider: string; external_id: string; status: "hypothesis" | "confirmed" | "rejected"; confidence: number; licence: string; fetched_at: string;
  data: { title: string; artist: string; length_s: number | null; isrcs: string[]; releases: [string, string][]; disambiguation: string | null } }
export interface Licence { url: string; name: string; attribution: boolean; commercial: boolean; adaptations: boolean; share_alike: boolean }
export interface FreeTrack { provider: string; external_id: string; title: string; artist: string; duration_s: number | null; licence: Licence; page_url: string; download_url: string; format: string; bytes: number | null; link_only?: boolean }
export interface FreeRelease { provider: string; id: string; title: string; artist: string; year: string | null; licence: Licence; page_url: string; tags?: string[] }
export interface FreeLibrary { id: string; name: string; ready: boolean; needs: string | null; downloads: boolean }
export interface FreeMusicView { enabled: boolean; jamendo_client_id_set: boolean; funkwhale_pod: string | null; europeana_builtin_key: boolean; libraries: FreeLibrary[] }
export interface OpenLicence { id: "cc0" | "pd" | "cc-by" | "cc-by-sa"; url: string; label: string }
export interface OpenHit { provider: string; item_id: string; title: string; creator: string; licence: OpenLicence; page_url: string; size_bytes: number | null }
export interface OpenFile { name: string; format: string; size_bytes: number | null; title: string | null }
export interface OpenItem { hit: OpenHit; files: OpenFile[] }
export interface OpenSearch { hits: OpenHit[]; refused: [string, number][] }
export interface OpenImported { asset_id: string; path: string; licence: OpenLicence; title: string; creator: string; duplicate: boolean }
export interface OpenCredit { title: string; creator: string; provider: string; licence_id: string; licence_label: string; licence_url: string; page_url: string }
export interface SecretsView { available: boolean; error: string | null; items: { name: string; label: string; set: boolean }[] }
export interface Discovery { id: string; title: string; artist: string | null; score: number; similarity: number; rate: number; key_relation: string; reasons: string[] }

// Anticipation (ADR-099): model estimates of musical expectation, advisory only.
export type Intent = "keep" | "lift" | "reset";
export type LanePoint = { bar: number; frame: number; surprise: number; saturation: number; phrase: boolean; past: boolean };
export type Moment = { exit_bar: number; exit_frame: number; entry_bar: number; entry_frame: number; bars_until: number; beats_until: number;
  surprise: number; risk: number; score: number; on_phrase: boolean; build_release: boolean };
export type EntryAdvice = { deck: number; outgoing_deck: number; moments: Moment[]; suggestion: number | null; reason: string };
export type NextTrack = { id: string; title: string; artist: string | null; score: number; surprise: number; risk: number; entry_bar: number;
  entry_frame: number; bars_until: number; rate: number; key_relation: string; reason: string };
export type BoothAnticipation = { intent: Intent; now: { deck: number; surprise: number; uncertainty: number; saturation: number; groove_bars: number;
  cause: string; warming_up: boolean; bars_to_phrase: number | null } | null; lanes: { deck: number; points: LanePoint[] }[];
  entry: EntryAdvice[]; next: NextTrack[]; not_analysed: number; too_risky: number; note: string | null };

export type Reveal = "early" | "phrase" | "after_build";
export const REVEAL_NAMES: Record<Reveal, string> = { early: "Early", phrase: "On the phrase", after_build: "After the build" };
export type RevealCurve = { reveal: Reveal; reveal_bar: number; surprise: number[]; peak_bar: number };
export type TrackMap = { surprise: number[]; uncertainty: number[]; saturation: number[]; bar_frames: number[];
  reveals: { bar: number; frame: number; surprise: number; cause: string; release: boolean }[]; advice: string[] };
export type RunnerUp = { asset_id: string; title: string; entry_bar: number; junction: Junction; surprise: number | null; local_score: number };
export type StepWhy = { surprise: number; uncertainty: number; cause: string; target: number; target_uncertainty: number | null; local_score: number; runner_up: RunnerUp | null };
export const DEFAULT_WEIGHTS: [number, number, number, number] = [0.4, 0.3, 0.2, 0.1];
export type TargetPoint = { x: number; surprise: number; uncertainty?: number | null };
export type ExpectationTarget = { points: TargetPoint[]; pinned: [number, number][]; influence: number };
export const SHAPES: [string, string][] = [["hypnotic", "Hypnotic (settled)"], ["journey", "Journey (builds, then lands)"], ["exploratory", "Exploratory (open, varied)"], ["warm_up", "Warm-up (slowly opens)"]];
export type MapBar = { bar: number; time_s: number; surprise: number; uncertainty: number; saturation: number; groove_bars: number; cause: string;
  streams: { surprise: number; uncertainty: number }[]; warming_up: boolean; tension: number | null; release: boolean; tracks: string[] };
export type ExpectationMap = { source: "estimated" | "rendered"; key: string; model_version: number; bar_s: number; bars: MapBar[]; stream_weights: number[];
  agreement: number | null; compared_bars: number; notes: string[] };
export interface Wanted { artist: string | null; title: string; duration_s: number | null; source: string; uri: string | null }
export interface PlaylistRow { wanted: Wanted; track_id: string | null; local_title: string | null; score: number; note: string | null }

export interface Licence { url: string; name: string; commercial_use: boolean; summary: string }
export interface StarterReport { tracks: number; added: number; crate_id: string; folder: string }

export interface SourcesView { online: boolean; jamendo_client_id: string | null; spotify_client_id: string | null; spotify_connected: boolean; spotify_redirect: string }
export type Style = "deep" | "techno" | "minimal" | "melodic";
export interface Design { title: string; bpm: number; root: number; minor: boolean; style: Style; seed: number; length: number }
export interface DesignPreview { cache_key: string; drop_s: number; duration_s: number; sections: [string, number][] }
export interface PlEntry { artist: string; title: string; album: string | null; length_s: number | null; isrc: string | null; link: string | null }
export interface PlLine { entry: PlEntry; status: "have" | "other_version" | "missing"; asset_id: string | null; asset_title: string | null; note: string; links: [string, string][] }
export interface PlReport { id: string; name: string; source: string; link: string | null; have: number; other_version: number; missing: number; lines: PlLine[] }
export interface PlSummary { id: string; name: string; source: string; entries: number; imported_at: string }
export interface SpotifyPlaylist { id: string; name: string; owner: string; total: number | null; link: string | null }
export type MusicPart = "kick" | "bass" | "vocals" | "snare" | "hats" | "pads" | "melody";
export interface MusicBrief { kind: "instrumental" | "song"; bpm: number; bars: number; style: string; exclude: MusicPart[] }
export type TalkCommand = { action: "preview_low_exit"; advance_beats: 4 | 8 } | { action: "draft_music"; brief: MusicBrief } | { action: "clarify"; question: string } | { action: "stop" } | { action: "preview_take_layer"; take_asset_id: string | null; near_end: boolean; placement_id: string | null } | { action: "show_lesson"; lesson: string } | { action: "edit_take"; instruction: string; take_id: string | null }
  | { action: "preview_tone"; delta_db: number } | { action: "choose"; question: string; options: TalkCommand[] } | { action: "try_groove"; change: GrooveAction; replace: boolean }
  | { action: "repair_intent"; intent: RepairIntent; placement_id: string | null };
export type RepairIntent = "build" | "space" | "hold";
export interface TalkPin { project_id: string; revision_id: string; placement_id: string | null; turn: number; sketch?: { pins: GrooveLane[] } | null }
export interface Understood { turn: number; pin: TalkPin; command: TalkCommand; summary: string; source: string; heard: string }

export interface GoogleStatus {
  online: boolean; has_key: boolean; voice_enabled: boolean; music_enabled: boolean; voice_allowed: boolean; music_allowed: boolean; edit_enabled: boolean; edit_allowed: boolean;
  understand_model: string; music_model: string; music_price_usd: number; budget_usd: number; session_spent_usd: number; daily_cap_usd: number; today_committed_usd: number;
  inputs: DeviceInfo[]; input_index: number; keychain_error: string | null;
}
export interface MusicQuote { quote_id: string; brief: MusicBrief; model: string; prompt: string; price_usd: number; seconds: number; digest: string; sends: string; expires_unix: number; editable: boolean; parent_id: string | null; instruction: string | null }
export interface WavInfo { rate: number; channels: number; bits: number; frames: number; seconds: number; peak_dbfs: number; clipped_samples: number }
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "blocked" | "unknown_submission" | "discarded";
export interface MusicJob {
  id: string; request_id: string; model: string; brief: MusicBrief; prompt: string; price_usd: number; status: JobStatus; billed: "no" | "yes" | "unknown";
  error: string | null; provider_id: string | null; plan_text: string | null; wav: WavInfo | null; asset_id: string | null; project_id: string | null;
  created_at: string; finished_at: string | null; bars_at_brief_tempo: number | null;
  editable: boolean; parent_id: string | null; instruction: string | null; editable_until: string | null;
}

export interface TakeSpan { start_bar: number; bars: number; start_frame: number; end_frame: number; start_s: number; end_s: number; bpm: number; max_bar_deviation_pct: number; run_bars: number; starts_on_section: boolean }
export type SpanResult = { result: "found"; span: TakeSpan } | { result: "abstain"; reason: string };
export interface TakeLayerInfo { segment_id: string; deck: number; asset_id: string; title: string; over_asset_id: string; source_bar: number; bars: number; out_start: number; out_end: number; gain_db: number; mid_cut_db: number; complement: number; risk: number; reasons: string[]; kind: string }
export interface TakeComparison { plan: { layer: TakeLayerInfo; span: TakeSpan; rate: number; warnings: string[] }; window_start_frame: number; rate_hz: number;
  versions: [{ variant_id: "without_take"; path: string; cache_key: string; metrics: Metrics }, { variant_id: "with_take"; path: string; cache_key: string; metrics: Metrics }] }

export interface ToneComparison { plan: { delta_db: number; deck: number; from_frame: number; to_frame: number; replaces_earlier: boolean }; window_start_frame: number; rate_hz: number;
  versions: [{ variant_id: string; cache_key: string; metrics: Metrics }, { variant_id: string; cache_key: string; metrics: Metrics }]; measured_high_change_db: number }

export type GrooveLane = "kick" | "bass" | "hats" | "rim";
export type GrooveAction = "roll" | "space" | "swing" | "darken" | "move_rim" | "hat_build" | "kick_break";
export interface Groove { bpm: number; kick: boolean[]; bass: boolean[]; hats: boolean[]; rim: boolean[]; hat_swing_ms: number; hat_bright: number; kick_break: boolean }
export interface GrooveTake { id: string; project_id: string | null; parent_id: string | null; name: string; groove: Groove; pins: GrooveLane[]; change: string; generator: string; audio_sha256: string; created_at: string }
export interface GrooveStep { groove: Groove; change: string; name: string; listen_for: string | null }

export const api = {
  shapePreset: (name: string, current: ExpectationTarget | null) => invoke<ExpectationTarget>("shape_preset", { name, current }),
  anticipationMap: (project_id: string, rendered: boolean, weights?: number[] | null) => invoke<ExpectationMap>("anticipation_map", { project_id, rendered, weights: weights ?? null }),
  anticipationFeedback: (project_id: string, rendered: boolean, weights: number[] | null, bar: number, felt: "more" | "less") =>
    invoke<number>("anticipation_feedback", { project_id, rendered, weights, bar, felt }),
  revealCurves: (from_id: string, to_id: string, junction: Junction) => invoke<RevealCurve[]>("reveal_curves", { from_id, to_id, junction }),
  trackAnticipation: (id: string) => invoke<TrackMap | null>("track_anticipation", { id }),
  swapStep: (token: string, candidate_id: string, step: number) => invoke<PlanView>("swap_step", { token, candidate_id, step }),
  anticipationPlay: (project_id: string, from_s: number, to_master: boolean) => invoke<void>("anticipation_play", { project_id, from_s, to_master }),
  boothAnticipation: (k?: number) => invoke<BoothAnticipation>("booth_anticipation", { k: k ?? null }),
  setBoothIntent: (intent: Intent) => invoke<void>("set_booth_intent", { intent }),
  resetAnticipation: () => invoke<void>("reset_anticipation"),
  appInfo: () => invoke<AppInfo>("app_info"),
  importFolder: (path: string) => invoke<ImportReport>("import_folder", { path }),
  listTracks: (search: string) => invoke<TrackSummary[]>("list_tracks", { search }),
  trackDetail: (id: string) => invoke<TrackDetail>("track_detail", { id }),
  reanalyze: (id: string) => invoke<void>("reanalyze", { id }),
  correctGrid: (id: string, base_grid_id: string, op: GridOp) => invoke<GridInfo>("correct_grid", { id, base_grid_id, op }),
  setHotcue: (id: string, slot: number, frame: number, loopEnd?: number) => invoke<CueInfo>("set_hotcue", { id, slot, frame, loop_end: loopEnd ?? null }),
  deleteCue: (cue_id: string) => invoke<void>("delete_cue", { cue_id }),
  addMemoryCue: (id: string, frame: number, loopEnd?: number) => invoke<CueInfo>("add_memory_cue", { id, frame, loop_end: loopEnd ?? null }),
  unloadDeck: (deck: number) => invoke<void>("unload_deck", { deck }),
  setCueActive: (cueId: string, on: boolean) => invoke<void>("set_cue_active", { cue_id: cueId, on }),
  listCrates: () => invoke<Crate[]>("list_crates"),
  createCrate: (name: string) => invoke<string>("create_crate", { name }),
  setCrateMembers: (crate_id: string, asset_ids: string[]) => invoke<void>("set_crate_members", { crate_id, asset_ids }),
  discover: (filter: Filter) => invoke<Match[]>("discover", { filter }),
  similar: (id: string, k: number) => invoke<Similar[]>("similar", { id, k }),
  proposeTransitions: (from_id: string, to_id: string, options?: { master_bpm?: number; max_rate_change: number; recipes?: Recipe[]; limit: number }) =>
    invoke<Proposal[]>("propose_transitions", { from_id, to_id, options }),
  renderTransition: (from_id: string, to_id: string, proposal: Proposal) => invoke<Preview>("render_transition", { from_id, to_id, proposal }),
  audition: (cache_key: string, to_master: boolean, from_s: number) => invoke<void>("audition", { cache_key, to_master, from_s }),
  auditionStop: () => invoke<void>("audition_stop"),
  compareLanding: (from_id: string, to_id: string, proposal: Proposal, advance_beats: 4 | 8, mode: LandingMode = "context") => invoke<LandingComparison>("compare_landing", { from_id, to_id, proposal, advance_beats, mode }),
  compareLandingInSet: (project_id: string, placement_id: string, advance_beats: 4 | 8, mode: LandingMode = "context") => invoke<{ base_rev: string; comparison: LandingComparison }>("compare_landing_in_set", { project_id, placement_id, advance_beats, mode }),
  grooveTakes: (project_id: string | null) => invoke<GrooveTake[]>("groove_takes", { project_id }),
  grooveStart: (project_id: string | null, bpm: number) => invoke<GrooveTake>("groove_start", { project_id, bpm }),
  grooveTry: (base: Groove, action: GrooveAction, pins: GrooveLane[]) => invoke<GrooveStep>("groove_try", { base, action, pins }),
  grooveToggle: (base: Groove, lane: GrooveLane, step: number) => invoke<GrooveStep>("groove_toggle", { base, lane, step }),
  grooveTaps: (base: Groove, lane: GrooveLane, taps_s: number[], bars: number) => invoke<{ hits: { bar: number; step: number; offset_ms: number }[]; steps: boolean[]; mean_abs_offset_ms: number; groove: Groove; change: string }>("groove_taps", { base, lane, taps_s, bars }),
  grooveTempo: (base: Groove, bpm: number) => invoke<Groove>("groove_tempo", { base, bpm }),
  grooveRender: (groove: Groove) => invoke<{ cache_key: string; loop_s: number; repeats: number }>("groove_render", { groove }),
  grooveKeep: (project_id: string | null, parent_id: string | null, groove: Groove, pins: GrooveLane[], name: string, change: string) => invoke<GrooveTake>("groove_keep", { project_id, parent_id, groove, pins, name, change }),
  grooveExport: (groove: Groove, dest: string) => invoke<void>("groove_export", { groove, dest }),
  auditionSwap: (cache_key: string, period_s: number, xfade_ms: number) => invoke<void>("audition_swap", { cache_key, period_s, xfade_ms }),
  talkBegin: () => invoke<number>("talk_begin"),
  talkCancel: () => invoke<void>("talk_cancel"),
  talkText: (pin: TalkPin, text: string) => invoke<Understood>("talk_text", { pin, text }),
  talkChoose: (pin: TalkPin, command: TalkCommand) => invoke<Understood>("talk_choose", { pin, command }),
  compareTone: (project_id: string, placement_id: string, delta_db: number) => invoke<{ base_rev: string; comparison: ToneComparison }>("compare_tone", { project_id, placement_id, delta_db }),
  keepTone: (project_id: string, base_rev: string, placement_id: string, delta_db: number) => invoke<string>("keep_tone", { project_id, base_rev, placement_id, delta_db }),
  talkListenStart: (pin: TalkPin) => invoke<string>("talk_listen_start", { pin }),
  talkListenStop: (turn: number) => invoke<Understood>("talk_listen_stop", { turn }),
  talkSetInput: (index: number) => invoke<GoogleStatus>("talk_set_input", { index }),
  googleStatus: () => invoke<GoogleStatus>("google_status"),
  googleSetKey: (key: string) => invoke<GoogleStatus>("google_set_key", { key }),
  googleForgetKey: () => invoke<GoogleStatus>("google_forget_key"),
  googleSetCapability: (capability: "voice_command" | "music_generation" | "music_edit_stored", enabled: boolean) => invoke<GoogleStatus>("google_set_capability", { capability, enabled }),
  musicSetBudget: (usd: number) => invoke<GoogleStatus>("music_set_budget", { usd }),
  musicSetDailyCap: (usd: number) => invoke<GoogleStatus>("music_set_daily_cap", { usd }),
  musicQuote: (brief: MusicBrief, editable: boolean) => invoke<MusicQuote>("music_quote", { brief, editable }),
  musicSimilar: (brief: MusicBrief) => invoke<{ job: MusicJob; score: number; reasons: string[] }[]>("music_similar", { brief }),
  musicQuoteEdit: (id: string, instruction: string) => invoke<MusicQuote>("music_quote_edit", { id, instruction }),
  musicGenerate: (quote_id: string, request_id: string, project_id: string | null) => invoke<MusicJob>("music_generate", { quote_id, request_id, project_id }),
  musicJobs: () => invoke<MusicJob[]>("music_jobs"),
  musicDiscard: (id: string) => invoke<void>("music_discard", { id }),
  musicAudition: (id: string, from_s: number) => invoke<void>("music_audition", { id, from_s }),
  musicSpan: (id: string) => invoke<SpanResult>("music_span", { id }),
  musicMarkSpan: (id: string) => invoke<unknown>("music_mark_span", { id }),
  compareTakeLayer: (project_id: string, placement_id: string, take_asset_id: string) => invoke<{ base_rev: string; comparison: TakeComparison }>("compare_take_layer", { project_id, placement_id, take_asset_id }),
  keepTakeLayer: (project_id: string, base_rev: string, placement_id: string, take_asset_id: string) => invoke<string>("keep_take_layer", { project_id, base_rev, placement_id, take_asset_id }),
  musicImport: (id: string) => invoke<{ asset_id: string; added: boolean; crate_id: string }>("music_import", { id }),
  keepLanding: (project_id: string, base_rev: string, placement_id: string, advance_beats: 4 | 8) => invoke<string>("keep_landing", { project_id, base_rev, placement_id, advance_beats }),
  repairOptions: (project_id: string, from: number, to: number, spec?: RepairSpec) => invoke<[string, { id: string; titles: string[]; detail: string; mean_estimate: number; duration_delta_s: number; intent_fit: number | null }[]]>("repair_options", { project_id, from, to, spec }),
  applyRepair: (project_id: string, base_rev: string, from: number, to: number, option_id: string, spec?: RepairSpec) => invoke<string>("apply_repair", { project_id, base_rev, from, to, option_id, spec }),
  evaluateChapters: (project_id: string) => invoke<LaneResult[]>("evaluate_chapters", { project_id }),
  whyThisMoment: (project_id: string, idx: number) => invoke<WhyClaim[]>("why_this_moment", { project_id, idx }),
  addDrumMark: (asset_id: string, start_frame: number, end_frame: number, label: "kick" | "no_kick" | "clap" | "hat" | "bass_only") => invoke<{ id: string }>("add_drum_mark", { asset_id, start_frame, end_frame, label }),
  addDrumMarkBars: (asset_id: string, from_bar: number, to_bar: number, label: "kick" | "no_kick" | "clap" | "hat" | "bass_only") => invoke<{ id: string }>("add_drum_mark_bars", { asset_id, from_bar, to_bar, label }),
  listDrumMarks: (asset_id: string) => invoke<DrumMarkView[]>("list_drum_marks", { asset_id }),
  deleteDrumMark: (asset_id: string, id: string) => invoke<void>("delete_drum_mark", { asset_id, id }),
  recordSkip: (token: string) => invoke<void>("record_skip", { token }),
  transferCandidates: () => invoke<TransferCandidate[]>("transfer_candidates"),
  recordTransferTrial: (from_id: string, to_id: string, advance_beats: number, kind: "exposure" | "repeat", answer: string | null) => invoke<TransferProgress>("record_transfer_trial", { from_id, to_id, advance_beats, kind, answer }),
  transferProgress: () => invoke<TransferProgress>("transfer_progress"),
  transferReset: () => invoke<void>("transfer_reset"),
  repeatCandidate: () => invoke<TransferCandidate | null>("repeat_candidate"),
  controlledLessons: () => invoke<LessonManifest[]>("controlled_lessons"),
  lessons: () => invoke<Lesson[]>("lessons"),
  importStems: (id: string, manifest_path: string) => invoke<{ stems: [string, string][]; generator: string; generator_revision: string; reconstruction_db: number }>("import_stems", { id, manifest_path }),
  setInsight: (project_id: string) => invoke<Insight>("set_insight", { project_id }),
  listProjects: () => invoke<ProjectInfo[]>("list_projects"),
  createProject: (name: string) => invoke<string>("create_project", { name }),
  getProject: (project_id: string) => invoke<ProjectView>("get_project", { project_id }),
  generateSet: (project_id: string, base_rev: string, brief: Brief, journey: string) => invoke<PlanView>("generate_set", { project_id, base_rev, brief, journey }),
  regenerateAfterLocks: (project_id: string, base_rev: string, seed: number) => invoke<PlanView>("regenerate_after_locks", { project_id, base_rev, seed }),
  planGaps: (token: string, candidate_id: string) => invoke<Gap[]>("plan_gaps", { token, candidate_id }),
  acceptCandidate: (token: string, candidate_id: string) => invoke<string>("accept_candidate", { token, candidate_id }),
  lockPlacements: (project_id: string, base_rev: string, placement_ids: string[]) => invoke<string>("lock_placements", { project_id, base_rev, placement_ids }),
  unlockAll: (project_id: string, base_rev: string) => invoke<string>("unlock_all", { project_id, base_rev }),
  undo: (project_id: string, base_rev: string) => invoke<string>("undo", { project_id, base_rev }),
  renderSet: (project_id: string, dest: string) => invoke<RenderReport>("render_set", { project_id, dest }),
  cancelRender: () => invoke<void>("cancel_render"),
  exportText: (project_id: string, kind: "cue_sheet" | "m3u" | "project", dest: string) => invoke<void>("export_text", { project_id, kind, dest }),
  importProject: (path: string) => invoke<{ project_id: string; revision_id: string; name: string; tracks: number; locks_rehashed: number }>("import_project", { path }),
  backup: (dest: string) => invoke<{ path: string; bytes: number; schema_version: number; assets: number; projects: number; created_at: string }>("backup", { dest }),
  restoreBackup: (path: string) => invoke<{ from: string; safety_backup: string; schema_before: number; schema_after: number; assets: number; projects: number; missing_waveforms: number }>("restore_backup", { path }),
  telemetry: () => invoke<Telemetry>("telemetry"),
  setControl: (id: string, target: number, value: number) => invoke<number>("set_control", { id, target, value }),
  transport: (deck: number, command: TransportCmd) => invoke<void>("transport", { deck, command }),
  loadDeck: (deck: number, id: string) => invoke<void>("load_deck", { deck, id }),
  listDevices: () => invoke<DeviceInfo[]>("list_devices"),
  selectDevice: (index: number, channels: number) => invoke<string | null>("select_device", { index, channels }),
  panicStop: () => invoke<void>("panic_stop"),
  getProfile: () => invoke<ProfileView>("get_profile"),
  providers: () => invoke<{ online: boolean; providers: Provider[] }>("providers"),
  setOnline: (enabled: boolean) => invoke<{ online: boolean; providers: Provider[] }>("set_online", { enabled }),
  openCatalogSearch: (provider: string, query: string, limit: number) => invoke<OpenSearch>("open_catalog_search", { provider, query, limit }),
  openCatalogItem: (provider: string, item_id: string) => invoke<OpenItem>("open_catalog_item", { provider, item_id }),
  openCatalogImport: (provider: string, item_id: string, file_name: string) => invoke<OpenImported>("open_catalog_import", { provider, item_id, file_name }),
  assetCredits: (id: string) => invoke<OpenCredit[]>("asset_credits", { id }),
  identifyTrack: (id: string) => invoke<ExternalMatch[]>("identify_track", { id }),
  externalMetadata: (id: string) => invoke<ExternalMatch[]>("external_metadata", { id }),
  decideMatch: (match_id: string, confirm: boolean) => invoke<void>("decide_match", { match_id, confirm }),
  playlistMatchText: (text: string) => invoke<PlaylistRow[]>("playlist_match_text", { text }),
    soundcloudImport: (client_id: string, client_secret: string, url: string) => invoke<PlaylistRow[]>("soundcloud_import", { client_id, client_secret, url }),
  storeLinks: (id: string) => invoke<[string, string][]>("store_links", { id }),
  discoverSurprise: (seed_id: string, target: number, exit_bar: number | null, max_rate_change: number, exclude: string[]) =>
    invoke<Discovery[]>("discover_surprise", { seed_id, target, exit_bar, max_rate_change, exclude }),
  discoverMode: (seed_id: string, mode: "familiar" | "complement" | "fresh", max_rate_change: number, limit?: number) => invoke<Discovery[]>("discover_mode", { seed_id, mode, max_rate_change, limit }),
  freeMusicStatus: () => invoke<FreeMusicView>("free_music_status"),
  setFreeMusic: (enabled: boolean, jamendo_client_id?: string) => invoke<FreeMusicView>("set_free_music", { enabled, jamendo_client_id: jamendo_client_id ?? null }),
  freeSearch: (provider: string, query: string) => invoke<{ releases: FreeRelease[]; tracks: FreeTrack[]; skipped_unlicensed: number }>("free_search", { provider, query }),
  freeSearchGenre: (provider: string, genre: string) => invoke<{ releases: FreeRelease[]; tracks: FreeTrack[]; skipped_unlicensed: number }>("free_search_genre", { provider, genre }),
  freeReleaseTracks: (provider: string, id: string) => invoke<FreeTrack[]>("free_release_tracks", { provider, id }),
  freeAdd: (track: FreeTrack) => invoke<{ asset_id: string; title: string; already_in_library: boolean }>("free_add", { track }),
  freeSource: (id: string) => invoke<FreeTrack | null>("free_source", { id }),
  installStarterPack: () => invoke<StarterReport>("install_starter_pack"),
  sourcesConfig: () => invoke<SourcesView>("sources_config"),
  setClientId: (service: "jamendo" | "spotify", client_id: string) => invoke<void>("set_client_id", { service, client_id }),
  designPreview: (design: Design) => invoke<DesignPreview>("design_preview", { design }),
  designKeep: (design: Design) => invoke<{ asset_id: string; title: string }>("design_keep", { design }),
  playlistImportText: (name: string, text: string) => invoke<PlReport>("playlist_import_text", { name, text }),
  playlists: () => invoke<PlSummary[]>("playlists"),
  playlistReport: (id: string) => invoke<PlReport>("playlist_report", { id }),
  playlistDelete: (id: string) => invoke<void>("playlist_delete", { id }),
  playlistCrate: (id: string) => invoke<string>("playlist_crate", { id }),
  spotifyBegin: () => invoke<string>("spotify_begin"),
  spotifyFinish: () => invoke<void>("spotify_finish"),
  spotifyPlaylists: () => invoke<SpotifyPlaylist[]>("spotify_playlists"),
  spotifyImport: (playlist: string) => invoke<PlReport>("spotify_import", { playlist }),
  setFunkwhalePod: (pod: string) => invoke<FreeMusicView>("set_funkwhale_pod", { pod }),
  secretsStatus: () => invoke<SecretsView>("secrets_status"),
  setSecret: (name: string, value: string) => invoke<SecretsView>("set_secret", { name, value }),
  deleteSecret: (name: string) => invoke<SecretsView>("delete_secret", { name }),
  openverseRegister: (name: string, description: string, email: string) => invoke<SecretsView>("openverse_register", { name, description, email }),
  saveProfile: (base_version: number, profile: Profile) => invoke<ProfileView>("save_profile", { base_version, profile }),
  tasteExport: (dest: string) => invoke<void>("taste_export", { dest }),
  compareTransitions: (a: CompareSide, b: CompareSide, choice: "a" | "b" | "equal" | "neither") => invoke<ProfileView>("compare_transitions", { a, b, choice }),
  tasteReset: () => invoke<void>("taste_reset"),
  midiStatus: () => invoke<MidiStatus>("midi_status"),
  midiRescan: () => invoke<MidiStatus>("midi_rescan"),
  midiLearn: (target: MidiTarget, relative: boolean) => invoke<MidiStatus>("midi_learn", { target, relative }),
  midiCancelLearn: () => invoke<MidiStatus>("midi_cancel_learn"),
  midiDeleteBinding: (index: number) => invoke<MidiStatus>("midi_delete_binding", { index }),
};

export const fmtTime = (s: number | null | undefined) => {
  if (s == null || !isFinite(s)) return "–";
  const t = Math.max(0, s);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = Math.floor(t % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
export const FAMILY_NAMES: Record<string, string> = {
  timing: "Beat alignment", bass: "Low-end overlap", tonal: "Key relation", stretch: "Tempo change", energy_step: "Level step",
  structure: "Section fit", masking: "Masking / frequency clash", groove: "Groove fit", anticipation: "Phrase expectation",
};
export const RECIPE_NAMES: Record<Recipe, string> = { blend: "Extended blend", bass_swap: "Bass exchange", percussion_first: "Percussion first", filter_out: "Filter-assisted", breakdown: "Breakdown handover", staggered: "Staggered handover" };

export interface WhyClaim { key: string; source_kind: "programmed" | "manual" | "analysed" | "rendered" | "listener"; span_bars: [number, number] | null; value: number | null; unit: string | null; estimated: boolean; missing: string | null; text_en: string; text_pl: string }
export interface DrumMarkView { id: string; label: "kick" | "no_kick" | "clap" | "hat" | "bass_only"; from_bar: number; to_bar: number; start_frame: number; end_frame: number }
export interface RepairSpec { include?: string[]; exclude?: string[]; recipes?: Recipe[] | null; keep_length?: boolean; intent?: RepairIntent | null }
