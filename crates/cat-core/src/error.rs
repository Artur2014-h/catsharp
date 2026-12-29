use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};
use specta::Type;

/// Stable error codes shared by the backend, IPC and the frontend.
///
/// Codes are serialized in SCREAMING_SNAKE_CASE and are part of the generated
/// TypeScript bindings. The catalogue grows together with the modules; the
/// Stage 2 subset covers persistence, settings and window state.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    Internal,
    InvalidArgument,
    DbError,
    DbSchemaUnsupported,
    DbCorrupt,
    SettingsInvalid,
    SettingsSchemaUnsupported,
    SettingsIo,
    NoWorkspace,
    DialogFailed,
    FileIdentityChanged,
    InvalidPath,
    InvalidName,
    PathOutsideScope,
    NotFound,
    AlreadyExists,
    IsDirectory,
    NotADirectory,
    ReparsePointUnsupported,
    FileTooLarge,
    BinaryFile,
    UnsupportedEncoding,
    DocumentChangedOnDisk,
    DocumentLocked,
    AccessDenied,
    FsIo,
    TrashFailed,
    CrossVolumeUnsupported,
    DocumentNotFound,
    GrantNotFound,
    GrantConsumed,
    DocumentIo,
    FormatterNotFound,
    FormatterFailed,
    FormatterTimeout,
    FormatterCancelled,
    FormatterOutputTooLarge,
    FormatterOutputInvalid,
    ProcessSpawnFailed,
    ProcessOutputLimit,
    ProcessTimeout,
    ProcessCancelled,
    SessionInvalid,
    SessionIo,
    DraftNotFound,
    DraftGenerationStale,
    DraftSequenceGap,
    DraftCorrupt,
    DraftIo,
    SearchInvalidRegex,
    SearchNotFound,
    SearchIo,
    TerminalAlreadyOpen,
    TerminalNotFound,
    TerminalSpawnFailed,
    InvalidTerminalSize,
    InvalidWorkingDirectory,
    TerminalIo,
    GitNotAvailable,
    GitNotRepository,
    GitAuthRequired,
    GitConflict,
    GitNoUpstream,
    GitInvalidPath,
    GitInvalidRef,
    GitTimeout,
    GitCancelled,
    GitCommandFailed,
    GitIo,
    DiffBinaryUnsupported,
    DiffTooLarge,
    DiffSourceNotFound,
}

/// Who is responsible for the failure and how the UI should present it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum ErrorKind {
    /// Expected, actionable situation. The UI shows the localized message for the code.
    User,
    /// Unexpected system failure. The UI shows a generic message and points to the log.
    System,
}

/// Unified error envelope crossed over IPC.
///
/// Technical details (IO sources, stderr, paths not meant for display) are
/// logged on the Rust side and are deliberately not part of this type.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppError {
    pub code: ErrorCode,
    pub kind: ErrorKind,
    pub params: BTreeMap<String, String>,
}

impl AppError {
    /// Creates an expected user-facing error with no interpolation parameters.
    pub fn user(code: ErrorCode) -> Self {
        Self {
            code,
            kind: ErrorKind::User,
            params: BTreeMap::new(),
        }
    }

    /// Creates a system error with no interpolation parameters.
    pub fn system(code: ErrorCode) -> Self {
        Self {
            code,
            kind: ErrorKind::System,
            params: BTreeMap::new(),
        }
    }

    /// Adds a safe interpolation parameter for localized messages.
    pub fn with_param(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.params.insert(key.into(), value.into());
        self
    }

    /// Logs technical details and returns a generic internal error.
    pub fn internal(context: &str, detail: impl fmt::Display) -> Self {
        tracing::error!(%detail, "{context}");
        Self::system(ErrorCode::Internal)
    }

    /// Logs technical details and returns the given system error code.
    pub fn system_logged(code: ErrorCode, context: &str, detail: impl fmt::Display) -> Self {
        tracing::error!(%detail, "{context}");
        Self::system(code)
    }

    /// Convenience constructor for invalid IPC input.
    pub fn invalid_argument(param: impl Into<String>, reason: impl Into<String>) -> Self {
        Self::user(ErrorCode::InvalidArgument).with_param(param, reason)
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:?} ({:?})", self.code, self.kind)
    }
}

impl std::error::Error for AppError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_json_shape_is_stable() {
        let error = AppError::invalid_argument("runId", "must not be empty");
        let json = serde_json::to_value(&error).expect("serialize error");
        assert_eq!(json["code"], "INVALID_ARGUMENT");
        assert_eq!(json["kind"], "user");
        assert_eq!(json["params"]["runId"], "must not be empty");
        assert_eq!(json.as_object().expect("object").len(), 3);
    }

    #[test]
    fn internal_error_does_not_leak_details() {
        let error = AppError::internal("test failure", "secret technical detail");
        assert_eq!(error.code, ErrorCode::Internal);
        assert_eq!(error.kind, ErrorKind::System);
        assert!(error.params.is_empty());
        let text = serde_json::to_string(&error).expect("serialize error");
        assert!(!text.contains("secret technical detail"));
    }

    #[test]
    fn system_error_round_trips() {
        let error = AppError::system(ErrorCode::Internal);
        let json = serde_json::to_string(&error).expect("serialize");
        let restored: AppError = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(error, restored);
    }

    #[test]
    fn stage2_codes_use_screaming_snake_case() {
        let json = serde_json::to_value(ErrorCode::SettingsSchemaUnsupported).expect("serialize");
        assert_eq!(json, "SETTINGS_SCHEMA_UNSUPPORTED");
    }
}
