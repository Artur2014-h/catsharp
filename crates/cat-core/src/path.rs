//! Validated relative paths (`RelPath`) and single file names (`LeafName`).
//!
//! Validation is purely lexical and shared by every workspace operation. It
//! rejects absolute paths, traversal, ADS, forbidden characters, reserved DOS
//! device names and ambiguous separators. The canonical separator in
//! [`RelPath`] is `/`; both `/` and `\` are accepted on input because `\` can
//! never be part of a Windows file name.

use std::fmt;

use crate::error::{AppError, ErrorCode};

const FORBIDDEN_CHARS: [char; 9] = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
const MAX_LEAF_UTF16: usize = 255;
const MAX_PATH_UTF16: usize = 32_760;
const RESERVED_DEVICE_NAMES: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// A single validated Windows file or directory name (one path component).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct LeafName(String);

impl LeafName {
    /// Parses and validates a single component or new name supplied by a user.
    pub fn parse(input: &str) -> Result<Self, AppError> {
        let invalid = |reason: &str| {
            AppError::user(ErrorCode::InvalidName)
                .with_param("name", input.to_owned())
                .with_param("reason", reason.to_owned())
        };

        if input.is_empty() {
            return Err(invalid("name must not be empty"));
        }
        if input == "." || input == ".." {
            return Err(invalid("relative directory entries are not allowed"));
        }
        if input.chars().any(char::is_control) {
            return Err(invalid("control characters are not allowed"));
        }
        if input.chars().any(|ch| FORBIDDEN_CHARS.contains(&ch)) {
            return Err(invalid("name contains a forbidden character"));
        }
        if input.ends_with(' ') || input.ends_with('.') {
            return Err(invalid("name must not end with a space or a dot"));
        }
        if input.encode_utf16().count() > MAX_LEAF_UTF16 {
            return Err(invalid("name exceeds 255 UTF-16 code units"));
        }

        // Windows matches DOS device names case-insensitively and ignores a
        // trailing extension (`CON.txt`) and spaces before the dot.
        let upper = input.to_uppercase();
        let base = upper.split('.').next().unwrap_or("").trim_end_matches(' ');
        let is_reserved = RESERVED_DEVICE_NAMES.contains(&base)
            || matches!(
                base,
                "COM\u{00B9}"
                    | "COM\u{00B2}"
                    | "COM\u{00B3}"
                    | "LPT\u{00B9}"
                    | "LPT\u{00B2}"
                    | "LPT\u{00B3}"
            );
        if is_reserved {
            return Err(invalid("reserved Windows device names are not allowed"));
        }

        Ok(Self(input.to_owned()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn as_wide(&self) -> Vec<u16> {
        self.0.encode_utf16().collect()
    }
}

impl fmt::Display for LeafName {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// A canonical workspace-relative path. The empty path denotes the workspace root.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Default)]
pub struct RelPath {
    canonical: String,
    components: Vec<LeafName>,
}

impl RelPath {
    /// Empty path — the workspace root (valid only for directory-oriented commands).
    pub fn root() -> Self {
        Self::default()
    }

    /// Parses a relative path. `/` and `\` are accepted as separators; repeated,
    /// leading or trailing separators are rejected rather than normalised.
    pub fn parse(input: &str) -> Result<Self, AppError> {
        if input.is_empty() {
            return Ok(Self::root());
        }

        let invalid = |reason: &str| {
            AppError::user(ErrorCode::InvalidPath)
                .with_param("path", input.to_owned())
                .with_param("reason", reason.to_owned())
        };

        if input.starts_with('/') || input.starts_with('\\') {
            return Err(invalid("absolute and rooted paths are not allowed"));
        }
        if input.ends_with('/') || input.ends_with('\\') {
            return Err(invalid("path must not end with a separator"));
        }
        if input.encode_utf16().count() > MAX_PATH_UTF16 {
            return Err(invalid("path is too long"));
        }

        let mut components = Vec::new();
        for part in input.split(['/', '\\']) {
            if part.is_empty() {
                return Err(invalid("empty path components are not allowed"));
            }
            let leaf = LeafName::parse(part)
                .map_err(|_| invalid("a path component is not a valid Windows file name"))?;
            components.push(leaf);
        }
        if components.is_empty() {
            return Err(invalid("path has no components"));
        }

        let canonical = components
            .iter()
            .map(LeafName::as_str)
            .collect::<Vec<_>>()
            .join("/");
        Ok(Self {
            canonical,
            components,
        })
    }

    pub fn is_root(&self) -> bool {
        self.components.is_empty()
    }

    pub fn as_str(&self) -> &str {
        &self.canonical
    }

    pub fn components(&self) -> &[LeafName] {
        &self.components
    }

    /// Appends an already validated leaf name.
    pub fn join_leaf(&self, leaf: &LeafName) -> Self {
        let canonical = if self.canonical.is_empty() {
            leaf.as_str().to_owned()
        } else {
            format!("{}/{}", self.canonical, leaf.as_str())
        };
        let mut components = self.components.clone();
        components.push(leaf.clone());
        Self {
            canonical,
            components,
        }
    }

    /// Splits a non-root path into its parent directory and final leaf.
    pub fn parent_and_leaf(&self) -> Option<(Self, LeafName)> {
        let (last, rest) = self.components.split_last()?;
        let parent = Self {
            canonical: rest
                .iter()
                .map(LeafName::as_str)
                .collect::<Vec<_>>()
                .join("/"),
            components: rest.to_vec(),
        };
        Some((parent, last.clone()))
    }

    pub fn file_name(&self) -> Option<&LeafName> {
        self.components.last()
    }

    /// Returns true when `self` equals `ancestor` or is inside it.
    pub fn starts_with(&self, ancestor: &RelPath) -> bool {
        self.components.len() >= ancestor.components.len()
            && self.components[..ancestor.components.len()] == ancestor.components[..]
    }
}

impl fmt::Display for RelPath {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.canonical)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leaf(input: &str) -> LeafName {
        LeafName::parse(input)
            .unwrap_or_else(|error| panic!("{input:?} should be valid: {error:?}"))
    }

    #[test]
    fn valid_unicode_leaf_names_are_preserved_without_normalisation() {
        for name in [
            "file.txt",
            "Отчёт 2026.md",
            "你好世界.rs",
            "emoji-😀.txt",
            "e\u{0301}clairs.txt",
            "COM10.txt",
            "console.txt",
            "a.b.c",
        ] {
            assert_eq!(leaf(name).as_str(), name);
        }
    }

    #[test]
    fn invalid_leaf_names_are_rejected() {
        let too_long = "a".repeat(256);
        for name in [
            "",
            ".",
            "..",
            "a/b",
            "a\\b",
            "a:b",
            "file.txt:stream",
            "NUL",
            "nul.txt",
            "CON .txt",
            "Com1.log",
            "LPT9",
            "COM\u{00B9}",
            "trailing.",
            "trailing ",
            "bad<name",
            "bad>name",
            "bad\"name",
            "bad|name",
            "bad?name",
            "bad*name",
            "line\nbreak",
            "tab\tname",
            "delete\u{007F}",
            too_long.as_str(),
        ] {
            assert!(LeafName::parse(name).is_err(), "{name:?} must be rejected");
        }
    }

    #[test]
    fn rel_paths_accept_both_windows_separators_and_canonicalise_to_slash() {
        assert_eq!(
            RelPath::parse("src/main.rs").unwrap().as_str(),
            "src/main.rs"
        );
        assert_eq!(
            RelPath::parse("src\\nested\\main.rs").unwrap().as_str(),
            "src/nested/main.rs"
        );
        assert_eq!(
            RelPath::parse("Отчёт\\глава 1.md").unwrap().as_str(),
            "Отчёт/глава 1.md"
        );
        assert!(RelPath::parse("").unwrap().is_root());
    }

    #[test]
    fn rel_paths_reject_traversal_absolute_unc_device_and_ambiguous_forms() {
        for path in [
            "..",
            "../secret",
            "a/../../secret",
            "a/..",
            "./a",
            "a/./b",
            "/etc/passwd",
            "\\Windows\\System32",
            "C:\\Windows\\System32",
            "C:relative",
            "\\\\server\\share\\file",
            "\\\\?\\C:\\file",
            "\\\\.\\NUL",
            "a//b",
            "a\\\\b",
            "a/",
            "a\\",
            "file.txt:stream",
            "bad\u{0000}name",
            "a/CON.txt",
        ] {
            assert!(RelPath::parse(path).is_err(), "{path:?} must be rejected");
        }
    }

    #[test]
    fn parent_and_join_round_trip() {
        let path = RelPath::parse("src/features/file.rs").unwrap();
        let (parent, name) = path.parent_and_leaf().unwrap();
        assert_eq!(parent.as_str(), "src/features");
        assert_eq!(name.as_str(), "file.rs");
        assert_eq!(parent.join_leaf(&name), path);
        assert_eq!(RelPath::root().join_leaf(&name).as_str(), "file.rs");

        let top = RelPath::parse("file.rs").unwrap();
        let (root, leaf_name) = top.parent_and_leaf().unwrap();
        assert!(root.is_root());
        assert_eq!(leaf_name.as_str(), "file.rs");
        assert!(RelPath::root().parent_and_leaf().is_none());
    }

    #[test]
    fn prefix_check_is_component_wise_and_case_sensitive() {
        let dir = RelPath::parse("src/files").unwrap();
        assert!(RelPath::parse("src/files/tree.rs")
            .unwrap()
            .starts_with(&dir));
        assert!(RelPath::parse("src/files").unwrap().starts_with(&dir));
        assert!(!RelPath::parse("src/files2/tree.rs")
            .unwrap()
            .starts_with(&dir));
        assert!(!RelPath::parse("SRC/files/tree.rs")
            .unwrap()
            .starts_with(&dir));
        assert!(RelPath::root().starts_with(&RelPath::root()));
    }

    #[test]
    fn error_codes_are_specific_and_localisable() {
        let path_error = RelPath::parse("../x").unwrap_err();
        assert_eq!(path_error.code, ErrorCode::InvalidPath);
        let name_error = LeafName::parse("CON.txt").unwrap_err();
        assert_eq!(name_error.code, ErrorCode::InvalidName);
        assert_eq!(
            name_error.params.get("name").map(String::as_str),
            Some("CON.txt")
        );
    }
}
