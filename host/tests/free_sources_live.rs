//! Opt-in live check of the free music sources (network):
//!   cargo test --release --test free_sources_live -- --ignored --nocapture
use submotif_host::catalog::{self, Source};

#[test]
#[ignore]
fn ccmixter_and_archive_search_live() {
    let t = std::time::Instant::now();
    let c = catalog::search_tracks(Source::Ccmixter, None, "", "house", Some(124.0), 1).expect("ccMixter search");
    eprintln!("ccMixter: {} tracks in {:.1} s; first: {:?}", c.len(), t.elapsed().as_secs_f64(), c.first().map(|x| (&x.artist, &x.title, x.bpm, &x.licence.name)));
    assert!(!c.is_empty());
    assert!(c.iter().all(|x| x.bpm.is_none_or(|b| (115.0..=130.0).contains(&b))), "tempo filter respected");
    let a = catalog::search("", "techno", 1).expect("Internet Archive search");
    eprintln!("Internet Archive: {} releases", a.len());
    assert!(!a.is_empty());
}
