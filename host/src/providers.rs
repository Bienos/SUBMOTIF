//! Provider capability registry (SPECIFICATIONS/MUSIC_DISCOVERY.md, COMMERCIAL/LICENSING.md).
//! Every external operation is checked per provider *and* capability; anything not listed is denied.
//! Statuses describe what this build may do today and what permission is still outstanding — they
//! are engineering notes from the published terms summarised in the research kit, not legal advice.
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    /// implemented and permitted (local or open data)
    Available,
    /// implemented, permitted, off until the user enables online lookups
    OptIn,
    /// permitted with the user's own key/token/account; integration point prepared
    NeedsUserCredential,
    /// requires a written agreement with the provider before it can be built or enabled
    NeedsAgreement,
    /// the provider's terms exclude this use (do not circumvent)
    NotPermitted,
    /// permitted but not built yet
    NotBuilt,
}

#[derive(Debug, Clone, Serialize)]
pub struct Capability { pub id: &'static str, pub status: Status, pub note: &'static str }

#[derive(Debug, Clone, Serialize)]
pub struct Provider { pub id: &'static str, pub name: &'static str, pub capabilities: Vec<Capability>, pub outstanding: &'static str }

pub fn registry() -> Vec<Provider> {
    use Status::*;
    let c = |id, status, note| Capability { id, status, note };
    vec![
        Provider { id: "local", name: "Your audio files", outstanding: "none — you confirm you may use the files you import",
            capabilities: vec![c("playback", Available, "local decode"), c("analysis", Available, "local analyser"), c("render", Available, "personal mixes"),
                               c("export_audio", Available, "WAV of your own projects; public performance/publishing rights are yours to clear")] },
        Provider { id: "musicbrainz", name: "MusicBrainz", outstanding: "set a contact URL/e-mail in the client identity before release; respect 1 request/second",
            capabilities: vec![c("metadata_lookup", OptIn, "recording/artist/release/ISRC identity (core data CC0), stored as a match hypothesis you confirm"),
                               c("cache", Available, "core data is CC0; supplementary data is not used"),
                               c("cover_art", NotBuilt, "Cover Art Archive images carry their own licences")] },
        Provider { id: "acoustid", name: "AcoustID", outstanding: "application API key; fingerprinting needs Chromaprint (LGPL) or a reviewed reimplementation",
            capabilities: vec![c("fingerprint_lookup", NeedsUserCredential, "audio fingerprint → MusicBrainz recording id")] },
        Provider { id: "discogs", name: "Discogs", outstanding: "user personal access token; attribution; cache/use restrictions in the API terms",
            capabilities: vec![c("metadata_display", NeedsUserCredential, "release/label data with attribution"),
                               c("ai_processing", NotPermitted, "restricted data must not feed models")] },
        Provider { id: "subsonic", name: "Your own Subsonic-compatible server", outstanding: "none for servers you own; third-party hosted services per their terms",
            capabilities: vec![c("library_browse", NotBuilt, "browse/search your own server"), c("stream_download", NotBuilt, "fetch your own files for local analysis")] },
        Provider { id: "bandcamp", name: "Bandcamp", outstanding: "confirm whether automated analysis/processing of purchased-collection audio is permitted (written confirmation)",
            capabilities: vec![c("purchased_collection", NeedsAgreement, "announced Subsonic access to purchased collections; processing scope unclear")] },
        // Streaming services (R44 §3, checked 14 Dec 2026). Full-track DJ streaming exists for all of them, but only
        // through partner contracts; no provider lets any app record, render or export a mix containing streamed
        // tracks, so a rendered set always needs locally owned audio (buy-then-render, as DJ.Studio does).
        Provider { id: "beatport", name: "Beatport", outstanding: "Partner Portal agreement (API v4 answers 401 without partner credentials); terms of the partner contract are not public",
            capabilities: vec![c("store_link", Available, "search link only, opened by you"),
                               c("metadata_search", NeedsAgreement, "catalogue search with BPM/key/genre via API v4, partners only"),
                               c("dj_streaming", NeedsAgreement, "full tracks in DJ apps for Advanced tier and up; offline locker (1000 tracks) from Professional"),
                               c("render_export", NotPermitted, "streamed tracks cannot be recorded or exported; buy the files, then render")] },
        Provider { id: "spotify", name: "Spotify", outstanding: "Partner tier is by invitation only; public Developer Policy forbids mixing, analysis and AI ingestion",
            capabilities: vec![c("store_link", Available, "search link only"),
                               c("metadata_search", NeedsAgreement, "Web API search (Business tier, KYB); no BPM/key since audio-features closed to new apps on 27 Nov 2024"),
                               c("dj_streaming", NeedsAgreement, "Premium streaming in invited DJ partners only; no offline, stems, recording or bulk analysis"),
                               c("audio_processing", NotPermitted, "no mixing/analysis of streamed audio under the public terms")] },
        Provider { id: "apple_music", name: "Apple Music", outstanding: "\"DJ with Apple Music\" partner programme has no public application route; public MusicKit gives no audio",
            capabilities: vec![c("store_link", Available, "search link only"),
                               c("dj_streaming", NeedsAgreement, "partner DJ apps only; no stems, offline or recording"),
                               c("audio_processing", NotPermitted, "MusicKit content may not be downloaded, modified or synchronised")] },
        Provider { id: "tidal", name: "TIDAL", outstanding: "express written approval to mix or analyse; developer platform is non-commercial; users need the DJ Extension add-on",
            capabilities: vec![c("store_link", Available, "search link only"),
                               c("dj_streaming", NeedsAgreement, "DJ Extension add-on; offline 30 days in partner apps"),
                               c("audio_processing", NeedsAgreement, "separate written approval; public terms forbid AI use")] },
        Provider { id: "soundcloud", name: "SoundCloud", outstanding: "separate written agreement for DJ use of the Go+ catalogue; API registration needs an Artist Pro subscription; API terms bar caching, offline, AI input (incl. source separation)",
            capabilities: vec![c("store_link", Available, "search link only"),
                               c("metadata_search", NeedsAgreement, "public API exposes bpm/key_signature/genre, but commercial use is case by case"),
                               c("dj_streaming", NeedsAgreement, "Go+/DJ plan in partner DJ apps"),
                               c("audio_processing", NotPermitted, "no download/cache/mix/AI under the public API terms")] },
        Provider { id: "deezer", name: "Deezer", outstanding: "API access only for developers Deezer selects; private non-commercial; no local copies; no AI use",
            capabilities: vec![c("metadata_search", NeedsAgreement, "approval required; its bpm field is often empty or double-time"),
                               c("audio_processing", NotPermitted, "30-s extracts in Deezer's widget only")] },
        // Open-licence catalogues (ADR-076): CC0 / public domain / CC BY / CC BY-SA items only (ND and NC are never used),
        // downloaded for local analysis, licence lineage stored on the asset, credits in the cue sheet and exports.
        // Opt-in like every online lookup: nothing is requested until the user turns online services on.
        Provider { id: "internet_archive", name: "Internet Archive netlabels", outstanding: "none for CC0/PD/BY/BY-SA items; descriptive User-Agent (no contact address configured in development builds); credits in every export",
            capabilities: vec![c("open_licence_download", OptIn, "search the netlabels collection by licence, download an audio file, analyse locally (no BPM/key in metadata); each item's own licence is re-read before download")] },
        Provider { id: "ccmixter", name: "ccMixter", outstanding: "site terms not yet reviewed; credits per CC licence; adapter written against the documented query API and not run against the live service",
            capabilities: vec![c("open_licence_download", OptIn, "query API; every record's licence address is read, nothing relies on the service's own licence filter")] },
        Provider { id: "mixcloud", name: "Mixcloud", outstanding: "publishing integration not built; you clear rights for what you publish",
            capabilities: vec![c("publish_mix", NotBuilt, "upload a user-cleared mix")] },
    ]
}

/// Default-deny check used before any external operation.
pub fn allowed(provider: &str, capability: &str, online_enabled: bool) -> bool {
    registry().iter().find(|p| p.id == provider).and_then(|p| p.capabilities.iter().find(|c| c.id == capability)).is_some_and(|c| match c.status {
        Status::Available => true,
        Status::OptIn => online_enabled,
        _ => false,
    })
}

/// Store search links (opened by the user; no request is made by the app).
pub fn store_links(artist: Option<&str>, title: &str) -> Vec<(&'static str, String)> {
    let q: String = format!("{} {}", artist.unwrap_or(""), title).trim().chars()
        .map(|ch| if ch.is_ascii_alphanumeric() { ch.to_string() } else if ch == ' ' { "+".into() } else { format!("%{:02X}", ch as u32 & 0xFF) }).collect();
    vec![("Beatport", format!("https://www.beatport.com/search?q={q}")), ("Bandcamp", format!("https://bandcamp.com/search?q={q}")),
         ("Discogs", format!("https://www.discogs.com/search/?q={q}")), ("MusicBrainz", format!("https://musicbrainz.org/search?query={q}&type=recording"))]
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn default_deny_per_capability() {
        assert!(allowed("local", "analysis", false));
        assert!(!allowed("musicbrainz", "metadata_lookup", false), "opt-in");
        assert!(allowed("musicbrainz", "metadata_lookup", true));
        assert!(!allowed("spotify", "audio_processing", true));
        assert!(!allowed("beatport", "metadata_search", true), "needs agreement");
        assert!(!allowed("spotify", "dj_streaming", true) && !allowed("soundcloud", "dj_streaming", true));
        assert!(!allowed("beatport", "render_export", true), "no provider permits rendering streamed tracks");
        assert!(!allowed("internet_archive", "open_licence_download", false) && allowed("internet_archive", "open_licence_download", true), "opt-in");
        assert!(!allowed("ccmixter", "open_licence_download", false) && allowed("ccmixter", "open_licence_download", true));
        assert!(!allowed("unknown", "anything", true));
        assert!(!allowed("musicbrainz", "unknown_capability", true));
        assert!(store_links(Some("A & B"), "Track 1")[0].1.contains("A+%26+B+Track+1"));
    }
}
