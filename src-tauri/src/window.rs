use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use cat_core::db::Database;
use cat_core::error::AppError;
use cat_core::window_state::{
    has_visible_overlap, Rect, SavedWindowState, DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_WIDTH,
    MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH,
};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

/// Delay used to batch frequent move/resize events before writing SQLite.
pub const WINDOW_STATE_DEBOUNCE_MS: u64 = 500;

/// Safety margins (physical px) kept inside the monitor when clamping corrupt
/// or oversized saved bounds: window borders horizontally, title bar +
/// taskbar vertically.
const WINDOW_FRAME_MARGIN_X: u32 = 32;
const WINDOW_FRAME_MARGIN_Y: u32 = 80;

/// Owns the current window geometry and persists it to `ui_state`.
pub struct WindowStateStore {
    db: Arc<Database>,
    state: Mutex<SavedWindowState>,
    version: AtomicU64,
}

impl WindowStateStore {
    pub fn new(db: Arc<Database>) -> Self {
        let state = db
            .load_window_state()
            .unwrap_or_else(|error| {
                tracing::warn!(?error, "failed to load window state; using defaults");
                None
            })
            .unwrap_or_default()
            .sanitized();
        Self {
            db,
            state: Mutex::new(state),
            version: AtomicU64::new(0),
        }
    }

    pub fn snapshot(&self) -> SavedWindowState {
        *self.lock_state()
    }

    /// Restores size, position/maximization on the hidden window, validates the
    /// saved position against available monitors and shows the window.
    pub fn restore(&self, window: &WebviewWindow) -> Result<(), AppError> {
        let monitors = physical_monitors(window);
        let mut state = self.snapshot();
        let mut changed = false;

        if state.position().is_some() && !has_visible_overlap(state.rect(), &monitors) {
            tracing::warn!(
                ?state,
                "saved window position is outside all available monitors; centering"
            );
            state.x = None;
            state.y = None;
            changed = true;
        }

        // A corrupt saved size (or a window moved from a much larger display)
        // must not create a window larger than the largest available screen.
        let max_width = monitors
            .iter()
            .map(|monitor| {
                monitor
                    .width
                    .saturating_sub(WINDOW_FRAME_MARGIN_X)
                    .max(MIN_WINDOW_WIDTH)
            })
            .max()
            .unwrap_or(DEFAULT_WINDOW_WIDTH);
        let max_height = monitors
            .iter()
            .map(|monitor| {
                monitor
                    .height
                    .saturating_sub(WINDOW_FRAME_MARGIN_Y)
                    .max(MIN_WINDOW_HEIGHT)
            })
            .max()
            .unwrap_or(DEFAULT_WINDOW_HEIGHT);
        let fitted_width = state.width.min(max_width);
        let fitted_height = state.height.min(max_height);
        if fitted_width != state.width || fitted_height != state.height {
            tracing::warn!(
                width = state.width,
                height = state.height,
                fitted_width,
                fitted_height,
                "saved window size exceeds available monitors; clamping"
            );
            state.width = fitted_width;
            state.height = fitted_height;
            changed = true;
        }

        if changed {
            *self.lock_state() = state;
            let _ = self.db.save_window_state(&state);
        }

        window
            .set_size(PhysicalSize::new(state.width, state.height))
            .map_err(|error| {
                AppError::system_logged(
                    cat_core::ErrorCode::Internal,
                    "failed to restore window size",
                    error,
                )
            })?;
        match state.position() {
            Some((x, y)) => window
                .set_position(PhysicalPosition::new(x, y))
                .map_err(|error| {
                    AppError::system_logged(
                        cat_core::ErrorCode::Internal,
                        "failed to restore window position",
                        error,
                    )
                })?,
            None => {
                window.center().map_err(|error| {
                    AppError::system_logged(
                        cat_core::ErrorCode::Internal,
                        "failed to center window",
                        error,
                    )
                })?;
            }
        }
        if state.maximized {
            window.maximize().map_err(|error| {
                AppError::system_logged(
                    cat_core::ErrorCode::Internal,
                    "failed to restore maximized window",
                    error,
                )
            })?;
        }
        window.show().map_err(|error| {
            AppError::system_logged(
                cat_core::ErrorCode::Internal,
                "failed to show main window",
                error,
            )
        })
    }

    /// Records a Moved/Resized event. Geometry is captured only after a short
    /// debounce so transient maximize/restore animation events do not
    /// overwrite the normal window bounds with maximized frame dimensions.
    pub fn record(self: &Arc<Self>, window: &WebviewWindow) {
        let version = self
            .version
            .fetch_add(1, Ordering::SeqCst)
            .saturating_add(1);
        let weak = Arc::downgrade(self);
        let window = window.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(WINDOW_STATE_DEBOUNCE_MS));
            let Some(store) = weak.upgrade() else {
                return;
            };
            if store.version.load(Ordering::SeqCst) != version {
                return;
            }
            let Some(next) = store.capture(&window) else {
                return;
            };
            *store.lock_state() = next;
            if let Err(error) = store.db.save_window_state(&next) {
                tracing::warn!(?error, "failed to persist debounced window state");
            }
        });
    }

    /// Captures the current geometry and writes it immediately (used before
    /// the close handshake begins).
    pub fn capture_and_persist(&self, window: &WebviewWindow) -> Result<(), AppError> {
        if let Some(next) = self.capture(window) {
            *self.lock_state() = next;
            self.version.fetch_add(1, Ordering::SeqCst);
        }
        self.persist_current()
    }

    /// Writes the in-memory state to SQLite.
    pub fn persist_current(&self) -> Result<(), AppError> {
        let state = self.snapshot();
        self.db.save_window_state(&state)
    }

    fn capture(&self, window: &WebviewWindow) -> Option<SavedWindowState> {
        if window.is_minimized().unwrap_or(false) {
            return None;
        }
        let mut state = *self.lock_state();
        if window.is_maximized().unwrap_or(false) {
            state.maximized = true;
            return Some(state.sanitized());
        }

        // Window geometry is stored in physical screen pixels, matching the
        // monitor rectangles returned by Tauri/Win32 and avoiding DPI rounding
        // drift between saved values and restore calls.
        let position = window.outer_position().ok()?;
        let size = window.inner_size().ok()?;
        if size.width == 0 || size.height == 0 {
            return None;
        }

        Some(
            SavedWindowState {
                x: Some(position.x),
                y: Some(position.y),
                width: size.width,
                height: size.height,
                maximized: false,
            }
            .sanitized(),
        )
    }

    fn lock_state(&self) -> std::sync::MutexGuard<'_, SavedWindowState> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// Returns available monitor rectangles in physical screen pixels, the same
/// coordinate space used for saved window position/size.
fn physical_monitors(window: &WebviewWindow) -> Vec<Rect> {
    window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .filter_map(|monitor| {
            let position = monitor.position();
            let size = monitor.size();
            if size.width == 0 || size.height == 0 {
                return None;
            }
            Some(Rect {
                x: position.x,
                y: position.y,
                width: size.width,
                height: size.height,
            })
        })
        .collect()
}

/// Finalizes application exit exactly once after the close handshake completed
/// (either via `close_ready` or the timeout worker).
pub fn finish_close(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.destroy();
    }
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn store_loads_defaults_and_persists_in_memory_db() {
        let db = Arc::new(Database::open_in_memory().expect("in-memory db"));
        let store = WindowStateStore::new(db);
        assert_eq!(store.snapshot(), SavedWindowState::default());

        *store.lock_state() = SavedWindowState {
            x: Some(10),
            y: Some(20),
            width: 1280,
            height: 720,
            maximized: true,
        };
        store.persist_current().expect("persist");
        assert_eq!(
            store.snapshot(),
            SavedWindowState {
                x: Some(10),
                y: Some(20),
                width: 1280,
                height: 720,
                maximized: true,
            }
        );
    }
}
