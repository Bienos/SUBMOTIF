//! Live Internet Archive check (network). Not run by default:
//!   cargo test --release --test open_catalog_live -- --ignored --nocapture
//! Searches the netlabels collection, reads one item's metadata and imports its smallest audio file (<= 12 MB) into a
//! throw-away library. ccMixter is not covered here (not reachable from the build container when this was written).
use submotif_host::opencatalog::{self as oc, Client};

#[test]
#[ignore]
fn live_internet_archive_search_item_and_import() {
    let client = Client::default();
    let r = client.search(oc::INTERNET_ARCHIVE, "ambient", 20).unwrap_or_else(|e| panic!("search failed: {} ({})", e.message, e.code));
    eprintln!("{} usable hits, refused {:?}", r.hits.len(), r.refused);
    for h in r.hits.iter().take(5) { eprintln!("  {} | {} | {} | {}", h.item_id, h.title, h.creator, h.licence.label); }
    assert!(!r.hits.is_empty() && r.hits.iter().all(|h| matches!(h.licence.id.as_str(), "cc0" | "pd" | "cc-by" | "cc-by-sa")));
    let mut pick = None;
    for h in r.hits.iter().take(6) {
        let item = match client.item(oc::INTERNET_ARCHIVE, &h.item_id) { Ok(i) => i, Err(e) => { eprintln!("  {}: {}", h.item_id, e.message); continue } };
        eprintln!("  {}: {} audio files, licence {}", h.item_id, item.files.len(), item.hit.licence.label);
        if let Some(f) = item.files.iter().filter(|f| f.size_bytes.is_some_and(|s| s <= 12 * 1024 * 1024)).min_by_key(|f| f.size_bytes) { pick = Some((h.item_id.clone(), f.name.clone(), f.size_bytes)); break; }
    }
    let Some((id, name, size)) = pick else { eprintln!("no small audio file among the first items; download not exercised"); return };
    let dir = std::env::temp_dir().join(format!("submotif-open-live-{}", submotif_host::util::new_id()));
    let db = submotif_host::db::Db::open(&dir).unwrap();
    let imp = oc::import(&db, &client, true, oc::INTERNET_ARCHIVE, &id, &name).unwrap_or_else(|e| panic!("import failed: {} ({})", e.message, e.code));
    eprintln!("imported {name} ({size:?} bytes) as asset {} — {} by {} — {}", imp.asset_id, imp.title, imp.creator, imp.licence.label);
    let lin = oc::lineage_of(&db, &imp.asset_id).unwrap();
    assert_eq!(lin.len(), 1);
    eprintln!("{}", oc::credits_text(&oc::credits_for(&db, &[&imp.asset_id]).unwrap()));
    std::fs::remove_dir_all(&dir).ok();
}
