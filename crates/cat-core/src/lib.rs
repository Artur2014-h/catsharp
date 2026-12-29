//! Core contracts and platform-independent services for cat#.
//!
//! This crate must stay independent from Tauri and from the React frontend.
//! Stage 1 provided the shared application identity and error envelope;
//! Stage 2 adds window-state validation, the SQLite store and settings.

pub mod close;
pub mod config;
pub mod db;
pub mod diff;
pub mod error;
pub mod external;
pub mod files;
pub mod formatters;
pub mod git;
pub mod path;
pub mod process;
pub mod search;
pub mod session;
pub mod settings;
pub mod terminal;
pub mod window_state;
pub mod winfs;

#[cfg(test)]
pub(crate) mod test_support;

pub use close::{CloseCoordinator, CloseRequestOutcome};
pub use config::{
    AppInfo, APP_IDENTIFIER, APP_NAME, APP_VERSION, DB_SCHEMA_VERSION, SETTINGS_SCHEMA_VERSION,
};
pub use error::{AppError, ErrorCode, ErrorKind};
