//! Live MusicBrainz lookup (network). Not run by default:
//!   cargo test --release --test musicbrainz_live -- --ignored --nocapture
#[test]
#[ignore]
fn live_recording_lookup() {
    match submotif_host::musicbrainz::search(Some("Rhythim Is Rhythim"), "Strings of Life", None) {
        Ok(m) => { eprintln!("{:#?}", m.first()); assert!(!m.is_empty()); }
        Err(e) => panic!("lookup failed: {} ({})", e.message, e.code),
    }
}
