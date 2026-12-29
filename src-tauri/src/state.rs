use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use cat_core::close::CloseCoordinator;
use cat_core::db::Database;
use cat_core::error::{AppError, ErrorCode};
use cat_core::files::FileService;
use cat_core::git::GitService;
use cat_core::search::SearchService;
use cat_core::session::SessionService;
use cat_core::settings::{SettingsStore, SETTINGS_FILE_NAME};
use cat_core::terminal::TerminalService;
use tauri::{AppHandle, Manager};

use crate::window::WindowStateStore;

pub const APP_DB_FILE_NAME: &str = "app.db";
pub const DRAFTS_DIR_NAME: &str = "drafts";

/// Long-lived backend state shared by commands and window/lifecycle handlers.
pub struct AppState {
    pub db: Arc<Database>,
    pub settings: Arc<SettingsStore>,
    pub files: Arc<FileService>,
    pub search: Arc<SearchService>,
    pub git: Arc<GitService>,
    pub terminal: Arc<TerminalService>,
    pub session: Arc<SessionService>,
    pub window_state: Arc<WindowStateStore>,
    pub close: Arc<Mutex<CloseCoordinator>>,
    started_at: Instant,
}

impl AppState {
    /// Opens (or creates) `app.db` and prepares the settings store in the
    /// application local data directory. If the database cannot be opened,
    /// falls back to an in-memory database so the window still starts.
    pub fn initialize(app: &AppHandle) -> Result<Self, AppError> {
        let data_dir: PathBuf = app.path().app_local_data_dir().map_err(|error| {
            AppError::system_logged(
                ErrorCode::Internal,
                "failed to resolve application local data directory",
                error,
            )
        })?;
        std::fs::create_dir_all(&data_dir).map_err(|error| {
            AppError::system_logged(
                ErrorCode::Internal,
                "failed to create application local data directory",
                error,
            )
        })?;

        let db_path = data_dir.join(APP_DB_FILE_NAME);
        let db = match Database::open(&db_path) {
            Ok(db) => db,
            Err(error) => {
                tracing::error!(
                    ?error,
                    path = %db_path.display(),
                    "failed to open app.db; falling back to an in-memory database"
                );
                Database::open_in_memory()?
            }
        };
        let db = Arc::new(db);
        let settings = Arc::new(SettingsStore::new(data_dir.join(SETTINGS_FILE_NAME)));
        let files = Arc::new(FileService::new());
        let search = Arc::new(SearchService::new());
        let git = Arc::new(GitService::new(Arc::clone(&files), Arc::clone(&settings)));
        let terminal = Arc::new(TerminalService::new());
        let session = Arc::new(SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            data_dir.join(DRAFTS_DIR_NAME),
        ));
        if let Err(error) = session.restore() {
            tracing::error!(
                ?error,
                "failed to restore session state; continuing with an empty session"
            );
        }
        let window_state = Arc::new(WindowStateStore::new(Arc::clone(&db)));

        Ok(Self {
            db,
            settings,
            files,
            search,
            git,
            terminal,
            session,
            window_state,
            close: Arc::new(Mutex::new(CloseCoordinator::new())),
            started_at: Instant::now(),
        })
    }

    /// Monotonic time in milliseconds used by the close coordinator.
    pub fn clock_ms(&self) -> u64 {
        self.started_at
            .elapsed()
            .as_millis()
            .try_into()
            .unwrap_or(u64::MAX)
    }
}
