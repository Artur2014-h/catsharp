//! Windows handle-based filesystem layer (`WinFs`).
//!
//! All workspace access is resolved relative to an opened directory handle
//! using `NtCreateFile` with `RootDirectory`; reparse points are never
//! followed. Ordinary string/canonicalize checks are never used for
//! authorisation. The module is Windows-only, matching cat#'s target platform.

use std::ffi::c_void;
use std::path::Path;
use std::ptr;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use specta::Type;
use windows::core::{PCWSTR, PWSTR};
use windows::Wdk::Foundation::OBJECT_ATTRIBUTES;
use windows::Wdk::Storage::FileSystem::{
    NtCreateFile, NtQueryDirectoryFile, NtSetInformationFile, FILE_CREATE, FILE_DIRECTORY_FILE,
    FILE_INFORMATION_CLASS, FILE_NON_DIRECTORY_FILE, FILE_OPEN, FILE_OPEN_REPARSE_POINT,
    FILE_SYNCHRONOUS_IO_NONALERT, NTCREATEFILE_CREATE_DISPOSITION, NTCREATEFILE_CREATE_OPTIONS,
};
use windows::Win32::Foundation::{
    CloseHandle, LocalFree, ERROR_SUCCESS, HANDLE, HLOCAL, NTSTATUS, OBJ_CASE_INSENSITIVE,
    OBJ_DONT_REPARSE, UNICODE_STRING,
};
use windows::Win32::Security::Authorization::{GetSecurityInfo, SetSecurityInfo, SE_FILE_OBJECT};
use windows::Win32::Security::{DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FlushFileBuffers, GetFileInformationByHandle, GetFinalPathNameByHandleW, ReadFile,
    WriteFile, BY_HANDLE_FILE_INFORMATION, FILE_ACCESS_RIGHTS, FILE_ATTRIBUTE_DIRECTORY,
    FILE_ATTRIBUTE_NORMAL, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAGS_AND_ATTRIBUTES,
    FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE, FILE_SHARE_MODE,
    FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::IO::IO_STATUS_BLOCK;
use windows::Win32::UI::Shell::{
    SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FO_DELETE,
    SHFILEOPSTRUCTW,
};

use crate::error::{AppError, ErrorCode};
use crate::path::{LeafName, RelPath};

/// Maximum document size accepted by read/save (Q-31: no partial loading).
pub const MAX_DOCUMENT_BYTES: u64 = 32 * 1024 * 1024;
/// Threshold above which the UI asks for confirmation before opening.
pub const LARGE_DOCUMENT_BYTES: u64 = 4 * 1024 * 1024;

const FILE_LIST_DIRECTORY: u32 = 0x0001;
const FILE_ADD_FILE: u32 = 0x0002;
const FILE_ADD_SUBDIRECTORY: u32 = 0x0004;
const FILE_TRAVERSE: u32 = 0x0020;
const FILE_READ_ATTRIBUTES: u32 = 0x0080;
const DELETE: u32 = 0x0001_0000;
const READ_CONTROL: u32 = 0x0002_0000;
const WRITE_DAC: u32 = 0x0004_0000;
const SYNCHRONIZE: u32 = 0x0010_0000;
const FILE_GENERIC_READ_MASK: u32 = 0x0012_0089;
const FILE_GENERIC_WRITE_MASK: u32 = 0x0012_0116;

// Directory handles deliberately avoid DELETE, WRITE_DAC, READ_CONTROL and
// FILE_DELETE_CHILD. The kernel's rename path opens the target directory
// relative to the `RootDirectory` handle with a restricted share mode; a
// directory handle carrying those "delete/security" access bits triggers a
// sharing violation. All needed directory operations are covered below.
const DIR_ACCESS: u32 = FILE_LIST_DIRECTORY
    | FILE_ADD_FILE
    | FILE_ADD_SUBDIRECTORY
    | FILE_TRAVERSE
    | FILE_READ_ATTRIBUTES
    | SYNCHRONIZE;

const SHARE_ALL: u32 = FILE_SHARE_READ.0 | FILE_SHARE_WRITE.0 | FILE_SHARE_DELETE.0;
const SHARE_READ_DELETE: u32 = FILE_SHARE_READ.0 | FILE_SHARE_DELETE.0;

const STATUS_NO_MORE_FILES: u32 = 0x8000_0006;
const STATUS_NO_SUCH_FILE: u32 = 0xC000_000F;

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(1);

/// Owned Windows kernel handle. File/directory handles are safe to use from
/// different threads (blocking worker threads); closing is done in `Drop`.
pub struct OwnedHandle {
    handle: HANDLE,
}

unsafe impl Send for OwnedHandle {}
unsafe impl Sync for OwnedHandle {}

impl OwnedHandle {
    fn new(handle: HANDLE) -> Option<Self> {
        if handle.0.is_null() || handle.0 == (-1isize as *mut c_void) {
            None
        } else {
            Some(Self { handle })
        }
    }

    pub(crate) fn raw(&self) -> HANDLE {
        self.handle
    }
}

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        if !self.handle.0.is_null() {
            unsafe {
                let _ = CloseHandle(self.handle);
            }
        }
    }
}

/// Persisted file identity/stamp. The stamp is always computed by the backend
/// from the opened handle, never accepted from the frontend as authority.
///
/// `size` and `mtime_ms` are JS-safe integers represented as `f64` on the IPC
/// boundary (Specta forbids 64-bit integers to avoid BigInt/precision loss).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileStamp {
    pub file_id: String,
    #[specta(type = specta_typescript::Number)]
    pub size: f64,
    #[specta(type = specta_typescript::Number)]
    pub mtime_ms: f64,
    pub sha256: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
pub enum TextEncoding {
    #[default]
    #[serde(rename = "utf8")]
    Utf8,
    #[serde(rename = "utf8-bom")]
    Utf8Bom,
    #[serde(rename = "utf16le")]
    Utf16Le,
    #[serde(rename = "utf16be")]
    Utf16Be,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(rename_all = "lowercase")]
pub enum LineEnding {
    #[default]
    Lf,
    Crlf,
}

#[derive(Debug, Clone)]
pub struct WinDirEntry {
    pub name: LeafName,
    pub is_dir: bool,
    pub is_reparse: bool,
    pub size: u64,
}

#[derive(Debug, Clone)]
pub struct WinEntryInfo {
    pub is_dir: bool,
    pub is_reparse: bool,
    pub is_read_only: bool,
    pub size: u64,
    pub mtime_ms: i64,
    pub file_id: String,
    pub sha256: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ReadText {
    pub text: String,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    pub stamp: FileStamp,
    pub read_only: bool,
}

#[derive(Debug, Clone)]
pub struct SavedText {
    pub stamp: FileStamp,
    pub bytes_written: u64,
    pub read_only: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum StampStatus {
    Unchanged,
    Changed,
    Missing,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CreateKind {
    File,
    Directory,
}

#[derive(Debug, Clone)]
struct HandleInfo {
    attributes: u32,
    size: u64,
    mtime_ms: i64,
    file_id: String,
}

impl HandleInfo {
    fn is_dir(&self) -> bool {
        self.attributes & FILE_ATTRIBUTE_DIRECTORY.0 != 0
    }
    fn is_reparse(&self) -> bool {
        self.attributes & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0
    }
    fn is_read_only(&self) -> bool {
        self.attributes & 0x1 != 0
    }
}

/// Opens the user-selected directory as the workspace root handle.
pub fn open_root(path: &Path) -> Result<OwnedHandle, AppError> {
    let wide = absolute_extended_path(path)?;
    let handle = unsafe {
        CreateFileW(
            PCWSTR(wide.as_ptr()),
            DIR_ACCESS,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            None,
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            None,
        )
    }
    .map_err(|error| map_win32(error, "failed to open workspace root"))?;
    let owned = OwnedHandle::new(handle).ok_or_else(|| {
        AppError::system_logged(
            ErrorCode::FsIo,
            "CreateFileW returned an invalid root handle",
            "invalid handle",
        )
    })?;
    let info = handle_info(&owned, "workspace root")?;
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if !info.is_dir() {
        return Err(AppError::user(ErrorCode::NotADirectory));
    }
    Ok(owned)
}

/// Opens the parent directory of an explicitly picked external file. The
/// returned handle + validated leaf are the capability for that file.
pub fn open_external_parent(path: &Path) -> Result<(OwnedHandle, LeafName, String), AppError> {
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| {
            AppError::user(ErrorCode::InvalidName)
                .with_param("reason", "file name is not valid Unicode")
        })?;
    let leaf = LeafName::parse(name)?;
    let parent_path = path.parent().ok_or_else(|| {
        AppError::user(ErrorCode::InvalidPath).with_param("reason", "file has no parent directory")
    })?;
    let parent = open_root(parent_path)?;
    let display = path.to_string_lossy().into_owned();
    Ok((parent, leaf, display))
}

/// Human-friendly path for display only (never used for authorisation).
pub fn display_path(handle: &OwnedHandle) -> Result<String, AppError> {
    final_path(handle)
}

fn final_path(handle: &OwnedHandle) -> Result<String, AppError> {
    let mut buffer = vec![0u16; 512];
    loop {
        let len = unsafe {
            GetFinalPathNameByHandleW(
                handle.raw(),
                &mut buffer,
                windows::Win32::Storage::FileSystem::FILE_NAME_NORMALIZED,
            )
        };
        if len == 0 {
            return Err(map_last_win32("failed to resolve final path"));
        }
        let needed = len as usize;
        if needed <= buffer.len() {
            let text = String::from_utf16_lossy(&buffer[..needed]);
            return Ok(strip_extended_prefix(&text));
        }
        buffer.resize(needed + 1, 0);
    }
}

fn strip_extended_prefix(path: &str) -> String {
    if let Some(rest) = path.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = path.strip_prefix(r"\\?\") {
        rest.to_owned()
    } else {
        path.to_owned()
    }
}

/// Converts an absolute path to an extended-length Win32 path. Device paths
/// (`\\.\...`) are rejected; UNC and already-extended paths are supported.
fn absolute_extended_path(path: &Path) -> Result<Vec<u16>, AppError> {
    use std::os::windows::ffi::OsStrExt;
    let absolute = std::path::absolute(path).map_err(|error| {
        AppError::system_logged(
            ErrorCode::InvalidPath,
            "failed to resolve absolute path",
            error,
        )
    })?;
    let wide: Vec<u16> = absolute.as_os_str().encode_wide().collect();
    let raw = String::from_utf16_lossy(&wide);
    if raw.starts_with(r"\\.\") || raw.starts_with(r"\\?\GLOBALROOT") {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "device paths are not allowed"));
    }
    let mut out: Vec<u16> = Vec::with_capacity(wide.len() + 8);
    if raw.starts_with(r"\\?\") {
        out.extend(wide);
    } else if raw.starts_with(r"\\") {
        out.extend(r"\\?\UNC\".encode_utf16());
        out.extend(wide.into_iter().skip(2));
    } else {
        out.extend(r"\\?\".encode_utf16());
        out.extend(wide);
    }
    out.push(0);
    Ok(out)
}

fn open_dir_component(parent: &OwnedHandle, leaf: &LeafName) -> Result<OwnedHandle, AppError> {
    let handle = nt_open_relative(
        parent,
        leaf,
        FILE_ACCESS_RIGHTS(DIR_ACCESS),
        FILE_SHARE_MODE(SHARE_ALL),
        FILE_OPEN,
        NTCREATEFILE_CREATE_OPTIONS(
            FILE_DIRECTORY_FILE.0 | FILE_SYNCHRONOUS_IO_NONALERT.0 | FILE_OPEN_REPARSE_POINT.0,
        ),
        FILE_ATTRIBUTE_NORMAL.0,
    )?;
    let info = handle_info(&handle, "opened directory")?;
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if !info.is_dir() {
        return Err(AppError::user(ErrorCode::NotADirectory));
    }
    Ok(handle)
}

/// Walks the directory chain with a closure so the root handle can be used
/// directly without duplicating it. The closure receives the resolved
/// directory handle (root or child).
pub fn with_dir<T>(
    root: &OwnedHandle,
    rel: &RelPath,
    f: impl FnOnce(&OwnedHandle) -> Result<T, AppError>,
) -> Result<T, AppError> {
    if rel.is_root() {
        return f(root);
    }
    let mut current: Option<OwnedHandle> = None;
    for component in rel.components() {
        let parent = current.as_ref().unwrap_or(root);
        current = Some(open_dir_component(parent, component)?);
    }
    f(current.as_ref().expect("non-root path has a handle"))
}

/// Resolves the parent directory and leaf name for a non-root path.
pub fn resolve_parent(
    root: &OwnedHandle,
    rel: &RelPath,
) -> Result<(OwnedHandle, LeafName), AppError> {
    let (parent_rel, leaf) = rel.parent_and_leaf().ok_or_else(|| {
        AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "workspace root is not a file path")
    })?;
    let parent = with_dir(root, &parent_rel, duplicate_handle)?;
    Ok((parent, leaf))
}

pub(crate) fn duplicate_handle(dir: &OwnedHandle) -> Result<OwnedHandle, AppError> {
    use windows::Win32::Foundation::DuplicateHandle;
    use windows::Win32::System::Threading::GetCurrentProcess;
    let mut target = HANDLE::default();
    unsafe {
        DuplicateHandle(
            GetCurrentProcess(),
            dir.raw(),
            GetCurrentProcess(),
            &mut target,
            0,
            false,
            windows::Win32::Foundation::DUPLICATE_SAME_ACCESS,
        )
    }
    .map_err(|error| map_win32(error, "failed to duplicate directory handle"))?;
    OwnedHandle::new(target).ok_or_else(|| {
        AppError::system_logged(
            ErrorCode::FsIo,
            "DuplicateHandle returned invalid handle",
            "invalid handle",
        )
    })
}

/// Lists a directory relative to the workspace root.
pub fn list_dir(root: &OwnedHandle, rel: &RelPath) -> Result<Vec<WinDirEntry>, AppError> {
    with_dir(root, rel, list_dir_handle)
}

pub fn list_dir_handle(dir: &OwnedHandle) -> Result<Vec<WinDirEntry>, AppError> {
    let mut entries = Vec::new();
    let mut buffer: Vec<u64> = vec![0; 8192]; // 64 KiB, 8-byte aligned
    let byte_len = (buffer.len() * std::mem::size_of::<u64>()) as u32;
    let mut restart = true;

    loop {
        let mut iosb = IO_STATUS_BLOCK::default();
        let status = unsafe {
            NtQueryDirectoryFile(
                dir.raw(),
                None,
                None,
                None,
                &mut iosb,
                buffer.as_mut_ptr() as *mut c_void,
                byte_len,
                FILE_INFORMATION_CLASS(1), // FileDirectoryInformation
                false,
                None,
                restart,
            )
        };
        restart = false;
        let raw = status.0 as u32;
        if raw == STATUS_NO_MORE_FILES || raw == STATUS_NO_SUCH_FILE {
            break;
        }
        if status.0 < 0 {
            return Err(map_ntstatus(status, "failed to enumerate directory"));
        }
        let used = iosb.Information.min(buffer.len() * 8);
        let bytes = unsafe { std::slice::from_raw_parts(buffer.as_ptr() as *const u8, used) };
        parse_directory_buffer(bytes, &mut entries)?;
        if used == 0 {
            break;
        }
    }

    entries.sort_by(|a, b| {
        a.name
            .as_str()
            .to_lowercase()
            .cmp(&b.name.as_str().to_lowercase())
    });
    Ok(entries)
}

fn parse_directory_buffer(bytes: &[u8], entries: &mut Vec<WinDirEntry>) -> Result<(), AppError> {
    let mut offset = 0usize;
    while offset + 64 <= bytes.len() {
        let next = u32::from_ne_bytes(bytes[offset..offset + 4].try_into().unwrap()) as usize;
        let attributes = u32::from_ne_bytes(bytes[offset + 56..offset + 60].try_into().unwrap());
        let name_len =
            u32::from_ne_bytes(bytes[offset + 60..offset + 64].try_into().unwrap()) as usize;
        let name_start = offset + 64;
        let name_end = name_start.saturating_add(name_len);
        if name_end > bytes.len() || !name_len.is_multiple_of(2) {
            return Err(AppError::system_logged(
                ErrorCode::FsIo,
                "invalid directory entry buffer",
                "name length out of bounds",
            ));
        }
        let name_units: Vec<u16> = bytes[name_start..name_end]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| u16::from_ne_bytes(*pair))
            .collect();
        if let Ok(name) = String::from_utf16(&name_units) {
            if name != "." && name != ".." {
                if let Ok(leaf) = LeafName::parse(&name) {
                    let size =
                        u64::from_ne_bytes(bytes[offset + 40..offset + 48].try_into().unwrap());
                    entries.push(WinDirEntry {
                        name: leaf,
                        is_dir: attributes & FILE_ATTRIBUTE_DIRECTORY.0 != 0,
                        is_reparse: attributes & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0,
                        size,
                    });
                }
            }
        }
        if next == 0 {
            break;
        }
        offset = offset.checked_add(next).ok_or_else(|| {
            AppError::system_logged(ErrorCode::FsIo, "invalid directory offset", "overflow")
        })?;
    }
    Ok(())
}

/// Stats an entry relative to the workspace root.
pub fn stat(root: &OwnedHandle, rel: &RelPath) -> Result<WinEntryInfo, AppError> {
    with_dir(root, rel, |dir| {
        let info = handle_info(dir, "stat directory")?;
        entry_info(dir, &info, false)
    })
    .or_else(|_| {
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::InvalidPath)
                .with_param("reason", "cannot stat root as file"));
        }
        let (parent, leaf) = resolve_parent(root, rel)?;
        stat_at(&parent, &leaf)
    })
}

pub fn stat_at(parent: &OwnedHandle, leaf: &LeafName) -> Result<WinEntryInfo, AppError> {
    let handle = open_any(parent, leaf, FILE_READ_ATTRIBUTES | SYNCHRONIZE, SHARE_ALL)?;
    let info = handle_info(&handle, "stat entry")?;
    if info.is_reparse() {
        return Ok(WinEntryInfo {
            is_dir: info.is_dir(),
            is_reparse: true,
            is_read_only: info.is_read_only(),
            size: info.size,
            mtime_ms: info.mtime_ms,
            file_id: info.file_id,
            sha256: None,
        });
    }
    entry_info(&handle, &info, false)
}

fn entry_info(
    handle: &OwnedHandle,
    info: &HandleInfo,
    hash: bool,
) -> Result<WinEntryInfo, AppError> {
    let sha256 = if hash && !info.is_dir() {
        Some(hash_handle(handle)?)
    } else {
        None
    };
    Ok(WinEntryInfo {
        is_dir: info.is_dir(),
        is_reparse: info.is_reparse(),
        is_read_only: info.is_read_only(),
        size: info.size,
        mtime_ms: info.mtime_ms,
        file_id: info.file_id.clone(),
        sha256,
    })
}

pub fn open_file_for_read(parent: &OwnedHandle, leaf: &LeafName) -> Result<OwnedHandle, AppError> {
    let handle = open_any(
        parent,
        leaf,
        FILE_GENERIC_READ_MASK | READ_CONTROL | SYNCHRONIZE,
        SHARE_ALL,
    )?;
    let info = handle_info(&handle, "open file for read")?;
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if info.is_dir() {
        return Err(AppError::user(ErrorCode::IsDirectory));
    }
    Ok(handle)
}

/// Reads and decodes a text file relative to a parent directory handle.
pub fn read_text_at(parent: &OwnedHandle, leaf: &LeafName) -> Result<ReadText, AppError> {
    let handle = open_file_for_read(parent, leaf)?;
    let info = handle_info(&handle, "read text metadata")?;
    if info.is_dir() {
        return Err(AppError::user(ErrorCode::IsDirectory));
    }
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if info.size > MAX_DOCUMENT_BYTES {
        return Err(AppError::user(ErrorCode::FileTooLarge)
            .with_param("size", info.size.to_string())
            .with_param("limit", MAX_DOCUMENT_BYTES.to_string()));
    }
    let bytes = read_handle_bytes(&handle, MAX_DOCUMENT_BYTES)?;
    let (text, encoding, eol) = decode_text(&bytes)?;
    let sha256 = sha256_hex(&bytes);
    let read_only = info.is_read_only();
    Ok(ReadText {
        text,
        encoding,
        eol,
        stamp: FileStamp {
            file_id: info.file_id,
            size: info.size as f64,
            mtime_ms: info.mtime_ms as f64,
            sha256,
        },
        read_only,
    })
}

pub fn read_text(root: &OwnedHandle, rel: &RelPath) -> Result<ReadText, AppError> {
    if rel.is_root() {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "workspace root is a directory"));
    }
    let (parent, leaf) = resolve_parent(root, rel)?;
    read_text_at(&parent, &leaf)
}

/// Reads and decodes a text file for project search without computing its
/// hash. Files larger than `max_bytes` are rejected before reading; reparse
/// points and directories are rejected by the handle-relative open path.
pub fn read_text_limited(
    root: &OwnedHandle,
    rel: &RelPath,
    max_bytes: u64,
) -> Result<String, AppError> {
    if rel.is_root() {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "workspace root is a directory"));
    }
    let (parent, leaf) = resolve_parent(root, rel)?;
    let handle = open_file_for_read(&parent, &leaf)?;
    let info = handle_info(&handle, "read search text metadata")?;
    if info.is_dir() {
        return Err(AppError::user(ErrorCode::IsDirectory));
    }
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if info.size > max_bytes {
        return Err(
            AppError::user(ErrorCode::FileTooLarge).with_param("limit", max_bytes.to_string())
        );
    }
    let bytes = read_handle_bytes(&handle, max_bytes)?;
    let (text, _, _) = decode_text(&bytes)?;
    Ok(text)
}

/// Reads a small binary asset relative to a base directory (used by `cat-asset`).
pub fn read_asset_at(
    parent: &OwnedHandle,
    rel: &RelPath,
    max_bytes: u64,
) -> Result<Vec<u8>, AppError> {
    if rel.is_root() {
        return Err(
            AppError::user(ErrorCode::InvalidPath).with_param("reason", "asset path is empty")
        );
    }
    let (asset_parent, leaf) = {
        let (p_rel, leaf) = rel.parent_and_leaf().ok_or_else(|| {
            AppError::user(ErrorCode::InvalidPath).with_param("reason", "asset path is empty")
        })?;
        let p = with_dir(parent, &p_rel, duplicate_handle)?;
        (p, leaf)
    };
    let handle = open_file_for_read(&asset_parent, &leaf)?;
    let info = handle_info(&handle, "read asset metadata")?;
    if info.is_dir() {
        return Err(AppError::user(ErrorCode::IsDirectory));
    }
    if info.size > max_bytes {
        return Err(AppError::user(ErrorCode::FileTooLarge));
    }
    read_handle_bytes(&handle, max_bytes)
}

pub fn check_stamp_at(parent: &OwnedHandle, leaf: &LeafName, expected: &FileStamp) -> StampStatus {
    let handle = match open_file_for_read(parent, leaf) {
        Ok(handle) => handle,
        Err(error) if error.code == ErrorCode::NotFound => return StampStatus::Missing,
        Err(_) => return StampStatus::Changed,
    };
    let Ok(info) = handle_info(&handle, "check stamp") else {
        return StampStatus::Changed;
    };
    if info.file_id != expected.file_id || info.is_reparse() || info.is_dir() {
        return StampStatus::Changed;
    }
    match hash_handle(&handle) {
        Ok(hash) if hash == expected.sha256 => StampStatus::Unchanged,
        _ => StampStatus::Changed,
    }
}

/// Detects whether the first 8 KiB of a file contain a NUL byte (binary heuristic).
pub fn probe_binary_at(parent: &OwnedHandle, leaf: &LeafName) -> Result<bool, AppError> {
    let handle = open_file_for_read(parent, leaf)?;
    let mut buffer = vec![0u8; 8192];
    let mut read = 0u32;
    unsafe { ReadFile(handle.raw(), Some(&mut buffer), Some(&mut read), None) }
        .map_err(|error| map_win32(error, "probe binary content"))?;
    Ok(buffer[..read as usize].contains(&0))
}

/// Reads a raster asset relative to a workspace-relative base directory.
pub fn read_asset_under_root(
    root: &OwnedHandle,
    base_rel: &RelPath,
    asset_rel: &RelPath,
    max_bytes: u64,
) -> Result<Vec<u8>, AppError> {
    with_dir(root, base_rel, |base| {
        read_asset_at(base, asset_rel, max_bytes)
    })
}

/// Creates an empty file or directory relative to `parent_rel`.
pub fn create_entry(
    root: &OwnedHandle,
    parent_rel: &RelPath,
    name: &LeafName,
    kind: CreateKind,
) -> Result<(RelPath, WinEntryInfo), AppError> {
    with_dir(root, parent_rel, |parent| {
        let (access, options, attrs, disposition) = match kind {
            CreateKind::File => (
                FILE_GENERIC_WRITE_MASK | FILE_READ_ATTRIBUTES | DELETE | SYNCHRONIZE,
                FILE_NON_DIRECTORY_FILE.0 | FILE_SYNCHRONOUS_IO_NONALERT.0,
                FILE_ATTRIBUTE_NORMAL.0,
                FILE_CREATE,
            ),
            CreateKind::Directory => (
                DIR_ACCESS,
                FILE_DIRECTORY_FILE.0 | FILE_SYNCHRONOUS_IO_NONALERT.0,
                FILE_ATTRIBUTE_DIRECTORY.0,
                FILE_CREATE,
            ),
        };
        let handle = nt_open_relative(
            parent,
            name,
            FILE_ACCESS_RIGHTS(access),
            FILE_SHARE_MODE(0),
            disposition,
            NTCREATEFILE_CREATE_OPTIONS(options),
            attrs,
        )?;
        let info = handle_info(&handle, "created entry")?;
        Ok((
            parent_rel.join_leaf(name),
            entry_info(&handle, &info, false)?,
        ))
    })
}

/// Renames a workspace entry in place.
pub fn rename_entry(
    root: &OwnedHandle,
    rel: &RelPath,
    new_name: &LeafName,
) -> Result<(RelPath, WinEntryInfo), AppError> {
    let (parent, old_leaf) = resolve_parent(root, rel)?;
    rename_relative(&parent, &old_leaf, &parent, new_name, false)?;
    let parent_rel = rel.parent_and_leaf().map(|(p, _)| p).unwrap_or_default();
    let new_rel = parent_rel.join_leaf(new_name);
    let info = stat_at(&parent, new_name)?;
    Ok((new_rel, info))
}

fn rename_relative(
    src_parent: &OwnedHandle,
    src_leaf: &LeafName,
    dest_parent: &OwnedHandle,
    dest_leaf: &LeafName,
    replace: bool,
) -> Result<(), AppError> {
    let source = open_any(
        src_parent,
        src_leaf,
        DELETE | FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        SHARE_ALL,
    )?;
    let info = handle_info(&source, "rename source")?;
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    // Check for an existing destination explicitly to return ALREADY_EXISTS.
    if !replace && stat_at(dest_parent, dest_leaf).is_ok() {
        return Err(AppError::user(ErrorCode::AlreadyExists));
    }
    set_rename(&source, dest_parent, dest_leaf, replace)
}

fn set_rename(
    source: &OwnedHandle,
    dest_parent: &OwnedHandle,
    dest_leaf: &LeafName,
    replace: bool,
) -> Result<(), AppError> {
    let name: Vec<u16> = dest_leaf.as_wide();
    let ptr_size = std::mem::size_of::<usize>();
    let root_offset = ptr_size;
    let len_offset = ptr_size * 2;
    let name_offset = len_offset + 4;
    // The kernel requires the buffer to be at least `sizeof(FILE_RENAME_INFORMATION)`
    // plus the name bytes (the struct includes one padding WCHAR).
    let name_bytes = name.len() * 2;
    let buffer_len = (name_offset + name_bytes).max(
        std::mem::size_of::<windows::Wdk::Storage::FileSystem::FILE_RENAME_INFORMATION>()
            + name_bytes,
    );
    let mut buffer = vec![0u8; buffer_len];
    // FileRenameInformationEx (65): `FILE_RENAME_REPLACE_IF_EXISTS` (0x1)
    // plus `FILE_RENAME_POSIX_SEMANTICS` (0x2) so an existing target that is
    // still open (the held verification handle) can be atomically replaced.
    let flags: u32 = if replace { 0x3 } else { 0 };
    buffer[0..4].copy_from_slice(&flags.to_ne_bytes());
    let root_value = dest_parent.raw().0 as usize;
    buffer[root_offset..root_offset + ptr_size].copy_from_slice(&root_value.to_ne_bytes());
    buffer[len_offset..len_offset + 4].copy_from_slice(&(name_bytes as u32).to_ne_bytes());
    for (index, unit) in name.iter().enumerate() {
        buffer[name_offset + index * 2..name_offset + index * 2 + 2]
            .copy_from_slice(&unit.to_ne_bytes());
    }
    let mut iosb = IO_STATUS_BLOCK::default();
    let status = unsafe {
        NtSetInformationFile(
            source.raw(),
            &mut iosb,
            buffer.as_ptr() as *const c_void,
            buffer.len() as u32,
            windows::Wdk::Storage::FileSystem::FileRenameInformationEx,
        )
    };
    if status.0 < 0 {
        return Err(map_ntstatus(status, "rename entry"));
    }
    Ok(())
}

/// Moves an entry to another directory inside the workspace (same volume).
pub fn move_entry(
    root: &OwnedHandle,
    src_rel: &RelPath,
    dest_dir_rel: &RelPath,
) -> Result<(RelPath, WinEntryInfo), AppError> {
    if src_rel.is_root() {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "cannot move workspace root"));
    }
    let (src_parent, leaf) = resolve_parent(root, src_rel)?;
    let info = stat_at(&src_parent, &leaf)?;
    if info.is_reparse {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if info.is_dir && dest_dir_rel.starts_with(src_rel) {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "cannot move a folder into itself"));
    }
    let new_rel = dest_dir_rel.join_leaf(&leaf);
    if stat_at_path(root, &new_rel).is_ok() {
        return Err(AppError::user(ErrorCode::AlreadyExists));
    }
    let src_handle = open_any(
        &src_parent,
        &leaf,
        DELETE | FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        SHARE_ALL,
    )?;
    if handle_info(&src_handle, "move source")?.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    with_dir(root, dest_dir_rel, |dest_parent| {
        set_rename(&src_handle, dest_parent, &leaf, false)?;
        let new_info = stat_at(dest_parent, &leaf)?;
        Ok((new_rel.clone(), new_info))
    })
}

fn stat_at_path(root: &OwnedHandle, rel: &RelPath) -> Result<WinEntryInfo, AppError> {
    if rel.is_root() {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "workspace root is a directory"));
    }
    let (parent, leaf) = resolve_parent(root, rel)?;
    stat_at(&parent, &leaf)
}

/// Recursively copies an entry into a destination directory inside the workspace.
pub fn copy_entry(
    root: &OwnedHandle,
    src_rel: &RelPath,
    dest_dir_rel: &RelPath,
) -> Result<(RelPath, WinEntryInfo), AppError> {
    if src_rel.is_root() {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "cannot copy workspace root"));
    }
    let (src_parent, leaf) = resolve_parent(root, src_rel)?;
    let source_info = stat_at(&src_parent, &leaf)?;
    if source_info.is_reparse {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if source_info.is_dir && dest_dir_rel.starts_with(src_rel) {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "cannot copy a folder into itself"));
    }
    let new_rel = dest_dir_rel.join_leaf(&leaf);
    with_dir(root, dest_dir_rel, |dest_parent| {
        if stat_at(dest_parent, &leaf).is_ok() {
            return Err(AppError::user(ErrorCode::AlreadyExists));
        }
        copy_tree(&src_parent, &leaf, dest_parent)?;
        let info = stat_at(dest_parent, &leaf)?;
        Ok((new_rel.clone(), info))
    })
}

fn copy_tree(
    src_parent: &OwnedHandle,
    src_leaf: &LeafName,
    dest_parent: &OwnedHandle,
) -> Result<(), AppError> {
    let src = open_any(
        src_parent,
        src_leaf,
        FILE_GENERIC_READ_MASK | READ_CONTROL | SYNCHRONIZE,
        SHARE_ALL,
    )?;
    let info = handle_info(&src, "copy source")?;
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if info.is_dir() {
        let dest = nt_open_relative(
            dest_parent,
            src_leaf,
            FILE_ACCESS_RIGHTS(DIR_ACCESS),
            FILE_SHARE_MODE(0),
            FILE_CREATE,
            NTCREATEFILE_CREATE_OPTIONS(FILE_DIRECTORY_FILE.0 | FILE_SYNCHRONOUS_IO_NONALERT.0),
            FILE_ATTRIBUTE_DIRECTORY.0,
        )?;
        let children = list_dir_handle(&src)?;
        for child in children {
            if child.is_reparse {
                return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
            }
            copy_tree(&src, &child.name, &dest)?;
        }
        return Ok(());
    }

    let dest = nt_open_relative(
        dest_parent,
        src_leaf,
        FILE_ACCESS_RIGHTS(FILE_GENERIC_WRITE_MASK | DELETE | SYNCHRONIZE),
        FILE_SHARE_MODE(0),
        FILE_CREATE,
        NTCREATEFILE_CREATE_OPTIONS(FILE_NON_DIRECTORY_FILE.0 | FILE_SYNCHRONOUS_IO_NONALERT.0),
        FILE_ATTRIBUTE_NORMAL.0,
    )?;
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let mut read = 0u32;
        unsafe { ReadFile(src.raw(), Some(&mut buffer), Some(&mut read), None) }
            .map_err(|error| map_win32(error, "failed to read during copy"))?;
        if read == 0 {
            break;
        }
        let mut written = 0u32;
        unsafe {
            WriteFile(
                dest.raw(),
                Some(&buffer[..read as usize]),
                Some(&mut written),
                None,
            )
        }
        .map_err(|error| map_win32(error, "failed to write during copy"))?;
        if written != read {
            return Err(AppError::system_logged(
                ErrorCode::FsIo,
                "short write during copy",
                "incomplete write",
            ));
        }
    }
    unsafe { FlushFileBuffers(dest.raw()) }
        .map_err(|error| map_win32(error, "failed to flush copied file"))?;
    Ok(())
}

/// Deletes a workspace entry by moving it to the Windows Recycle Bin.
pub fn delete_entry(root: &OwnedHandle, rel: &RelPath) -> Result<(), AppError> {
    if rel.is_root() {
        return Err(AppError::user(ErrorCode::InvalidPath)
            .with_param("reason", "cannot delete workspace root"));
    }
    let (parent, leaf) = resolve_parent(root, rel)?;
    let handle = open_any(
        &parent,
        &leaf,
        DELETE | FILE_READ_ATTRIBUTES | READ_CONTROL | SYNCHRONIZE,
        SHARE_ALL,
    )?;
    let info = handle_info(&handle, "delete target")?;
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    let full_path = final_path(&handle)?;
    drop(handle);
    recycle_path(&full_path)
}

fn recycle_path(path: &str) -> Result<(), AppError> {
    use std::os::windows::ffi::OsStrExt;
    let mut wide: Vec<u16> = std::path::Path::new(path)
        .as_os_str()
        .encode_wide()
        .collect();
    // `SHFILEOPSTRUCTW` paths are double-NUL terminated.
    wide.push(0);
    wide.push(0);
    let mut operation = SHFILEOPSTRUCTW {
        hwnd: windows::Win32::Foundation::HWND::default(),
        wFunc: FO_DELETE,
        pFrom: PCWSTR(wide.as_ptr()),
        pTo: PCWSTR::null(),
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT).0 as u16,
        fAnyOperationsAborted: windows::core::BOOL(0),
        hNameMappings: ptr::null_mut(),
        lpszProgressTitle: PCWSTR::null(),
    };
    let result = unsafe { SHFileOperationW(&mut operation) };
    if result != 0 || operation.fAnyOperationsAborted.as_bool() {
        return Err(AppError::system_logged(
            ErrorCode::TrashFailed,
            "failed to move entry to the Recycle Bin",
            result,
        ));
    }
    Ok(())
}

/// Saves text atomically to a file relative to a parent handle.
///
/// The target is verified against `expected` (identity + SHA-256) while being
/// held without write sharing, written to a temp file in the same directory,
/// flushed, and replaced with a handle-relative rename.
pub fn save_text_at(
    parent: &OwnedHandle,
    leaf: &LeafName,
    text: &str,
    encoding: TextEncoding,
    eol: LineEnding,
    expected: Option<&FileStamp>,
    force: bool,
) -> Result<SavedText, AppError> {
    let bytes = encode_text(text, encoding, eol)?;

    let mut target_handle: Option<OwnedHandle> = None;
    let mut target_dacl_source: Option<OwnedHandle> = None;

    let existing = match open_existing_for_save(parent, leaf) {
        Ok(handle) => Some(handle),
        Err(error)
            if error.code == ErrorCode::NotFound || error.code == ErrorCode::NotADirectory =>
        {
            None
        }
        Err(error) => return Err(error),
    };

    let replace_existing;
    if let Some(handle) = existing {
        let info = handle_info(&handle, "save target")?;
        if info.is_reparse() {
            return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
        }
        if info.is_dir() {
            return Err(AppError::user(ErrorCode::IsDirectory));
        }
        let current_hash = hash_handle(&handle)?;
        match expected {
            Some(expected) => {
                let changed = expected.file_id != info.file_id || expected.sha256 != current_hash;
                if changed && !force {
                    return Err(AppError::user(ErrorCode::DocumentChangedOnDisk));
                }
            }
            None => {
                if !force {
                    return Err(AppError::user(ErrorCode::AlreadyExists));
                }
            }
        }
        target_dacl_source = Some(duplicate_handle(&handle)?);
        target_handle = Some(handle);
        replace_existing = true;
    } else {
        match expected {
            Some(_) if !force => return Err(AppError::user(ErrorCode::DocumentChangedOnDisk)),
            _ => {}
        }
        replace_existing = false;
    }

    let (temp_handle, temp_leaf) = create_temp_file(parent)?;
    let write_result = (|| -> Result<(), AppError> {
        if let Some(source) = target_dacl_source.as_ref() {
            copy_dacl(source, &temp_handle)?;
        }
        write_all_handle(&temp_handle, &bytes)?;
        unsafe { FlushFileBuffers(temp_handle.raw()) }
            .map_err(|error| map_win32(error, "failed to flush temporary file"))?;
        set_rename(&temp_handle, parent, leaf, replace_existing)
    })();

    if let Err(error) = write_result {
        // Best effort cleanup; the original target has not been replaced.
        let _ = set_disposition_delete(&temp_handle);
        drop(temp_handle);
        let _ = delete_raw_leaf(parent, &temp_leaf);
        return Err(error);
    }

    drop(temp_handle);
    drop(target_handle);
    drop(target_dacl_source);

    let saved_handle = open_file_for_read(parent, leaf)?;
    let info = handle_info(&saved_handle, "verify saved file")?;
    if info.is_dir() || info.is_reparse() {
        return Err(AppError::system_logged(
            ErrorCode::FsIo,
            "saved target is not a regular file",
            "unexpected reparse/directory",
        ));
    }
    let sha256 = hash_handle(&saved_handle)?;
    let read_only = info.is_read_only();
    Ok(SavedText {
        stamp: FileStamp {
            file_id: info.file_id,
            size: info.size as f64,
            mtime_ms: info.mtime_ms as f64,
            sha256,
        },
        bytes_written: bytes.len() as u64,
        read_only,
    })
}

pub fn save_text(
    root: &OwnedHandle,
    rel: &RelPath,
    text: &str,
    encoding: TextEncoding,
    eol: LineEnding,
    expected: Option<&FileStamp>,
    force: bool,
) -> Result<SavedText, AppError> {
    let (parent, leaf) = resolve_parent(root, rel)?;
    save_text_at(&parent, &leaf, text, encoding, eol, expected, force)
}

fn open_existing_for_save(parent: &OwnedHandle, leaf: &LeafName) -> Result<OwnedHandle, AppError> {
    // No FILE_SHARE_WRITE: concurrent writers are locked out while we check
    // the hash and prepare the replacement. FILE_SHARE_DELETE allows our own
    // handle-relative replace while the old handle is still open.
    let handle = nt_open_relative(
        parent,
        leaf,
        FILE_ACCESS_RIGHTS(FILE_GENERIC_READ_MASK | READ_CONTROL | DELETE | SYNCHRONIZE),
        FILE_SHARE_MODE(SHARE_READ_DELETE),
        FILE_OPEN,
        NTCREATEFILE_CREATE_OPTIONS(
            FILE_NON_DIRECTORY_FILE.0 | FILE_SYNCHRONOUS_IO_NONALERT.0 | FILE_OPEN_REPARSE_POINT.0,
        ),
        FILE_ATTRIBUTE_NORMAL.0,
    )?;
    let info = handle_info(&handle, "open save target")?;
    if info.is_reparse() {
        return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
    }
    if info.is_dir() {
        return Err(AppError::user(ErrorCode::IsDirectory));
    }
    Ok(handle)
}

fn create_temp_file(parent: &OwnedHandle) -> Result<(OwnedHandle, LeafName), AppError> {
    for _ in 0..64 {
        let counter = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let name = format!(".cat-tmp-{}-{counter}", std::process::id());
        let leaf = LeafName::parse(&name).expect("generated temp name is valid");
        match nt_open_relative(
            parent,
            &leaf,
            FILE_ACCESS_RIGHTS(
                FILE_GENERIC_WRITE_MASK | DELETE | READ_CONTROL | WRITE_DAC | SYNCHRONIZE,
            ),
            FILE_SHARE_MODE(0),
            FILE_CREATE,
            NTCREATEFILE_CREATE_OPTIONS(FILE_NON_DIRECTORY_FILE.0 | FILE_SYNCHRONOUS_IO_NONALERT.0),
            FILE_ATTRIBUTE_NORMAL.0,
        ) {
            Ok(handle) => return Ok((handle, leaf)),
            Err(error) if error.code == ErrorCode::AlreadyExists => continue,
            Err(error) => return Err(error),
        }
    }
    Err(AppError::system_logged(
        ErrorCode::FsIo,
        "failed to allocate a unique temp file name",
        "exhausted attempts",
    ))
}

fn delete_raw_leaf(parent: &OwnedHandle, leaf: &LeafName) -> Result<(), AppError> {
    let handle = open_any(
        parent,
        leaf,
        DELETE | FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        SHARE_ALL,
    )?;
    set_disposition_delete(&handle)
}

fn set_disposition_delete(handle: &OwnedHandle) -> Result<(), AppError> {
    let mut buffer = [0u8; 16];
    buffer[0] = 1;
    let mut iosb = IO_STATUS_BLOCK::default();
    let status = unsafe {
        NtSetInformationFile(
            handle.raw(),
            &mut iosb,
            buffer.as_ptr() as *const c_void,
            buffer.len() as u32,
            FILE_INFORMATION_CLASS(13), // FileDispositionInformation
        )
    };
    if status.0 < 0 {
        return Err(map_ntstatus(status, "delete temporary file"));
    }
    Ok(())
}

fn copy_dacl(source: &OwnedHandle, dest: &OwnedHandle) -> Result<(), AppError> {
    unsafe {
        let mut dacl: *mut windows::Win32::Security::ACL = ptr::null_mut();
        let mut sd: *mut c_void = ptr::null_mut();
        let result = GetSecurityInfo(
            source.raw(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION,
            None,
            None,
            Some(&mut dacl),
            None,
            Some(&mut sd as *mut *mut c_void as *mut PSECURITY_DESCRIPTOR),
        );
        if result != ERROR_SUCCESS {
            return Err(map_win32_error(result, "failed to read target DACL"));
        }
        let set = SetSecurityInfo(
            dest.raw(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION,
            None,
            None,
            Some(dacl),
            None,
        );
        if !sd.is_null() {
            let _ = LocalFree(Some(HLOCAL(sd)));
        }
        if set != ERROR_SUCCESS {
            return Err(map_win32_error(
                set,
                "failed to apply target DACL to temporary file",
            ));
        }
    }
    Ok(())
}

fn open_any(
    parent: &OwnedHandle,
    leaf: &LeafName,
    desired: u32,
    share: u32,
) -> Result<OwnedHandle, AppError> {
    let base =
        NTCREATEFILE_CREATE_OPTIONS(FILE_SYNCHRONOUS_IO_NONALERT.0 | FILE_OPEN_REPARSE_POINT.0);
    match nt_open_relative(
        parent,
        leaf,
        FILE_ACCESS_RIGHTS(desired),
        FILE_SHARE_MODE(share),
        FILE_OPEN,
        base,
        0,
    ) {
        Ok(handle) => Ok(handle),
        Err(error) if error.code == ErrorCode::IsDirectory => nt_open_relative(
            parent,
            leaf,
            FILE_ACCESS_RIGHTS(desired),
            FILE_SHARE_MODE(share),
            FILE_OPEN,
            NTCREATEFILE_CREATE_OPTIONS(base.0 | FILE_DIRECTORY_FILE.0),
            FILE_ATTRIBUTE_DIRECTORY.0,
        ),
        Err(error) => Err(error),
    }
}

fn nt_open_relative(
    parent: &OwnedHandle,
    leaf: &LeafName,
    desired: FILE_ACCESS_RIGHTS,
    share: FILE_SHARE_MODE,
    disposition: NTCREATEFILE_CREATE_DISPOSITION,
    options: NTCREATEFILE_CREATE_OPTIONS,
    attributes: u32,
) -> Result<OwnedHandle, AppError> {
    let mut name = leaf.as_wide();
    let byte_len = (name.len() * 2) as u16;
    let unicode = UNICODE_STRING {
        Length: byte_len,
        MaximumLength: byte_len,
        Buffer: PWSTR(name.as_mut_ptr()),
    };
    let object = OBJECT_ATTRIBUTES {
        Length: std::mem::size_of::<OBJECT_ATTRIBUTES>() as u32,
        RootDirectory: parent.raw(),
        ObjectName: &unicode,
        Attributes: OBJ_CASE_INSENSITIVE | OBJ_DONT_REPARSE,
        SecurityDescriptor: ptr::null(),
        SecurityQualityOfService: ptr::null(),
    };
    let mut handle = HANDLE::default();
    let mut iosb = IO_STATUS_BLOCK::default();
    let status = unsafe {
        NtCreateFile(
            &mut handle,
            desired,
            &object,
            &mut iosb,
            None,
            FILE_FLAGS_AND_ATTRIBUTES(attributes),
            share,
            disposition,
            options,
            None,
            0,
        )
    };
    if status.0 < 0 {
        return Err(map_ntstatus(
            status,
            "open entry relative to directory handle",
        ));
    }
    OwnedHandle::new(handle).ok_or_else(|| {
        AppError::system_logged(
            ErrorCode::FsIo,
            "NtCreateFile returned an invalid handle",
            "invalid handle",
        )
    })
}

fn handle_info(handle: &OwnedHandle, context: &str) -> Result<HandleInfo, AppError> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    unsafe { GetFileInformationByHandle(handle.raw(), &mut info) }
        .map_err(|error| map_win32(error, context))?;
    let size = (u64::from(info.nFileSizeHigh) << 32) | u64::from(info.nFileSizeLow);
    let mtime_ms = filetime_to_ms(info.ftLastWriteTime);
    let file_id = format!(
        "{:08X}-{:08X}{:08X}",
        info.dwVolumeSerialNumber, info.nFileIndexHigh, info.nFileIndexLow
    );
    Ok(HandleInfo {
        attributes: info.dwFileAttributes,
        size,
        mtime_ms,
        file_id,
    })
}

fn filetime_to_ms(time: windows::Win32::Foundation::FILETIME) -> i64 {
    let ticks = ((time.dwHighDateTime as u64) << 32) | time.dwLowDateTime as u64;
    ((i128::from(ticks) - 116_444_736_000_000_000i128) / 10_000) as i64
}

fn read_handle_bytes(handle: &OwnedHandle, limit: u64) -> Result<Vec<u8>, AppError> {
    let mut out = Vec::new();
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let mut read = 0u32;
        unsafe { ReadFile(handle.raw(), Some(&mut buffer), Some(&mut read), None) }
            .map_err(|error| map_win32(error, "failed to read file"))?;
        if read == 0 {
            break;
        }
        if out.len() as u64 + u64::from(read) > limit {
            return Err(
                AppError::user(ErrorCode::FileTooLarge).with_param("limit", limit.to_string())
            );
        }
        out.extend_from_slice(&buffer[..read as usize]);
    }
    Ok(out)
}

fn hash_handle(handle: &OwnedHandle) -> Result<String, AppError> {
    use windows::Win32::Storage::FileSystem::SetFilePointerEx;
    use windows::Win32::Storage::FileSystem::FILE_BEGIN;
    unsafe { SetFilePointerEx(handle.raw(), 0, None, FILE_BEGIN) }
        .map_err(|error| map_win32(error, "failed to seek file for hashing"))?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let mut read = 0u32;
        unsafe { ReadFile(handle.raw(), Some(&mut buffer), Some(&mut read), None) }
            .map_err(|error| map_win32(error, "failed to read file for hashing"))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read as usize]);
    }
    Ok(hex_digest(hasher.finalize().as_slice()))
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex_digest(hasher.finalize().as_slice())
}

fn hex_digest(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{byte:02x}");
    }
    out
}

fn write_all_handle(handle: &OwnedHandle, bytes: &[u8]) -> Result<(), AppError> {
    let mut written_total = 0usize;
    while written_total < bytes.len() {
        let mut written = 0u32;
        let chunk = &bytes[written_total..];
        unsafe { WriteFile(handle.raw(), Some(chunk), Some(&mut written), None) }
            .map_err(|error| map_win32(error, "failed to write file"))?;
        if written == 0 {
            return Err(AppError::system_logged(
                ErrorCode::FsIo,
                "short write",
                "zero bytes written",
            ));
        }
        written_total += written as usize;
    }
    Ok(())
}

pub fn decode_text(bytes: &[u8]) -> Result<(String, TextEncoding, LineEnding), AppError> {
    let (text, encoding) = if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        let text = std::str::from_utf8(rest)
            .map_err(|_| AppError::user(ErrorCode::UnsupportedEncoding))?
            .to_owned();
        (text, TextEncoding::Utf8Bom)
    } else if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        (decode_utf16(rest, true)?, TextEncoding::Utf16Le)
    } else if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        (decode_utf16(rest, false)?, TextEncoding::Utf16Be)
    } else {
        if bytes.contains(&0) {
            return Err(AppError::user(ErrorCode::BinaryFile));
        }
        let text = std::str::from_utf8(bytes)
            .map_err(|_| AppError::user(ErrorCode::UnsupportedEncoding))?
            .to_owned();
        (text, TextEncoding::Utf8)
    };

    let eol = if text.contains("\r\n") {
        LineEnding::Crlf
    } else {
        LineEnding::Lf
    };
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    Ok((normalized, encoding, eol))
}

fn decode_utf16(bytes: &[u8], little_endian: bool) -> Result<String, AppError> {
    if !bytes.len().is_multiple_of(2) {
        return Err(AppError::user(ErrorCode::UnsupportedEncoding));
    }
    let units: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| {
            if little_endian {
                u16::from_le_bytes(*pair)
            } else {
                u16::from_be_bytes(*pair)
            }
        })
        .collect();
    String::from_utf16(&units).map_err(|_| AppError::user(ErrorCode::UnsupportedEncoding))
}

pub fn encode_text(
    text: &str,
    encoding: TextEncoding,
    eol: LineEnding,
) -> Result<Vec<u8>, AppError> {
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    let converted = match eol {
        LineEnding::Lf => normalized,
        LineEnding::Crlf => normalized.replace('\n', "\r\n"),
    };
    let bytes = match encoding {
        TextEncoding::Utf8 => converted.into_bytes(),
        TextEncoding::Utf8Bom => {
            let mut out = vec![0xEF, 0xBB, 0xBF];
            out.extend_from_slice(converted.as_bytes());
            out
        }
        TextEncoding::Utf16Le => {
            let mut out = vec![0xFF, 0xFE];
            for unit in converted.encode_utf16() {
                out.extend_from_slice(&unit.to_le_bytes());
            }
            out
        }
        TextEncoding::Utf16Be => {
            let mut out = vec![0xFE, 0xFF];
            for unit in converted.encode_utf16() {
                out.extend_from_slice(&unit.to_be_bytes());
            }
            out
        }
    };
    if bytes.len() as u64 > MAX_DOCUMENT_BYTES {
        return Err(AppError::user(ErrorCode::FileTooLarge)
            .with_param("limit", MAX_DOCUMENT_BYTES.to_string()));
    }
    Ok(bytes)
}

fn map_last_win32(context: &str) -> AppError {
    let error = unsafe { windows::Win32::Foundation::GetLastError() };
    map_win32_code(error.0, context, "windows file operation failed")
}

fn map_win32(error: windows::core::Error, context: &str) -> AppError {
    let hr = error.code().0 as u32;
    let win32 = if hr & 0xFFFF_0000 == 0x8007_0000 {
        hr & 0xFFFF
    } else {
        hr
    };
    map_win32_code(win32, context, &error.to_string())
}

fn map_win32_code(win32: u32, context: &str, detail: &str) -> AppError {
    let code = match win32 {
        2 | 3 => ErrorCode::NotFound,
        5 => ErrorCode::AccessDenied,
        15 | 17 => ErrorCode::CrossVolumeUnsupported,
        32 | 33 => ErrorCode::DocumentLocked,
        80 | 183 => ErrorCode::AlreadyExists,
        123 | 206 => ErrorCode::InvalidName,
        267 => ErrorCode::NotADirectory,
        _ => ErrorCode::FsIo,
    };
    tracing::warn!(win32, context, detail, "windows file operation failed");
    if code == ErrorCode::FsIo {
        AppError::system_logged(code, context, format!("Win32 error {win32}: {detail}"))
    } else {
        AppError::user(code).with_param("operation", context.to_owned())
    }
}

fn map_win32_error(error: windows::Win32::Foundation::WIN32_ERROR, context: &str) -> AppError {
    map_win32_code(error.0, context, "windows security API failed")
}

fn map_ntstatus(status: NTSTATUS, context: &str) -> AppError {
    let raw = status.0 as u32;
    let code = match raw {
        0xC000_0034 | 0xC000_003A | 0xC000_000F => ErrorCode::NotFound,
        0xC000_0035 => ErrorCode::AlreadyExists,
        0xC000_0022 | 0xC000_0121 | 0xC000_0056 => ErrorCode::AccessDenied,
        0xC000_0043 => ErrorCode::DocumentLocked,
        0xC000_0103 => ErrorCode::NotADirectory,
        0xC000_00BA => ErrorCode::IsDirectory,
        0xC000_050B => ErrorCode::ReparsePointUnsupported,
        0xC000_00D4 => ErrorCode::CrossVolumeUnsupported,
        0xC000_000D | 0xC000_0033 => ErrorCode::InvalidPath,
        _ => ErrorCode::FsIo,
    };
    tracing::warn!(
        raw = format!("{raw:#010X}"),
        context,
        "NT file operation failed"
    );
    let base = match code {
        ErrorCode::NotFound => AppError::user(code).with_param("operation", context.to_owned()),
        ErrorCode::AlreadyExists => {
            AppError::user(code).with_param("operation", context.to_owned())
        }
        ErrorCode::AccessDenied => AppError::user(code).with_param("operation", context.to_owned()),
        ErrorCode::DocumentLocked => {
            AppError::user(code).with_param("operation", context.to_owned())
        }
        ErrorCode::NotADirectory => {
            AppError::user(code).with_param("operation", context.to_owned())
        }
        ErrorCode::IsDirectory => AppError::user(code).with_param("operation", context.to_owned()),
        ErrorCode::ReparsePointUnsupported => {
            AppError::user(code).with_param("operation", context.to_owned())
        }
        ErrorCode::CrossVolumeUnsupported => {
            AppError::user(code).with_param("operation", context.to_owned())
        }
        ErrorCode::InvalidPath => AppError::user(code).with_param("operation", context.to_owned()),
        _ => AppError::system_logged(code, context, format!("NTSTATUS {raw:#010X}")),
    };
    base
}

// Path-string fallbacks are deliberately absent: every entry operation is
// resolved through a directory handle.
