import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { AppError, StampStatus } from "../bindings";
import { Modal } from "../components/Modal";
import { useToast } from "../components/Toast";
import { useI18n } from "../i18n";
import { toAppError } from "../services/errors";
import * as fileService from "../services/files";
import type { DocSummary, FileStat, LoadedDocument, SavedDocument } from "../services/files";

/** Files above this size require explicit confirmation before reading (Q-31). */
export const LARGE_FILE_BYTES = 4 * 1024 * 1024;

function userError(code: AppError["code"]): AppError {
  return { code, kind: "user", params: {} };
}

function summaryToLoaded(summary: DocSummary): LoadedDocument {
  return {
    docId: summary.docId,
    title: summary.title,
    displayPath: summary.displayPath,
    kind: summary.kind,
    text: "",
    encoding: summary.encoding,
    eol: summary.eol,
    stamp: summary.stamp,
    readOnly: summary.readOnly,
  };
}

function applySaved(current: LoadedDocument, saved: SavedDocument): LoadedDocument {
  return {
    ...current,
    title: saved.title,
    displayPath: saved.displayPath,
    kind: saved.kind,
    encoding: saved.encoding,
    eol: saved.eol,
    stamp: saved.stamp,
    readOnly: saved.readOnly,
  };
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round(bytes)} B`;
}

function pathKey(path: string): string {
  return path.toLowerCase();
}

/** Rebases a workspace-relative path after a rename/move; `null` if unaffected. */
function rebaseRelPath(path: string, oldRel: string, newRel: string): string | null {
  const p = pathKey(path);
  const oldKey = pathKey(oldRel);
  if (p === oldKey) return newRel;
  if (p.startsWith(`${oldKey}/`)) {
    return `${newRel}${path.slice(oldRel.length)}`;
  }
  return null;
}

function isPathInside(path: string, rel: string): boolean {
  const p = pathKey(path);
  const r = pathKey(rel);
  return p === r || p.startsWith(`${r}/`);
}

function isDirtySession(session: DocumentSession): boolean {
  return session.text !== session.baselineText;
}

type DocumentSession = {
  /** Backend metadata/base stamp. `text` here stays the last loaded/saved baseline. */
  document: LoadedDocument;
  /** Current editor buffer (may contain unsaved edits). */
  text: string;
  /** Text at load/save time; `text !== baselineText` means dirty. */
  baselineText: string;
  /** Incremented when the buffer must be rebuilt from text (load/reload). */
  revision: number;
};

type ModalState =
  | { kind: "discard"; name: string; resolve: (ok: boolean) => void }
  | { kind: "large"; name: string; size: string; resolve: (ok: boolean) => void }
  | {
      kind: "conflict";
      name: string;
      resolve: (choice: "overwrite" | "reload" | "cancel") => void;
    };

export type DocumentsContextValue = {
  document: LoadedDocument | null;
  text: string;
  dirty: boolean;
  busy: boolean;
  revision: number;
  setText: (text: string) => void;
  openWorkspaceFile: (relPath: string) => Promise<void>;
  openExternalFile: () => Promise<void>;
  newUntitled: () => Promise<void>;
  save: () => Promise<void>;
  saveAs: () => Promise<void>;
  reload: () => Promise<void>;
  close: () => Promise<void>;
  noteWorkspaceRenamed: (oldRel: string, newRel: string) => void;
  noteWorkspaceMoved: (oldRel: string, newRel: string) => void;
  noteWorkspaceDeleted: (relPath: string) => void;
  /** Protects unsaved workspace buffers before closing/switching the workspace. */
  confirmWorkspaceClose: () => Promise<boolean>;
  noteWorkspaceClosed: () => void;
  noteWorkspaceReplaced: () => void;
};

const DocumentsContext = createContext<DocumentsContextValue | null>(null);

/**
 * Owns the open-document sessions and the single active editor buffer.
 *
 * Stage 3 exposes one editor area (tabs are Stage 4), but switching files must
 * not discard unsaved edits: every opened document keeps its own text,
 * baseline and dirty state in this store, keyed by opaque `docId`. Opening a
 * file that is already in the store (or already registered in the backend)
 * reactivates the same session instead of creating a duplicate. Explicit
 * Close/Reload still ask before discarding dirty changes.
 */
export function DocumentsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { t, formatError: formatAppError } = useI18n();

  const [sessions, setSessionsState] = useState<Record<string, DocumentSession>>({});
  const sessionsRef = useRef<Record<string, DocumentSession>>({});
  const [activeId, setActiveIdState] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const activeOrderRef = useRef<string[]>([]);

  const [busy, setBusyState] = useState(false);
  const busyRef = useRef(false);
  const stampStatusRef = useRef<StampStatus>("unchanged");

  const [modalState, setModalState] = useState<ModalState | null>(null);
  const modalRef = useRef<ModalState | null>(null);

  const syncSessions = useCallback((next: Record<string, DocumentSession>) => {
    sessionsRef.current = next;
    setSessionsState(next);
  }, []);

  const activate = useCallback((docId: string | null) => {
    activeIdRef.current = docId;
    setActiveIdState(docId);
    stampStatusRef.current = "unchanged";
    if (docId) {
      activeOrderRef.current = [...activeOrderRef.current.filter((id) => id !== docId), docId];
    }
  }, []);

  const begin = useCallback((): boolean => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusyState(true);
    return true;
  }, []);

  const end = useCallback(() => {
    busyRef.current = false;
    setBusyState(false);
  }, []);

  const reportError = useCallback(
    (error: unknown): AppError => {
      const normalized = toAppError(error);
      toast.error(formatAppError(normalized));
      return normalized;
    },
    [formatAppError, toast],
  );

  const showModal = useCallback((state: ModalState) => {
    modalRef.current = state;
    setModalState(state);
  }, []);

  const closeModal = useCallback((result: boolean | "overwrite" | "reload" | "cancel") => {
    const current = modalRef.current;
    modalRef.current = null;
    setModalState(null);
    if (!current) return;
    if (current.kind === "conflict") {
      current.resolve(typeof result === "string" ? result : "cancel");
    } else {
      current.resolve(typeof result === "boolean" ? result : false);
    }
  }, []);

  const askDiscard = useCallback(
    (name: string) => new Promise<boolean>((resolve) => showModal({ kind: "discard", name, resolve })),
    [showModal],
  );

  const askLargeFile = useCallback(
    (name: string, size: string) =>
      new Promise<boolean>((resolve) => showModal({ kind: "large", name, size, resolve })),
    [showModal],
  );

  const askConflict = useCallback(
    (name: string) =>
      new Promise<"overwrite" | "reload" | "cancel">((resolve) =>
        showModal({ kind: "conflict", name, resolve }),
      ),
    [showModal],
  );

  const getActiveSession = useCallback((): DocumentSession | null => {
    const id = activeIdRef.current;
    return id ? sessionsRef.current[id] ?? null : null;
  }, []);

  const removeSessions = useCallback(
    (ids: string[], closeOnBackend: boolean): boolean => {
      const removeSet = new Set(ids);
      if (removeSet.size === 0) return false;
      const next = { ...sessionsRef.current };
      for (const id of ids) delete next[id];
      sessionsRef.current = next;
      setSessionsState(next);
      activeOrderRef.current = activeOrderRef.current.filter((id) => !removeSet.has(id));
      if (closeOnBackend) {
        for (const id of ids) void fileService.closeDocument(id).catch(() => {});
      }
      if (activeIdRef.current && removeSet.has(activeIdRef.current)) {
        const nextActive = activeOrderRef.current[activeOrderRef.current.length - 1] ?? null;
        activate(nextActive);
      }
      return true;
    },
    [activate],
  );

  const adoptLoadedDocument = useCallback(
    (loaded: LoadedDocument) => {
      const existing = sessionsRef.current[loaded.docId];
      if (existing) {
        // Reopening a document must never overwrite unsaved edits. A clean
        // session is refreshed from disk; a dirty one keeps its buffer.
        if (!isDirtySession(existing)) {
          const updated: DocumentSession = {
            document: loaded,
            text: loaded.text,
            baselineText: loaded.text,
            revision: existing.revision + 1,
          };
          syncSessions({ ...sessionsRef.current, [loaded.docId]: updated });
        }
        activate(loaded.docId);
        return;
      }
      const session: DocumentSession = {
        document: loaded,
        text: loaded.text,
        baselineText: loaded.text,
        revision: 1,
      };
      syncSessions({ ...sessionsRef.current, [loaded.docId]: session });
      activate(loaded.docId);
    },
    [activate, syncSessions],
  );

  const ensureOpenable = useCallback(
    async (name: string, stat: FileStat): Promise<boolean> => {
      if (stat.isDirectory) {
        reportError(userError("IS_DIRECTORY"));
        return false;
      }
      if (stat.isReparse) {
        reportError(userError("REPARSE_POINT_UNSUPPORTED"));
        return false;
      }
      if (stat.binary === true) {
        reportError(userError("BINARY_FILE"));
        return false;
      }
      if (stat.size > LARGE_FILE_BYTES) {
        return askLargeFile(name, formatSize(stat.size));
      }
      return true;
    },
    [askLargeFile, reportError],
  );

  // Create the initial untitled document once so the editor is ready to type.
  useEffect(() => {
    let cancelled = false;
    fileService
      .createUntitledDocument()
      .then((summary) => {
        if (cancelled || activeIdRef.current) {
          void fileService.closeDocument(summary.docId).catch(() => {});
          return;
        }
        const loaded = summaryToLoaded(summary);
        const session: DocumentSession = {
          document: loaded,
          text: "",
          baselineText: "",
          revision: 1,
        };
        syncSessions({ ...sessionsRef.current, [loaded.docId]: session });
        activate(loaded.docId);
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error("cat# failed to create the initial untitled document", error);
      });
    return () => {
      cancelled = true;
    };
  }, [activate, syncSessions]);

  const openWorkspaceFile = useCallback(
    async (relPath: string) => {
      if (busyRef.current) return;
      // Single click on an already-open workspace file reactivates its buffer
      // (including unsaved edits) without touching the backend again.
      const wantedKey = pathKey(relPath);
      const existing = Object.values(sessionsRef.current).find(
        (session) =>
          session.document.kind === "workspace" &&
          pathKey(session.document.displayPath) === wantedKey,
      );
      if (existing) {
        activate(existing.document.docId);
        return;
      }
      if (!begin()) return;
      try {
        const stat = await fileService.statWorkspace(relPath);
        const name = relPath.split("/").pop() ?? relPath;
        if (!(await ensureOpenable(name, stat))) return;
        const loaded = await fileService.openWorkspaceDocument(relPath);
        adoptLoadedDocument(loaded);
      } catch (error) {
        reportError(error);
      } finally {
        end();
      }
    },
    [activate, adoptLoadedDocument, begin, end, ensureOpenable, reportError],
  );

  const openExternalFile = useCallback(async () => {
    if (!begin()) return;
    try {
      const grants = await fileService.pickExternalFiles();
      const first = grants[0];
      if (!first) return;
      const stat = await fileService.statGrant(first.grantId);
      if (!(await ensureOpenable(first.displayName, stat))) return;
      const loaded = await fileService.openGrantDocument(first.grantId);
      adoptLoadedDocument(loaded);
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [adoptLoadedDocument, begin, end, ensureOpenable, reportError]);

  const newUntitled = useCallback(async () => {
    if (!begin()) return;
    try {
      const summary = await fileService.createUntitledDocument();
      // Scratch untitled buffers that were never edited are replaced by the
      // new one; dirty sessions stay in the store so no edits are lost.
      const staleIds = Object.values(sessionsRef.current)
        .filter(
          (session) =>
            session.document.docId !== summary.docId &&
            session.document.kind === "untitled" &&
            !isDirtySession(session),
        )
        .map((session) => session.document.docId);
      removeSessions(staleIds, true);
      adoptLoadedDocument(summaryToLoaded(summary));
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [adoptLoadedDocument, begin, end, removeSessions, reportError]);

  const reloadInternal = useCallback(async () => {
    const session = getActiveSession();
    if (!session) return;
    const docId = session.document.docId;
    try {
      const loaded = await fileService.loadDocument(docId);
      const current = sessionsRef.current[docId];
      if (!current) return;
      const updated: DocumentSession = {
        document: loaded,
        text: loaded.text,
        baselineText: loaded.text,
        revision: current.revision + 1,
      };
      syncSessions({ ...sessionsRef.current, [docId]: updated });
      toast.info(t("documents.toast.reloaded", { name: loaded.title }));
    } catch (error) {
      reportError(error);
    }
  }, [getActiveSession, reportError, syncSessions, t, toast]);

  const reload = useCallback(async () => {
    const session = getActiveSession();
    if (!session || busyRef.current) return;
    if (isDirtySession(session)) {
      const discard = await askDiscard(session.document.title);
      if (!discard) return;
    }
    if (!begin()) return;
    try {
      await reloadInternal();
    } finally {
      end();
    }
  }, [askDiscard, begin, end, getActiveSession, reloadInternal]);

  const saveAs = useCallback(async () => {
    const session = getActiveSession();
    if (!session || !begin()) return;
    const docId = session.document.docId;
    const textToSave = session.text;
    try {
      const saved = await fileService.saveDocumentAs({
        docId,
        text: textToSave,
        encoding: session.document.encoding,
        eol: session.document.eol,
        draftId: null,
        suggestedName: session.document.title,
      });
      if (!saved) return;
      const current = sessionsRef.current[docId];
      if (!current) return;
      const updated: DocumentSession = {
        ...current,
        document: applySaved(current.document, saved),
        baselineText: textToSave,
      };
      syncSessions({ ...sessionsRef.current, [docId]: updated });
      stampStatusRef.current = "unchanged";
      toast.success(t("documents.toast.saved", { name: saved.title }));
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [begin, end, getActiveSession, reportError, syncSessions, t, toast]);

  const saveInternal = useCallback(
    async (force: boolean): Promise<"saved" | "conflict" | "failed"> => {
      const session = getActiveSession();
      if (!session) return "failed";
      const docId = session.document.docId;
      const textToSave = session.text;
      try {
        const saved = await fileService.saveDocument({
          docId,
          text: textToSave,
          encoding: session.document.encoding,
          eol: session.document.eol,
          expectedStamp: session.document.stamp,
          force,
          draftId: null,
        });
        const current = sessionsRef.current[docId];
        if (!current) return "failed";
        const updated: DocumentSession = {
          ...current,
          document: applySaved(current.document, saved),
          baselineText: textToSave,
        };
        syncSessions({ ...sessionsRef.current, [docId]: updated });
        stampStatusRef.current = "unchanged";
        toast.success(t("documents.toast.saved", { name: saved.title }));
        return "saved";
      } catch (error) {
        const normalized = toAppError(error);
        if (normalized.code === "DOCUMENT_CHANGED_ON_DISK") return "conflict";
        toast.error(formatAppError(normalized));
        return "failed";
      }
    },
    [formatAppError, getActiveSession, syncSessions, t, toast],
  );

  const save = useCallback(async () => {
    const session = getActiveSession();
    if (!session || busyRef.current) return;
    if (session.document.kind === "untitled") {
      await saveAs();
      return;
    }
    if (session.document.readOnly) {
      reportError(userError("ACCESS_DENIED"));
      return;
    }
    if (!begin()) return;
    try {
      const result = await saveInternal(false);
      if (result !== "conflict") return;
      // Explicit user choice is required before overwriting; no auto-retry.
      const choice = await askConflict(getActiveSession()?.document.title ?? session.document.title);
      if (choice === "overwrite") {
        await saveInternal(true);
      } else if (choice === "reload") {
        await reloadInternal();
      }
    } finally {
      end();
    }
  }, [askConflict, begin, end, getActiveSession, reloadInternal, reportError, saveAs, saveInternal]);

  const close = useCallback(async () => {
    const session = getActiveSession();
    if (!session || busyRef.current) return;
    const docId = session.document.docId;
    if (isDirtySession(session)) {
      const discard = await askDiscard(session.document.title);
      if (!discard) return;
    }
    if (!begin()) return;
    try {
      try {
        await fileService.closeDocument(docId);
      } catch (error) {
        if (toAppError(error).code !== "DOCUMENT_NOT_FOUND") throw error;
      }
      removeSessions([docId], false);
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [askDiscard, begin, end, getActiveSession, removeSessions, reportError]);

  const setText = useCallback(
    (next: string) => {
      const docId = activeIdRef.current;
      if (!docId) return;
      const current = sessionsRef.current[docId];
      if (!current || current.text === next) return;
      const updated: DocumentSession = { ...current, text: next };
      syncSessions({ ...sessionsRef.current, [docId]: updated });
    },
    [syncSessions],
  );

  const noteWorkspaceRenamed = useCallback(
    (oldRel: string, newRel: string) => {
      const next = { ...sessionsRef.current };
      let changed = false;
      for (const [id, session] of Object.entries(sessionsRef.current)) {
        if (session.document.kind !== "workspace") continue;
        const rebased = rebaseRelPath(session.document.displayPath, oldRel, newRel);
        if (!rebased) continue;
        next[id] = {
          ...session,
          document: {
            ...session.document,
            displayPath: rebased,
            title: rebased.split("/").pop() ?? session.document.title,
          },
        };
        changed = true;
      }
      if (changed) syncSessions(next);
    },
    [syncSessions],
  );

  const noteWorkspaceMoved = useCallback(
    (oldRel: string, newRel: string) => {
      noteWorkspaceRenamed(oldRel, newRel);
    },
    [noteWorkspaceRenamed],
  );

  const noteWorkspaceDeleted = useCallback(
    (relPath: string) => {
      const ids = Object.values(sessionsRef.current)
        .filter(
          (session) =>
            session.document.kind === "workspace" &&
            isPathInside(session.document.displayPath, relPath),
        )
        .map((session) => session.document.docId);
      if (removeSessions(ids, false)) {
        toast.warning(t("documents.deletedOnDisk"));
      }
    },
    [removeSessions, t, toast],
  );

  const confirmWorkspaceClose = useCallback(async (): Promise<boolean> => {
    const dirty = Object.values(sessionsRef.current).find(
      (session) => session.document.kind === "workspace" && isDirtySession(session),
    );
    if (!dirty) return true;
    return askDiscard(dirty.document.title);
  }, [askDiscard]);

  const noteWorkspaceClosed = useCallback(() => {
    const ids = Object.values(sessionsRef.current)
      .filter((session) => session.document.kind === "workspace")
      .map((session) => session.document.docId);
    if (removeSessions(ids, false)) {
      toast.info(t("documents.workspaceClosed"));
    }
  }, [removeSessions, t, toast]);

  const noteWorkspaceReplaced = useCallback(() => {
    const ids = Object.values(sessionsRef.current)
      .filter((session) => session.document.kind === "workspace")
      .map((session) => session.document.docId);
    removeSessions(ids, false);
  }, [removeSessions]);

  // External changes are detected on window focus (no background watcher).
  useEffect(() => {
    const onFocus = () => {
      const session = getActiveSession();
      if (!session || session.document.kind === "untitled" || !session.document.stamp || busyRef.current) {
        return;
      }
      const docId = session.document.docId;
      void fileService
        .checkDocumentStamp(docId)
        .then((status) => {
          if (activeIdRef.current !== docId) return;
          const previous = stampStatusRef.current;
          stampStatusRef.current = status;
          if (status !== "unchanged" && previous !== status) {
            toast.warning(
              t(status === "missing" ? "documents.missingOnDisk" : "documents.changedOnDisk"),
            );
          }
        })
        .catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [getActiveSession, t, toast]);

  const activeSession = activeId ? sessions[activeId] ?? null : null;
  const document = activeSession?.document ?? null;
  const text = activeSession?.text ?? "";
  const dirty = activeSession ? isDirtySession(activeSession) : false;
  const revision = activeSession?.revision ?? 0;

  const value = useMemo<DocumentsContextValue>(
    () => ({
      document,
      text,
      dirty,
      busy,
      revision,
      setText,
      openWorkspaceFile,
      openExternalFile,
      newUntitled,
      save,
      saveAs,
      reload,
      close,
      noteWorkspaceRenamed,
      noteWorkspaceMoved,
      noteWorkspaceDeleted,
      confirmWorkspaceClose,
      noteWorkspaceClosed,
      noteWorkspaceReplaced,
    }),
    [
      busy,
      close,
      confirmWorkspaceClose,
      dirty,
      document,
      newUntitled,
      noteWorkspaceClosed,
      noteWorkspaceDeleted,
      noteWorkspaceMoved,
      noteWorkspaceRenamed,
      noteWorkspaceReplaced,
      openExternalFile,
      openWorkspaceFile,
      reload,
      revision,
      save,
      saveAs,
      setText,
      text,
    ],
  );

  let modal: ReactNode = null;
  if (modalState?.kind === "conflict") {
    modal = (
      <Modal
        open
        title={t("conflict.title")}
        closeLabel={t("common.close")}
        onClose={() => closeModal("cancel")}
        actions={
          <>
            <button
              type="button"
              className="button"
              data-autofocus
              onClick={() => closeModal("cancel")}
            >
              {t("conflict.cancel")}
            </button>
            <button type="button" className="button" onClick={() => closeModal("reload")}>
              {t("conflict.reload")}
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => closeModal("overwrite")}
            >
              {t("conflict.overwrite")}
            </button>
          </>
        }
      >
        <p>{t("conflict.message", { name: modalState.name })}</p>
      </Modal>
    );
  } else if (modalState?.kind === "large") {
    modal = (
      <Modal
        open
        title={t("largeFile.title")}
        closeLabel={t("common.close")}
        onClose={() => closeModal(false)}
        actions={
          <>
            <button
              type="button"
              className="button"
              data-autofocus
              onClick={() => closeModal(false)}
            >
              {t("largeFile.cancel")}
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => closeModal(true)}
            >
              {t("largeFile.open")}
            </button>
          </>
        }
      >
        <p>{t("largeFile.message", { name: modalState.name, size: modalState.size })}</p>
      </Modal>
    );
  } else if (modalState?.kind === "discard") {
    modal = (
      <Modal
        open
        title={t("discard.title")}
        closeLabel={t("common.close")}
        onClose={() => closeModal(false)}
        actions={
          <>
            <button
              type="button"
              className="button"
              data-autofocus
              onClick={() => closeModal(false)}
            >
              {t("discard.cancel")}
            </button>
            <button
              type="button"
              className="button button--danger"
              onClick={() => closeModal(true)}
            >
              {t("discard.confirm")}
            </button>
          </>
        }
      >
        <p>{t("discard.message", { name: modalState.name })}</p>
      </Modal>
    );
  }

  return (
    <DocumentsContext.Provider value={value}>
      {children}
      {modal}
    </DocumentsContext.Provider>
  );
}

export function useDocuments(): DocumentsContextValue {
  const context = useContext(DocumentsContext);
  if (!context) {
    throw new Error("useDocuments must be used within DocumentsProvider");
  }
  return context;
}
