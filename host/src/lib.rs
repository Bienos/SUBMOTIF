//! SUBMOTIF host: validated application commands over the native engine, the
//! SQLite library, the analysis worker, the planner and project revisions.
pub mod analysis;
pub mod db;
pub mod education;
pub mod engine;
pub mod error;
pub mod features;
mod ffi;
pub mod layering;
pub mod learning;
pub mod library;
pub mod live;
pub mod midi;
pub mod models;
pub mod musicbrainz;
pub mod planner;
pub mod profile;
pub mod project;
pub mod providers;
pub mod retrieval;
pub mod schedule;
pub mod transitions;
pub mod util;

pub use error::{HostError, Result};
