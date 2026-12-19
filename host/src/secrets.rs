//! The user's own provider keys, kept in the operating system's credential store (ADR-068).
//! Keys never go to the database, logs, the UI or error messages; the UI only learns whether one is stored.
use crate::error::{HostError, Result};

pub trait SecretStore: Send + Sync {
    fn get(&self, name: &str) -> Result<Option<String>>;
    fn set(&self, name: &str, value: &str) -> Result<()>;
    fn delete(&self, name: &str) -> Result<()>;
}

pub const GOOGLE_KEY: &str = "google_gemini_api_key";
const SERVICE: &str = "SUBMOTIF";

/// macOS Keychain, Windows Credential Manager, or the Secret Service (GNOME Keyring, KWallet) on Linux.
pub struct OsKeychain;

fn unavailable(e: keyring::Error) -> HostError {
    // the store's message names the backend, never the secret; "no default store" hides the real cause, so add it
    let cause = match (&e, keyring::Entry::store_status()) {
        (keyring::Error::NoDefaultStore, Err(init)) => init.to_string(),
        _ => e.to_string(),
    };
    HostError::unavailable(format!("the system keychain is not available ({cause}); unlock or install a keyring service (on Linux: GNOME Keyring or KWallet) and try again"))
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
}
