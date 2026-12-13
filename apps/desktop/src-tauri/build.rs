// Stages the analyser that submotif_host just built as the Tauri sidecar (bundle.externalBin), so the
// app and its packages can never ship a stale analysis worker. Path comes from the host crate's
// `links = "submotif_engine"` metadata (DEP_SUBMOTIF_ENGINE_ANALYZER).
fn main() {
    let target = std::env::var("TARGET").expect("TARGET");
    let src = std::env::var("DEP_SUBMOTIF_ENGINE_ANALYZER").expect("submotif_host must export the analyser path");
    let ext = if target.contains("windows") { ".exe" } else { "" };
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries");
    std::fs::create_dir_all(&dir).expect("binaries dir");
    let dst = dir.join(format!("submotif-analyze-{target}{ext}"));
    let fresh = std::fs::read(&src).expect("analyser built by submotif_host");
    if std::fs::read(&dst).ok().as_deref() != Some(fresh.as_slice()) {
        std::fs::write(&dst, &fresh).expect("stage analyser sidecar");
        #[cfg(unix)]
        { use std::os::unix::fs::PermissionsExt; let _ = std::fs::set_permissions(&dst, std::fs::Permissions::from_mode(0o755)); }
    }
    println!("cargo:rerun-if-changed={src}");
    tauri_build::build()
}
