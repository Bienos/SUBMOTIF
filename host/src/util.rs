//! Small shared helpers: ids, timestamps, hashing, canonical JSON.
use sha2::{Digest, Sha256};
use std::io::Read;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// UTC timestamp, RFC 3339 with seconds precision.
pub fn now_utc() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    // civil-from-days (Howard Hinnant)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z", y, m, d, rem / 3600, (rem % 3600) / 60, rem % 60)
}

pub fn sha256_file(path: &std::path::Path) -> std::io::Result<(String, u64)> {
    let mut f = std::fs::File::open(path)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    let mut total = 0u64;
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 { break; }
        total += n as u64;
        h.update(&buf[..n]);
    }
    Ok((hex(&h.finalize()), total))
}

pub fn sha256_bytes(b: &[u8]) -> String {
    hex(&Sha256::digest(b))
}

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Canonical JSON (sorted object keys, no whitespace) for hashing immutable snapshots.
pub fn canonical_json(v: &serde_json::Value) -> String {
    fn walk(v: &serde_json::Value, out: &mut String) {
        match v {
            serde_json::Value::Object(m) => {
                let mut keys: Vec<&String> = m.keys().collect();
                keys.sort();
                out.push('{');
                for (i, k) in keys.iter().enumerate() {
                    if i > 0 { out.push(','); }
                    out.push_str(&serde_json::to_string(k).unwrap());
                    out.push(':');
                    walk(&m[*k], out);
                }
                out.push('}');
            }
            serde_json::Value::Array(a) => {
                out.push('[');
                for (i, x) in a.iter().enumerate() {
                    if i > 0 { out.push(','); }
                    walk(x, out);
                }
                out.push(']');
            }
            other => out.push_str(&serde_json::to_string(other).unwrap()),
        }
    }
    let mut s = String::new();
    walk(v, &mut s);
    s
}

pub fn finite(x: f64) -> bool {
    x.is_finite()
}

/// 0:00 / 12:34 / 1:02:03 style time for user-facing messages.
pub fn fmt_mmss(t: f64) -> String {
    let t = t.max(0.0) as u64;
    let (h, m, s) = (t / 3600, (t / 60) % 60, t % 60);
    if h > 0 { format!("{h}:{m:02}:{s:02}") } else { format!("{m}:{s:02}") }
}

/// Validates a destination chosen in the save dialog before the host writes to it (defence in depth:
/// the webview only ever passes paths, it cannot write files itself). Refuses relative paths, wrong
/// extensions, missing folders, symlinked destinations and anything inside the app's own data folder
/// (so an export can never overwrite the live library or its blobs).
pub fn checked_output_path(dest: &str, exts: &[&str], protected: &std::path::Path) -> crate::Result<std::path::PathBuf> {
    use crate::HostError;
    let p = std::path::PathBuf::from(dest);
    if !p.is_absolute() { return Err(HostError::invalid("choose a destination with the save dialog")); }
    let ext = p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).unwrap_or_default();
    if !exts.contains(&ext.as_str()) { return Err(HostError::invalid(format!("file must end with .{}", exts[0]))); }
    let parent = p.parent().filter(|d| d.is_dir()).ok_or_else(|| HostError::invalid("destination folder does not exist"))?;
    if std::fs::symlink_metadata(&p).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
        return Err(HostError::invalid("destination is a link; choose a regular file"));
    }
    let canon_parent = parent.canonicalize()?;
    if let Ok(prot) = protected.canonicalize() {
        if canon_parent.starts_with(&prot) { return Err(HostError::invalid("cannot write into SUBMOTIF's own data folder; choose another folder")); }
    }
    Ok(canon_parent.join(p.file_name().ok_or_else(|| HostError::invalid("file name"))?))
}

#[cfg(test)]
mod path_tests {
    use super::*;
    #[test]
    fn output_paths_are_checked() {
        let base = std::env::temp_dir().join(format!("submotif-paths-{}", new_id()));
        let data = base.join("data");
        let out = base.join("out");
        std::fs::create_dir_all(data.join("blobs")).unwrap();
        std::fs::create_dir_all(&out).unwrap();
        let ok = checked_output_path(out.join("set.wav").to_str().unwrap(), &["wav"], &data).unwrap();
        assert!(ok.ends_with("set.wav"));
        assert!(checked_output_path("set.wav", &["wav"], &data).is_err(), "relative");
        assert!(checked_output_path(out.join("set.exe").to_str().unwrap(), &["wav"], &data).is_err(), "extension");
        assert!(checked_output_path(out.join("nope/set.wav").to_str().unwrap(), &["wav"], &data).is_err(), "missing folder");
        assert!(checked_output_path(data.join("library.sqlite").to_str().unwrap(), &["sqlite"], &data).is_err(), "live library");
        assert!(checked_output_path(data.join("blobs/x.json").to_str().unwrap(), &["json"], &data).is_err(), "data subfolder");
        let sneaky = format!("{}/../data/library.sqlite", out.display());
        assert!(checked_output_path(&sneaky, &["sqlite"], &data).is_err(), "traversal into data folder");
        #[cfg(unix)] {
            std::fs::write(base.join("victim.txt"), b"keep").unwrap();
            std::os::unix::fs::symlink(base.join("victim.txt"), out.join("link.txt")).unwrap();
            assert!(checked_output_path(out.join("link.txt").to_str().unwrap(), &["txt"], &data).is_err(), "symlink");
        }
        std::fs::remove_dir_all(&base).ok();
    }
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Standard base64 with padding (provider payloads; no extra dependency).
pub fn b64_encode(b: &[u8]) -> String {
    let mut s = String::with_capacity(b.len().div_ceil(3) * 4);
    for c in b.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            if i <= c.len() { s.push(B64[(n >> (18 - 6 * i) & 63) as usize] as char); } else { s.push('='); }
        }
    }
    s
}

/// Decodes standard (or URL-safe) base64; whitespace is ignored, anything else is an error. `max` bounds the output.
pub fn b64_decode(s: &str, max: usize) -> crate::Result<Vec<u8>> {
    let mut out = Vec::with_capacity((s.len() / 4 * 3).min(max));
    let (mut acc, mut bits, mut pad) = (0u32, 0u32, 0usize);
    for ch in s.bytes() {
        let v = match ch {
            b'A'..=b'Z' => ch - b'A', b'a'..=b'z' => ch - b'a' + 26, b'0'..=b'9' => ch - b'0' + 52,
            b'+' | b'-' => 62, b'/' | b'_' => 63,
            b'=' => { pad += 1; continue; }
            b' ' | b'\n' | b'\r' | b'\t' => continue,
            _ => return Err(crate::HostError::invalid("malformed base64")),
        };
        if pad > 0 { return Err(crate::HostError::invalid("malformed base64")); }
        acc = (acc << 6) | v as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            if out.len() > max { return Err(crate::HostError::invalid("payload too large")); }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod b64_tests {
    use super::*;
    #[test]
    fn base64_round_trip() {
        for s in ["", "f", "fo", "foo", "foob", "fooba", "foobar"] { assert_eq!(b64_decode(&b64_encode(s.as_bytes()), 100).unwrap(), s.as_bytes()); }
        assert_eq!(b64_encode(b"foobar"), "Zm9vYmFy");
        assert_eq!(b64_encode(b"fo"), "Zm8=");
        let bytes: Vec<u8> = (0..=255).collect();
        assert_eq!(b64_decode(&b64_encode(&bytes), 300).unwrap(), bytes);
        assert!(b64_decode("Zm9v!", 100).is_err());
        assert!(b64_decode("Zm9vYmFy", 3).is_err(), "bounded");
    }
}

/// TLS for every HTTPS client: the operating system's trust store and verifier (ADR-055) — not ureq's default,
/// which is a bundled root list and ignores certificates the user's system trusts (e.g. a company proxy CA).
pub fn platform_tls() -> ureq::tls::TlsConfig {
    ureq::tls::TlsConfig::builder().root_certs(ureq::tls::RootCerts::PlatformVerifier).build()
}
