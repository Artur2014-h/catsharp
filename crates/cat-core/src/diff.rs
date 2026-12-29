//! Line-based text diff engine (`cat-core/diff`).
//!
//! The engine normalizes CRLF/CR line endings before comparing so LF and CRLF
//! variants of the same text do not produce spurious changes. It returns one
//! row per aligned line (old/new line numbers and texts) that the frontend
//! renders in Side-by-Side or Unified mode.

use serde::{Deserialize, Serialize};
use similar::{capture_diff_slices, Algorithm, DiffTag};
use specta::Type;

use crate::error::{AppError, ErrorCode};

/// Maximum text size per side accepted by the diff engine (matches the 32 MiB
/// document grant limit); larger inputs fail with `DIFF_TOO_LARGE`.
pub const MAX_DIFF_SIDE_BYTES: usize = 32 * 1024 * 1024;
/// Inputs above this size set `large = true` so the UI can show a warning.
pub const DIFF_LARGE_WARNING_BYTES: usize = 2 * 1024 * 1024;
/// Upper bound for produced diff rows to keep the IPC payload and DOM bounded.
pub const MAX_DIFF_ROWS: usize = 50_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DiffRowKind {
    Equal,
    Add,
    Delete,
    Change,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiffRow {
    pub kind: DiffRowKind,
    pub old_line: Option<u32>,
    pub new_line: Option<u32>,
    /// Present for equal/delete/change rows.
    pub old_text: Option<String>,
    /// Present for add/change rows.
    pub new_text: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "camelCase")]
pub struct DiffStats {
    pub additions: u32,
    pub deletions: u32,
    /// Number of contiguous changed blocks (used for next/previous navigation).
    pub changes: u32,
    pub unchanged: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    pub left_label: String,
    pub right_label: String,
    pub rows: Vec<DiffRow>,
    pub stats: DiffStats,
    pub large: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiffTextRequest {
    pub left_label: String,
    pub right_label: String,
    pub left_text: String,
    pub right_text: String,
}

/// Truncates display labels to a safe length and replaces empty labels.
pub fn sanitize_diff_label(label: &str, fallback: &str) -> String {
    let cleaned: String = label.chars().take(512).collect();
    if cleaned.trim().is_empty() {
        fallback.to_owned()
    } else {
        cleaned
    }
}

fn normalize_newlines(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

fn split_lines(text: &str) -> Vec<&str> {
    if text.is_empty() {
        return Vec::new();
    }
    let mut lines: Vec<&str> = text.split('\n').collect();
    if text.ends_with('\n') {
        lines.pop();
    }
    lines
}

/// Computes a line diff for two already-decoded text blobs.
pub fn diff_texts(
    left_label: &str,
    right_label: &str,
    left_text: &str,
    right_text: &str,
) -> Result<DiffResult, AppError> {
    if left_text.len() > MAX_DIFF_SIDE_BYTES || right_text.len() > MAX_DIFF_SIDE_BYTES {
        return Err(AppError::user(ErrorCode::DiffTooLarge));
    }
    if left_text.contains('\0') || right_text.contains('\0') {
        return Err(AppError::user(ErrorCode::DiffBinaryUnsupported));
    }
    let large =
        left_text.len() > DIFF_LARGE_WARNING_BYTES || right_text.len() > DIFF_LARGE_WARNING_BYTES;
    let left_norm = normalize_newlines(left_text);
    let right_norm = normalize_newlines(right_text);
    let old_lines = split_lines(&left_norm);
    let new_lines = split_lines(&right_norm);

    let ops = capture_diff_slices(Algorithm::Myers, &old_lines, &new_lines);
    let mut rows: Vec<DiffRow> = Vec::new();
    let mut stats = DiffStats::default();
    let mut in_change = false;

    let mut push_row = |row: DiffRow| -> Result<(), AppError> {
        if rows.len() >= MAX_DIFF_ROWS {
            return Err(AppError::user(ErrorCode::DiffTooLarge));
        }
        if row.kind == DiffRowKind::Equal {
            in_change = false;
            stats.unchanged = stats.unchanged.saturating_add(1);
        } else {
            if !in_change {
                stats.changes = stats.changes.saturating_add(1);
                in_change = true;
            }
            match row.kind {
                DiffRowKind::Add => stats.additions = stats.additions.saturating_add(1),
                DiffRowKind::Delete => stats.deletions = stats.deletions.saturating_add(1),
                DiffRowKind::Change => {
                    stats.additions = stats.additions.saturating_add(1);
                    stats.deletions = stats.deletions.saturating_add(1);
                }
                DiffRowKind::Equal => {}
            }
        }
        rows.push(row);
        Ok(())
    };

    for op in ops {
        let (tag, old_range, new_range) = op.as_tag_tuple();
        match tag {
            DiffTag::Equal => {
                for offset in 0..old_range.len() {
                    let old_idx = old_range.start + offset;
                    let new_idx = new_range.start + offset;
                    push_row(DiffRow {
                        kind: DiffRowKind::Equal,
                        old_line: Some((old_idx + 1) as u32),
                        new_line: Some((new_idx + 1) as u32),
                        old_text: Some(old_lines[old_idx].to_owned()),
                        new_text: None,
                    })?;
                }
            }
            DiffTag::Delete => {
                for old_idx in old_range.clone() {
                    push_row(DiffRow {
                        kind: DiffRowKind::Delete,
                        old_line: Some((old_idx + 1) as u32),
                        new_line: None,
                        old_text: Some(old_lines[old_idx].to_owned()),
                        new_text: None,
                    })?;
                }
            }
            DiffTag::Insert => {
                for new_idx in new_range.clone() {
                    push_row(DiffRow {
                        kind: DiffRowKind::Add,
                        old_line: None,
                        new_line: Some((new_idx + 1) as u32),
                        old_text: None,
                        new_text: Some(new_lines[new_idx].to_owned()),
                    })?;
                }
            }
            DiffTag::Replace => {
                let old_len = old_range.len();
                let new_len = new_range.len();
                let paired = old_len.min(new_len);
                for offset in 0..paired {
                    let old_idx = old_range.start + offset;
                    let new_idx = new_range.start + offset;
                    push_row(DiffRow {
                        kind: DiffRowKind::Change,
                        old_line: Some((old_idx + 1) as u32),
                        new_line: Some((new_idx + 1) as u32),
                        old_text: Some(old_lines[old_idx].to_owned()),
                        new_text: Some(new_lines[new_idx].to_owned()),
                    })?;
                }
                for old_idx in (old_range.start + paired)..old_range.end {
                    push_row(DiffRow {
                        kind: DiffRowKind::Delete,
                        old_line: Some((old_idx + 1) as u32),
                        new_line: None,
                        old_text: Some(old_lines[old_idx].to_owned()),
                        new_text: None,
                    })?;
                }
                for new_idx in (new_range.start + paired)..new_range.end {
                    push_row(DiffRow {
                        kind: DiffRowKind::Add,
                        old_line: None,
                        new_line: Some((new_idx + 1) as u32),
                        old_text: None,
                        new_text: Some(new_lines[new_idx].to_owned()),
                    })?;
                }
            }
        }
    }

    Ok(DiffResult {
        left_label: sanitize_diff_label(left_label, "left"),
        right_label: sanitize_diff_label(right_label, "right"),
        rows,
        stats,
        large,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn added_deleted_changed_and_unchanged_rows_are_classified() {
        let result = diff_texts(
            "a.txt",
            "b.txt",
            "one\ntwo\nthree\n",
            "one\nTWO\nthree\nfour\n",
        )
        .expect("diff");
        assert_eq!(result.left_label, "a.txt");
        assert_eq!(result.right_label, "b.txt");
        assert_eq!(result.stats.unchanged, 2);
        assert_eq!(result.stats.changes, 2);
        assert_eq!(result.stats.additions, 2);
        assert_eq!(result.stats.deletions, 1);
        let kinds: Vec<DiffRowKind> = result.rows.iter().map(|row| row.kind).collect();
        assert_eq!(
            kinds,
            vec![
                DiffRowKind::Equal,
                DiffRowKind::Change,
                DiffRowKind::Equal,
                DiffRowKind::Add
            ]
        );
        assert_eq!(result.rows[1].old_line, Some(2));
        assert_eq!(result.rows[1].new_line, Some(2));
        assert_eq!(result.rows[1].old_text.as_deref(), Some("two"));
        assert_eq!(result.rows[1].new_text.as_deref(), Some("TWO"));
        assert_eq!(result.rows[3].new_line, Some(4));
        assert_eq!(result.rows[3].new_text.as_deref(), Some("four"));
    }

    #[test]
    fn handles_empty_files_and_pure_additions_deletions() {
        let empty = diff_texts("empty", "empty", "", "").expect("empty diff");
        assert!(empty.rows.is_empty());
        assert_eq!(empty.stats, DiffStats::default());

        let added = diff_texts("empty", "new", "", "alpha\nbeta").expect("added");
        assert_eq!(added.rows.len(), 2);
        assert!(added.rows.iter().all(|row| row.kind == DiffRowKind::Add));
        assert_eq!(added.stats.additions, 2);
        assert_eq!(added.stats.deletions, 0);

        let deleted = diff_texts("old", "empty", "alpha\nbeta\n", "").expect("deleted");
        assert_eq!(deleted.rows.len(), 2);
        assert!(deleted
            .rows
            .iter()
            .all(|row| row.kind == DiffRowKind::Delete));
        assert_eq!(deleted.stats.deletions, 2);
    }

    #[test]
    fn treats_lf_and_crlf_as_equivalent_and_preserves_unicode() {
        let result =
            diff_texts("lf", "crlf", "привет\n😀 мир\n", "привет\r\n😀 мир\r\n").expect("diff");
        assert!(result.rows.iter().all(|row| row.kind == DiffRowKind::Equal));
        assert_eq!(result.rows.len(), 2);
        assert_eq!(result.stats.changes, 0);
        assert_eq!(result.rows[0].old_text.as_deref(), Some("привет"));
        assert_eq!(result.rows[1].old_text.as_deref(), Some("😀 мир"));
    }

    #[test]
    fn rejects_binary_nul_and_oversized_inputs() {
        assert_eq!(
            diff_texts("a", "b", "a\0b", "a").expect_err("nul").code,
            ErrorCode::DiffBinaryUnsupported
        );
        let oversized = "a".repeat(MAX_DIFF_SIDE_BYTES + 1);
        assert_eq!(
            diff_texts("a", "b", &oversized, "a")
                .expect_err("too large")
                .code,
            ErrorCode::DiffTooLarge
        );
        let large = "a".repeat(DIFF_LARGE_WARNING_BYTES + 1);
        let result = diff_texts("a", "b", &large, "a").expect("warning-sized diff");
        assert!(result.large);
    }
}
