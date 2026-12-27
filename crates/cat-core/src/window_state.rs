//! Window geometry model, sanitising and on-screen visibility checks.

pub const DEFAULT_WINDOW_WIDTH: u32 = 1100;
pub const DEFAULT_WINDOW_HEIGHT: u32 = 760;
pub const MIN_WINDOW_WIDTH: u32 = 720;
pub const MIN_WINDOW_HEIGHT: u32 = 480;
pub const MAX_WINDOW_WIDTH: u32 = 7680;
pub const MAX_WINDOW_HEIGHT: u32 = 4320;
/// Saved coordinates outside this range are treated as corrupt data.
pub const MAX_COORD_ABS: i32 = 1_000_000;
/// Minimum part of the window (screen pixels) that must be visible on a monitor.
pub const MIN_VISIBLE_WIDTH: i64 = 64;
pub const MIN_VISIBLE_HEIGHT: i64 = 32;

/// Persisted bounds of the main window. `x`/`y` are screen coordinates in
/// physical pixels when present; when they are absent the window is centred on startup.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SavedWindowState {
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

impl Default for SavedWindowState {
    fn default() -> Self {
        Self {
            x: None,
            y: None,
            width: DEFAULT_WINDOW_WIDTH,
            height: DEFAULT_WINDOW_HEIGHT,
            maximized: false,
        }
    }
}

impl SavedWindowState {
    /// Builds a state from raw SQLite integers, tolerating corrupt values.
    pub fn from_stored(
        x: Option<i64>,
        y: Option<i64>,
        width: Option<i64>,
        height: Option<i64>,
        maximized: bool,
    ) -> Self {
        let width = width
            .unwrap_or(i64::from(DEFAULT_WINDOW_WIDTH))
            .clamp(i64::from(MIN_WINDOW_WIDTH), i64::from(MAX_WINDOW_WIDTH))
            as u32;
        let height = height
            .unwrap_or(i64::from(DEFAULT_WINDOW_HEIGHT))
            .clamp(i64::from(MIN_WINDOW_HEIGHT), i64::from(MAX_WINDOW_HEIGHT))
            as u32;
        let x = x.and_then(|value| i32::try_from(value).ok());
        let y = y.and_then(|value| i32::try_from(value).ok());
        Self {
            x,
            y,
            width,
            height,
            maximized,
        }
        .sanitized()
    }

    /// Clamps sizes to the supported range and drops an incomplete/invalid position.
    pub fn sanitized(mut self) -> Self {
        self.width = self.width.clamp(MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH);
        self.height = self.height.clamp(MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT);
        match (self.x, self.y) {
            (Some(x), Some(y)) if x.abs() <= MAX_COORD_ABS && y.abs() <= MAX_COORD_ABS => {}
            _ => {
                self.x = None;
                self.y = None;
            }
        }
        self
    }

    pub fn position(&self) -> Option<(i32, i32)> {
        match (self.x, self.y) {
            (Some(x), Some(y)) => Some((x, y)),
            _ => None,
        }
    }

    pub fn rect(&self) -> Rect {
        Rect {
            x: self.x.unwrap_or(0),
            y: self.y.unwrap_or(0),
            width: self.width,
            height: self.height,
        }
    }
}

/// Physical-pixel rectangle used for monitor overlap checks.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Returns true when the window rectangle overlaps a monitor enough to keep
/// its title bar reachable (at least 64x32 logical pixels of intersection).
pub fn has_visible_overlap(window: Rect, monitors: &[Rect]) -> bool {
    monitors.iter().any(|monitor| {
        let overlap_width = i64::from(window.x)
            .saturating_add(i64::from(window.width))
            .min(i64::from(monitor.x).saturating_add(i64::from(monitor.width)))
            .saturating_sub(i64::from(window.x).max(i64::from(monitor.x)));
        let overlap_height = i64::from(window.y)
            .saturating_add(i64::from(window.height))
            .min(i64::from(monitor.y).saturating_add(i64::from(monitor.height)))
            .saturating_sub(i64::from(window.y).max(i64::from(monitor.y)));
        overlap_width >= MIN_VISIBLE_WIDTH && overlap_height >= MIN_VISIBLE_HEIGHT
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_state_is_valid_and_centered() {
        let state = SavedWindowState::default();
        assert_eq!(state.position(), None);
        assert_eq!(state.width, 1100);
        assert_eq!(state.height, 760);
        assert!(!state.maximized);
    }

    #[test]
    fn sizes_are_clamped_to_supported_range() {
        let too_small = SavedWindowState {
            width: 10,
            height: 1,
            ..SavedWindowState::default()
        }
        .sanitized();
        assert_eq!((too_small.width, too_small.height), (720, 480));

        let too_big = SavedWindowState {
            width: u32::MAX,
            height: 999_999,
            ..SavedWindowState::default()
        }
        .sanitized();
        assert_eq!(
            (too_big.width, too_big.height),
            (MAX_WINDOW_WIDTH, MAX_WINDOW_HEIGHT)
        );
    }

    #[test]
    fn invalid_or_half_missing_coordinates_are_dropped() {
        for (x, y) in [
            (Some(10), None),
            (None, Some(20)),
            (Some(MAX_COORD_ABS + 1), Some(0)),
            (Some(0), Some(-MAX_COORD_ABS - 1)),
        ] {
            let state = SavedWindowState {
                x,
                y,
                ..SavedWindowState::default()
            }
            .sanitized();
            assert_eq!(state.position(), None, "coords {x:?}/{y:?}");
        }

        let valid = SavedWindowState {
            x: Some(-1920),
            y: Some(120),
            ..SavedWindowState::default()
        }
        .sanitized();
        assert_eq!(valid.position(), Some((-1920, 120)));
    }

    #[test]
    fn stored_values_are_converted_safely() {
        let state =
            SavedWindowState::from_stored(Some(i64::MAX), Some(0), Some(-5), Some(i64::MAX), true);
        assert_eq!(state.position(), None);
        assert_eq!(state.width, MIN_WINDOW_WIDTH);
        assert_eq!(state.height, MAX_WINDOW_HEIGHT);
        assert!(state.maximized);
    }

    #[test]
    fn overlap_requires_meaningful_visible_area() {
        let monitor = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let visible = Rect {
            x: 100,
            y: 100,
            width: 1000,
            height: 700,
        };
        assert!(has_visible_overlap(visible, &[monitor]));

        let slightly_inside = Rect {
            x: 1900,
            y: 1000,
            width: 1000,
            height: 700,
        };
        assert!(!has_visible_overlap(slightly_inside, &[monitor]));

        let on_second_monitor = Rect {
            x: 1920,
            y: 0,
            width: 1000,
            height: 700,
        };
        let second = Rect {
            x: 1920,
            y: 0,
            width: 2560,
            height: 1440,
        };
        assert!(has_visible_overlap(on_second_monitor, &[monitor, second]));
    }

    #[test]
    fn negative_coordinates_work_for_left_monitors() {
        let left_monitor = Rect {
            x: -1920,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let window = Rect {
            x: -1800,
            y: 40,
            width: 1100,
            height: 760,
        };
        assert!(has_visible_overlap(window, &[left_monitor]));
        assert!(!has_visible_overlap(window, &[]));
    }
}
