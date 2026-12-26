//! Core contracts and (later) system services for cat#.
//!
//! This crate must stay independent from Tauri and from the React frontend.
//! Stage 1 contains only the shared application identity and the unified error
//! envelope. System services are added in later roadmap stages.

pub mod config;
pub mod error;

pub use config::{
    AppInfo, APP_IDENTIFIER, APP_NAME, APP_VERSION, DB_SCHEMA_VERSION, SETTINGS_SCHEMA_VERSION,
};
pub use error::{AppError, ErrorCode, ErrorKind};
