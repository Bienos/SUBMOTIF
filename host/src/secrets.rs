//! Secrets (API keys, client secrets) in the operating system's credential store (ADR-110): macOS Keychain,
//! Windows Credential Manager, or the freedesktop Secret Service on Linux/BSD (GNOME Keyring, KWallet).
//! Never in the database, settings, logs or IPC answers: the UI can store, replace and remove a secret and
//! learn whether one is set, but never read it back. Only names on the allowlist below can be stored.
//! Error messages never contain the secret value.
use crate::error::{HostError, Result};
use keyring_core::{CredentialStore, Error as KError};
use std::sync::Arc;

/// Service name the entries are filed under in the OS store.
pub const SERVICE: &str = "SUBMOTIF";

/// The secrets SUBMOTIF may hold, with a plain description for the UI.
pub const NAMES: &[(&str, &str)] = &[
    ("freesound_api_key", "Freesound API key"),
    ("openverse_client_id", "Openverse client ID"),
    ("openverse_client_secret", "Openverse client secret"),
    ("europeana_api_key", "Europeana API key"),
    ("dogmazic_api_key", "Dogmazic API key"),
];

pub struct Keychain { store: Arc<CredentialStore> }

fn known(name: &str) -> Result<()> {
    if NAMES.iter().any(|(n, _)| *n == name) { Ok(()) } else { Err(HostError::invalid("unknown secret")) }
}

fn err(e: KError) -> HostError {
    // keyring errors can carry the bytes that failed to decode: never pass them on
    let what = match e {
        KError::NoStorageAccess(_) => "the system keychain is locked or refused access",
        KError::PlatformFailure(_) => "the system keychain reported an error",
        KError::NoDefaultStore => "no system keychain is available",
        KError::BadEncoding(_) | KError::BadDataFormat(..) => "the stored secret is unreadable; remove it and enter it again",
        KError::TooLong(..) => "the secret is too long for the system keychain",
        KError::Invalid(..) => "the system keychain rejected the request",
        KError::Ambiguous(_) => "the system keychain holds several entries for this secret; remove it and enter it again",
        _ => "the system keychain reported an error",
    };
    HostError::unavailable(what)
}

impl Keychain {
    /// The platform's credential store. Fails (no panic) where none is running, e.g. a Linux session without
    /// a Secret Service; callers report that instead of falling back to weaker storage.
    pub fn system() -> Result<Keychain> {
        #[cfg(target_os = "macos")]
        let store: Arc<CredentialStore> = apple_native_keyring_store::keychain::Store::new().map_err(err)?;
        #[cfg(target_os = "windows")]
        let store: Arc<CredentialStore> = windows_native_keyring_store::Store::new().map_err(err)?;
        #[cfg(all(unix, not(any(target_os = "macos", target_os = "ios", target_os = "android"))))]
        let store: Arc<CredentialStore> = zbus_secret_service_keyring_store::Store::new()
            .map_err(|_| HostError::unavailable("no system keychain is running (on Linux: GNOME Keyring, KWallet or another Secret Service)"))?;
        #[cfg(not(any(target_os = "macos", target_os = "windows", all(unix, not(any(target_os = "ios", target_os = "android"))))))]
        return Err(HostError::unavailable("no system keychain on this platform"));
        #[allow(unreachable_code)]
        Ok(Keychain { store })
    }

    /// Any keyring-core store (tests use the in-memory sample store).
    pub fn with_store(store: Arc<CredentialStore>) -> Keychain { Keychain { store } }

    fn entry(&self, name: &str) -> Result<keyring_core::Entry> {
        known(name)?;
        self.store.build(SERVICE, name, None).map_err(err)
    }

    pub fn set(&self, name: &str, value: &str) -> Result<()> {
        let v = value.trim();
        if v.is_empty() || v.len() > 512 || v.chars().any(|c| c.is_control()) { return Err(HostError::invalid("enter the key as shown by the service (one line)")); }
        self.entry(name)?.set_password(v).map_err(err)
    }

    pub fn get(&self, name: &str) -> Result<Option<String>> {
        match self.entry(name)?.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(KError::NoEntry) => Ok(None),
            Err(e) => Err(err(e)),
        }
    }

    pub fn is_set(&self, name: &str) -> Result<bool> { Ok(self.get(name)?.is_some()) }

    pub fn delete(&self, name: &str) -> Result<()> {
        match self.entry(name)?.delete_credential() { Ok(()) | Err(KError::NoEntry) => Ok(()), Err(e) => Err(err(e)) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn store_replace_remove_and_allowlist() {
        let k = Keychain::with_store(keyring_core::sample::Store::new().unwrap());
        assert_eq!(k.get("freesound_api_key").unwrap(), None);
        k.set("freesound_api_key", "  abc123  ").unwrap();
        assert_eq!(k.get("freesound_api_key").unwrap().as_deref(), Some("abc123"), "trimmed");
        k.set("freesound_api_key", "def456").unwrap();
        assert_eq!(k.get("freesound_api_key").unwrap().as_deref(), Some("def456"), "replaced, not duplicated");
        k.delete("freesound_api_key").unwrap();
        k.delete("freesound_api_key").unwrap(); // idempotent
        assert!(!k.is_set("freesound_api_key").unwrap());
        assert!(k.set("anything_else", "x").is_err() && k.get("../x").is_err(), "only listed names");
        let e = k.set("openverse_client_secret", "line1\nline2").unwrap_err();
        assert!(!e.message.contains("line1"), "errors never echo the value");
        assert!(k.set("openverse_client_secret", "").is_err());
    }
}
