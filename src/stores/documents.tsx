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
  noteWorkspaceClosed: () => void;
};

const DocumentsContext = createContext<DocumentsContextValue | null>(null);

/**
 * Owns the single active document (Stage 3 keeps one editor buffer; tabs are
 * Stage 4). All file access goes through typed backend commands that accept
 * only opaque docIds and validated workspace-relative paths.
 */
export function DocumentsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { t, formatError: formatAppError } = useI18n();

  const [document, setDocumentState] = useState<LoadedDocument | null>(null);
  const docRef = useRef<LoadedDocument | null>(null);
  const [text, setTextState] = useState("");
  const textRef = useRef("");
  const baselineRef = useRef("");
  const [dirty, setDirtyState] = useState(false);
  const dirtyRef = useRef(false);
  const [busy, setBusyState] = useState(false);
  const busyRef = useRef(false);
  const [revision, setRevision] = useState(0);
  const stampStatusRef = useRef<StampStatus>("unchanged");

  const [modalState, setModalState] = useState<ModalState | null>(null);
  const modalRef = useRef<ModalState | null>(null);

  const setDocument = useCallback((next: LoadedDocument | null) => {
    docRef.current = next;
    setDocumentState(next);
  }, []);

  const updateDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirtyState(next);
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

  const loadIntoEditor = useCallback(
    (loaded: LoadedDocument) => {
      setDocument(loaded);
      textRef.current = loaded.text;
      setTextState(loaded.text);
      baselineRef.current = loaded.text;
      updateDirty(false);
      stampStatusRef.current = "unchanged";
      setRevision((value) => value + 1);
    },
    [setDocument, updateDirty],
  );

  const clearEditor = useCallback(() => {
    setDocument(null);
    textRef.current = "";
    setTextState("");
    baselineRef.current = "";
    updateDirty(false);
    stampStatusRef.current = "unchanged";
    setRevision((value) => value + 1);
  }, [setDocument, updateDirty]);

  const replaceDocument = useCallback(
    (next: LoadedDocument) => {
      const previous = docRef.current;
      if (previous && previous.docId !== next.docId) {
        // Discard confirmation has already happened; the old backend entry is
        // released best-effort (failure only leaves an inert registry record).
        void fileService.closeDocument(previous.docId).catch(() => {});
      }
      loadIntoEditor(next);
    },
    [loadIntoEditor],
  );

  const confirmDiscard = useCallback(async (): Promise<boolean> => {
    if (!dirtyRef.current) return true;
    return askDiscard(docRef.current?.title ?? "");
  }, [askDiscard]);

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
        if (cancelled || docRef.current) {
          void fileService.closeDocument(summary.docId).catch(() => {});
          return;
        }
        loadIntoEditor(summaryToLoaded(summary));
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error("cat# failed to create the initial untitled document", error);
      });
    return () => {
      cancelled = true;
    };
  }, [loadIntoEditor]);

  const openWorkspaceFile = useCallback(
    async (relPath: string) => {
      if (!(await confirmDiscard())) return;
      if (!begin()) return;
      try {
        const stat = await fileService.statWorkspace(relPath);
        const name = relPath.split("/").pop() ?? relPath;
        if (!(await ensureOpenable(name, stat))) return;
        const loaded = await fileService.openWorkspaceDocument(relPath);
        replaceDocument(loaded);
      } catch (error) {
        reportError(error);
      } finally {
        end();
      }
    },
    [begin, confirmDiscard, end, ensureOpenable, replaceDocument, reportError],
  );

  const openExternalFile = useCallback(async () => {
    if (!(await confirmDiscard())) return;
    if (!begin()) return;
    try {
      const grants = await fileService.pickExternalFiles();
      const first = grants[0];
      if (!first) return;
      const stat = await fileService.statGrant(first.grantId);
      if (!(await ensureOpenable(first.displayName, stat))) return;
      const loaded = await fileService.openGrantDocument(first.grantId);
      replaceDocument(loaded);
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [begin, confirmDiscard, end, ensureOpenable, replaceDocument, reportError]);

  const newUntitled = useCallback(async () => {
    if (!(await confirmDiscard())) return;
    if (!begin()) return;
    try {
      const summary = await fileService.createUntitledDocument();
      replaceDocument(summaryToLoaded(summary));
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [begin, confirmDiscard, end, replaceDocument, reportError]);

  const reloadInternal = useCallback(async () => {
    const current = docRef.current;
    if (!current) return;
    try {
      const loaded = await fileService.loadDocument(current.docId);
      loadIntoEditor(loaded);
      toast.info(t("documents.toast.reloaded", { name: loaded.title }));
    } catch (error) {
      reportError(error);
    }
  }, [loadIntoEditor, reportError, t, toast]);

  const reload = useCallback(async () => {
    if (!docRef.current || busyRef.current) return;
    if (!(await confirmDiscard())) return;
    if (!begin()) return;
    try {
      await reloadInternal();
    } finally {
      end();
    }
  }, [begin, confirmDiscard, end, reloadInternal]);

  const saveAs = useCallback(async () => {
    const current = docRef.current;
    if (!current || !begin()) return;
    const textToSave = textRef.current;
    try {
      const saved = await fileService.saveDocumentAs({
        docId: current.docId,
        text: textToSave,
        encoding: current.encoding,
        eol: current.eol,
        draftId: null,
        suggestedName: current.title,
      });
      if (!saved) return;
      const base = docRef.current ?? current;
      setDocument(applySaved(base, saved));
      baselineRef.current = textToSave;
      if (textRef.current === textToSave) updateDirty(false);
      stampStatusRef.current = "unchanged";
      toast.success(t("documents.toast.saved", { name: saved.title }));
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [begin, end, reportError, setDocument, t, toast, updateDirty]);

  const saveInternal = useCallback(
    async (force: boolean): Promise<"saved" | "conflict" | "failed"> => {
      const current = docRef.current;
      if (!current) return "failed";
      const textToSave = textRef.current;
      try {
        const saved = await fileService.saveDocument({
          docId: current.docId,
          text: textToSave,
          encoding: current.encoding,
          eol: current.eol,
          expectedStamp: current.stamp,
          force,
          draftId: null,
        });
        const base = docRef.current ?? current;
        setDocument(applySaved(base, saved));
        baselineRef.current = textToSave;
        if (textRef.current === textToSave) updateDirty(false);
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
    [formatAppError, setDocument, t, toast, updateDirty],
  );

  const save = useCallback(async () => {
    const current = docRef.current;
    if (!current || busyRef.current) return;
    if (current.kind === "untitled") {
      await saveAs();
      return;
    }
    if (current.readOnly) {
      reportError(userError("ACCESS_DENIED"));
      return;
    }
    if (!begin()) return;
    try {
      const result = await saveInternal(false);
      if (result !== "conflict") return;
      // Explicit user choice is required before overwriting; no auto-retry.
      const choice = await askConflict(docRef.current?.title ?? current.title);
      if (choice === "overwrite") {
        await saveInternal(true);
      } else if (choice === "reload") {
        await reloadInternal();
      }
    } finally {
      end();
    }
  }, [askConflict, begin, end, reloadInternal, reportError, saveAs, saveInternal]);

  const close = useCallback(async () => {
    const current = docRef.current;
    if (!current || busyRef.current) return;
    if (!(await confirmDiscard())) return;
    if (!begin()) return;
    try {
      try {
        await fileService.closeDocument(current.docId);
      } catch (error) {
        if (toAppError(error).code !== "DOCUMENT_NOT_FOUND") throw error;
      }
      clearEditor();
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [begin, clearEditor, confirmDiscard, end, reportError]);

  const setText = useCallback(
    (next: string) => {
      textRef.current = next;
      setTextState(next);
      const nextDirty = next !== baselineRef.current;
      if (nextDirty !== dirtyRef.current) updateDirty(nextDirty);
    },
    [updateDirty],
  );

  const noteWorkspaceRenamed = useCallback(
    (oldRel: string, newRel: string) => {
      const current = docRef.current;
      if (!current || current.kind !== "workspace") return;
      const rebased = rebaseRelPath(current.displayPath, oldRel, newRel);
      if (!rebased) return;
      setDocument({
        ...current,
        displayPath: rebased,
        title: rebased.split("/").pop() ?? current.title,
      });
    },
    [setDocument],
  );

  const noteWorkspaceMoved = useCallback(
    (oldRel: string, newRel: string) => {
      noteWorkspaceRenamed(oldRel, newRel);
    },
    [noteWorkspaceRenamed],
  );

  const noteWorkspaceDeleted = useCallback(
    (relPath: string) => {
      const current = docRef.current;
      if (!current || current.kind !== "workspace") return;
      if (isPathInside(current.displayPath, relPath)) {
        clearEditor();
        toast.warning(t("documents.deletedOnDisk"));
      }
    },
    [clearEditor, t, toast],
  );

  const noteWorkspaceClosed = useCallback(() => {
    const current = docRef.current;
    if (current && current.kind === "workspace") {
      clearEditor();
      toast.info(t("documents.workspaceClosed"));
    }
  }, [clearEditor, t, toast]);

  // External changes are detected on window focus (no background watcher).
  useEffect(() => {
    const onFocus = () => {
      const current = docRef.current;
      if (!current || current.kind === "untitled" || !current.stamp || busyRef.current) return;
      void fileService
        .checkDocumentStamp(current.docId)
        .then((status) => {
          if (docRef.current?.docId !== current.docId) return;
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
  }, [t, toast]);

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
      noteWorkspaceClosed,
    }),
    [
      busy,
      close,
      dirty,
      document,
      newUntitled,
      noteWorkspaceClosed,
      noteWorkspaceDeleted,
      noteWorkspaceMoved,
      noteWorkspaceRenamed,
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
