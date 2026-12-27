//! Application settings persisted as `settings.json`.
//!
//! Stage 2 implements the full v1 settings model from CONFIGURATION.md and
//! only edits interface preferences (theme/language) from the UI. Later
//! stages consume the remaining fields without changing the schema.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::config::SETTINGS_SCHEMA_VERSION;
use crate::error::{AppError, ErrorCode};

pub const SETTINGS_FILE_NAME: &str = "settings.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "lowercase")]
pub enum ThemePreference {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "lowercase")]
pub enum LanguagePreference {
    #[default]
    System,
    Ru,
    En,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "lowercase")]
pub enum TerminalShell {
    #[default]
    Powershell,
    Cmd,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InterfaceSettings {
    pub language: LanguagePreference,
    pub theme: ThemePreference,
}

impl Default for InterfaceSettings {
    fn default() -> Self {
        Self {
            language: LanguagePreference::System,
            theme: ThemePreference::System,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CompletionSettings {
    pub enabled: bool,
    pub delay_ms: u16,
}

impl Default for CompletionSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            delay_ms: 250,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AutosaveSettings {
    pub enabled: bool,
    pub interval_seconds: u32,
}

impl Default for AutosaveSettings {
    fn default() -> Self {
        Self {
            // Q-17 does not define the default; see CONFIGURATION.md (open question D-01).
            enabled: false,
            interval_seconds: 30,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EditorSettings {
    pub font_size: u8,
    pub tab_size: u8,
    pub insert_spaces: bool,
    pub word_wrap: bool,
    pub line_numbers: bool,
    pub active_line: bool,
    pub auto_indent: bool,
    pub bracket_matching: bool,
    pub completion: CompletionSettings,
    pub autosave: AutosaveSettings,
}

impl Default for EditorSettings {
    fn default() -> Self {
        Self {
            font_size: 14,
            tab_size: 4,
            insert_spaces: true,
            word_wrap: false,
            line_numbers: true,
            active_line: true,
            auto_indent: true,
            bracket_matching: true,
            completion: CompletionSettings::default(),
            autosave: AutosaveSettings::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TabsSettings {
    pub vertical: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalSettings {
    pub shell: TerminalShell,
    pub working_directory: Option<String>,
}

impl Default for TerminalSettings {
    fn default() -> Self {
        Self {
            shell: TerminalShell::Powershell,
            working_directory: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GitSettings {
    pub executable_path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub schema_version: u32,
    pub interface: InterfaceSettings,
    pub editor: EditorSettings,
    pub tabs: TabsSettings,
    pub terminal: TerminalSettings,
    pub git: GitSettings,
    pub keybindings: BTreeMap<String, String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            schema_version: SETTINGS_SCHEMA_VERSION,
            interface: InterfaceSettings::default(),
            editor: EditorSettings::default(),
            tabs: TabsSettings::default(),
            terminal: TerminalSettings::default(),
            git: GitSettings::default(),
            keybindings: BTreeMap::new(),
        }
    }
}

impl Settings {
    /// Validates schema version and field ranges. Unknown fields/enum values
    /// are rejected earlier by serde during deserialization.
    pub fn validate(&self) -> Result<(), AppError> {
        if self.schema_version != SETTINGS_SCHEMA_VERSION {
            return Err(AppError::user(ErrorCode::SettingsSchemaUnsupported)
                .with_param("schemaVersion", self.schema_version.to_string()));
        }

        let invalid = |field: &str, reason: &str| {
            AppError::user(ErrorCode::SettingsInvalid)
                .with_param("field", field)
                .with_param("reason", reason)
        };

        if !(8..=48).contains(&self.editor.font_size) {
            return Err(invalid("editor.fontSize", "must be between 8 and 48"));
        }
        if !(1..=16).contains(&self.editor.tab_size) {
            return Err(invalid("editor.tabSize", "must be between 1 and 16"));
        }
        if self.editor.completion.delay_ms > 2000 {
            return Err(invalid(
                "editor.completion.delayMs",
                "must be between 0 and 2000",
            ));
        }
        if !(5..=3600).contains(&self.editor.autosave.interval_seconds) {
            return Err(invalid(
                "editor.autosave.intervalSeconds",
                "must be between 5 and 3600",
            ));
        }
        if self
            .terminal
            .working_directory
            .as_deref()
            .is_some_and(|dir| dir.trim().is_empty() || dir.len() > 1024)
        {
            return Err(invalid(
                "terminal.workingDirectory",
                "must be a non-empty path up to 1024 characters",
            ));
        }
        if self
            .git
            .executable_path
            .as_deref()
            .is_some_and(|path| path.trim().is_empty() || path.len() > 1024)
        {
            return Err(invalid(
                "git.executablePath",
                "must be a non-empty path up to 1024 characters",
            ));
        }
        for (command, chord) in &self.keybindings {
            if command.trim().is_empty() || chord.trim().is_empty() {
                return Err(invalid(
                    "keybindings",
                    "command ids and key chords must not be empty",
                ));
            }
        }
        Ok(())
    }
}

/// File-backed settings store. Corrupt or future-schema files are never
/// overwritten on load; the defaults are used in memory and a warning is logged.
#[derive(Debug, Clone)]
pub struct SettingsStore {
    path: PathBuf,
}

impl SettingsStore {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Loads settings, falling back to defaults when the file is missing,
    /// unreadable, corrupt or has an unsupported schema version.
    pub fn load(&self) -> Settings {
        match self.try_load() {
            Ok(settings) => settings,
            Err(error) => {
                tracing::warn!(
                    path = %self.path.display(),
                    code = ?error.code,
                    "settings could not be loaded; using defaults without overwriting the file"
                );
                Settings::default()
            }
        }
    }

    fn try_load(&self) -> Result<Settings, AppError> {
        let raw = match fs::read_to_string(&self.path) {
            Ok(raw) => raw,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Ok(Settings::default());
            }
            Err(error) => {
                return Err(AppError::system_logged(
                    ErrorCode::SettingsIo,
                    "failed to read settings.json",
                    error,
                ));
            }
        };

        if raw.len() > 1024 * 1024 {
            return Err(AppError::user(ErrorCode::SettingsInvalid)
                .with_param("reason", "settings file exceeds 1 MiB"));
        }

        let settings: Settings = serde_json::from_str(&raw).map_err(|error| {
            tracing::warn!(%error, path = %self.path.display(), "settings.json is invalid");
            AppError::user(ErrorCode::SettingsInvalid).with_param("reason", "invalid JSON schema")
        })?;
        settings.validate()?;
        Ok(settings)
    }

    /// Validates and atomically writes settings (temp file + rename).
    pub fn save(&self, settings: &Settings) -> Result<Settings, AppError> {
        settings.validate()?;

        let parent = self.path.parent().ok_or_else(|| {
            AppError::system_logged(
                ErrorCode::SettingsIo,
                "settings path has no parent directory",
                self.path.display(),
            )
        })?;
        fs::create_dir_all(parent).map_err(|error| {
            AppError::system_logged(
                ErrorCode::SettingsIo,
                "failed to create settings directory",
                error,
            )
        })?;

        let mut json = serde_json::to_string_pretty(settings).map_err(|error| {
            AppError::system_logged(ErrorCode::SettingsIo, "failed to serialize settings", error)
        })?;
        json.push('\n');

        let tmp_path = self.path.with_extension("json.tmp");
        if let Err(error) = write_and_sync(&tmp_path, json.as_bytes()) {
            let _ = fs::remove_file(&tmp_path);
            return Err(AppError::system_logged(
                ErrorCode::SettingsIo,
                "failed to write temporary settings file",
                error,
            ));
        }
        if let Err(error) = fs::rename(&tmp_path, &self.path) {
            let _ = fs::remove_file(&tmp_path);
            return Err(AppError::system_logged(
                ErrorCode::SettingsIo,
                "failed to replace settings file",
                error,
            ));
        }
        Ok(settings.clone())
    }
}

fn write_and_sync(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let mut file = fs::File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    fn temp_store() -> (SettingsStore, PathBuf) {
        let dir = std::env::temp_dir().join(format!(
            "catsharp-settings-test-{}-{}",
            std::process::id(),
            COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        (SettingsStore::new(dir.join(SETTINGS_FILE_NAME)), dir)
    }

    fn cleanup(dir: &Path) {
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn defaults_match_configuration_doc() {
        let settings = Settings::default();
        assert_eq!(settings.schema_version, 1);
        assert_eq!(settings.interface.theme, ThemePreference::System);
        assert_eq!(settings.interface.language, LanguagePreference::System);
        assert_eq!(settings.editor.font_size, 14);
        assert_eq!(settings.editor.tab_size, 4);
        assert!(!settings.editor.autosave.enabled);
        assert_eq!(settings.editor.autosave.interval_seconds, 30);
        assert!(settings.validate().is_ok());
    }

    #[test]
    fn missing_file_loads_defaults() {
        let (store, dir) = temp_store();
        assert_eq!(store.load(), Settings::default());
        cleanup(&dir);
    }

    #[test]
    fn save_then_load_round_trips_interface_preferences() {
        let (store, dir) = temp_store();
        let mut settings = Settings::default();
        settings.interface.theme = ThemePreference::Dark;
        settings.interface.language = LanguagePreference::En;
        settings.editor.word_wrap = true;
        settings
            .keybindings
            .insert("file.save".into(), "Ctrl+S".into());

        let saved = store.save(&settings).expect("save settings");
        assert_eq!(saved, settings);
        assert_eq!(store.load(), settings);

        // Saving over an existing file must replace it, not fail.
        settings.interface.theme = ThemePreference::Light;
        store.save(&settings).expect("overwrite settings");
        assert_eq!(store.load(), settings);
        cleanup(&dir);
    }

    #[test]
    fn corrupt_json_falls_back_without_overwriting_file() {
        let (store, dir) = temp_store();
        fs::create_dir_all(&dir).expect("create dir");
        fs::write(store.path(), b"{ this is not json").expect("write corrupt file");

        assert_eq!(store.load(), Settings::default());
        assert_eq!(
            fs::read_to_string(store.path()).expect("read corrupt file"),
            "{ this is not json"
        );
        cleanup(&dir);
    }

    #[test]
    fn future_schema_is_rejected_and_preserved() {
        let (store, dir) = temp_store();
        fs::create_dir_all(&dir).expect("create dir");
        let mut value = serde_json::to_value(Settings::default()).expect("serialize defaults");
        value["schemaVersion"] = serde_json::json!(99);
        let raw = serde_json::to_string_pretty(&value).expect("serialize future");
        fs::write(store.path(), &raw).expect("write future settings");

        assert_eq!(store.load(), Settings::default());
        assert!(matches!(
            store
                .try_load()
                .expect_err("must reject future schema")
                .code,
            ErrorCode::SettingsSchemaUnsupported
        ));
        assert_eq!(fs::read_to_string(store.path()).expect("read file"), raw);
        cleanup(&dir);
    }

    #[test]
    fn validation_rejects_invalid_ranges_and_unknown_fields() {
        let mut settings = Settings::default();
        settings.editor.font_size = 100;
        assert_eq!(
            settings.validate().expect_err("font size").code,
            ErrorCode::SettingsInvalid
        );

        let mut settings = Settings::default();
        settings.editor.autosave.interval_seconds = 2;
        assert_eq!(
            settings.validate().expect_err("autosave interval").code,
            ErrorCode::SettingsInvalid
        );

        let mut value = serde_json::to_value(Settings::default()).expect("serialize defaults");
        value["unknownField"] = serde_json::json!(true);
        let error = serde_json::from_value::<Settings>(value).expect_err("unknown field");
        assert!(error.to_string().contains("unknown field"));
    }

    #[test]
    fn invalid_settings_are_not_written() {
        let (store, dir) = temp_store();
        let mut settings = Settings::default();
        settings.editor.tab_size = 0;
        assert_eq!(
            store.save(&settings).expect_err("must reject").code,
            ErrorCode::SettingsInvalid
        );
        assert!(!store.path().exists());
        cleanup(&dir);
    }
}
