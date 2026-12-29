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

import type { AppError, RestoredDocument_Serialize, StampStatus } from "../bindings";
import { Modal } from "../components/Modal";
import {
  SIDE_PANEL_DEFAULT_WIDTH,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH,
} from "../components/SidePanel";
import { useToast } from "../components/Toast";
import {
  activatePane as activatePaneInLayout,
  activateTab as activateTabInLayout,
  activeTabOfPane,
  canSplitLayout as canSplitLayoutModel,
  collapseToSinglePane,
  countEligibleTabs,
  createInitialLayout,
  findPaneIdForTab,
  findTabIdForDocument,
  insertTab,
  listPaneIds,
  moveTab as moveTabInLayout,
  removePane,
  removeTab,
  setSplitRatio as setSplitRatioInLayout,
  setTabLanguageOverride,
  splitBlockReason as splitBlockReasonModel,
  splitPane as splitPaneInLayout,
  type EditorLayoutState,
  type EditorTab,
  type PaneId,
  type SplitBlockReason,
  type SplitDirection,
} from "../features/editor/layout";
import {
  canFormatLanguage,
  resolveLanguageId,
  type LanguageId,
} from "../features/editor/languages";
import { DraftJournal } from "../features/session/draftJournal";
import {
  buildSessionSnapshot,
  maxNumericSuffix,
  restoreActiveTool,
  restoreLayoutState,
  restoreToolStates,
} from "../features/session/sessionLayout";
import { DEFAULT_TOOL_ID, type ToolId } from "../features/tools/types";
import { useCloseHandshake } from "../features/session/useCloseHandshake";
import { useI18n } from "../i18n";
import { formatDocument } from "../services/editor";
import { toAppError } from "../services/errors";
import * as fileService from "../services/files";
import type {
  DocSummary,
  FileStat,
  LoadedDocument,
  SavedDocument,
  WorkspaceInfo,
} from "../services/files";
import {
  draftAppend as draftAppendService,
  draftBegin as draftBeginService,
  draftCheckpoint as draftCheckpointService,
  draftDelete as draftDeleteService,
  draftRead as draftReadService,
  getBootstrap,
  saveSession as saveSessionService,
} from "../services/session";
import { useSettings } from "./settings";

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
  return session.forceDirty === true || session.text !== session.baselineText;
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
  /** Restored dirty drafts have no trusted baseline text and stay dirty until saved/reloaded. */
  forceDirty?: boolean;
};

type SaveOutcome = "saved" | "conflict" | "failed";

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
  // Persisted Tool Views / panel session state (SQLite ui_state).
  sidebarVisible: boolean;
  activeTool: ToolId;
  sidebarWidth: number;
  setSidebarVisible: (visible: boolean) => void;
  setActiveTool: (tool: ToolId) => void;
  activateTool: (tool: ToolId) => void;
  toggleTool: (tool: ToolId) => void;
  toggleSidebar: () => void;
  setSidebarWidth: (width: number) => void;
  /** Opaque per-tool view state persisted inside the existing session snapshot. */
  toolStates: Record<string, unknown>;
  setToolState: (toolId: string, state: unknown) => void;
  /** True once session bootstrap (workspace, tools, tabs, drafts) finished. */
  sessionReady: boolean;
  /** True when the layout is a single pane with at least two live tabs. */
  canSplit: boolean;
  /** Explains why splitting is unavailable (`needsTabs` / `alreadySplit`). */
  splitBlockReason: SplitBlockReason | null;
  workspace: WorkspaceInfo | null;
  settingsError: AppError | null;
  settingsPath: string | null;
  dismissSettingsError: () => void;
  setTextForDocument: (docId: string, text: string) => void;
  activatePane: (paneId: PaneId) => void;
  activateTab: (paneId: PaneId, tabId: string) => void;
  closeTab: (paneId: PaneId, tabId: string) => Promise<void>;
  moveTab: (tabId: string, targetPaneId: PaneId, index?: number) => void;
  splitActive: (direction: SplitDirection) => void;
  setSplitRatio: (splitId: string, ratio: number) => void;
  closePane: (paneId: PaneId) => Promise<void>;
  setTabLanguage: (tabId: string, languageOverride: LanguageId | null) => void;
  formatActive: () => Promise<FormatApplyResult | null>;
  // Document commands (File menu / Explorer).
  openWorkspaceFile: (relPath: string) => Promise<string | null>;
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
  const { settings, loaded: settingsLoaded } = useSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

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

  // Persisted panel/session state.
  const [sidebarVisible, setSidebarVisibleState] = useState(true);
  const sidebarVisibleRef = useRef(true);
  const [activeTool, setActiveToolState] = useState<ToolId>(DEFAULT_TOOL_ID);
  const activeToolRef = useRef<ToolId>(DEFAULT_TOOL_ID);
  const [toolStates, setToolStatesState] = useState<Record<string, unknown>>({});
  const toolStatesRef = useRef<Record<string, unknown>>({});
  const [sidebarWidth, setSidebarWidthState] = useState(SIDE_PANEL_DEFAULT_WIDTH);
  const sidebarWidthRef = useRef(SIDE_PANEL_DEFAULT_WIDTH);
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [settingsError, setSettingsError] = useState<AppError | null>(null);
  const [settingsPath, setSettingsPath] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const sessionReadyRef = useRef(false);

  const setSidebarVisible = useCallback((visible: boolean) => {
    sidebarVisibleRef.current = visible;
    setSidebarVisibleState(visible);
  }, []);
  const setActiveTool = useCallback((tool: ToolId) => {
    activeToolRef.current = tool;
    setActiveToolState(tool);
  }, []);
  const activateTool = useCallback(
    (tool: ToolId) => {
      activeToolRef.current = tool;
      setActiveToolState(tool);
      sidebarVisibleRef.current = true;
      setSidebarVisibleState(true);
    },
    [],
  );
  const toggleTool = useCallback(
    (tool: ToolId) => {
      if (activeToolRef.current === tool && sidebarVisibleRef.current) {
        sidebarVisibleRef.current = false;
        setSidebarVisibleState(false);
      } else {
        activeToolRef.current = tool;
        setActiveToolState(tool);
        sidebarVisibleRef.current = true;
        setSidebarVisibleState(true);
      }
    },
    [],
  );
  const toggleSidebar = useCallback(
    () => setSidebarVisible(!sidebarVisibleRef.current),
    [setSidebarVisible],
  );
  const setToolState = useCallback((toolId: string, state: unknown) => {
    const next = { ...toolStatesRef.current, [toolId]: state };
    toolStatesRef.current = next;
    setToolStatesState(next);
    scheduleSessionSaveRef.current();
  }, []);
  const restoreToolStatesFromSession = useCallback((states: Record<string, unknown>) => {
    toolStatesRef.current = states;
    setToolStatesState(states);
  }, []);
  const setSidebarWidth = useCallback((width: number) => {
    const clamped = Math.max(
      SIDE_PANEL_MIN_WIDTH,
      Math.min(SIDE_PANEL_MAX_WIDTH, Math.round(Number.isFinite(width) ? width : SIDE_PANEL_DEFAULT_WIDTH)),
    );
    sidebarWidthRef.current = clamped;
    setSidebarWidthState(clamped);
  }, []);
  const dismissSettingsError = useCallback(() => setSettingsError(null), []);

  const [draftIds, setDraftIdsState] = useState<Record<string, string>>({});
  const draftIdsRef = useRef<Record<string, string>>({});
  const syncDraftIds = useCallback((next: Record<string, string>) => {
    draftIdsRef.current = next;
    setDraftIdsState(next);
  }, []);

  const scheduleSessionSaveRef = useRef<() => void>(() => {});
  const sessionSaveTimerRef = useRef<number | null>(null);
  const sessionSaveChainRef = useRef<Promise<void>>(Promise.resolve());

  const onDraftChangedRef = useRef<(docId: string, draftId: string | null) => void>(() => {});
  const onDraftWarningRef = useRef<(error: unknown) => void>(() => {});
  const journalRef = useRef<DraftJournal | null>(null);
  if (!journalRef.current) {
    journalRef.current = new DraftJournal(
      {
        begin: draftBeginService,
        append: draftAppendService,
        checkpoint: draftCheckpointService,
        read: draftReadService,
        remove: draftDeleteService,
      },
      {
        onDraftChanged: (docId, draftId) => onDraftChangedRef.current(docId, draftId),
        onWarning: (error) => onDraftWarningRef.current(error),
      },
    );
  }
  const journal = journalRef.current;
  const autosaveInFlightRef = useRef<Set<string>>(new Set());
  const autosavePausedRef = useRef<Set<string>>(new Set());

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

  onDraftChangedRef.current = (docId: string, draftId: string | null) => {
    const next = { ...draftIdsRef.current };
    if (draftId) next[docId] = draftId;
    else delete next[docId];
    draftIdsRef.current = next;
    setDraftIdsState(next);
    scheduleSessionSaveRef.current();
  };
  onDraftWarningRef.current = (error: unknown) => {
    toast.warning(formatAppError(toAppError(error)));
  };

  const enqueueSessionSave = useCallback((): Promise<void> => {
    if (!sessionReadyRef.current) return Promise.resolve();
    const run = sessionSaveChainRef.current.then(async () => {
      if (!sessionReadyRef.current) return;
      try {
        const toolViewSettings = settingsRef.current.toolViews;
        const snapshot = buildSessionSnapshot(
          layoutRef.current,
          sidebarVisibleRef.current,
          toolViewSettings.rememberActiveTool ? activeToolRef.current : DEFAULT_TOOL_ID,
          toolViewSettings.preservePanelWidth
            ? sidebarWidthRef.current
            : SIDE_PANEL_DEFAULT_WIDTH,
          draftIdsRef.current,
          toolViewSettings.preserveState ? toolStatesRef.current : {},
        );
        await saveSessionService(snapshot);
      } catch (error) {
        const normalized = toAppError(error);
        console.error("cat# failed to save session state", normalized);
        toast.error(formatAppError(normalized));
      }
    });
    sessionSaveChainRef.current = run.catch(() => {});
    return run;
  }, [formatAppError, toast]);

  const scheduleSessionSave = useCallback(() => {
    if (!sessionReadyRef.current) return;
    if (sessionSaveTimerRef.current !== null) {
      window.clearTimeout(sessionSaveTimerRef.current);
    }
    sessionSaveTimerRef.current = window.setTimeout(() => {
      sessionSaveTimerRef.current = null;
      void enqueueSessionSave();
    }, 250);
  }, [enqueueSessionSave]);
  scheduleSessionSaveRef.current = scheduleSessionSave;

  const flushForClose = useCallback(async () => {
    if (sessionSaveTimerRef.current !== null) {
      window.clearTimeout(sessionSaveTimerRef.current);
      sessionSaveTimerRef.current = null;
    }
    for (const session of Object.values(sessionsRef.current)) {
      if (!isDirtySession(session)) continue;
      try {
        await journalRef.current?.protect(session.document.docId, session.text);
      } catch (error) {
        console.warn("cat# failed to protect draft before close", error);
      }
    }
    await enqueueSessionSave();
  }, [enqueueSessionSave]);

  useCloseHandshake(flushForClose);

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
      // When fewer than two live tabs remain, a split layout is no longer
      // useful: collapse to one pane while keeping every remaining tab,
      // session buffer and dirty state intact.
      if (
        listPaneIds(nextLayout.tree).length > 1 &&
        countEligibleTabs(
          nextLayout,
          (tab) => sessionsRef.current[tab.docId] !== undefined,
        ) < 2
      ) {
        const previousDocTab = previousActiveDoc
          ? Object.values(nextLayout.tabs).find((tab) => tab.docId === previousActiveDoc)
          : undefined;
        nextLayout = collapseToSinglePane(nextLayout, previousDocTab?.id);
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
      for (const id of removeSet) void journal.discard(id);
      return true;
    },
    [journal, removeLayoutTabs, syncSessions],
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

  const createInitialUntitled = useCallback(async () => {
    const summary = await fileService.createUntitledDocument();
    if (Object.keys(sessionsRef.current).length > 0) {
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
    updateLayout((current) => insertTab(current, current.activePaneId, tab));
    recordActivation(loaded.docId);
  }, [nextTabId, recordActivation, syncSessions, updateLayout]);

  // Startup bootstrap: restore workspace, panels, layout/tabs and dirty drafts.
  // Wait for settings so Tool Views preferences are applied before restoring.
  useEffect(() => {
    if (!settingsLoaded) return;
    let cancelled = false;

    const restoredToLoaded = (doc: RestoredDocument_Serialize): LoadedDocument => ({
      docId: doc.docId,
      title: doc.title,
      displayPath: doc.displayPath,
      kind: doc.kind,
      text: "",
      encoding: doc.encoding,
      eol: doc.eol,
      stamp: doc.stamp,
      readOnly: doc.readOnly,
    });

    const applyBootstrap = async () => {
      let boot: Awaited<ReturnType<typeof getBootstrap>> | null = null;
      try {
        boot = await getBootstrap();
      } catch (error) {
        if (!cancelled) {
          console.error("cat# bootstrap failed; starting with defaults", error);
          toast.warning(formatAppError(toAppError(error)));
        }
      }
      if (cancelled) return;

      if (boot) {
        setWorkspace(boot.workspace);
        setSettingsError(boot.settingsError ?? null);
        setSettingsPath(boot.settingsPath ?? null);
        const toolViewSettings = settingsRef.current.toolViews;
        setSidebarVisible(boot.session.sidebarVisible);
        setActiveTool(
          toolViewSettings.rememberActiveTool
            ? restoreActiveTool(boot.session)
            : DEFAULT_TOOL_ID,
        );
        restoreToolStatesFromSession(
          toolViewSettings.preserveState ? restoreToolStates(boot.session) : {},
        );
        setSidebarWidth(
          toolViewSettings.preservePanelWidth
            ? boot.session.sidebarWidth
            : SIDE_PANEL_DEFAULT_WIDTH,
        );

        let restoredLayout = restoreLayoutState(boot.session);
        const docsById = new Map(boot.session.documents.map((doc) => [doc.docId, doc]));
        const nextSessions: Record<string, DocumentSession> = {};
        const nextDraftIds: Record<string, string> = {};
        let missingCount = 0;
        const seenDocs = new Set<string>();

        for (const tab of boot.session.tabs) {
          if (seenDocs.has(tab.docId)) continue;
          seenDocs.add(tab.docId);
          const base = docsById.get(tab.docId);
          if (!base) continue;
          let loaded = restoredToLoaded(base);
          let text = "";
          let baselineText = "";
          let forceDirty = false;

          if (tab.draftId) {
            nextDraftIds[tab.docId] = tab.draftId;
            try {
              const restored = await journal.restore(tab.docId, tab.draftId);
              if (cancelled) return;
              text = restored.text;
              baselineText = "";
              forceDirty = true;
              if (restored.truncated) {
                toast.warning(t("documents.draftTruncated", { name: base.title }));
              }
            } catch (error) {
              if (cancelled) return;
              forceDirty = true;
              toast.warning(formatAppError(toAppError(error)));
            }
          } else if (base.missing) {
            missingCount += 1;
          } else {
            try {
              const fromDisk = await fileService.loadDocument(tab.docId);
              if (cancelled) return;
              loaded = fromDisk;
              text = fromDisk.text;
              baselineText = fromDisk.text;
            } catch (error) {
              if (cancelled) return;
              missingCount += 1;
              console.warn("cat# failed to reload restored document", tab.docId, error);
            }
          }
          nextSessions[tab.docId] = {
            document: loaded,
            text,
            baselineText,
            revision: 1,
            forceDirty,
          };
        }
        if (cancelled) return;

        // A restored split with fewer than two live tabs is normalized to a
        // single pane without closing any documents or losing dirty buffers.
        if (
          listPaneIds(restoredLayout.tree).length > 1 &&
          countEligibleTabs(restoredLayout, (tab) => nextSessions[tab.docId] !== undefined) < 2
        ) {
          restoredLayout = collapseToSinglePane(restoredLayout);
        }

        if (boot.session.tabs.length === 0) {
          try {
            await createInitialUntitled();
          } catch (error) {
            console.error("cat# failed to create the initial untitled document", error);
          }
        } else {
          tabCounterRef.current = Math.max(
            tabCounterRef.current,
            maxNumericSuffix(Object.keys(restoredLayout.tabs), "tab-"),
          );
          paneCounterRef.current = Math.max(
            paneCounterRef.current,
            maxNumericSuffix(Object.keys(restoredLayout.panes), "pane-"),
          );
          layoutRef.current = restoredLayout;
          setLayoutState(restoredLayout);
          syncSessions(nextSessions);
          syncDraftIds(nextDraftIds);
          activeOrderRef.current = Object.values(restoredLayout.panes).flatMap((pane) => {
            const active = pane.activeTabId ? restoredLayout.tabs[pane.activeTabId] : null;
            return active ? [active.docId] : [];
          });
        }
        if (missingCount > 0) {
          toast.warning(t("documents.restoreMissing", { count: missingCount }));
        }
      } else {
        try {
          await createInitialUntitled();
        } catch (error) {
          console.error("cat# failed to create the initial untitled document", error);
        }
      }
      if (cancelled) return;
      sessionReadyRef.current = true;
      setSessionReady(true);
    };

    void applyBootstrap();
    return () => {
      cancelled = true;
      if (sessionSaveTimerRef.current !== null) {
        window.clearTimeout(sessionSaveTimerRef.current);
        sessionSaveTimerRef.current = null;
      }
      void journalRef.current?.dispose();
    };
    // Startup restore runs once after settings load; all mutable state is
    // read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsLoaded]);

  const openWorkspaceFile = useCallback(
    async (relPath: string): Promise<string | null> => {
      if (busyRef.current) return null;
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
        return existing.document.docId;
      }
      if (!begin()) return null;
      try {
        const stat = await fileService.statWorkspace(relPath);
        const name = relPath.split("/").pop() ?? relPath;
        if (!(await ensureOpenable(name, stat))) return null;
        const loaded = await fileService.openWorkspaceDocument(relPath);
        adoptLoadedDocument(loaded);
        return loaded.docId;
      } catch (error) {
        reportError(error);
        return null;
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
      await journal.discard(docId);
      autosavePausedRef.current.delete(docId);
      const updated: DocumentSession = {
        document: loaded,
        text: loaded.text,
        baselineText: loaded.text,
        revision: current.revision + 1,
        forceDirty: false,
      };
      syncSessions({ ...sessionsRef.current, [docId]: updated });
      toast.info(t("documents.toast.reloaded", { name: loaded.title }));
    } catch (error) {
      reportError(error);
    }
  }, [getActiveSession, journal, reportError, syncSessions, t, toast]);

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
      await journal.checkpoint(docId);
      const draftId = journal.getDraftId(docId);
      const saved = await fileService.saveDocumentAs({
        docId,
        text: textToSave,
        encoding: session.document.encoding,
        eol: session.document.eol,
        draftId,
        suggestedName: session.document.title,
      });
      if (!saved) return;
      const current = sessionsRef.current[docId];
      if (!current) {
        journal.didSave(docId, textToSave, textToSave);
        return;
      }
      const updated: DocumentSession = {
        ...current,
        document: applySaved(current.document, saved),
        baselineText: textToSave,
        forceDirty: false,
      };
      syncSessions({ ...sessionsRef.current, [docId]: updated });
      journal.didSave(docId, textToSave, current.text);
      autosavePausedRef.current.delete(docId);
      stampStatusRef.current = "unchanged";
      toast.success(t("documents.toast.saved", { name: saved.title }));
    } catch (error) {
      reportError(error);
    } finally {
      end();
    }
  }, [begin, end, getActiveSession, journal, reportError, syncSessions, t, toast]);

  const saveDocumentById = useCallback(
    async (
      docId: string,
      force: boolean,
      options: { silentSuccess?: boolean } = {},
    ): Promise<SaveOutcome> => {
      const session = sessionsRef.current[docId];
      if (!session) return "failed";
      if (session.document.kind === "untitled") return "failed";
      if (session.document.readOnly) {
        reportError(userError("ACCESS_DENIED"));
        return "failed";
      }
      const textToSave = session.text;
      await journal.checkpoint(docId);
      const draftId = journal.getDraftId(docId);
      try {
        const saved = await fileService.saveDocument({
          docId,
          text: textToSave,
          encoding: session.document.encoding,
          eol: session.document.eol,
          expectedStamp: session.document.stamp,
          force,
          draftId,
        });
        const current = sessionsRef.current[docId];
        if (!current) {
          journal.didSave(docId, textToSave, textToSave);
          return "saved";
        }
        const updated: DocumentSession = {
          ...current,
          document: applySaved(current.document, saved),
          baselineText: textToSave,
          forceDirty: false,
        };
        syncSessions({ ...sessionsRef.current, [docId]: updated });
        journal.didSave(docId, textToSave, current.text);
        autosavePausedRef.current.delete(docId);
        stampStatusRef.current = "unchanged";
        if (!options.silentSuccess) {
          toast.success(t("documents.toast.saved", { name: saved.title }));
        }
        return "saved";
      } catch (error) {
        const normalized = toAppError(error);
        if (normalized.code === "DOCUMENT_CHANGED_ON_DISK") return "conflict";
        if (!options.silentSuccess) {
          toast.error(formatAppError(normalized));
        } else {
          console.warn("cat# autosave failed", normalized);
        }
        return "failed";
      }
    },
    [formatAppError, journal, reportError, syncSessions, t, toast],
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
    const docId = session.document.docId;
    if (!begin()) return;
    try {
      const result = await saveDocumentById(docId, false);
      if (result !== "conflict") return;
      // Explicit user choice is required before overwriting; no auto-retry.
      const title = sessionsRef.current[docId]?.document.title ?? session.document.title;
      const choice = await askConflict(title);
      if (choice === "overwrite") {
        await saveDocumentById(docId, true);
      } else if (choice === "reload") {
        await reloadInternal();
      }
    } finally {
      end();
    }
  }, [askConflict, begin, end, getActiveSession, reloadInternal, reportError, saveAs, saveDocumentById]);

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
      const dirty = isDirtySession(session);
      // A clean untitled scratch buffer has no unsaved data and can be closed
      // even while another operation is busy. Real/dirty documents stay behind
      // the busy guard to keep their backend sequence safe.
      const cleanUntitled = session.document.kind === "untitled" && !dirty;
      if (busyRef.current && !cleanUntitled) {
        toast.warning(t("documents.closeBusy"));
        return;
      }
      if (dirty) {
        const discard = await askDiscard(session.document.title);
        if (!discard) return;
      }
      const started = begin();
      if (!started && !cleanUntitled) {
        toast.warning(t("documents.closeBusy"));
        return;
      }
      try {
        await journal.discard(session.document.docId);
        try {
          await fileService.closeDocument(session.document.docId);
        } catch (error) {
          if (toAppError(error).code !== "DOCUMENT_NOT_FOUND") throw error;
        }
        removeSessions([session.document.docId], false);
      } catch (error) {
        reportError(error);
      } finally {
        if (started) end();
      }
    },
    [askDiscard, begin, end, journal, removeLayoutTabs, removeSessions, reportError, t, toast],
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
      if (
        !canSplitLayoutModel(
          current,
          (tab) => sessionsRef.current[tab.docId] !== undefined,
        )
      ) {
        return;
      }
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

  const setSplitRatio = useCallback(
    (splitId: string, ratio: number) => {
      updateLayout((current) => setSplitRatioInLayout(current, splitId, ratio));
    },
    [updateLayout],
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
          await journal.discard(docId);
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
    [askDiscard, begin, end, journal, removeSessions, reportError, updateLayout],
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
      if (!current.forceDirty && next === current.baselineText) {
        void journal.discard(docId);
      } else {
        journal.textChanged(docId, next);
      }
    },
    [journal, syncSessions],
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

  // Autosave writes only saved workspace/external documents and only while
  // their base stamp is unchanged; conflicts pause autosave for that document.
  const runAutosave = useCallback(async () => {
    if (busyRef.current || !sessionReadyRef.current) return;
    const candidates = Object.values(sessionsRef.current).filter(
      (session) =>
        isDirtySession(session) &&
        session.document.kind !== "untitled" &&
        session.document.stamp !== null &&
        !session.document.readOnly &&
        !autosavePausedRef.current.has(session.document.docId) &&
        !autosaveInFlightRef.current.has(session.document.docId),
    );
    for (const session of candidates) {
      if (busyRef.current) break;
      const docId = session.document.docId;
      if (!sessionsRef.current[docId]) continue;
      autosaveInFlightRef.current.add(docId);
      try {
        const result = await saveDocumentById(docId, false, { silentSuccess: true });
        if (result === "conflict") {
          autosavePausedRef.current.add(docId);
          toast.warning(t("documents.autosavePaused", { name: session.document.title }));
        }
      } finally {
        autosaveInFlightRef.current.delete(docId);
      }
    }
  }, [saveDocumentById, t, toast]);

  useEffect(() => {
    const autosave = settings.editor.autosave;
    if (!autosave.enabled) return;
    const intervalMs = Math.max(5, autosave.intervalSeconds) * 1000;
    const timer = window.setInterval(() => {
      void runAutosave();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [runAutosave, settings.editor.autosave.enabled, settings.editor.autosave.intervalSeconds]);

  const metadataSignature = useMemo(
    () =>
      Object.keys(sessions)
        .sort()
        .map((docId) => {
          const doc = sessions[docId]?.document;
          if (!doc) return docId;
          const stamp = doc.stamp;
          return [
            docId,
            doc.title,
            doc.displayPath,
            doc.kind,
            doc.encoding,
            doc.eol,
            doc.readOnly ? "1" : "0",
            stamp?.fileId ?? "",
            stamp?.size ?? "",
            stamp?.mtimeMs ?? "",
            stamp?.sha256 ?? "",
          ].join("\u0001");
        })
        .join("\u0002"),
    [sessions],
  );
  const draftIdSignature = useMemo(() => JSON.stringify(draftIds), [draftIds]);

  useEffect(() => {
    if (!sessionReady) return;
    scheduleSessionSave();
  }, [
    draftIdSignature,
    layout,
    metadataSignature,
    scheduleSessionSave,
    sessionReady,
    sidebarVisible,
    sidebarWidth,
    activeTool,
    toolStates,
  ]);

  const splitBlockReason = useMemo(
    () => splitBlockReasonModel(layout, (tab) => sessions[tab.docId] !== undefined),
    [layout, sessions],
  );
  const canSplit = splitBlockReason === null;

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
      sidebarVisible,
      activeTool,
      sidebarWidth,
      setSidebarVisible,
      setActiveTool,
      activateTool,
      toggleTool,
      toggleSidebar,
      setSidebarWidth,
      toolStates,
      setToolState,
      sessionReady,
      canSplit,
      splitBlockReason,
      workspace,
      settingsError,
      settingsPath,
      dismissSettingsError,
      setTextForDocument,
      activatePane,
      activateTab,
      closeTab,
      moveTab,
      splitActive,
      setSplitRatio,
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
      dismissSettingsError,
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
      setSidebarVisible,
      setSidebarWidth,
      setTabLanguage,
      setText,
      setTextForDocument,
      settingsError,
      settingsPath,
      sidebarVisible,
      sidebarWidth,
      splitActive,
      setSplitRatio,
      setActiveTool,
      activateTool,
      toggleTool,
      activeTool,
      toolStates,
      setToolState,
      sessionReady,
      canSplit,
      splitBlockReason,
      text,
      toggleSidebar,
      workspace,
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
