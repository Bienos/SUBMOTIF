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
        Provider { id: "beatport", name: "Beatport", outstanding: "partner agreement (programme restricts AI use of artwork, metadata and audio)",
            capabilities: vec![c("store_link", Available, "search link only, opened by you"), c("metadata", NeedsAgreement, "partner programme"),
                               c("audio_processing", NeedsAgreement, "streaming/DJ integration only by agreement")] },
        Provider { id: "spotify", name: "Spotify", outstanding: "terms exclude mixing, AI ingestion and recording; only links are possible",
            capabilities: vec![c("store_link", Available, "search link only"), c("audio_processing", NotPermitted, "no mixing/analysis of streamed audio")] },
        Provider { id: "apple_music", name: "Apple Music", outstanding: "MusicKit excludes raw PCM/DJ processing",
            capabilities: vec![c("store_link", Available, "search link only"), c("audio_processing", NotPermitted, "MusicKit playback only")] },
        Provider { id: "tidal", name: "TIDAL", outstanding: "developer terms noncommercial / SDK playback only; DJ processing needs a separate contract",
            capabilities: vec![c("store_link", Available, "search link only"), c("audio_processing", NeedsAgreement, "separate contract")] },
        Provider { id: "soundcloud", name: "SoundCloud", outstanding: "API terms restrict caching, downloading, mixing and commercial use",
            capabilities: vec![c("store_link", Available, "search link only"), c("audio_processing", NotPermitted, "no download/cache/mix")] },
        Provider { id: "google", name: "Google Gemini API (your own key)", outstanding: "your own paid-tier Gemini API key (required for EEA/UK/Swiss users); users must be 18+; you clear rights for how you use generated music",
            capabilities: vec![c("voice_command", NeedsUserCredential, "one push-to-talk recording (16 kHz mono, at most 20 s) or one typed request → gemini-3.5-flash-lite proposes a command; store=false; the recording is never kept"),
                               c("music_generation", NeedsUserCredential, "an approved text brief → lyria-4, US$0.10 per successful request, billed to your Google account; store=false; WAV kept on this computer"),
                               c("music_edit_stored", NeedsUserCredential, "editable takes: Google stores the take (store=true) for up to 55 days so later edits can refer to it (previous_interaction_id); each edit is a new paid request and a new local version"),
                               c("reference_upload", NotBuilt, "one instrumental reference you have the rights to; never a microphone recording")] },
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

/// Check for capabilities that run on the user's own credential: online must be on, a credential stored, and the
/// user must have switched on this one capability (each is separate; one switch never enables another).
pub fn credential_allowed(provider: &str, capability: &str, online_enabled: bool, has_credential: bool, capability_enabled: bool) -> bool {
    registry().iter().find(|p| p.id == provider).and_then(|p| p.capabilities.iter().find(|c| c.id == capability))
        .is_some_and(|c| c.status == Status::NeedsUserCredential && online_enabled && has_credential && capability_enabled)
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
        assert!(!allowed("beatport", "metadata", true), "needs agreement");
        assert!(!allowed("unknown", "anything", true));
        assert!(!allowed("musicbrainz", "unknown_capability", true));
        assert!(credential_allowed("google", "voice_command", true, true, true));
        assert!(!credential_allowed("google", "voice_command", false, true, true), "online off");
        assert!(!credential_allowed("google", "music_generation", true, false, true), "no key");
        assert!(!credential_allowed("google", "music_generation", true, true, false), "capability not switched on");
        assert!(credential_allowed("google", "music_edit_stored", true, true, true));
        assert!(!credential_allowed("google", "reference_upload", true, true, true), "not built");
        assert!(!allowed("google", "voice_command", true), "never allowed through the plain check");
        assert!(store_links(Some("A & B"), "Track 1")[0].1.contains("A+%26+B+Track+1"));
    }
}
