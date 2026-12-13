//! Typed errors returned to the UI (no paths/secrets in messages by default).
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct HostError {
    pub code: &'static str,
    pub message: String,
    pub retryable: bool,
}

impl HostError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        HostError { code, message: message.into(), retryable: false }
    }
    pub fn invalid(message: impl Into<String>) -> Self { Self::new("invalid_input", message) }
    pub fn not_found(what: &str) -> Self { Self::new("not_found", format!("{what} not found")) }
    pub fn conflict(message: impl Into<String>) -> Self { Self::new("conflict", message) }
    pub fn unavailable(message: impl Into<String>) -> Self { Self::new("unavailable", message) }
}

impl std::fmt::Display for HostError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}
impl std::error::Error for HostError {}

impl From<rusqlite::Error> for HostError {
    fn from(e: rusqlite::Error) -> Self { HostError::new("storage", e.to_string()) }
}
impl From<std::io::Error> for HostError {
    fn from(e: std::io::Error) -> Self { HostError::new("io", e.to_string()) }
}
impl From<serde_json::Error> for HostError {
    fn from(e: serde_json::Error) -> Self { HostError::new("serialization", e.to_string()) }
}

pub type Result<T> = std::result::Result<T, HostError>;
