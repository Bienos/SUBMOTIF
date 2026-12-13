// Builds the C++ engine (static lib) and the analysis worker executable via CMake.
fn main() {
    let dst = cmake::Config::new("../engine")
        .define("SUBMOTIF_BUILD_TOOLS", "OFF")
        .define("SUBMOTIF_BUILD_ANALYZER", "ON")
        .profile("Release")
        .build();
    println!("cargo:rustc-link-search=native={}/lib", dst.display());
    println!("cargo:rustc-link-lib=static=submotif_engine");
    let target = std::env::var("TARGET").unwrap_or_default();
    if target.contains("apple") {
        println!("cargo:rustc-link-lib=c++");
        for f in ["CoreAudio", "AudioToolbox", "CoreFoundation"] {
            println!("cargo:rustc-link-lib=framework={f}");
        }
    } else if target.contains("linux") {
        println!("cargo:rustc-link-lib=stdc++");
        println!("cargo:rustc-link-lib=dl");
        println!("cargo:rustc-link-lib=pthread");
        println!("cargo:rustc-link-lib=m");
    } else if target.contains("windows-gnu") {
        println!("cargo:rustc-link-lib=stdc++");
    }
    // windows-msvc: the C++ runtime is linked by the MSVC toolchain; miniaudio loads WASAPI at runtime
    let exe = if target.contains("windows") { "submotif-analyze.exe" } else { "submotif-analyze" };
    println!("cargo:rustc-env=SUBMOTIF_ANALYZER_BUILD_PATH={}/bin/{}", dst.display(), exe);
    // for the desktop crate's build script, which stages it as the Tauri sidecar
    println!("cargo:analyzer={}/bin/{}", dst.display(), exe);
    println!("cargo:rerun-if-changed=../engine/src");
    println!("cargo:rerun-if-changed=../engine/include");
    println!("cargo:rerun-if-changed=../engine/analysis");
    println!("cargo:rerun-if-changed=../engine/CMakeLists.txt");
}
