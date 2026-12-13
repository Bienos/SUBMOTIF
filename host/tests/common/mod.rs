//! Shared test helpers.
use std::path::{Path, PathBuf};

/// The synthetic fixture generator built from engine/ (single- or multi-config CMake layouts, any OS).
/// Override with SUBMOTIF_FIXTURE_TOOL.
pub fn fixture_tool() -> PathBuf {
    if let Ok(p) = std::env::var("SUBMOTIF_FIXTURE_TOOL") { return PathBuf::from(p); }
    let build = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/build");
    let exe = format!("sm_fixture{}", std::env::consts::EXE_SUFFIX);
    [build.join(&exe), build.join("Release").join(&exe)].into_iter().find(|p| p.exists())
        .unwrap_or_else(|| panic!("build engine tools first: cmake -S engine -B engine/build && cmake --build engine/build (looked in {})", build.display()))
}
