//! SQLite storage for cat# service data.
//!
//! Schema v1 was introduced in Stage 2; Stage 5 migrates it to v2 by adding
//! sidebar width and active-pane persistence to `ui_state`. The remaining
//! tables follow DATABASE.md and are populated by the session service.

use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use rusqlite::{Connection, OptionalExtension};

use crate::config::DB_SCHEMA_VERSION;
use crate::error::{AppError, ErrorCode};
use crate::window_state::SavedWindowState;

const SCHEMA_V1: &str = r#"
CREATE TABLE app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE ui_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  window_x INTEGER,
  window_y INTEGER,
  window_width INTEGER NOT NULL,
  window_height INTEGER NOT NULL,
  window_maximized INTEGER NOT NULL DEFAULT 0,
  sidebar_visible INTEGER NOT NULL DEFAULT 1,
  terminal_visible INTEGER NOT NULL DEFAULT 0,
  editor_layout_json TEXT NOT NULL DEFAULT '{"type":"pane","paneId":"pane-1"}'
);

CREATE TABLE workspace_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  root_path TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE documents (
  doc_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('workspace','external','untitled')),
  workspace_rel_path TEXT,
  file_path TEXT,
  title TEXT NOT NULL,
  encoding TEXT NOT NULL DEFAULT 'utf8',
  eol TEXT NOT NULL DEFAULT 'crlf',
  base_file_id TEXT,
  base_size INTEGER,
  base_mtime_ms INTEGER,
  base_sha256 TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE recovery_drafts (
  draft_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
  generation INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE session_tabs (
  tab_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
  pane_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 0,
  language_override TEXT,
  draft_id TEXT REFERENCES recovery_drafts(draft_id) ON DELETE SET NULL,
  UNIQUE (pane_id, position)
);

CREATE INDEX idx_session_tabs_doc ON session_tabs(doc_id);
CREATE INDEX idx_recovery_drafts_doc ON recovery_drafts(doc_id);
"#;

/// Stage 5 schema additions: sidebar width (Q-26/Q-41) and the active editor
/// pane (needed to restore focus in arbitrary split trees).
const MIGRATION_V2: &str = r#"
ALTER TABLE ui_state ADD COLUMN sidebar_width INTEGER NOT NULL DEFAULT 260;
ALTER TABLE ui_state ADD COLUMN active_pane_id TEXT;
"#;

/// Thin wrapper around a single SQLite connection (serialized by a mutex).
/// The connection is opened and migrated once during application startup.
pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    /// Opens or creates the database at `path`, configures pragmas and applies
    /// pending migrations.
    pub fn open(path: &Path) -> Result<Self, AppError> {
        let mut conn = Connection::open(path).map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to open app.db", error)
        })?;
        // Reject a future schema before changing journal/connection pragmas so
        // that opening an unsupported database never writes to it.
        check_supported_version(&conn)?;
        configure_connection(&mut conn, true)?;
        migrate(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// In-memory database with the same schema, used for tests and as a safe
    /// fallback when the on-disk database cannot be opened.
    pub fn open_in_memory() -> Result<Self, AppError> {
        let mut conn = Connection::open_in_memory().map_err(|error| {
            AppError::system_logged(
                ErrorCode::DbError,
                "failed to open in-memory database",
                error,
            )
        })?;
        configure_connection(&mut conn, false)?;
        migrate(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Loads saved window geometry. Returns `None` when no row exists yet.
    pub fn load_window_state(&self) -> Result<Option<SavedWindowState>, AppError> {
        let conn = self.lock()?;
        let row = conn
            .query_row(
                "SELECT window_x, window_y, window_width, window_height, window_maximized
                 FROM ui_state WHERE id = 1",
                [],
                |row| {
                    Ok((
                        row.get::<_, Option<i64>>(0)?,
                        row.get::<_, Option<i64>>(1)?,
                        row.get::<_, Option<i64>>(2)?,
                        row.get::<_, Option<i64>>(3)?,
                        row.get::<_, Option<i64>>(4)?,
                    ))
                },
            )
            .optional()
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to load window state", error)
            })?;

        Ok(row.map(|(x, y, width, height, maximized)| {
            SavedWindowState::from_stored(x, y, width, height, maximized.unwrap_or(0) != 0)
        }))
    }

    /// Stores window geometry in the single `ui_state` row.
    pub fn save_window_state(&self, state: &SavedWindowState) -> Result<(), AppError> {
        let state = state.sanitized();
        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO ui_state
                (id, window_x, window_y, window_width, window_height, window_maximized)
             VALUES (1, ?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                window_x = excluded.window_x,
                window_y = excluded.window_y,
                window_width = excluded.window_width,
                window_height = excluded.window_height,
                window_maximized = excluded.window_maximized",
            rusqlite::params![
                state.x,
                state.y,
                i64::from(state.width),
                i64::from(state.height),
                if state.maximized { 1_i64 } else { 0_i64 },
            ],
        )
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to save window state", error)
        })?;
        Ok(())
    }

    fn lock(&self) -> Result<MutexGuard<'_, Connection>, AppError> {
        self.conn.lock().map_err(|_| {
            AppError::system_logged(
                ErrorCode::DbError,
                "database mutex poisoned",
                "another thread panicked while holding the database lock",
            )
        })
    }

    /// Crate-internal connection access for session transactions.
    pub(crate) fn lock_connection(&self) -> Result<MutexGuard<'_, Connection>, AppError> {
        self.lock()
    }
}

fn configure_connection(conn: &mut Connection, use_wal: bool) -> Result<(), AppError> {
    conn.pragma_update(None, "foreign_keys", "ON")
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to enable foreign keys", error)
        })?;
    conn.busy_timeout(Duration::from_millis(5000))
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to set busy timeout", error)
        })?;
    if use_wal {
        // `PRAGMA journal_mode` returns a row, so query it instead of pragma_update.
        let _mode: String = conn
            .query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to enable WAL mode", error)
            })?;
    }
    conn.pragma_update(None, "synchronous", "NORMAL")
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to set synchronous mode", error)
        })?;
    Ok(())
}

fn read_user_version(conn: &Connection) -> Result<i64, AppError> {
    conn.query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to read database version", error)
        })
}

fn check_supported_version(conn: &Connection) -> Result<(), AppError> {
    let version = read_user_version(conn)?;
    let target = i64::from(DB_SCHEMA_VERSION);
    if version > target {
        return Err(AppError::system(ErrorCode::DbSchemaUnsupported)
            .with_param("found", version.to_string())
            .with_param("supported", target.to_string()));
    }
    Ok(())
}

fn apply_migration(conn: &mut Connection, target_version: i64, sql: &str) -> Result<(), AppError> {
    let (apply_context, commit_context) = if target_version == 1 {
        ("failed to apply schema v1", "failed to commit schema v1")
    } else {
        ("failed to apply schema v2", "failed to commit schema v2")
    };
    let transaction = conn.transaction().map_err(|error| {
        AppError::system_logged(ErrorCode::DbError, "failed to start migration", error)
    })?;
    transaction
        .execute_batch(sql)
        .map_err(|error| AppError::system_logged(ErrorCode::DbError, apply_context, error))?;
    transaction
        .pragma_update(None, "user_version", target_version)
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to store schema version", error)
        })?;
    transaction
        .commit()
        .map_err(|error| AppError::system_logged(ErrorCode::DbError, commit_context, error))?;
    Ok(())
}

fn migrate(conn: &mut Connection) -> Result<(), AppError> {
    let target = i64::from(DB_SCHEMA_VERSION);
    loop {
        let version = read_user_version(conn)?;
        if version == target {
            return Ok(());
        }
        if version > target {
            return Err(AppError::system(ErrorCode::DbSchemaUnsupported)
                .with_param("found", version.to_string())
                .with_param("supported", target.to_string()));
        }
        match version {
            0 => apply_migration(conn, 1, SCHEMA_V1)?,
            1 => apply_migration(conn, 2, MIGRATION_V2)?,
            _ => {
                return Err(AppError::system(ErrorCode::DbSchemaUnsupported)
                    .with_param("found", version.to_string())
                    .with_param("supported", target.to_string()));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    fn temp_db_path() -> (PathBuf, PathBuf) {
        let dir = std::env::temp_dir().join(format!(
            "catsharp-db-test-{}-{}",
            std::process::id(),
            COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create test dir");
        let path = dir.join("app.db");
        (path, dir)
    }

    fn cleanup(dir: &std::path::Path) {
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn fresh_database_has_no_window_state() {
        let db = Database::open_in_memory().expect("open in-memory db");
        assert_eq!(db.load_window_state().expect("load empty state"), None);
    }

    #[test]
    fn schema_version_and_tables_are_created() {
        let (path, dir) = temp_db_path();
        let db = Database::open(&path).expect("open file db");
        assert_eq!(db.load_window_state().expect("load"), None);

        // Reopening an already migrated database must be a no-op.
        drop(db);
        let db = Database::open(&path).expect("reopen file db");
        assert_eq!(db.load_window_state().expect("load"), None);

        let conn = Connection::open(&path).expect("inspect db");
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .expect("user_version");
        assert_eq!(version, 2);
        for table in [
            "app_meta",
            "ui_state",
            "workspace_state",
            "documents",
            "recovery_drafts",
            "session_tabs",
        ] {
            let count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                    [table],
                    |row| row.get(0),
                )
                .expect("table count");
            assert_eq!(count, 1, "missing table {table}");
        }
        drop(conn);
        cleanup(&dir);
    }

    #[test]
    fn window_state_round_trips_and_updates_the_single_row() {
        let db = Database::open_in_memory().expect("open in-memory db");
        let first = SavedWindowState {
            x: Some(120),
            y: Some(80),
            width: 1280,
            height: 800,
            maximized: false,
        };
        db.save_window_state(&first).expect("save first");
        assert_eq!(db.load_window_state().expect("load first"), Some(first));

        let second = SavedWindowState {
            x: None,
            y: None,
            width: 1000,
            height: 700,
            maximized: true,
        };
        db.save_window_state(&second).expect("save second");
        assert_eq!(db.load_window_state().expect("load second"), Some(second));

        let conn = db.lock().expect("lock");
        let rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM ui_state", [], |row| row.get(0))
            .expect("count ui_state");
        assert_eq!(rows, 1);
    }

    #[test]
    fn invalid_window_values_are_sanitised_on_save_and_load() {
        let db = Database::open_in_memory().expect("open in-memory db");
        db.save_window_state(&SavedWindowState {
            x: Some(50),
            y: Some(60),
            width: 10,
            height: 999_999,
            maximized: true,
        })
        .expect("save sanitised");

        let loaded = db.load_window_state().expect("load").expect("row");
        assert_eq!(loaded.width, 720);
        assert_eq!(loaded.height, crate::window_state::MAX_WINDOW_HEIGHT);
        assert!(loaded.maximized);

        // Simulate corrupt legacy/client data written directly into SQLite.
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "UPDATE ui_state SET window_x = 99999999999, window_y = 0, window_width = -1, window_height = 5 WHERE id = 1",
                [],
            )
            .expect("corrupt row");
        }
        let loaded = db.load_window_state().expect("load corrupt").expect("row");
        assert_eq!(loaded.position(), None);
        assert_eq!((loaded.width, loaded.height), (720, 480));
    }

    #[test]
    fn future_schema_version_is_rejected() {
        let db = Database::open_in_memory().expect("open in-memory db");
        {
            let conn = db.lock().expect("lock");
            conn.pragma_update(None, "user_version", 99)
                .expect("set future version");
        }
        drop(db);

        // `migrate` is private; verify through a file database prepared with a future version.
        let (path, dir) = temp_db_path();
        {
            let conn = Connection::open(&path).expect("open raw");
            conn.pragma_update(None, "user_version", 99)
                .expect("set future version");
        }
        let before = fs::read(&path).expect("read future db before open");
        let error = match Database::open(&path) {
            Ok(_) => panic!("future schema must be rejected"),
            Err(error) => error,
        };
        assert_eq!(error.code, ErrorCode::DbSchemaUnsupported);
        assert_eq!(fs::read(&path).expect("read future db after open"), before);
        cleanup(&dir);
    }

    #[test]
    fn v1_fixture_migrates_to_v2_preserving_ui_state() {
        let (path, dir) = temp_db_path();
        {
            let conn = Connection::open(&path).expect("create v1 fixture");
            conn.execute_batch(SCHEMA_V1).expect("create schema v1");
            conn.pragma_update(None, "user_version", 1).expect("set v1");
            conn.execute(
                "INSERT INTO ui_state
                    (id, window_x, window_y, window_width, window_height, window_maximized,
                     sidebar_visible, terminal_visible, editor_layout_json)
                 VALUES (1, 10, 20, 1200, 800, 1, 0, 1,
                         '{\"type\":\"split\",\"dir\":\"row\",\"a\":{\"type\":\"pane\",\"paneId\":\"pane-1\"},\"b\":{\"type\":\"pane\",\"paneId\":\"pane-2\"}}')",
                [],
            )
            .expect("insert v1 ui_state");
        }

        let db = Database::open(&path).expect("migrate v1 to v2");
        let window = db.load_window_state().expect("window").expect("row");
        assert_eq!((window.x, window.y), (Some(10), Some(20)));
        assert_eq!((window.width, window.height), (1200, 800));
        assert!(window.maximized);
        drop(db);

        let conn = Connection::open(&path).expect("inspect migrated");
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .expect("version");
        assert_eq!(version, 2);
        let (visible, terminal, width, active): (i64, i64, i64, Option<String>) = conn
            .query_row(
                "SELECT sidebar_visible, terminal_visible, sidebar_width, active_pane_id
                 FROM ui_state WHERE id = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .expect("migrated ui row");
        assert_eq!((visible, terminal, width, active), (0, 1, 260, None));

        // Reopening an already migrated database is an idempotent no-op.
        let db = Database::open(&path).expect("reopen v2");
        assert_eq!(db.load_window_state().expect("load").unwrap().width, 1200);
        cleanup(&dir);
    }
}
