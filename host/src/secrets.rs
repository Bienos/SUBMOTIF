//! The user's own provider keys and client secrets, kept in the operating system's credential store
//! (ADR-098 for the Google key, ADR-113 for the music-library keys): macOS Keychain, Windows Credential Manager,
//! or the freedesktop Secret Service on Linux (GNOME Keyring, KWallet). Never in the database, settings, logs,
//! the UI or error messages: the UI can store, replace and remove a secret and learn whether one is set, but
//! never read it back. One storage layer (`SecretStore`, the `keyring` crate); `Keychain` adds the allow-list
//! of names the UI may touch. Error messages never contain the value or bytes read back from the store.
use crate::error::{HostError, Result};
use std::sync::Arc;

pub trait SecretStore: Send + Sync {
    fn get(&self, name: &str) -> Result<Option<String>>;
    fn set(&self, name: &str, value: &str) -> Result<()>;
    fn delete(&self, name: &str) -> Result<()>;
    fn is_set(&self, name: &str) -> Result<bool> { Ok(self.get(name)?.is_some()) }
}

pub const GOOGLE_KEY: &str = "google_gemini_api_key";
/// Service name the entries are filed under in the OS store.
pub const SERVICE: &str = "SUBMOTIF";

/// The music-library secrets the Online services panel may store, with a plain label (the Google key has its
/// own Talk settings and is not listed here).
pub const NAMES: &[(&str, &str)] = &[
    ("freesound_api_key", "Freesound API key"),
    ("openverse_client_id", "Openverse client ID"),
    ("openverse_client_secret", "Openverse client secret"),
    ("europeana_api_key", "Europeana API key"),
    ("dogmazic_api_key", "Dogmazic API key"),
];

/// macOS Keychain, Windows Credential Manager, or the Secret Service (GNOME Keyring, KWallet) on Linux.
pub struct OsKeychain;

fn unavailable(e: keyring::Error) -> HostError {
    // keyring errors can carry the bytes that failed to decode: never pass them on, only what kind of failure it was
    let what = match e {
        keyring::Error::NoStorageAccess(_) => "the system keychain is locked or refused access".to_string(),
        keyring::Error::NoDefaultStore => match keyring::Entry::store_status() {
            Err(init) => format!("no system keychain is available ({init})"),
            Ok(_) => "no system keychain is available".to_string(),
        },
        keyring::Error::BadEncoding(_) => "the stored secret is unreadable; remove it and enter it again".to_string(),
        keyring::Error::TooLong(..) => "the secret is too long for the system keychain".to_string(),
        keyring::Error::Ambiguous(_) => "the system keychain holds several entries for this secret; remove it and enter it again".to_string(),
        _ => "the system keychain reported an error".to_string(),
    };
    HostError::unavailable(format!("{what}; unlock or install a keyring service (on Linux: GNOME Keyring or KWallet) and try again"))
}

impl SecretStore for OsKeychain {
    fn get(&self, name: &str) -> Result<Option<String>> {
        let e = keyring::Entry::new(SERVICE, name).map_err(unavailable)?;
        match e.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(x) => Err(unavailable(x)),
        }
    }
    fn set(&self, name: &str, value: &str) -> Result<()> {
        keyring::Entry::new(SERVICE, name).and_then(|e| e.set_password(value)).map_err(unavailable)
    }
    fn delete(&self, name: &str) -> Result<()> {
        let e = keyring::Entry::new(SERVICE, name).map_err(unavailable)?;
        match e.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(x) => Err(unavailable(x)) }
    }
}

/// In-memory store for tests and for sessions where the user declines to save the key.
#[derive(Default)]
pub struct MemoryStore(std::sync::Mutex<std::collections::HashMap<String, String>>);
impl SecretStore for MemoryStore {
    fn get(&self, name: &str) -> Result<Option<String>> { Ok(self.0.lock().unwrap().get(name).cloned()) }
    fn set(&self, name: &str, value: &str) -> Result<()> { self.0.lock().unwrap().insert(name.into(), value.into()); Ok(()) }
    fn delete(&self, name: &str) -> Result<()> { self.0.lock().unwrap().remove(name); Ok(()) }
}

/// The allow-listed view of a store used by the Online services panel: only `NAMES` can be read or written,
/// values are trimmed and must be one line.
pub struct Keychain { store: Arc<dyn SecretStore> }

fn known(name: &str) -> Result<()> {
    if NAMES.iter().any(|(n, _)| *n == name) { Ok(()) } else { Err(HostError::invalid("unknown secret")) }
}

impl Keychain {
    /// The platform's credential store.
    pub fn system() -> Keychain { Keychain { store: Arc::new(OsKeychain) } }
    /// Any store (the app shares one with Talk; tests use `MemoryStore`).
    pub fn with_store(store: Arc<dyn SecretStore>) -> Keychain { Keychain { store } }

    pub fn set(&self, name: &str, value: &str) -> Result<()> {
        known(name)?;
        let v = value.trim();
        if v.is_empty() || v.len() > 512 || v.chars().any(|c| c.is_control()) { return Err(HostError::invalid("enter the key as shown by the service (one line)")); }
        self.store.set(name, v)
    }
    pub fn get(&self, name: &str) -> Result<Option<String>> { known(name)?; self.store.get(name) }
    pub fn is_set(&self, name: &str) -> Result<bool> { known(name)?; self.store.is_set(name) }
    pub fn delete(&self, name: &str) -> Result<()> { known(name)?; self.store.delete(name) }
}

/// Shape check only (Google keys are opaque); stops pasted whitespace, quotes or whole sentences.
pub fn check_api_key(k: &str) -> Result<&str> {
    let k = k.trim();
    if k.len() < 20 || k.len() > 200 || !k.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.') {
        return Err(HostError::invalid("That doesn't look like an API key. Paste only the key from Google AI Studio."));
    }
    Ok(k)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Real OS store round trip (needs an unlocked keyring service). Uses a test entry, never the real key name.
    #[test]
    #[ignore]
    fn os_keychain_round_trip() {
        let (k, name) = (OsKeychain, "submotif_selftest_entry");
        k.delete(name).unwrap();
        assert_eq!(k.get(name).unwrap(), None);
        k.set(name, "value-1234567890-abcdefghij").unwrap();
        assert_eq!(k.get(name).unwrap().as_deref(), Some("value-1234567890-abcdefghij"));
        k.delete(name).unwrap();
        assert_eq!(k.get(name).unwrap(), None);
    }
    #[test]
    fn key_shape_and_memory_store() {
        assert!(check_api_key("short").is_err());
        assert!(check_api_key("AIzaSy has spaces in it 1234567890").is_err());
        assert_eq!(check_api_key("  AIzaSyA-1234567890_abcdefghijk \n").unwrap(), "AIzaSyA-1234567890_abcdefghijk");
        let s = MemoryStore::default();
        assert_eq!(s.get(GOOGLE_KEY).unwrap(), None);
        s.set(GOOGLE_KEY, "k").unwrap();
        assert_eq!(s.get(GOOGLE_KEY).unwrap().as_deref(), Some("k"));
        s.delete(GOOGLE_KEY).unwrap();
        s.delete(GOOGLE_KEY).unwrap();
        assert_eq!(s.get(GOOGLE_KEY).unwrap(), None);
    }
    #[test]
    fn keychain_allowlist_trim_replace_remove() {
        let k = Keychain::with_store(Arc::new(MemoryStore::default()));
        assert_eq!(k.get("freesound_api_key").unwrap(), None);
        k.set("freesound_api_key", "  abc123  ").unwrap();
        assert_eq!(k.get("freesound_api_key").unwrap().as_deref(), Some("abc123"), "trimmed");
        k.set("freesound_api_key", "def456").unwrap();
        assert_eq!(k.get("freesound_api_key").unwrap().as_deref(), Some("def456"), "replaced, not duplicated");
        k.delete("freesound_api_key").unwrap();
        k.delete("freesound_api_key").unwrap(); // idempotent
        assert!(!k.is_set("freesound_api_key").unwrap());
        assert!(k.set("anything_else", "x").is_err() && k.get("../x").is_err() && k.get(GOOGLE_KEY).is_err(), "only listed names");
        let e = k.set("openverse_client_secret", "line1\nline2").unwrap_err();
        assert!(!e.message.contains("line1"), "errors never echo the value");
        assert!(k.set("openverse_client_secret", "").is_err());
    }
}
