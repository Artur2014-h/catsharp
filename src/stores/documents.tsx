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
import {
  activatePane as activatePaneInLayout,
  activateTab as activateTabInLayout,
  activeTabOfPane,
  createInitialLayout,
  findPaneIdForTab,
  findTabIdForDocument,
  insertTab,
  listPaneIds,
  moveTab as moveTabInLayout,
  removePane,
  removeTab,
  setTabLanguageOverride,
  splitPane as splitPaneInLayout,
  type EditorLayoutState,
  type EditorTab,
  type PaneId,
  type SplitDirection,
} from "../features/editor/layout";
import {
  canFormatLanguage,
  resolveLanguageId,
  type LanguageId,
} from "../features/editor/languages";
import { useI18n } from "../i18n";
import { formatDocument } from "../services/editor";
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

export type DocumentViewState = {
  document: LoadedDocument;
  text: string;
  dirty: boolean;
  revision: number;
};

export type FormatApplyResult = {
  tabId: string;
  docId: string;
  text: string;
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
  // Active document (the active tab of the active pane) compatibility surface.
  document: LoadedDocument | null;
  text: string;
  dirty: boolean;
  busy: boolean;
  revision: number;
  setText: (text: string) => void;
  // Tabs and split panes.
  layout: EditorLayoutState;
  documentStates: Record<string, DocumentViewState>;
  setTextForDocument: (docId: string, text: string) => void;
  activatePane: (paneId: PaneId) => void;
  activateTab: (paneId: PaneId, tabId: string) => void;
  closeTab: (paneId: PaneId, tabId: string) => Promise<void>;
  moveTab: (tabId: string, targetPaneId: PaneId, index?: number) => void;
  splitActive: (direction: SplitDirection) => void;
  closePane: (paneId: PaneId) => Promise<void>;
  setTabLanguage: (tabId: string, languageOverride: LanguageId | null) => void;
  formatActive: () => Promise<FormatApplyResult | null>;
  // Document commands (File menu / Explorer).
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

/** Owns open-document sessions, tabs and the arbitrary split-pane layout. */
export function DocumentsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { t, formatError: formatAppError } = useI18n();

  const [sessions, setSessionsState] = useState<Record<string, DocumentSession>>({});
  const sessionsRef = useRef<Record<string, DocumentSession>>({});

  const initialLayoutRef = useRef<EditorLayoutState | null>(null);
  if (!initialLayoutRef.current) initialLayoutRef.current = createInitialLayout("pane-1");
  const [layout, setLayoutState] = useState<EditorLayoutState>(initialLayoutRef.current);
  const layoutRef = useRef<EditorLayoutState>(initialLayoutRef.current);
  const paneCounterRef = useRef(1);
  const splitCounterRef = useRef(0);
  const tabCounterRef = useRef(0);
  const activeOrderRef = useRef<string[]>([]);

  const [busy, setBusyState] = useState(false);
  const busyRef = useRef(false);
  const stampStatusRef = useRef<StampStatus>("unchanged");

  const [modalState, setModalState] = useState<ModalState | null>(null);
  const modalRef = useRef<ModalState | null>(null);

  const nextTabId = useCallback(() => `tab-${++tabCounterRef.current}`, []);
  const nextPaneId = useCallback(() => `pane-${++paneCounterRef.current}`, []);

  const syncSessions = useCallback((next: Record<string, DocumentSession>) => {
    sessionsRef.current = next;
    setSessionsState(next);
  }, []);

  const updateLayout = useCallback(
    (updater: (current: EditorLayoutState) => EditorLayoutState): EditorLayoutState => {
      const next = updater(layoutRef.current);
      if (next !== layoutRef.current) {
        layoutRef.current = next;
        setLayoutState(next);
      }
      return next;
    },
    [],
  );

  const recordActivation = useCallback((docId: string) => {
    activeOrderRef.current = [...activeOrderRef.current.filter((id) => id !== docId), docId];
    stampStatusRef.current = "unchanged";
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

  const getActiveTab = useCallback((): EditorTab | null => {
    return activeTabOfPane(layoutRef.current, layoutRef.current.activePaneId);
  }, []);

  const getActiveSession = useCallback((): DocumentSession | null => {
    const tab = getActiveTab();
    return tab ? sessionsRef.current[tab.docId] ?? null : null;
  }, [getActiveTab]);

  /** Finds and focuses the pane/tab that already owns `docId` (no duplicates). */
  const activateDocument = useCallback(
    (docId: string): boolean => {
      const tabId = findTabIdForDocument(layoutRef.current, docId);
      if (!tabId) return false;
      const paneId = findPaneIdForTab(layoutRef.current, tabId);
      if (!paneId) return false;
      updateLayout((current) => activateTabInLayout(current, paneId, tabId));
      recordActivation(docId);
      return true;
    },
    [recordActivation, updateLayout],
  );

  // Removes tabs from the pane tree and keeps the active pane/tab valid.
  // The next active tab is the neighbour chosen by the pure layout model,
  // which also collapses a secondary pane that lost its last tab.
  const removeLayoutTabs = useCallback(
    (tabIds: string[]): boolean => {
      const existing = tabIds.filter((tabId) => layoutRef.current.tabs[tabId]);
      if (existing.length === 0) return false;
      const previousActiveDoc = getActiveTab()?.docId ?? null;

      let nextLayout = layoutRef.current;
      for (const tabId of existing) {
        nextLayout = removeTab(nextLayout, tabId).state;
      }
      if (!nextLayout.panes[nextLayout.activePaneId]) {
        const first = listPaneIds(nextLayout.tree)[0];
        if (first) nextLayout = activatePaneInLayout(nextLayout, first);
      }
      updateLayout(() => nextLayout);
      activeOrderRef.current = activeOrderRef.current.filter(
        (docId) => findTabIdForDocument(layoutRef.current, docId) !== null,
      );

      const activeTab = getActiveTab();
      if (activeTab) {
        if (activeTab.docId !== previousActiveDoc) recordActivation(activeTab.docId);
      } else {
        const preferred = [...activeOrderRef.current]
          .reverse()
          .find((docId) => findTabIdForDocument(layoutRef.current, docId) !== null);
        if (preferred) activateDocument(preferred);
      }
      return true;
    },
    [activateDocument, getActiveTab, recordActivation, updateLayout],
  );

  const removeSessions = useCallback(
    (ids: string[], closeOnBackend: boolean): boolean => {
      const removeSet = new Set(ids.filter((id) => sessionsRef.current[id]));
      if (removeSet.size === 0) return false;

      const nextSessions = { ...sessionsRef.current };
      for (const id of removeSet) delete nextSessions[id];
      syncSessions(nextSessions);

      const tabsToRemove = Object.values(layoutRef.current.tabs)
        .filter((tab) => removeSet.has(tab.docId))
        .map((tab) => tab.id);
      removeLayoutTabs(tabsToRemove);
      activeOrderRef.current = activeOrderRef.current.filter(
        (id) => !removeSet.has(id) && findTabIdForDocument(layoutRef.current, id) !== null,
      );

      if (closeOnBackend) {
        for (const id of removeSet) void fileService.closeDocument(id).catch(() => {});
      }
      return true;
    },
    [removeLayoutTabs, syncSessions],
  );

  const adoptLoadedDocument = useCallback(
    (loaded: LoadedDocument, targetPaneId?: PaneId) => {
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
      } else {
        const session: DocumentSession = {
          document: loaded,
          text: loaded.text,
          baselineText: loaded.text,
          revision: 1,
        };
        syncSessions({ ...sessionsRef.current, [loaded.docId]: session });
      }

      if (existing && activateDocument(loaded.docId)) return;
      if (!existing && activateDocument(loaded.docId)) return;

      const tab: EditorTab = {
        id: nextTabId(),
        docId: loaded.docId,
        languageOverride: null,
      };
      const preferredPane =
        targetPaneId && layoutRef.current.panes[targetPaneId]
          ? targetPaneId
          : layoutRef.current.activePaneId;
      updateLayout((current) => insertTab(current, preferredPane, tab));
      recordActivation(loaded.docId);
    },
    [activateDocument, nextTabId, recordActivation, syncSessions, updateLayout],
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
        if (cancelled || Object.keys(sessionsRef.current).length > 0) {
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
        const tab: EditorTab = {
          id: nextTabId(),
          docId: loaded.docId,
          languageOverride: null,
        };
        updateLayout((current) =>
          insertTab(current, current.activePaneId, tab),
        );
        recordActivation(loaded.docId);
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error("cat# failed to create the initial untitled document", error);
      });
    return () => {
      cancelled = true;
    };
  }, [nextTabId, recordActivation, syncSessions, updateLayout]);

  const openWorkspaceFile = useCallback(
    async (relPath: string) => {
      if (busyRef.current) return;
      // Single click on an already-open workspace file activates its existing
      // pane/tab and buffer (including unsaved edits) without touching backend.
      const wantedKey = pathKey(relPath);
      const existing = Object.values(sessionsRef.current).find(
        (session) =>
          session.document.kind === "workspace" &&
          pathKey(session.document.displayPath) === wantedKey,
      );
      if (existing) {
        activateDocument(existing.document.docId);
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
    [activateDocument, adoptLoadedDocument, begin, end, ensureOpenable, reportError],
  );

  const openExternalFile = useCallback(async () => {
    if (!begin()) return;
    try {
      const grants = await fileService.pickExternalFiles();
      if (grants.length === 0) return;
      for (const grant of grants) {
        const stat = await fileService.statGrant(grant.grantId);
        if (!(await ensureOpenable(grant.displayName, stat))) continue;
        const loaded = await fileService.openGrantDocument(grant.grantId);
        adoptLoadedDocument(loaded);
      }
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
      // new one; dirty sessions stay open in their tabs so no edits are lost.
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

  const closeTab = useCallback(
    async (paneId: PaneId, tabId: string) => {
      const pane = layoutRef.current.panes[paneId];
      const tab = layoutRef.current.tabs[tabId];
      if (!pane || !tab || !pane.tabIds.includes(tabId)) return;
      const session = sessionsRef.current[tab.docId];
      if (!session) {
        // An empty tab without a live document session has no unsaved data,
        // so it can always be removed from the layout (even while busy).
        removeLayoutTabs([tabId]);
        return;
      }
      if (busyRef.current) return;
      if (isDirtySession(session)) {
        const discard = await askDiscard(session.document.title);
        if (!discard) return;
      }
      if (!begin()) return;
      try {
        try {
          await fileService.closeDocument(session.document.docId);
        } catch (error) {
          if (toAppError(error).code !== "DOCUMENT_NOT_FOUND") throw error;
        }
        removeSessions([session.document.docId], false);
      } catch (error) {
        reportError(error);
      } finally {
        end();
      }
    },
    [askDiscard, begin, end, removeLayoutTabs, removeSessions, reportError],
  );

  const close = useCallback(async () => {
    const paneId = layoutRef.current.activePaneId;
    const tab = activeTabOfPane(layoutRef.current, paneId);
    if (!tab) return;
    await closeTab(paneId, tab.id);
  }, [closeTab]);

  const activateTab = useCallback(
    (paneId: PaneId, tabId: string) => {
      const tab = layoutRef.current.tabs[tabId];
      if (!tab) return;
      updateLayout((current) => activateTabInLayout(current, paneId, tabId));
      recordActivation(tab.docId);
    },
    [recordActivation, updateLayout],
  );

  const activatePane = useCallback(
    (paneId: PaneId) => {
      const next = updateLayout((current) => activatePaneInLayout(current, paneId));
      const tab = activeTabOfPane(next, paneId);
      if (tab) recordActivation(tab.docId);
    },
    [recordActivation, updateLayout],
  );

  const moveTab = useCallback(
    (tabId: string, targetPaneId: PaneId, index?: number) => {
      if (!layoutRef.current.tabs[tabId] || !layoutRef.current.panes[targetPaneId]) return;
      updateLayout((current) => moveTabInLayout(current, tabId, targetPaneId, index));
      const tab = layoutRef.current.tabs[tabId];
      if (tab) recordActivation(tab.docId);
    },
    [recordActivation, updateLayout],
  );

  const splitActive = useCallback(
    (direction: SplitDirection) => {
      const current = layoutRef.current;
      const paneId = current.activePaneId;
      const activeTab = activeTabOfPane(current, paneId);
      if (!activeTab) return;
      const newPaneId = nextPaneId();
      const splitId = `split-${++splitCounterRef.current}`;
      let next = updateLayout((state) =>
        splitPaneInLayout(state, paneId, direction, newPaneId, splitId),
      );
      next = updateLayout((state) => moveTabInLayout(state, activeTab.id, newPaneId));
      const tab = next.tabs[activeTab.id];
      if (tab) recordActivation(tab.docId);
    },
    [nextPaneId, recordActivation, updateLayout],
  );

  const closePane = useCallback(
    async (paneId: PaneId) => {
      const current = layoutRef.current;
      const pane = current.panes[paneId];
      if (!pane || busyRef.current || Object.keys(current.panes).length <= 1) return;
      const docIds = Array.from(
        new Set(pane.tabIds.map((tabId) => current.tabs[tabId]?.docId).filter((id): id is string => Boolean(id))),
      );
      // Ask for every dirty tab in this pane before closing anything, so a
      // cancel never leaves the pane partially closed.
      for (const docId of docIds) {
        const session = sessionsRef.current[docId];
        if (session && isDirtySession(session)) {
          const discard = await askDiscard(session.document.title);
          if (!discard) return;
        }
      }
      if (!begin()) return;
      try {
        for (const docId of docIds) {
          try {
            await fileService.closeDocument(docId);
          } catch (error) {
            if (toAppError(error).code !== "DOCUMENT_NOT_FOUND") throw error;
          }
        }
        if (docIds.length > 0) removeSessions(docIds, false);
        updateLayout((state) => removePane(state, paneId));
      } catch (error) {
        reportError(error);
      } finally {
        end();
      }
    },
    [askDiscard, begin, end, removeSessions, reportError, updateLayout],
  );

  const setTabLanguage = useCallback(
    (tabId: string, languageOverride: LanguageId | null) => {
      if (!layoutRef.current.tabs[tabId]) return;
      updateLayout((state) => setTabLanguageOverride(state, tabId, languageOverride));
    },
    [updateLayout],
  );

  const formatActive = useCallback(async (): Promise<FormatApplyResult | null> => {
    const session = getActiveSession();
    const tab = getActiveTab();
    if (!session || !tab || busyRef.current) return null;
    if (session.document.readOnly) {
      reportError(userError("ACCESS_DENIED"));
      return null;
    }
    const languageId = resolveLanguageId(session.document.title, tab.languageOverride);
    if (!canFormatLanguage(languageId)) return null;
    if (!begin()) return null;
    const originalText = session.text;
    try {
      const result = await formatDocument({
        docId: session.document.docId,
        text: originalText,
        languageId,
      });
      const current = sessionsRef.current[session.document.docId];
      const activeTab = getActiveTab();
      if (!current || current.text !== originalText || activeTab?.id !== tab.id) {
        toast.warning(t("documents.formatStale"));
        return null;
      }
      toast.success(t("documents.toast.formatted", { formatter: result.formatter }));
      return { tabId: tab.id, docId: session.document.docId, text: result.text };
    } catch (error) {
      reportError(error);
      return null;
    } finally {
      end();
    }
  }, [begin, end, getActiveSession, getActiveTab, reportError, t, toast]);

  const setTextForDocument = useCallback(
    (docId: string, next: string) => {
      const current = sessionsRef.current[docId];
      if (!current || current.text === next) return;
      const updated: DocumentSession = { ...current, text: next };
      syncSessions({ ...sessionsRef.current, [docId]: updated });
    },
    [syncSessions],
  );

  const setText = useCallback(
    (next: string) => {
      const docId = getActiveTab()?.docId;
      if (!docId) return;
      setTextForDocument(docId, next);
    },
    [getActiveTab, setTextForDocument],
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
    const dirty = Object.values(sessionsRef.current).filter(
      (session) => session.document.kind === "workspace" && isDirtySession(session),
    );
    for (const session of dirty) {
      if (!(await askDiscard(session.document.title))) return false;
    }
    return true;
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
          if (getActiveTab()?.docId !== docId) return;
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
  }, [getActiveSession, getActiveTab, t, toast]);

  const activeTab = activeTabOfPane(layout, layout.activePaneId);
  const activeSession = activeTab ? sessions[activeTab.docId] ?? null : null;
  const document = activeSession?.document ?? null;
  const text = activeSession?.text ?? "";
  const dirty = activeSession ? isDirtySession(activeSession) : false;
  const revision = activeSession?.revision ?? 0;

  const documentStates = useMemo<Record<string, DocumentViewState>>(() => {
    const result: Record<string, DocumentViewState> = {};
    for (const [docId, session] of Object.entries(sessions)) {
      result[docId] = {
        document: session.document,
        text: session.text,
        dirty: isDirtySession(session),
        revision: session.revision,
      };
    }
    return result;
  }, [sessions]);

  const value = useMemo<DocumentsContextValue>(
    () => ({
      document,
      text,
      dirty,
      busy,
      revision,
      setText,
      layout,
      documentStates,
      setTextForDocument,
      activatePane,
      activateTab,
      closeTab,
      moveTab,
      splitActive,
      closePane,
      setTabLanguage,
      formatActive,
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
      activatePane,
      activateTab,
      busy,
      close,
      closePane,
      closeTab,
      confirmWorkspaceClose,
      dirty,
      document,
      documentStates,
      formatActive,
      layout,
      moveTab,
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
      setTabLanguage,
      setText,
      setTextForDocument,
      splitActive,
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
