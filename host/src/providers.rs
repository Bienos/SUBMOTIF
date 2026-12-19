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
                               c("download", OptIn, "one file into your library with its licence and credit recorded; items without a recognised licence are not offered"),
                               c("open_licence_download", OptIn, "netlabels collection, CC0/PD/BY/BY-SA only; each item's own licence is re-read before download")] },
        Provider { id: "netlabels", name: "Netlabels (Internet Archive)", outstanding: "as Internet Archive: each release's licence is declared by its label and shown with the track",
            capabilities: vec![c("catalogue_search", OptIn, "free electronic-music labels (techno, house, ambient …) in the Internet Archive's Netlabels collection; Creative Commons releases only"),
                               c("download", OptIn, "one file into your library with its licence and credit recorded")] },
        Provider { id: "wikimedia_commons", name: "Wikimedia Commons", outstanding: "Wikimedia's User-Agent policy asks for contact details in the client identity; without them anonymous clients get 10 requests a minute — set before release",
            capabilities: vec![c("catalogue_search", OptIn, "MP3 files with a Creative Commons licence URL; sends only your search words"),
                               c("download", OptIn, "one file from upload.wikimedia.org with its licence and credit recorded")] },
        Provider { id: "audius", name: "Audius", outstanding: "Audius API Terms not reviewed here (only the Open Music License was readable) — counsel to confirm before release; SUBMOTIF only takes Creative Commons tracks the artist released for free download",
            capabilities: vec![c("catalogue_search", OptIn, "tracks the artist licensed under Creative Commons; sends only your search words"),
                               c("download", OptIn, "only ungated downloads the artist enabled, via api.audius.co and its content nodes; gated or stream-only tracks link to their page")] },
        Provider { id: "freesound", name: "Freesound", outstanding: "your own API key (freesound.org/apiv2/apply), kept in the system keychain; API terms: free for non-commercial use, commercial use needs an agreement with UPF; original files need a Freesound login (OAuth2, not built)",
            capabilities: vec![c("catalogue_search", NeedsUserCredential, "Creative Commons sounds, loops and samples, with your API key"),
                               c("download", NeedsUserCredential, "HQ MP3 preview into your library (licence and credit recorded); originals need a Freesound login")] },
        Provider { id: "europeana", name: "Europeana", outstanding: "your own free API key (pro.europeana.eu/page/get-api), kept in the system keychain; audio is hosted by the contributing archives under each item's licence",
            capabilities: vec![c("catalogue_search", NeedsUserCredential, "openly licensed sound recordings from European archives and broadcasters"),
                               c("download", NeedsUserCredential, "items whose archive offers a direct MP3/FLAC/WAV file; the others open their Europeana page")] },
        Provider { id: "funkwhale", name: "Funkwhale (a pod you choose)", outstanding: "each pod has its own terms and decides whether anonymous listening is allowed; only tracks with an open licence code are offered",
            capabilities: vec![c("catalogue_search", NeedsUserCredential, "openly licensed tracks on the Funkwhale pod you choose (no account)"),
                               c("download", NeedsUserCredential, "through the pod's listen address; Opus/Ogg requested as MP3 where the pod transcodes")] },
        Provider { id: "dogmazic", name: "Dogmazic", outstanding: "your own free Dogmazic account and its API key (kept in the system keychain); Dogmazic's terms apply",
            capabilities: vec![c("catalogue_search", NeedsUserCredential, "freely licensed music (CC and other free licences; only recognised CC/PD links are offered)"),
                               c("download", NeedsUserCredential, "original file (MP3/FLAC) or Ogg converted to MP3 by the server, with your key")] },
        Provider { id: "incompetech", name: "Incompetech (Kevin MacLeod)", outstanding: "its catalogue file has no per-track licence and some tracks are now under filmmusic.io's own licence instead of CC BY: not offered until each track's licence can be read",
            capabilities: vec![c("catalogue_search", NotBuilt, "no machine-readable licence per track")] },
        Provider { id: "openverse", name: "Openverse", outstanding: "your own registered client (ID + secret, kept in the system keychain); until its e-mail is verified, anonymous limits apply (10 searches a day)",
            capabilities: vec![c("catalogue_search", NeedsUserCredential, "Creative Commons audio across Jamendo, Freesound, Wikimedia and ccMixter"),
                               c("download", NeedsUserCredential, "Wikimedia files only; results from other sources open their page (use those libraries directly)")] },
        Provider { id: "ccmixter", name: "ccMixter", outstanding: "direct download by the app: ccMixter's file server refuses requests that do not come from its own pages (hotlink protection) — needs ccMixter's agreement; until then you download from the track page and import the file",
            capabilities: vec![c("catalogue_search", OptIn, "remixes and originals under Creative Commons; sends only your search words (retired Sampling+ uploads are not offered)"),
                               c("download", NeedsAgreement, "not done by the app: the file server blocks downloads from outside ccMixter's pages; the track page opens in your browser"),
                               c("open_licence_download", NeedsAgreement, "same hotlink protection applies to the licence-strict importer")] },
        Provider { id: "jamendo", name: "Jamendo", outstanding: "your own client ID (free at devportal.jamendo.com); the API terms are non-commercial — commercial distribution of SUBMOTIF with Jamendo needs a Jamendo agreement; each track's licence stays with the file in LICENSES.txt",
            capabilities: vec![c("catalogue_search", NeedsUserCredential, "Creative Commons catalogue with your client ID"),
                               c("download", NeedsUserCredential, "only tracks whose artist allows downloads; licence and credit recorded")] },
        Provider { id: "free_music_archive", name: "Free Music Archive", outstanding: "no public API since 2019; nothing can be built without one",
            capabilities: vec![c("catalogue_search", NotBuilt, "no API available")] },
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
                               c("audio_processing", NotPermitted, "no mixing/analysis of streamed audio under the public terms"),
                               c("playlist_metadata", OptIn, "read your playlists (titles, artists, ISRC) with your own Spotify app to build a shopping list; Personal tier, owner needs Premium")] },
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
                               c("audio_processing", NotPermitted, "no download/cache/mix/AI under the public API terms"),
                               c("library_import", NeedsUserCredential, "public playlist links via the official API with your own app credentials; matched to files you own"),
                               c("own_uploads", Available, "your own uploads: download the originals from your SoundCloud account and import the folder")] },
        Provider { id: "deezer", name: "Deezer", outstanding: "API access only for developers Deezer selects; private non-commercial; no local copies; no AI use",
            capabilities: vec![c("metadata_search", NeedsAgreement, "approval required; its bpm field is often empty or double-time"),
                               c("audio_processing", NotPermitted, "30-s extracts in Deezer's widget only")] },
        Provider { id: "playlist_text", name: "Playlist lists and exports (any service)", outstanding: "none — text you paste or a file you choose",
            capabilities: vec![c("import", Available, "“Artist - Title” lines, CSV exports, M3U; matched against your library locally")] },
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

/// Like `allowed`, for capabilities that use the user's own key/token: permitted once online use is on
/// and the user has supplied the credential.
pub fn allowed_with_credential(provider: &str, capability: &str, online_enabled: bool, has_credential: bool) -> bool {
    allowed(provider, capability, online_enabled) || credential_allowed(provider, capability, online_enabled, has_credential, true)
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
        assert!(!allowed("beatport", "metadata_search", true), "needs agreement");
        assert!(!allowed("spotify", "dj_streaming", true) && !allowed("soundcloud", "dj_streaming", true));
        assert!(!allowed("beatport", "render_export", true), "no provider permits rendering streamed tracks");
        assert!(!allowed("internet_archive", "open_licence_download", false) && allowed("internet_archive", "open_licence_download", true), "opt-in");
        assert!(!allowed("ccmixter", "open_licence_download", true), "ccMixter blocks downloads from outside its pages");
        assert!(!allowed("unknown", "anything", true));
        assert!(!allowed_with_credential("spotify", "audio_processing", true, true), "streamed audio is never processed");
        
        assert!(!allowed("internet_archive", "download", false) && allowed("internet_archive", "download", true));
        assert!(allowed("netlabels", "catalogue_search", true) && !allowed("netlabels", "catalogue_search", false));
        assert!(allowed("ccmixter", "catalogue_search", true) && !allowed_with_credential("ccmixter", "download", true, true), "hotlink-protected: no app downloads");
        assert!(allowed("wikimedia_commons", "download", true) && allowed("audius", "download", true) && !allowed("audius", "download", false));
        assert!(allowed_with_credential("freesound", "download", true, true) && !allowed_with_credential("freesound", "download", true, false), "needs the user's key");
        assert!(allowed_with_credential("openverse", "catalogue_search", true, true) && !allowed("openverse", "catalogue_search", true));
        assert!(allowed_with_credential("europeana", "download", true, true) && !allowed_with_credential("europeana", "download", true, false));
        assert!(allowed_with_credential("funkwhale", "download", true, true) && !allowed_with_credential("funkwhale", "download", true, false), "needs a chosen pod");
        assert!(allowed_with_credential("dogmazic", "download", true, true) && !allowed_with_credential("dogmazic", "download", true, false));
        assert!(!allowed_with_credential("jamendo", "download", true, false), "needs the user's client ID");
        assert!(!allowed_with_credential("jamendo", "download", false, true), "and online use");
        assert!(allowed_with_credential("jamendo", "download", true, true));
        assert!(!allowed_with_credential("spotify", "audio_processing", true, true), "a credential never unlocks a not-permitted use");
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
