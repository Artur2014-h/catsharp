import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import type { AppError } from "../../bindings";
import { IconButton } from "../../components/IconButton";
import {
  CloseFolderIcon,
  CopyIcon,
  DeleteIcon,
  MoveIcon,
  NewFileIcon,
  NewFolderIcon,
  OpenFileIcon,
  OpenFolderIcon,
  RefreshIcon,
  RenameIcon,
} from "../../components/icons";
import { Modal } from "../../components/Modal";
import { useToast } from "../../components/Toast";
import { useI18n } from "../../i18n";
import { toAppError } from "../../services/errors";
import * as fileService from "../../services/files";
import type { FsEntry, NewEntryKind, WorkspaceInfo } from "../../services/files";
import { computeExplorerGrid } from "./explorerToolbarLayout";

/** Serializable Explorer view state kept by Tool Views while switching. */
export type ExplorerViewState = {
  expanded: string[];
  selected: string | null;
  scrollTop: number;
};

export type FileTreeProps = {
  /** Workspace restored from the persisted session (SQLite), if any. */
  initialWorkspace?: WorkspaceInfo | null;
  /** Restored Explorer state from the session snapshot (applied once). */
  initialViewState?: ExplorerViewState | null;
  onViewStateChange?: (state: ExplorerViewState) => void;
  onOpenFile?: (relPath: string) => void | Promise<void>;
  onEntryRenamed?: (oldRel: string, newRel: string) => void;
  onEntryMoved?: (oldRel: string, newRel: string) => void;
  onEntryDeleted?: (relPath: string) => void;
  /** Runs before closing/switching the workspace; false cancels the action. */
  onBeforeWorkspaceClose?: () => boolean | Promise<boolean>;
  onWorkspaceClosed?: () => void;
  onWorkspaceReplaced?: () => void;
  /** Reports the workspace currently open in the explorer (picked, replaced or closed). */
  onWorkspaceChanged?: (workspace: WorkspaceInfo | null) => void;
};

type DirState =
  | { status: "loading"; entries: FsEntry[] }
  | { status: "loaded"; entries: FsEntry[] }
  | { status: "error"; entries: FsEntry[]; error: AppError };

type InputPurpose = "createFile" | "createDir" | "rename" | "copy" | "move";

type InputModal = {
  kind: "input";
  purpose: InputPurpose;
  title: string;
  label: string;
  confirmLabel: string;
  placeholder: string;
  value: string;
  target: FsEntry | null;
  parentDir: string;
  submitting: boolean;
  error: AppError | null;
};

type DeleteModal = {
  kind: "delete";
  entry: FsEntry;
  submitting: boolean;
  error: AppError | null;
};

type ModalState = InputModal | DeleteModal;

type TreeItem =
  | { type: "entry"; entry: FsEntry; depth: number }
  | {
      type: "status";
      dirRel: string;
      depth: number;
      state: "loading" | "empty" | "error";
      error: AppError | null;
    };

function userError(code: AppError["code"]): AppError {
  return { code, kind: "user", params: {} };
}

function parentDirOf(relPath: string): string {
  const index = relPath.lastIndexOf("/");
  return index > 0 ? relPath.slice(0, index) : "";
}

function pathKey(path: string): string {
  return path.toLowerCase();
}

function isPathInside(path: string, rel: string): boolean {
  const p = pathKey(path);
  const r = pathKey(rel);
  return p === r || p.startsWith(`${r}/`);
}

function rootNameOf(rootPath: string): string {
  const parts = rootPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? rootPath;
}

function indent(depth: number): CSSProperties {
  return { paddingLeft: `calc(var(--space-2) + ${depth} * 14px)` };
}

function buildItems(children: Record<string, DirState>, expanded: Set<string>): TreeItem[] {
  const items: TreeItem[] = [];

  const visitDir = (dirRel: string, depth: number) => {
    const state = children[dirRel];
    if (!state) {
      items.push({ type: "status", dirRel, depth, state: "loading", error: null });
      return;
    }
    if (state.status === "error") {
      items.push({ type: "status", dirRel, depth, state: "error", error: state.error });
      return;
    }
    if (state.entries.length === 0) {
      items.push({
        type: "status",
        dirRel,
        depth,
        state: state.status === "loading" ? "loading" : "empty",
        error: null,
      });
      return;
    }
    for (const entry of state.entries) {
      items.push({ type: "entry", entry, depth });
      if (entry.kind === "dir" && expanded.has(entry.relPath)) {
        visitDir(entry.relPath, depth + 1);
      }
    }
  };

  visitDir("", 0);
  return items;
}

/**
 * Lazy workspace file tree with roving-focus keyboard navigation, ARIA tree
 * semantics, localized states and confirmed file operations. All backend
 * calls use workspace-relative paths only.
 */
export function FileTree({
  initialWorkspace,
  initialViewState,
  onViewStateChange,
  onOpenFile,
  onEntryRenamed,
  onEntryMoved,
  onEntryDeleted,
  onBeforeWorkspaceClose,
  onWorkspaceClosed,
  onWorkspaceReplaced,
  onWorkspaceChanged,
}: FileTreeProps) {
  const { t, formatError: formatAppError } = useI18n();
  const toast = useToast();
  const inputId = useId();

  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [children, setChildren] = useState<Record<string, DirState>>({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [focusPath, setFocusPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const initialWorkspaceApplied = useRef(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const initialViewRef = useRef<ExplorerViewState | null>(initialViewState ?? null);
  const onViewStateChangeRef = useRef(onViewStateChange);
  onViewStateChangeRef.current = onViewStateChange;
  const scrollTopRef = useRef(initialViewState?.scrollTop ?? 0);
  const emitTimerRef = useRef<number | null>(null);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const restoreScrollPendingRef = useRef(false);
  const [explorerGrid, setExplorerGrid] = useState(() => computeExplorerGrid(244, 10));

  useLayoutEffect(() => {
    const element = actionsRef.current;
    if (!element) return;
    const update = (width: number) => {
      if (Number.isFinite(width) && width > 0) {
        setExplorerGrid(computeExplorerGrid(width, 10));
      }
    };
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      const padding = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
      update(rect.width - padding);
    };
    measure();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) update(entry.contentRect.width);
      });
      observer.observe(element);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const reportError = useCallback(
    (error: unknown): AppError => {
      const normalized = toAppError(error);
      toast.error(formatAppError(normalized));
      return normalized;
    },
    [formatAppError, toast],
  );

  const loadDir = useCallback(async (relDir: string): Promise<boolean> => {
    setChildren((prev) => {
      const existing = prev[relDir];
      return {
        ...prev,
        [relDir]: { status: "loading", entries: existing?.entries ?? [] },
      };
    });
    try {
      const listing = await fileService.listWorkspace(relDir);
      setChildren((prev) => ({
        ...prev,
        [relDir]: { status: "loaded", entries: listing.entries },
      }));
      return true;
    } catch (error) {
      const normalized = toAppError(error);
      setChildren((prev) => ({
        ...prev,
        [relDir]: { status: "error", entries: [], error: normalized },
      }));
      return false;
    }
  }, []);

  useEffect(() => {
    if (initialWorkspaceApplied.current || !initialWorkspace) return;
    if (workspace) {
      initialWorkspaceApplied.current = true;
      return;
    }
    initialWorkspaceApplied.current = true;
    const saved = initialViewRef.current;
    const savedExpanded = saved?.expanded ?? [];
    const savedSelected = saved?.selected ?? null;
    setWorkspace(initialWorkspace);
    setChildren({});
    setExpanded(new Set(savedExpanded));
    setSelected(savedSelected);
    setFocusPath(savedSelected);
    scrollTopRef.current = saved?.scrollTop ?? 0;
    restoreScrollPendingRef.current = savedExpanded.length > 0 || (saved?.scrollTop ?? 0) > 0;
    void (async () => {
      await loadDir("");
      for (const dir of savedExpanded) {
        await loadDir(dir);
      }
    })();
  }, [initialWorkspace, loadDir, workspace]);

  // Restore the persisted scroll offset once the root and expanded folders
  // have finished their initial loads.
  useEffect(() => {
    if (!restoreScrollPendingRef.current || !workspace) return;
    const tree = treeRef.current;
    if (!tree) return;
    const saved = initialViewRef.current;
    const rootReady = children[""] && children[""].status !== "loading";
    const dirsReady = (saved?.expanded ?? []).every((dir) => {
      const state = children[dir];
      return state !== undefined && state.status !== "loading";
    });
    if (!rootReady || !dirsReady) return;
    tree.scrollTop = scrollTopRef.current;
    restoreScrollPendingRef.current = false;
  }, [children, workspace]);

  // Report Explorer view state so Tool Views can restore it after switching
  // tools or restarting the application.
  useEffect(() => {
    if (!workspace) return;
    onViewStateChangeRef.current?.({
      expanded: Array.from(expanded).sort(),
      selected,
      scrollTop: scrollTopRef.current,
    });
  }, [expanded, selected, workspace]);

  useEffect(
    () => () => {
      if (emitTimerRef.current !== null) {
        window.clearTimeout(emitTimerRef.current);
        emitTimerRef.current = null;
      }
    },
    [],
  );

  const handleTreeScroll = useCallback(() => {
    const top = treeRef.current?.scrollTop ?? 0;
    scrollTopRef.current = top;
    if (emitTimerRef.current !== null) return;
    emitTimerRef.current = window.setTimeout(() => {
      emitTimerRef.current = null;
      onViewStateChangeRef.current?.({
        expanded: Array.from(expandedRef.current).sort(),
        selected: selectedRef.current,
        scrollTop: scrollTopRef.current,
      });
    }, 150);
  }, []);

  const items = useMemo(() => buildItems(children, expanded), [children, expanded]);
  const entryByPath = useMemo(() => {
    const map = new Map<string, FsEntry>();
    for (const item of items) {
      if (item.type === "entry") map.set(item.entry.relPath, item.entry);
    }
    return map;
  }, [items]);
  const visiblePaths = useMemo(
    () =>
      items
        .filter((item): item is Extract<TreeItem, { type: "entry" }> => item.type === "entry")
        .map((item) => item.entry.relPath),
    [items],
  );
  const firstVisiblePath = visiblePaths[0] ?? null;
  const selectedEntry = selected ? entryByPath.get(selected) ?? null : null;
  const rootLoading = workspace !== null && children[""]?.status === "loading";

  const focusRow = useCallback((relPath: string) => {
    setSelected(relPath);
    setFocusPath(relPath);
    rowRefs.current.get(relPath)?.focus();
  }, []);

  const dropSubtree = useCallback((relPath: string) => {
    setExpanded((prev) => {
      const next = new Set<string>();
      for (const path of prev) {
        if (!isPathInside(path, relPath)) next.add(path);
      }
      return next;
    });
    setChildren((prev) => {
      const next: Record<string, DirState> = {};
      for (const [key, value] of Object.entries(prev)) {
        if (key !== "" && isPathInside(key, relPath)) continue;
        next[key] = value;
      }
      return next;
    });
    setSelected((current) => (current && isPathInside(current, relPath) ? null : current));
    setFocusPath((current) => (current && isPathInside(current, relPath) ? null : current));
  }, []);

  const handleOpenFolder = useCallback(async () => {
    if (busy) return;
    if (workspace && onBeforeWorkspaceClose) {
      const allowed = await onBeforeWorkspaceClose();
      if (!allowed) return;
    }
    setBusy(true);
    try {
      const picked = await fileService.pickWorkspace();
      if (!picked) return;
      if (workspace) onWorkspaceReplaced?.();
      setWorkspace(picked);
      onWorkspaceChanged?.(picked);
      setChildren({});
      setExpanded(new Set());
      setSelected(null);
      setFocusPath(null);
      setModal(null);
      await loadDir("");
      toast.info(t("files.toast.workspaceOpened", { path: picked.rootPath }));
    } catch (error) {
      reportError(error);
    } finally {
      setBusy(false);
    }
  }, [busy, loadDir, onBeforeWorkspaceClose, onWorkspaceChanged, onWorkspaceReplaced, reportError, t, toast, workspace]);

  const handleCloseFolder = useCallback(async () => {
    if (busy || !workspace) return;
    if (onBeforeWorkspaceClose) {
      const allowed = await onBeforeWorkspaceClose();
      if (!allowed) return;
    }
    setBusy(true);
    let closed = false;
    try {
      await fileService.closeWorkspace();
      closed = true;
    } catch (error) {
      reportError(error);
    } finally {
      setBusy(false);
    }
    if (!closed) return;
    setWorkspace(null);
    onWorkspaceChanged?.(null);
    setChildren({});
    setExpanded(new Set());
    setSelected(null);
    setFocusPath(null);
    setModal(null);
    onWorkspaceClosed?.();
  }, [busy, onBeforeWorkspaceClose, onWorkspaceChanged, onWorkspaceClosed, reportError, workspace]);

  const refreshAll = useCallback(async () => {
    if (!workspace || busy) return;
    setBusy(true);
    try {
      const dirs = ["", ...Array.from(expanded)];
      await Promise.all(dirs.map((dir) => loadDir(dir)));
    } finally {
      setBusy(false);
    }
  }, [busy, expanded, loadDir, workspace]);

  const toggleExpand = useCallback(
    (entry: FsEntry) => {
      if (entry.kind !== "dir") return;
      if (expanded.has(entry.relPath)) {
        setExpanded((prev) => {
          const next = new Set(prev);
          next.delete(entry.relPath);
          return next;
        });
        setSelected((current) =>
          current && current !== entry.relPath && isPathInside(current, entry.relPath) ? null : current,
        );
        setFocusPath((current) =>
          current && current !== entry.relPath && isPathInside(current, entry.relPath) ? null : current,
        );
        return;
      }
      setExpanded((prev) => {
        const next = new Set(prev);
        next.add(entry.relPath);
        return next;
      });
      const state = children[entry.relPath];
      if (!state || state.status === "error") {
        void loadDir(entry.relPath);
      }
    },
    [children, expanded, loadDir],
  );

  const activateEntry = useCallback(
    (entry: FsEntry) => {
      if (entry.kind === "dir") {
        toggleExpand(entry);
        return;
      }
      if (entry.kind === "reparse") {
        reportError(userError("REPARSE_POINT_UNSUPPORTED"));
        return;
      }
      void onOpenFile?.(entry.relPath);
    },
    [onOpenFile, reportError, toggleExpand],
  );

  const selectEntry = useCallback(
    (entry: FsEntry) => {
      setSelected(entry.relPath);
      setFocusPath(entry.relPath);
      rowRefs.current.get(entry.relPath)?.focus();
      if (entry.kind === "dir") {
        toggleExpand(entry);
      } else {
        // Single click opens an already-known file or reports a reparse error
        // through the existing toast path; unsaved buffers are preserved by
        // the documents store instead of being discarded.
        activateEntry(entry);
      }
    },
    [activateEntry, toggleExpand],
  );

  const openCreateModal = useCallback(
    (kind: NewEntryKind) => {
      if (!workspace) return;
      const parentDir = selectedEntry
        ? selectedEntry.kind === "dir"
          ? selectedEntry.relPath
          : parentDirOf(selectedEntry.relPath)
        : "";
      const isFile = kind === "file";
      setModal({
        kind: "input",
        purpose: isFile ? "createFile" : "createDir",
        title: t(isFile ? "files.dialog.newFile.title" : "files.dialog.newFolder.title"),
        label: t("files.dialog.name.label"),
        confirmLabel: t("files.dialog.create.confirm"),
        placeholder: t("files.dialog.name.placeholder"),
        value: "",
        target: null,
        parentDir,
        submitting: false,
        error: null,
      });
    },
    [selectedEntry, t, workspace],
  );

  const openRenameModal = useCallback(
    (entry: FsEntry) => {
      if (entry.kind === "reparse") {
        reportError(userError("REPARSE_POINT_UNSUPPORTED"));
        return;
      }
      setModal({
        kind: "input",
        purpose: "rename",
        title: t("files.dialog.rename.title"),
        label: t("files.dialog.rename.label"),
        confirmLabel: t("files.dialog.rename.confirm"),
        placeholder: t("files.dialog.name.placeholder"),
        value: entry.name,
        target: entry,
        parentDir: parentDirOf(entry.relPath),
        submitting: false,
        error: null,
      });
    },
    [reportError, t],
  );

  const openTransferModal = useCallback(
    (purpose: "copy" | "move", entry: FsEntry) => {
      if (entry.kind === "reparse") {
        reportError(userError("REPARSE_POINT_UNSUPPORTED"));
        return;
      }
      setModal({
        kind: "input",
        purpose,
        title: t(purpose === "copy" ? "files.dialog.copy.title" : "files.dialog.move.title"),
        label: t(purpose === "copy" ? "files.dialog.copy.label" : "files.dialog.move.label"),
        confirmLabel: t(purpose === "copy" ? "files.dialog.copy.confirm" : "files.dialog.move.confirm"),
        placeholder: t(purpose === "copy" ? "files.dialog.copy.placeholder" : "files.dialog.move.placeholder"),
        value: "",
        target: entry,
        parentDir: "",
        submitting: false,
        error: null,
      });
    },
    [reportError, t],
  );

  const openDeleteModal = useCallback(
    (entry: FsEntry) => {
      if (entry.kind === "reparse") {
        reportError(userError("REPARSE_POINT_UNSUPPORTED"));
        return;
      }
      setModal({ kind: "delete", entry, submitting: false, error: null });
    },
    [reportError],
  );

  const submitInput = useCallback(async () => {
    if (!modal || modal.kind !== "input" || modal.submitting) return;
    const current = modal;
    setModal({ ...current, submitting: true, error: null });
    try {
      switch (current.purpose) {
        case "createFile":
        case "createDir": {
          const kind: NewEntryKind = current.purpose === "createFile" ? "file" : "dir";
          const created = await fileService.createWorkspaceEntry(
            current.parentDir,
            current.value,
            kind,
          );
          setModal(null);
          if (current.parentDir !== "") {
            setExpanded((prev) => {
              if (prev.has(current.parentDir)) return prev;
              const next = new Set(prev);
              next.add(current.parentDir);
              return next;
            });
          }
          await loadDir(current.parentDir);
          setSelected(created.relPath);
          setFocusPath(created.relPath);
          toast.success(t("files.toast.created", { name: created.name }));
          break;
        }
        case "rename": {
          const target = current.target;
          if (!target) throw userError("INVALID_ARGUMENT");
          const updated = await fileService.renameWorkspaceEntry(target.relPath, current.value);
          setModal(null);
          dropSubtree(target.relPath);
          await loadDir(parentDirOf(target.relPath));
          setSelected(updated.relPath);
          setFocusPath(updated.relPath);
          onEntryRenamed?.(target.relPath, updated.relPath);
          toast.success(t("files.toast.renamed", { name: updated.name }));
          break;
        }
        case "copy": {
          const target = current.target;
          if (!target) throw userError("INVALID_ARGUMENT");
          const copied = await fileService.copyWorkspaceEntry(target.relPath, current.value);
          setModal(null);
          const destDir = parentDirOf(copied.relPath);
          if (destDir !== "") {
            setExpanded((prev) => {
              if (prev.has(destDir)) return prev;
              const next = new Set(prev);
              next.add(destDir);
              return next;
            });
          }
          await loadDir(destDir);
          if (destDir !== "") await loadDir("");
          setSelected(copied.relPath);
          setFocusPath(copied.relPath);
          toast.success(t("files.toast.copied", { path: copied.relPath }));
          break;
        }
        case "move": {
          const target = current.target;
          if (!target) throw userError("INVALID_ARGUMENT");
          const moved = await fileService.moveWorkspaceEntry(target.relPath, current.value);
          setModal(null);
          dropSubtree(target.relPath);
          await loadDir(parentDirOf(target.relPath));
          const destDir = parentDirOf(moved.relPath);
          if (destDir !== "") {
            setExpanded((prev) => {
              if (prev.has(destDir)) return prev;
              const next = new Set(prev);
              next.add(destDir);
              return next;
            });
          }
          await loadDir(destDir);
          if (destDir !== "") await loadDir("");
          setSelected(moved.relPath);
          setFocusPath(moved.relPath);
          onEntryMoved?.(target.relPath, moved.relPath);
          toast.success(t("files.toast.moved", { path: moved.relPath }));
          break;
        }
      }
    } catch (error) {
      const normalized = toAppError(error);
      setModal((currentModal) =>
        currentModal && currentModal.kind === "input"
          ? { ...currentModal, submitting: false, error: normalized }
          : currentModal,
      );
    }
  }, [dropSubtree, loadDir, modal, onEntryMoved, onEntryRenamed, t, toast]);

  const confirmDelete = useCallback(async () => {
    if (!modal || modal.kind !== "delete" || modal.submitting) return;
    const current = modal;
    setModal({ ...current, submitting: true, error: null });
    try {
      await fileService.deleteWorkspaceEntry(current.entry.relPath);
      setModal(null);
      const parent = parentDirOf(current.entry.relPath);
      dropSubtree(current.entry.relPath);
      await loadDir(parent);
      onEntryDeleted?.(current.entry.relPath);
      toast.success(t("files.toast.deleted", { name: current.entry.name }));
    } catch (error) {
      const normalized = toAppError(error);
      setModal((currentModal) =>
        currentModal && currentModal.kind === "delete"
          ? { ...currentModal, submitting: false, error: normalized }
          : currentModal,
      );
    }
  }, [dropSubtree, loadDir, modal, onEntryDeleted, t, toast]);

  const handleTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    if (!target) return;
    const path = target.dataset.relPath;
    if (!path) return;
    const entry = entryByPath.get(path);
    if (!entry) return;
    const index = visiblePaths.indexOf(path);

    const moveFocus = (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(visiblePaths.length - 1, nextIndex));
      const nextPath = visiblePaths[clamped];
      if (nextPath) focusRow(nextPath);
    };

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveFocus(index + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveFocus(index - 1);
        break;
      case "Home":
        event.preventDefault();
        moveFocus(0);
        break;
      case "End":
        event.preventDefault();
        moveFocus(visiblePaths.length - 1);
        break;
      case "ArrowRight": {
        if (entry.kind !== "dir") return;
        event.preventDefault();
        if (!expanded.has(entry.relPath)) {
          toggleExpand(entry);
        } else {
          const state = children[entry.relPath];
          const firstChild = state?.status === "loaded" ? state.entries[0] : undefined;
          if (firstChild) focusRow(firstChild.relPath);
        }
        break;
      }
      case "ArrowLeft": {
        event.preventDefault();
        if (entry.kind === "dir" && expanded.has(entry.relPath)) {
          toggleExpand(entry);
        } else {
          const parent = parentDirOf(entry.relPath);
          if (parent !== "") focusRow(parent);
        }
        break;
      }
      case "Enter":
      case " ":
        event.preventDefault();
        if (entry.kind === "dir") {
          toggleExpand(entry);
        } else if (event.key === "Enter") {
          activateEntry(entry);
        } else {
          setSelected(entry.relPath);
        }
        break;
      case "F2":
        event.preventDefault();
        openRenameModal(entry);
        break;
      case "Delete":
        event.preventDefault();
        openDeleteModal(entry);
        break;
      default:
        break;
    }
  };

  let modalNode: ReactNode = null;
  if (modal?.kind === "input") {
    const current = modal;
    modalNode = (
      <Modal
        open
        title={current.title}
        closeLabel={t("common.close")}
        onClose={() => {
          if (!current.submitting) setModal(null);
        }}
        actions={
          <>
            <button
              type="button"
              className="button"
              disabled={current.submitting}
              onClick={() => setModal(null)}
            >
              {t("files.dialog.cancel")}
            </button>
            <button
              type="button"
              className="button button--primary"
              disabled={current.submitting}
              onClick={() => void submitInput()}
            >
              {current.confirmLabel}
            </button>
          </>
        }
      >
        <div className="file-dialog">
          <label className="file-dialog__label" htmlFor={inputId}>
            {current.label}
          </label>
          <input
            id={inputId}
            className="file-dialog__input"
            data-autofocus
            value={current.value}
            placeholder={current.placeholder}
            disabled={current.submitting}
            onChange={(event) => {
              const value = event.target.value;
              setModal((state) =>
                state && state.kind === "input" ? { ...state, value, error: null } : state,
              );
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submitInput();
              }
            }}
          />
          {current.error ? (
            <p className="file-dialog__error" role="alert">
              {formatAppError(current.error)}
            </p>
          ) : null}
        </div>
      </Modal>
    );
  } else if (modal?.kind === "delete") {
    const current = modal;
    modalNode = (
      <Modal
        open
        title={t("files.dialog.delete.title")}
        closeLabel={t("common.close")}
        onClose={() => {
          if (!current.submitting) setModal(null);
        }}
        actions={
          <>
            <button
              type="button"
              className="button"
              data-autofocus
              disabled={current.submitting}
              onClick={() => setModal(null)}
            >
              {t("files.dialog.cancel")}
            </button>
            <button
              type="button"
              className="button button--danger"
              disabled={current.submitting}
              onClick={() => void confirmDelete()}
            >
              {t("files.dialog.delete.confirm")}
            </button>
          </>
        }
      >
        <p>{t("files.dialog.delete.message", { name: current.entry.name })}</p>
        {current.error ? (
          <p className="file-dialog__error" role="alert">
            {formatAppError(current.error)}
          </p>
        ) : null}
      </Modal>
    );
  }

  const canActOnSelection = selectedEntry !== null && selectedEntry.kind !== "reparse" && !busy;

  return (
    <div className="file-tree-panel">
      {workspace ? (
        <div className="file-tree__workspace">
          <span className="file-tree__root" title={workspace.rootPath}>
            {rootNameOf(workspace.rootPath)}
          </span>
        </div>
      ) : null}

      <div
        ref={actionsRef}
        className="file-tree__actions"
        role="toolbar"
        aria-label={t("files.actions.aria")}
        style={
          {
            "--explorer-columns": explorerGrid.columns,
            "--explorer-gap": `${explorerGrid.gap}px`,
            "--explorer-icon-size": `${explorerGrid.iconSize}px`,
          } as CSSProperties
        }
      >
        <IconButton
          label={t("files.openFolder")}
          icon={<OpenFolderIcon />}
          disabled={busy}
          onClick={() => void handleOpenFolder()}
        />
        <IconButton
          label={t("files.closeFolder")}
          icon={<CloseFolderIcon />}
          disabled={!workspace || busy}
          onClick={() => void handleCloseFolder()}
        />
        <IconButton
          label={t("files.refresh")}
          icon={<RefreshIcon />}
          disabled={!workspace || busy}
          onClick={() => void refreshAll()}
        />
        <IconButton
          label={t("files.action.newFile")}
          icon={<NewFileIcon />}
          disabled={!workspace || busy}
          onClick={() => openCreateModal("file")}
        />
        <IconButton
          label={t("files.action.newFolder")}
          icon={<NewFolderIcon />}
          disabled={!workspace || busy}
          onClick={() => openCreateModal("dir")}
        />
        <IconButton
          label={t("files.action.open")}
          icon={<OpenFileIcon />}
          disabled={!selectedEntry || selectedEntry.kind !== "file" || busy}
          onClick={() => selectedEntry && activateEntry(selectedEntry)}
        />
        <IconButton
          label={t("files.action.rename")}
          icon={<RenameIcon />}
          disabled={!canActOnSelection}
          onClick={() => selectedEntry && openRenameModal(selectedEntry)}
        />
        <IconButton
          label={t("files.action.copy")}
          icon={<CopyIcon />}
          disabled={!canActOnSelection}
          onClick={() => selectedEntry && openTransferModal("copy", selectedEntry)}
        />
        <IconButton
          label={t("files.action.move")}
          icon={<MoveIcon />}
          disabled={!canActOnSelection}
          onClick={() => selectedEntry && openTransferModal("move", selectedEntry)}
        />
        <IconButton
          label={t("files.action.delete")}
          icon={<DeleteIcon />}
          className="icon-button--danger"
          disabled={!canActOnSelection}
          onClick={() => selectedEntry && openDeleteModal(selectedEntry)}
        />
      </div>

      {!workspace ? (
        <div className="file-tree__empty">
          <p className="file-tree__empty-title">{t("files.noWorkspace.title")}</p>
          <p>{t("files.noWorkspace.hint")}</p>
        </div>
      ) : (
        <div
          ref={treeRef}
          className="file-tree"
          role="tree"
          aria-label={t("files.tree.aria")}
          aria-busy={rootLoading ? true : undefined}
          onKeyDown={handleTreeKeyDown}
          onScroll={handleTreeScroll}
        >
          {items.map((item) => {
            if (item.type === "status") {
              const key = `status:${item.dirRel}:${item.state}`;
              const text =
                item.state === "loading"
                  ? t("files.loading")
                  : item.state === "empty"
                    ? t("files.empty")
                    : item.error
                      ? formatAppError(item.error)
                      : t("files.loading");
              return (
                <div
                  key={key}
                  role="none"
                  className={`file-tree__status file-tree__status--${item.state}`}
                  style={indent(item.depth)}
                >
                  <span role={item.state === "error" ? "alert" : "status"}>{text}</span>
                  {item.state === "error" ? (
                    <button
                      type="button"
                      className="file-tree__link"
                      onClick={() => void loadDir(item.dirRel)}
                    >
                      {t("files.retry")}
                    </button>
                  ) : null}
                </div>
              );
            }

            const entry = item.entry;
            const isDir = entry.kind === "dir";
            const isOpen = isDir && expanded.has(entry.relPath);
            const isSelected = selected === entry.relPath;
            const isFocusable = (focusPath ?? firstVisiblePath) === entry.relPath;
            const chevron = isDir ? (isOpen ? "▾" : "▸") : entry.kind === "reparse" ? "↪" : "";
            return (
              <div
                key={entry.relPath}
                ref={(element) => {
                  if (element) rowRefs.current.set(entry.relPath, element);
                  else rowRefs.current.delete(entry.relPath);
                }}
                role="treeitem"
                aria-label={entry.name}
                aria-level={item.depth + 1}
                aria-selected={isSelected}
                aria-expanded={isDir ? isOpen : undefined}
                tabIndex={isFocusable ? 0 : -1}
                className={`file-tree__row file-tree__row--${entry.kind}${
                  isSelected ? " file-tree__row--selected" : ""
                }`}
                data-rel-path={entry.relPath}
                data-kind={entry.kind}
                style={indent(item.depth)}
                title={entry.kind === "reparse" ? t("files.kind.reparse") : entry.name}
                onClick={() => selectEntry(entry)}
                onFocus={() => setFocusPath(entry.relPath)}
              >
                <span className="file-tree__chevron" aria-hidden="true">
                  {chevron}
                </span>
                <span className="file-tree__name">{entry.name}</span>
                {entry.kind === "reparse" ? (
                  <span className="file-tree__badge">{t("files.kind.reparse")}</span>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {modalNode}
    </div>
  );
}
