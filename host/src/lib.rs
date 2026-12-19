//! SUBMOTIF host: validated application commands over the native engine, the
//! SQLite library, the analysis worker, the planner and project revisions.
pub mod analysis;
pub mod chapters;
pub mod controlled_lessons;
pub mod db;
pub mod education;
pub mod evidence;
pub mod engine;
pub mod error;
pub mod features;
pub mod freemusic;
pub mod gaps;
pub mod google;
pub mod groove;
pub mod generation;
mod ffi;
pub mod landing;
pub mod layering;
pub mod learning;
pub mod library;
pub mod live;
pub mod midi;
pub mod models;
pub mod expectation;
pub mod anticipation;
pub mod setmap;
pub mod shape;
pub mod opencatalog;
pub mod music;
pub mod musicbrainz;
pub mod planner;
pub mod playlists;
pub mod profile;
pub mod project;
pub mod providers;
pub mod repair;
pub mod retrieval;
pub mod schedule;
pub mod spotify;
pub mod starter;
pub mod take_layer;
pub mod secrets;
pub mod talk;
pub mod tone;
pub mod transfer;
pub mod transitions;
pub mod util;
pub mod voice;
pub mod why;
pub mod wishlist;

pub use error::{HostError, Result};

/// Research build: derived stems (source separation output) are importable and usable as layers.
/// Release builds compile without the feature and hide any research-derived asset (ADR-060).
pub const RESEARCH_STEMS: bool = cfg!(feature = "research-stems");
#[cfg(feature = "research-stems")]
pub mod stems;
