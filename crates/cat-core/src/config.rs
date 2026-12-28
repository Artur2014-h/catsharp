use serde::{Deserialize, Serialize};
use specta::Type;

/// Product name. May contain characters that are not valid in Windows file names;
/// the executable name is `catsharp` and the bundle identifier is [`APP_IDENTIFIER`].
pub const APP_NAME: &str = "cat#";
/// Reverse-DNS identifier used by Tauri and for the local application data directory.
pub const APP_IDENTIFIER: &str = "com.catsharp.desktop";
/// Application version. Keep in sync with package.json (checked by `check:versions`).
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
/// Version of `settings.json` understood by this build.
pub const SETTINGS_SCHEMA_VERSION: u32 = 1;
/// Version of the SQLite schema understood by this build (`PRAGMA user_version`).
pub const DB_SCHEMA_VERSION: u32 = 2;

/// Application metadata exposed to the frontend through the `app_info` command.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub identifier: String,
    pub settings_schema_version: u32,
    pub db_schema_version: u32,
}

impl AppInfo {
    /// Metadata for the currently running build.
    pub fn current() -> Self {
        Self {
            name: APP_NAME.to_owned(),
            version: APP_VERSION.to_owned(),
            identifier: APP_IDENTIFIER.to_owned(),
            settings_schema_version: SETTINGS_SCHEMA_VERSION,
            db_schema_version: DB_SCHEMA_VERSION,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_matches_workspace_version() {
        let info = AppInfo::current();
        assert_eq!(info.name, "cat#");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(info.identifier, "com.catsharp.desktop");
        assert_eq!(info.settings_schema_version, 1);
        assert_eq!(info.db_schema_version, 2);
    }

    #[test]
    fn app_info_serializes_as_camel_case() {
        let json = serde_json::to_value(AppInfo::current()).expect("serialize app info");
        assert_eq!(json["settingsSchemaVersion"], 1);
        assert_eq!(json["dbSchemaVersion"], 2);
        assert_eq!(json["name"], "cat#");
    }
}
