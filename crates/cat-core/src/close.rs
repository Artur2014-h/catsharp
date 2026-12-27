//! Pure state machine for the safe close handshake.
//!
//! The Tauri layer intercepts the first close request, asks the frontend to
//! flush (`app:close-requested`) and waits for `close_ready` or the timeout.
//! Repeated close requests while waiting are ignored so a single timer and a
//! single event are ever active.

/// Decision for an incoming OS close request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CloseRequestOutcome {
    /// First request: caller must prevent default close, notify the frontend
    /// and start one timeout for this generation.
    Begin { generation: u64 },
    /// Already waiting, already finished, or duplicate request: caller should
    /// keep the window open while waiting (or let it close when already done).
    Ignore,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CloseState {
    Idle,
    Waiting { generation: u64, deadline_ms: u64 },
    Done { generation: u64 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CloseCoordinator {
    state: CloseState,
    last_generation: u64,
}

impl Default for CloseCoordinator {
    fn default() -> Self {
        Self::new()
    }
}

impl CloseCoordinator {
    pub const fn new() -> Self {
        Self {
            state: CloseState::Idle,
            last_generation: 0,
        }
    }

    /// Handles a close request at `now_ms`. Only the first request transitions
    /// to `Waiting`; repeated requests are idempotent.
    pub fn request_close(&mut self, now_ms: u64, timeout_ms: u64) -> CloseRequestOutcome {
        match self.state {
            CloseState::Idle => {
                let generation = self.last_generation.saturating_add(1);
                self.last_generation = generation;
                self.state = CloseState::Waiting {
                    generation,
                    deadline_ms: now_ms.saturating_add(timeout_ms),
                };
                CloseRequestOutcome::Begin { generation }
            }
            CloseState::Waiting { .. } | CloseState::Done { .. } => CloseRequestOutcome::Ignore,
        }
    }

    /// Called when the frontend responded with `close_ready`.
    /// Returns true only for the first response while waiting.
    pub fn close_ready(&mut self) -> bool {
        match self.state {
            CloseState::Waiting { generation, .. } => {
                self.state = CloseState::Done { generation };
                true
            }
            _ => false,
        }
    }

    /// Called by the timeout worker. Returns true once when the deadline passed
    /// and the coordinator transitions to `Done`.
    pub fn poll_timeout(&mut self, now_ms: u64) -> bool {
        match self.state {
            CloseState::Waiting {
                generation,
                deadline_ms,
            } if now_ms >= deadline_ms => {
                self.state = CloseState::Done { generation };
                true
            }
            _ => false,
        }
    }

    pub fn is_waiting(&self) -> bool {
        matches!(self.state, CloseState::Waiting { .. })
    }

    pub fn is_done(&self) -> bool {
        matches!(self.state, CloseState::Done { .. })
    }

    pub fn generation(&self) -> Option<u64> {
        match self.state {
            CloseState::Idle => None,
            CloseState::Waiting { generation, .. } | CloseState::Done { generation } => {
                Some(generation)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TIMEOUT_MS: u64 = 10_000;

    #[test]
    fn idle_until_first_request() {
        let coordinator = CloseCoordinator::new();
        assert!(!coordinator.is_waiting());
        assert!(!coordinator.is_done());
        assert_eq!(coordinator.generation(), None);
    }

    #[test]
    fn normal_close_waits_then_acknowledges_once() {
        let mut coordinator = CloseCoordinator::new();
        assert_eq!(
            coordinator.request_close(1_000, TIMEOUT_MS),
            CloseRequestOutcome::Begin { generation: 1 }
        );
        assert!(coordinator.is_waiting());
        assert!(!coordinator.is_done());

        assert!(coordinator.close_ready());
        assert!(coordinator.is_done());
        assert!(!coordinator.is_waiting());
        assert!(
            !coordinator.close_ready(),
            "duplicate close_ready is ignored"
        );
        assert!(!coordinator.poll_timeout(999_999));
    }

    #[test]
    fn timeout_completes_only_after_deadline() {
        let mut coordinator = CloseCoordinator::new();
        coordinator.request_close(500, TIMEOUT_MS);
        assert!(!coordinator.poll_timeout(500 + TIMEOUT_MS - 1));
        assert!(coordinator.is_waiting());

        assert!(coordinator.poll_timeout(500 + TIMEOUT_MS));
        assert!(coordinator.is_done());
        assert!(!coordinator.poll_timeout(500 + TIMEOUT_MS + 1));
        assert!(!coordinator.close_ready());
    }

    #[test]
    fn repeated_close_requests_are_ignored_while_waiting() {
        let mut coordinator = CloseCoordinator::new();
        assert_eq!(
            coordinator.request_close(0, TIMEOUT_MS),
            CloseRequestOutcome::Begin { generation: 1 }
        );
        assert_eq!(
            coordinator.request_close(500, TIMEOUT_MS),
            CloseRequestOutcome::Ignore
        );
        assert_eq!(
            coordinator.request_close(TIMEOUT_MS * 3, TIMEOUT_MS),
            CloseRequestOutcome::Ignore
        );
        assert_eq!(coordinator.generation(), Some(1));

        // The original deadline is not extended by repeated requests.
        assert!(coordinator.poll_timeout(TIMEOUT_MS));
        assert!(coordinator.is_done());
        assert_eq!(
            coordinator.request_close(TIMEOUT_MS + 1, TIMEOUT_MS),
            CloseRequestOutcome::Ignore
        );
    }

    #[test]
    fn repeated_request_after_close_ready_is_ignored() {
        let mut coordinator = CloseCoordinator::new();
        coordinator.request_close(0, TIMEOUT_MS);
        assert!(coordinator.close_ready());
        assert_eq!(
            coordinator.request_close(10, TIMEOUT_MS),
            CloseRequestOutcome::Ignore
        );
        assert!(coordinator.is_done());
    }

    #[test]
    fn timeout_zero_fires_immediately() {
        let mut coordinator = CloseCoordinator::new();
        coordinator.request_close(42, 0);
        assert!(coordinator.poll_timeout(42));
        assert!(coordinator.is_done());
    }
}
