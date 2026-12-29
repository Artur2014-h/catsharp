//! Application settings persisted as `settings.json`.
//!
//! Stage 2 implements the full v1 settings model from CONFIGURATION.md and
//! only edits interface preferences (theme/language) from the UI. Later
//! stages consume the remaining fields without changing the schema.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use specta::Type;

use crate::config::SETTINGS_SCHEMA_VERSION;
use crate::error::{AppError, ErrorCode};

pub const SETTINGS_FILE_NAME: &str = "settings.json";
const MAX_SETTINGS_BYTES: usize = 1024 * 1024;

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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "lowercase")]
pub enum DiffViewMode {
    #[default]
    Split,
    Unified,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "lowercase")]
pub enum RawHtmlMode {
    #[default]
    Escape,
    Strip,
}

fn default_git_refresh_interval() -> u32 {
    10
}

/// Backward-compatible defaults for v1 files written before the Stage 8–9+
/// settings additions. New sections/fields are filled before the strict serde
/// parse so the settings DTO stays non-optional on both Rust and TS sides.
fn fill_v1_defaults(object: &mut serde_json::Map<String, Value>) {
    let defaults = serde_json::to_value(Settings::default()).expect("settings defaults serialize");
    for section in ["toolViews", "diff", "markdown"] {
        if !object.contains_key(section) {
            if let Some(value) = defaults.get(section) {
                object.insert(section.to_owned(), value.clone());
            }
        }
    }
    let sections: [(&str, &[&str]); 2] = [
        (
            "terminal",
            &["autoResize", "showShell", "showCwd", "confirmStop"],
        ),
        (
            "git",
            &[
                "autoRefresh",
                "refreshIntervalSeconds",
                "showUntracked",
                "showBranchDetails",
                "confirmDestructive",
                "autoRefreshAfterOperations",
            ],
        ),
    ];
    for (section, fields) in sections {
        let Some(Value::Object(entry)) = object.get_mut(section) else {
            continue;
        };
        let Some(Value::Object(default_entry)) = defaults.get(section) else {
            continue;
        };
        for field in fields {
            if !entry.contains_key(*field) {
                if let Some(value) = default_entry.get(*field) {
                    entry.insert((*field).to_owned(), value.clone());
                }
            }
        }
    }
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
    pub auto_resize: bool,
    pub show_shell: bool,
    pub show_cwd: bool,
    pub confirm_stop: bool,
}

impl Default for TerminalSettings {
    fn default() -> Self {
        Self {
            shell: TerminalShell::Powershell,
            working_directory: None,
            auto_resize: true,
            show_shell: true,
            show_cwd: true,
            confirm_stop: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GitSettings {
    pub executable_path: Option<String>,
    pub auto_refresh: bool,
    pub refresh_interval_seconds: u32,
    pub show_untracked: bool,
    pub show_branch_details: bool,
    pub confirm_destructive: bool,
    pub auto_refresh_after_operations: bool,
}

impl Default for GitSettings {
    fn default() -> Self {
        Self {
            executable_path: None,
            auto_refresh: true,
            refresh_interval_seconds: default_git_refresh_interval(),
            show_untracked: true,
            show_branch_details: true,
            confirm_destructive: true,
            auto_refresh_after_operations: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ToolViewsSettings {
    pub remember_active_tool: bool,
    pub preserve_state: bool,
    pub preserve_panel_width: bool,
}

impl Default for ToolViewsSettings {
    fn default() -> Self {
        Self {
            remember_active_tool: true,
            preserve_state: true,
            preserve_panel_width: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DiffSettings {
    pub default_view_mode: DiffViewMode,
    pub ignore_whitespace: bool,
    pub sync_scroll: bool,
    pub show_line_numbers: bool,
    pub show_intraline: bool,
    pub auto_refresh: bool,
}

impl Default for DiffSettings {
    fn default() -> Self {
        Self {
            default_view_mode: DiffViewMode::Split,
            ignore_whitespace: false,
            sync_scroll: true,
            show_line_numbers: true,
            show_intraline: true,
            auto_refresh: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MarkdownSettings {
    pub auto_refresh: bool,
    pub sync_scroll: bool,
    pub full_width: bool,
    pub wrap_code_blocks: bool,
    pub raw_html: RawHtmlMode,
    pub open_local_links_in_app: bool,
}

impl Default for MarkdownSettings {
    fn default() -> Self {
        Self {
            auto_refresh: true,
            sync_scroll: true,
            full_width: false,
            wrap_code_blocks: false,
            raw_html: RawHtmlMode::Escape,
            open_local_links_in_app: true,
        }
    }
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
    pub tool_views: ToolViewsSettings,
    pub diff: DiffSettings,
    pub markdown: MarkdownSettings,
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
            tool_views: ToolViewsSettings::default(),
            diff: DiffSettings::default(),
            markdown: MarkdownSettings::default(),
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
        if !(3..=3600).contains(&self.git.refresh_interval_seconds) {
            return Err(invalid(
                "git.refreshIntervalSeconds",
                "must be between 3 and 3600",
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

/// Result of loading settings together with the warning state used by the UI.
#[derive(Debug, Clone)]
pub struct SettingsLoad {
    pub settings: Settings,
    pub error: Option<AppError>,
}

/// Parses, migrates (in memory) and validates a settings JSON document.
///
/// A missing `schemaVersion` (or legacy version 0) is accepted only when the
/// complete v1 structure is present. Future schema versions are rejected
/// without touching any file.
pub fn parse_settings_json(raw: &str) -> Result<Settings, AppError> {
    if raw.len() > MAX_SETTINGS_BYTES {
        return Err(AppError::user(ErrorCode::SettingsInvalid)
            .with_param("reason", "settings file exceeds 1 MiB"));
    }
    let value: Value = serde_json::from_str(raw).map_err(|error| {
        tracing::warn!(%error, "settings JSON is invalid");
        AppError::user(ErrorCode::SettingsInvalid).with_param("reason", "invalid JSON schema")
    })?;
    let Value::Object(mut object) = value else {
        return Err(AppError::user(ErrorCode::SettingsInvalid)
            .with_param("reason", "root must be an object"));
    };
    match object.get("schemaVersion") {
        Some(Value::Number(number)) => {
            let Some(version) = number.as_u64() else {
                return Err(AppError::user(ErrorCode::SettingsInvalid)
                    .with_param("field", "schemaVersion")
                    .with_param("reason", "must be a non-negative integer"));
            };
            let current = u64::from(SETTINGS_SCHEMA_VERSION);
            if version > current {
                return Err(AppError::user(ErrorCode::SettingsSchemaUnsupported)
                    .with_param("schemaVersion", version.to_string()));
            }
            if version == 0 {
                // Legacy v0 has the exact v1 structure without a versioned schema.
                object.insert("schemaVersion".into(), json!(SETTINGS_SCHEMA_VERSION));
            } else if version != current {
                return Err(AppError::user(ErrorCode::SettingsSchemaUnsupported)
                    .with_param("schemaVersion", version.to_string()));
            }
        }
        Some(_) => {
            return Err(AppError::user(ErrorCode::SettingsInvalid)
                .with_param("field", "schemaVersion")
                .with_param("reason", "must be a non-negative integer"));
        }
        None => {
            // Unversioned legacy files are accepted only when their structure
            // exactly matches v1 (serde deny_unknown_fields + validate).
            object.insert("schemaVersion".into(), json!(SETTINGS_SCHEMA_VERSION));
        }
    }
    fill_v1_defaults(&mut object);
    let settings: Settings = serde_json::from_value(Value::Object(object)).map_err(|error| {
        tracing::warn!(%error, "settings JSON does not match the schema");
        AppError::user(ErrorCode::SettingsInvalid).with_param("reason", "invalid JSON schema")
    })?;
    settings.validate()?;
    Ok(settings)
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

    /// Loads settings with the warning state for bootstrap/UI diagnostics.
    pub fn load_with_error(&self) -> SettingsLoad {
        match self.try_load() {
            Ok(settings) => SettingsLoad {
                settings,
                error: None,
            },
            Err(error) => {
                tracing::warn!(
                    path = %self.path.display(),
                    code = ?error.code,
                    "settings could not be loaded; using defaults without overwriting the file"
                );
                SettingsLoad {
                    settings: Settings::default(),
                    error: Some(error),
                }
            }
        }
    }

    /// Loads settings, falling back to defaults when the file is missing,
    /// unreadable, corrupt or has an unsupported schema version.
    pub fn load(&self) -> Settings {
        self.load_with_error().settings
    }

    fn read_raw(&self) -> Result<Option<String>, AppError> {
        match fs::metadata(&self.path) {
            Ok(meta) if meta.len() > MAX_SETTINGS_BYTES as u64 => {
                return Err(AppError::user(ErrorCode::SettingsInvalid)
                    .with_param("reason", "settings file exceeds 1 MiB"));
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => {
                return Err(AppError::system_logged(
                    ErrorCode::SettingsIo,
                    "failed to read settings.json metadata",
                    error,
                ));
            }
        }
        let bytes = fs::read(&self.path).map_err(|error| {
            AppError::system_logged(ErrorCode::SettingsIo, "failed to read settings.json", error)
        })?;
        if bytes.len() > MAX_SETTINGS_BYTES {
            return Err(AppError::user(ErrorCode::SettingsInvalid)
                .with_param("reason", "settings file exceeds 1 MiB"));
        }
        let raw = String::from_utf8(bytes).map_err(|error| {
            tracing::warn!(%error, path = %self.path.display(), "settings.json is not UTF-8");
            AppError::user(ErrorCode::SettingsInvalid).with_param("reason", "invalid JSON schema")
        })?;
        Ok(Some(raw))
    }

    fn try_load(&self) -> Result<Settings, AppError> {
        match self.read_raw()? {
            Some(raw) => parse_settings_json(&raw),
            None => Ok(Settings::default()),
        }
    }

    /// Rejects overwriting a file written by a newer application version.
    fn reject_future_existing(&self) -> Result<(), AppError> {
        let Ok(bytes) = fs::read(&self.path) else {
            return Ok(());
        };
        if bytes.len() > MAX_SETTINGS_BYTES {
            return Ok(());
        }
        let Ok(value) = serde_json::from_slice::<Value>(&bytes) else {
            // Corrupt files may be replaced by an explicit user save/import.
            return Ok(());
        };
        if let Some(version) = value.get("schemaVersion").and_then(Value::as_u64) {
            if version > u64::from(SETTINGS_SCHEMA_VERSION) {
                return Err(AppError::user(ErrorCode::SettingsSchemaUnsupported)
                    .with_param("schemaVersion", version.to_string()));
            }
        }
        Ok(())
    }

    /// Validates and atomically writes settings (temp file + rename).
    pub fn save(&self, settings: &Settings) -> Result<Settings, AppError> {
        settings.validate()?;
        self.reject_future_existing()?;
        write_settings_atomic(&self.path, settings)?;
        Ok(settings.clone())
    }

    /// Reads and validates settings from a chosen file, then atomically
    /// replaces the working settings as a whole (no merging).
    pub fn import_from_path(&self, path: &Path) -> Result<Settings, AppError> {
        let meta = fs::metadata(path).map_err(|error| {
            AppError::system_logged(
                ErrorCode::SettingsIo,
                "failed to read imported settings",
                error,
            )
        })?;
        if meta.len() > MAX_SETTINGS_BYTES as u64 {
            return Err(AppError::user(ErrorCode::SettingsInvalid)
                .with_param("reason", "settings file exceeds 1 MiB"));
        }
        let bytes = fs::read(path).map_err(|error| {
            AppError::system_logged(
                ErrorCode::SettingsIo,
                "failed to read imported settings",
                error,
            )
        })?;
        if bytes.len() > MAX_SETTINGS_BYTES {
            return Err(AppError::user(ErrorCode::SettingsInvalid)
                .with_param("reason", "settings file exceeds 1 MiB"));
        }
        let raw = String::from_utf8(bytes).map_err(|_| {
            AppError::user(ErrorCode::SettingsInvalid).with_param("reason", "invalid JSON schema")
        })?;
        let settings = parse_settings_json(&raw)?;
        self.save(&settings)
    }

    /// Writes the current valid settings model to a chosen path as pretty JSON.
    pub fn export_to_path(&self, path: &Path) -> Result<(), AppError> {
        let settings = self.try_load()?;
        write_settings_atomic(path, &settings)
    }
}

fn write_settings_atomic(path: &Path, settings: &Settings) -> Result<(), AppError> {
    let parent = path.parent().ok_or_else(|| {
        AppError::system_logged(
            ErrorCode::SettingsIo,
            "settings path has no parent directory",
            path.display(),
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

    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| SETTINGS_FILE_NAME.to_owned());
    let tmp_path = path.with_file_name(format!(".{file_name}.{}.tmp", uuid::Uuid::new_v4()));
    if let Err(error) = write_and_sync(&tmp_path, json.as_bytes()) {
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::system_logged(
            ErrorCode::SettingsIo,
            "failed to write temporary settings file",
            error,
        ));
    }
    if let Err(error) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::system_logged(
            ErrorCode::SettingsIo,
            "failed to replace settings file",
            error,
        ));
    }
    Ok(())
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
        assert!(settings.terminal.auto_resize);
        assert!(settings.terminal.show_shell);
        assert!(settings.terminal.show_cwd);
        assert!(settings.terminal.confirm_stop);
        assert!(settings.git.auto_refresh);
        assert_eq!(settings.git.refresh_interval_seconds, 10);
        assert!(settings.git.show_untracked);
        assert!(settings.git.show_branch_details);
        assert!(settings.git.confirm_destructive);
        assert!(settings.git.auto_refresh_after_operations);
        assert!(settings.tool_views.remember_active_tool);
        assert!(settings.tool_views.preserve_state);
        assert!(settings.tool_views.preserve_panel_width);
        assert_eq!(settings.diff.default_view_mode, DiffViewMode::Split);
        assert!(!settings.diff.ignore_whitespace);
        assert!(settings.diff.sync_scroll);
        assert!(settings.diff.show_line_numbers);
        assert!(settings.diff.show_intraline);
        assert!(settings.diff.auto_refresh);
        assert!(settings.markdown.auto_refresh);
        assert!(settings.markdown.sync_scroll);
        assert!(!settings.markdown.full_width);
        assert!(!settings.markdown.wrap_code_blocks);
        assert_eq!(settings.markdown.raw_html, RawHtmlMode::Escape);
        assert!(settings.markdown.open_local_links_in_app);
        assert!(settings.validate().is_ok());
    }

    #[test]
    fn older_v1_settings_without_new_sections_load_with_defaults() {
        let mut value = serde_json::to_value(Settings::default()).expect("serialize defaults");
        let root = value.as_object_mut().expect("root object");
        root.remove("toolViews");
        root.remove("diff");
        root.remove("markdown");
        for field in ["autoResize", "showShell", "showCwd", "confirmStop"] {
            root["terminal"].as_object_mut().unwrap().remove(field);
        }
        for field in [
            "autoRefresh",
            "refreshIntervalSeconds",
            "showUntracked",
            "showBranchDetails",
            "confirmDestructive",
            "autoRefreshAfterOperations",
        ] {
            root["git"].as_object_mut().unwrap().remove(field);
        }
        let parsed = parse_settings_json(&value.to_string()).expect("old v1 settings");
        assert_eq!(parsed, Settings::default());

        let mut bad = Settings::default();
        bad.git.refresh_interval_seconds = 2;
        assert_eq!(
            bad.validate().expect_err("interval").code,
            ErrorCode::SettingsInvalid
        );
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

    #[test]
    fn unversioned_v1_structure_migrates_in_memory() {
        let mut value = serde_json::to_value(Settings::default()).expect("serialize defaults");
        value
            .as_object_mut()
            .expect("object")
            .remove("schemaVersion");
        let raw = serde_json::to_string(&value).expect("serialize unversioned");
        let parsed = parse_settings_json(&raw).expect("migrate unversioned");
        assert_eq!(parsed, Settings::default());

        // Missing fields or unknown fields make an unversioned file invalid.
        value["unknownField"] = serde_json::json!(true);
        let raw = serde_json::to_string(&value).expect("serialize invalid");
        assert_eq!(
            parse_settings_json(&raw).expect_err("unknown field").code,
            ErrorCode::SettingsInvalid
        );

        let mut legacy = serde_json::to_value(Settings::default()).expect("serialize defaults");
        legacy["schemaVersion"] = serde_json::json!(0);
        let parsed =
            parse_settings_json(&serde_json::to_string(&legacy).unwrap()).expect("migrate v0");
        assert_eq!(parsed.schema_version, 1);
    }

    #[test]
    fn future_file_is_not_overwritten_by_save_and_load_reports_warning() {
        let (store, dir) = temp_store();
        fs::create_dir_all(&dir).expect("create dir");
        let mut value = serde_json::to_value(Settings::default()).expect("serialize defaults");
        value["schemaVersion"] = serde_json::json!(99);
        let raw = serde_json::to_string_pretty(&value).expect("serialize future");
        fs::write(store.path(), &raw).expect("write future");

        let loaded = store.load_with_error();
        assert_eq!(loaded.settings, Settings::default());
        assert_eq!(
            loaded.error.expect("future warning").code,
            ErrorCode::SettingsSchemaUnsupported
        );
        assert_eq!(
            store
                .save(&Settings::default())
                .expect_err("future blocked")
                .code,
            ErrorCode::SettingsSchemaUnsupported
        );
        assert_eq!(fs::read_to_string(store.path()).unwrap(), raw);
        cleanup(&dir);
    }

    #[test]
    fn import_replaces_whole_model_and_export_round_trips() {
        let (store, dir) = temp_store();
        fs::create_dir_all(&dir).expect("create dir");
        let mut imported = Settings::default();
        imported.interface.theme = ThemePreference::Dark;
        imported.editor.autosave.enabled = true;
        imported.editor.autosave.interval_seconds = 45;
        imported
            .keybindings
            .insert("file.save".into(), "Ctrl+Shift+S".into());
        let import_path = dir.join("import.json");
        fs::write(
            &import_path,
            serde_json::to_string_pretty(&imported).unwrap(),
        )
        .expect("write import");

        // Start from a different valid working file.
        let mut existing = Settings::default();
        existing.interface.theme = ThemePreference::Light;
        store.save(&existing).expect("save initial");
        let result = store.import_from_path(&import_path).expect("import");
        assert_eq!(result, imported);
        assert_eq!(store.load(), imported);

        let export_path = dir.join("exported.json");
        store.export_to_path(&export_path).expect("export");
        let raw = fs::read_to_string(&export_path).expect("read export");
        let exported = parse_settings_json(&raw).expect("parse export");
        assert_eq!(exported, imported);
        assert!(raw.contains("\n  \"editor\""));

        // Invalid import never changes the working settings.
        let bad_path = dir.join("bad.json");
        fs::write(&bad_path, "{ not json").expect("write bad");
        assert_eq!(
            store
                .import_from_path(&bad_path)
                .expect_err("invalid import")
                .code,
            ErrorCode::SettingsInvalid
        );
        assert_eq!(store.load(), imported);
        cleanup(&dir);
    }

    #[test]
    fn corrupt_settings_can_be_replaced_by_an_explicit_save() {
        let (store, dir) = temp_store();
        fs::create_dir_all(&dir).expect("create dir");
        fs::write(store.path(), "{ corrupt").expect("write corrupt");
        let loaded = store.load_with_error();
        assert!(loaded.error.is_some());
        assert_eq!(fs::read_to_string(store.path()).unwrap(), "{ corrupt");

        let mut replacement = Settings::default();
        replacement.interface.theme = ThemePreference::Dark;
        store.save(&replacement).expect("explicit save");
        assert_eq!(store.load(), replacement);
        cleanup(&dir);
    }
}
