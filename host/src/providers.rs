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
        Provider { id: "starter", name: "SUBMOTIF starter pack", outstanding: "none — generated on this computer by the built-in synthesiser",
            capabilities: vec![c("generate", Available, "8 original club tracks, 118–128 BPM, free to play, mix, record and publish")] },
        Provider { id: "openverse", name: "Openverse", outstanding: "registered API credentials (anonymous access is throttled)",
            capabilities: vec![c("search", NotBuilt, "aggregates Jamendo, Freesound and Wikimedia audio; Jamendo and ccMixter are built directly")] },
        Provider { id: "musicbrainz", name: "MusicBrainz", outstanding: "set a contact URL/e-mail in the client identity before release; respect 1 request/second",
            capabilities: vec![c("metadata_lookup", OptIn, "recording/artist/release/ISRC identity (core data CC0), stored as a match hypothesis you confirm"),
                               c("cache", Available, "core data is CC0; supplementary data is not used"),
                               c("cover_art", NotBuilt, "Cover Art Archive images carry their own licences")] },
        Provider { id: "acoustid", name: "AcoustID", outstanding: "application API key; fingerprinting needs Chromaprint (LGPL) or a reviewed reimplementation",
            capabilities: vec![c("fingerprint_lookup", NeedsUserCredential, "audio fingerprint → MusicBrainz recording id")] },
        Provider { id: "discogs", name: "Discogs", outstanding: "user personal access token; attribution; cache/use restrictions in the API terms",
            capabilities: vec![c("metadata_display", NeedsUserCredential, "release/label data with attribution"),
                               c("ai_processing", NotPermitted, "restricted data must not feed models")] },
        Provider { id: "internet_archive", name: "Internet Archive (openly licensed audio)", outstanding: "none for Creative Commons / public-domain items; each item's licence is declared by its uploader and shown with the track",
            capabilities: vec![c("catalogue_search", OptIn, "audio items that declare a Creative Commons or public-domain licence; sends only your search words"),
                               c("download", OptIn, "one file into your library with its licence and credit recorded; items without a recognised licence are not offered")] },
        Provider { id: "ccmixter", name: "ccMixter", outstanding: "direct download by the app: ccMixter's file server refuses requests that do not come from its own pages (hotlink protection) — needs ccMixter's agreement; until then you download from the track page and import the file",
            capabilities: vec![c("catalogue_search", OptIn, "remixes and originals under Creative Commons; sends only your search words (retired Sampling+ uploads are not offered)"),
                               c("download", NeedsAgreement, "not done by the app: the file server blocks downloads from outside ccMixter's pages; the track page opens in your browser")] },
        Provider { id: "jamendo", name: "Jamendo", outstanding: "your own client ID (free at devportal.jamendo.com); the API terms are non-commercial — commercial distribution of SUBMOTIF with Jamendo needs a Jamendo agreement; each track's licence stays with the file in LICENSES.txt",
            capabilities: vec![c("catalogue_search", NeedsUserCredential, "Creative Commons catalogue with your client ID"),
                               c("download", NeedsUserCredential, "only tracks whose artist allows downloads; licence and credit recorded")] },
        Provider { id: "free_music_archive", name: "Free Music Archive", outstanding: "no public API since 2019; nothing can be built without one",
            capabilities: vec![c("catalogue_search", NotBuilt, "no API available")] },
        Provider { id: "subsonic", name: "Your own Subsonic-compatible server", outstanding: "none for servers you own; third-party hosted services per their terms",
            capabilities: vec![c("library_browse", NotBuilt, "browse/search your own server"), c("stream_download", NotBuilt, "fetch your own files for local analysis")] },
        Provider { id: "bandcamp", name: "Bandcamp", outstanding: "confirm whether automated analysis/processing of purchased-collection audio is permitted (written confirmation)",
            capabilities: vec![c("purchased_collection", NeedsAgreement, "announced Subsonic access to purchased collections; processing scope unclear")] },
        Provider { id: "beatport", name: "Beatport", outstanding: "partner agreement (programme restricts AI use of artwork, metadata and audio)",
            capabilities: vec![c("store_link", Available, "search link only, opened by you"), c("metadata", NeedsAgreement, "partner programme"),
                               c("audio_processing", NeedsAgreement, "streaming/DJ integration only by agreement")] },
        Provider { id: "spotify", name: "Spotify", outstanding: "terms exclude mixing, AI ingestion and recording; only links are possible",
            capabilities: vec![c("store_link", Available, "search link only"), c("audio_processing", NotPermitted, "no mixing/analysis of streamed audio"),
                               c("playlist_metadata", OptIn, "read your playlists (titles, artists, ISRC) with your own Spotify app to build a shopping list; Personal tier, owner needs Premium")] },
        Provider { id: "apple_music", name: "Apple Music", outstanding: "MusicKit excludes raw PCM/DJ processing",
            capabilities: vec![c("store_link", Available, "search link only"), c("audio_processing", NotPermitted, "MusicKit playback only")] },
        Provider { id: "tidal", name: "TIDAL", outstanding: "developer terms noncommercial / SDK playback only; DJ processing needs a separate contract",
            capabilities: vec![c("store_link", Available, "search link only"), c("audio_processing", NeedsAgreement, "separate contract")] },
        Provider { id: "soundcloud", name: "SoundCloud", outstanding: "API terms restrict caching, downloading, mixing and commercial use",
            capabilities: vec![c("store_link", Available, "search link only"), c("library_import", NeedsUserCredential, "public playlist links via the official API with your own app credentials; matched to files you own"), c("audio_processing", NotPermitted, "no download/cache/mix of streams"),
                               c("own_uploads", Available, "your own uploads: download the originals from your SoundCloud account and import the folder")] },
        Provider { id: "playlist_text", name: "Playlist lists and exports (any service)", outstanding: "none — text you paste or a file you choose",
            capabilities: vec![c("import", Available, "“Artist - Title” lines, CSV exports, M3U; matched against your library locally")] },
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

/// Like `allowed`, for capabilities that use the user's own key/token: permitted once online use is on
/// and the user has supplied the credential.
pub fn allowed_with_credential(provider: &str, capability: &str, online_enabled: bool, has_credential: bool) -> bool {
    allowed(provider, capability, online_enabled) || registry().iter().find(|p| p.id == provider)
        .and_then(|p| p.capabilities.iter().find(|c| c.id == capability))
        .is_some_and(|c| c.status == Status::NeedsUserCredential && online_enabled && has_credential)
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
        assert!(!allowed_with_credential("spotify", "audio_processing", true, true), "streamed audio is never processed");
        
        assert!(!allowed("internet_archive", "download", false) && allowed("internet_archive", "download", true));
        assert!(allowed("ccmixter", "catalogue_search", true) && !allowed_with_credential("ccmixter", "download", true, true), "hotlink-protected: no app downloads");
        assert!(!allowed_with_credential("jamendo", "download", true, false), "needs the user's client ID");
        assert!(!allowed_with_credential("jamendo", "download", false, true), "and online use");
        assert!(allowed_with_credential("jamendo", "download", true, true));
        assert!(!allowed_with_credential("spotify", "audio_processing", true, true), "a credential never unlocks a not-permitted use");
        assert!(!allowed("musicbrainz", "unknown_capability", true));
        assert!(store_links(Some("A & B"), "Track 1")[0].1.contains("A+%26+B+Track+1"));
    }
}
