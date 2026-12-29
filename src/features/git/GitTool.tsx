import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import type { AppError } from "../../bindings";
import { IconButton } from "../../components/IconButton";
import { Modal } from "../../components/Modal";
import { RefreshIcon } from "../../components/icons";
import { useI18n } from "../../i18n";
import { toAppError } from "../../services/errors";
import type { WorkspaceInfo } from "../../services/files";
import { useSettings } from "../../stores/settings";
import {
  cancelGit,
  checkoutBranch,
  commitChanges,
  createBranch,
  deleteBranch,
  discardPaths,
  fetchRemote,
  getCommitFiles,
  getGitBranches,
  getGitHistory,
  getGitRemotes,
  getGitStatus,
  probeGit,
  pullRemote,
  pushRemote,
  stagePaths,
  unstagePaths,
  type GitBranches,
  type GitChangedFile,
  type GitCommitEntry,
  type GitFileStatus,
  type GitProbe,
  type GitRemoteInfo,
  type GitStatus,
} from "../../services/git";
import type { GitDiffTarget } from "../tools/toolEvents";

export type GitTab = "changes" | "branches" | "history" | "remotes";

export type GitViewState = {
  tab: GitTab;
  selectedPath: string | null;
  filter: string;
  scrollTop: number;
  baseCommitHash: string | null;
  selectedCommitHash: string | null;
};

export type GitToolProps = {
  /** Active workspace (used to reload when the folder changes). */
  workspace: WorkspaceInfo | null;
  /** True while the Git tool view is visible; refreshes on activation. */
  active: boolean;
  initialViewState?: GitViewState | null;
  onViewStateChange?: (state: GitViewState) => void;
  onOpenDiff?: (target: GitDiffTarget) => void;
};

type ConfirmState =
  | { kind: "discard-one"; path: string }
  | { kind: "discard-all"; paths: string[] }
  | { kind: "branch-delete"; name: string };

const HISTORY_PAGE_SIZE = 30;
const TABS: GitTab[] = ["changes", "branches", "history", "remotes"];
const TAB_KEYS = {
  changes: "git.tab.changes",
  branches: "git.tab.branches",
  history: "git.tab.history",
  remotes: "git.tab.remotes",
} as const;

function isGitTab(value: unknown): value is GitTab {
  return typeof value === "string" && (TABS as string[]).includes(value);
}

function formatDate(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return date.toLocaleString(locale, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
}

function statusBadge(file: GitFileStatus): string {
  if (file.untracked) return "U";
  if (file.conflicted) return `${file.indexStatus}${file.worktreeStatus}`;
  if (file.staged && file.unstaged) return `${file.indexStatus}${file.worktreeStatus}`;
  return file.staged ? file.indexStatus : file.worktreeStatus;
}

export function GitTool({
  workspace,
  active,
  initialViewState,
  onViewStateChange,
  onOpenDiff,
}: GitToolProps) {
  const { t, locale, formatError } = useI18n();
  const { settings } = useSettings();
  const gitSettingsRef = useRef(settings.git);
  gitSettingsRef.current = settings.git;
  const commitMessageId = useId();
  const filterId = useId();
  const branchNameId = useId();

  const initial = useRef(initialViewState ?? null).current;
  const initialTab: GitTab = initial && isGitTab(initial.tab) ? initial.tab : "changes";
  const initialScrollTop =
    typeof initial?.scrollTop === "number" && Number.isFinite(initial.scrollTop)
      ? initial.scrollTop
      : 0;
  const [tab, setTab] = useState<GitTab>(initialTab);
  const [selectedPath, setSelectedPath] = useState<string | null>(
    typeof initial?.selectedPath === "string" ? initial.selectedPath : null,
  );
  const [filter, setFilter] = useState(typeof initial?.filter === "string" ? initial.filter : "");
  const [baseCommitHash, setBaseCommitHash] = useState<string | null>(
    typeof initial?.baseCommitHash === "string" ? initial.baseCommitHash : null,
  );
  const [selectedCommitHash, setSelectedCommitHash] = useState<string | null>(
    typeof initial?.selectedCommitHash === "string" ? initial.selectedCommitHash : null,
  );
  const [commitMessage, setCommitMessage] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [probe, setProbe] = useState<GitProbe | null>(null);
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [branches, setBranches] = useState<GitBranches | null>(null);
  const [remotes, setRemotes] = useState<GitRemoteInfo[] | null>(null);
  const [history, setHistory] = useState<GitCommitEntry[]>([]);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedCommit, setSelectedCommit] = useState<GitCommitEntry | null>(null);
  const [commitFiles, setCommitFiles] = useState<GitChangedFile[] | null>(null);
  const [commitFilesLoading, setCommitFilesLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTokenRef = useRef(0);
  const historyTokenRef = useRef(0);
  const busyRef = useRef(false);
  const historyLoadingRef = useRef(false);
  const onViewStateChangeRef = useRef(onViewStateChange);
  onViewStateChangeRef.current = onViewStateChange;
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollPositionsRef = useRef<Record<GitTab, number>>({
    changes: initialTab === "changes" ? initialScrollTop : 0,
    branches: initialTab === "branches" ? initialScrollTop : 0,
    history: initialTab === "history" ? initialScrollTop : 0,
    remotes: initialTab === "remotes" ? initialScrollTop : 0,
  });
  const scrollEmitTimerRef = useRef<number | null>(null);
  const historyCursorRef = useRef<string | null>(null);
  const selectedPathRef = useRef(selectedPath);
  selectedPathRef.current = selectedPath;
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const baseCommitRef = useRef(baseCommitHash);
  baseCommitRef.current = baseCommitHash;
  const selectedCommitHashRef = useRef(selectedCommitHash);
  selectedCommitHashRef.current = selectedCommitHash;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const lastWorkspaceKeyRef = useRef<string | null>(workspace?.rootPath ?? null);

  const emitViewState = useCallback(() => {
    onViewStateChangeRef.current?.({
      tab: tabRef.current,
      selectedPath: selectedPathRef.current,
      filter: filterRef.current,
      scrollTop: scrollPositionsRef.current[tabRef.current] ?? 0,
      baseCommitHash: baseCommitRef.current,
      selectedCommitHash: selectedCommitHashRef.current,
    });
  }, []);

  useEffect(() => {
    emitViewState();
  }, [baseCommitHash, emitViewState, filter, selectedCommitHash, selectedPath, tab]);

  useEffect(
    () => () => {
      if (scrollEmitTimerRef.current !== null) {
        window.clearTimeout(scrollEmitTimerRef.current);
        scrollEmitTimerRef.current = null;
      }
    },
    [],
  );

  const applyStatus = useCallback((next: GitStatus) => {
    setStatus(next);
    setSelectedPath((current) =>
      current && next.files.some((file) => file.path === current) ? current : null,
    );
  }, []);

  const reloadStatusQuiet = useCallback(async () => {
    try {
      const next = await getGitStatus();
      applyStatus(next);
    } catch {
      // A failed refresh after an operation must not hide the operation error.
    }
  }, [applyStatus]);

  const loadBranches = useCallback(async () => {
    try {
      setBranches(await getGitBranches());
    } catch (caught) {
      setError(toAppError(caught));
    }
  }, []);

  const loadRemotes = useCallback(async () => {
    try {
      setRemotes(await getGitRemotes());
    } catch (caught) {
      setError(toAppError(caught));
    }
  }, []);

  const loadHistory = useCallback(
    async (reset: boolean) => {
      if (historyLoadingRef.current && !reset) return;
      const token = reset ? ++historyTokenRef.current : historyTokenRef.current;
      historyLoadingRef.current = true;
      setHistoryLoading(true);
      try {
        const page = await getGitHistory(
          HISTORY_PAGE_SIZE,
          reset ? null : historyCursorRef.current,
        );
        if (token !== historyTokenRef.current) return;
        setHistory((previous) => (reset ? page.commits : [...previous, ...page.commits]));
        historyCursorRef.current = page.nextBeforeHash;
        setHistoryCursor(page.nextBeforeHash);
        setHistoryLoaded(true);
        if (reset) {
          const wanted = selectedCommitHashRef.current;
          if (wanted) {
            const found = page.commits.find((commit) => commit.hash === wanted) ?? null;
            setSelectedCommit(found);
            if (!found) setSelectedCommitHash(null);
          }
        }
      } catch (caught) {
        if (token === historyTokenRef.current) {
          setError(toAppError(caught));
          setHistoryLoaded(true);
        }
      } finally {
        if (token === historyTokenRef.current) {
          historyLoadingRef.current = false;
          setHistoryLoading(false);
        }
      }
    },
    [],
  );

  const refreshAll = useCallback(async () => {
    const token = ++loadTokenRef.current;
    setLoading(true);
    setError(null);
    try {
      const nextProbe = await probeGit();
      if (token !== loadTokenRef.current) return;
      setProbe(nextProbe);
      if (!nextProbe.available || !nextProbe.repoRoot) {
        setStatus(null);
        setBranches(null);
        setRemotes(null);
        setHistory([]);
        setHistoryCursor(null);
        setHistoryLoaded(false);
        setSelectedCommit(null);
        setCommitFiles(null);
        return;
      }
      const nextStatus = await getGitStatus();
      if (token !== loadTokenRef.current) return;
      applyStatus(nextStatus);
      const activeTab = tabRef.current;
      if (activeTab === "branches") {
        await loadBranches();
      } else if (activeTab === "remotes") {
        await loadRemotes();
      } else if (activeTab === "history") {
        await loadHistory(true);
      }
    } catch (caught) {
      if (token === loadTokenRef.current) setError(toAppError(caught));
    } finally {
      if (token === loadTokenRef.current) setLoading(false);
    }
  }, [applyStatus, loadBranches, loadHistory, loadRemotes]);

  // Reset repository-bound data when the workspace folder changes. This
  // effect is declared before the refresh effect so the reload below always
  // uses the fresh token and cleared selections.
  useEffect(() => {
    const key = workspace?.rootPath ?? null;
    if (lastWorkspaceKeyRef.current === key) return;
    lastWorkspaceKeyRef.current = key;
    loadTokenRef.current += 1;
    historyTokenRef.current += 1;
    historyCursorRef.current = null;
    historyLoadingRef.current = false;
    setStatus(null);
    setBranches(null);
    setRemotes(null);
    setHistory([]);
    setHistoryCursor(null);
    setHistoryLoaded(false);
    setSelectedCommit(null);
    setCommitFiles(null);
    setSelectedPath(null);
    setSelectedCommitHash(null);
    setBaseCommitHash(null);
    setError(null);
    setNotice(null);
  }, [workspace?.rootPath]);

  // Refresh when the tool becomes active and when the workspace changes.
  useEffect(() => {
    if (!active) return;
    void refreshAll();
  }, [active, refreshAll, workspace?.rootPath]);

  const repoReady = probe?.available === true && probe.repoRoot !== null;

  // Lazy-load the active tab's data after a probe succeeds.
  useEffect(() => {
    if (!active || !repoReady) return;
    if (tab === "branches" && branches === null) {
      void loadBranches();
    } else if (tab === "remotes" && remotes === null) {
      void loadRemotes();
    } else if (tab === "history" && !historyLoaded && !historyLoadingRef.current) {
      void loadHistory(true);
    }
  }, [active, branches, historyLoaded, loadBranches, loadHistory, loadRemotes, remotes, repoReady, tab]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = scrollPositionsRef.current[tab] ?? 0;
  }, [tab]);

  const loadCommitFilesFor = useCallback(async (hash: string) => {
    setCommitFiles(null);
    setCommitFilesLoading(true);
    try {
      const files = await getCommitFiles(hash);
      setCommitFiles(files);
    } catch (caught) {
      setError(toAppError(caught));
      setCommitFiles([]);
    } finally {
      setCommitFilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedCommit) {
      setCommitFiles(null);
      return;
    }
    void loadCommitFilesFor(selectedCommit.hash);
  }, [loadCommitFilesFor, selectedCommit]);

  const runMutation = useCallback(
    async (operation: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await operation();
      } catch (caught) {
        const appError = toAppError(caught);
        setError(appError);
        if (appError.code === "GIT_CONFLICT" || appError.code === "GIT_TIMEOUT") {
          void reloadStatusQuiet();
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [reloadStatusQuiet],
  );

  const closeConfirm = useCallback(() => {
    if (confirmBusy) return;
    setConfirm(null);
  }, [confirmBusy]);

  const handleScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    scrollPositionsRef.current[tabRef.current] = element.scrollTop;
    if (scrollEmitTimerRef.current !== null) return;
    scrollEmitTimerRef.current = window.setTimeout(() => {
      scrollEmitTimerRef.current = null;
      emitViewState();
    }, 150);
  }, [emitViewState]);

  const selectFile = useCallback((path: string) => {
    setSelectedPath(path);
  }, []);

  const selectCommit = useCallback((commit: GitCommitEntry) => {
    setSelectedCommit(commit);
    setSelectedCommitHash(commit.hash);
  }, []);

  const handleCommit = useCallback(() => {
    void runMutation(async () => {
      const result = await commitChanges(commitMessage);
      applyStatus(result.status);
      setCommitMessage("");
      setNotice(t("git.notice.committed", { hash: result.commitHash.slice(0, 7) }));
      if (gitSettingsRef.current.autoRefreshAfterOperations) {
        setHistory([]);
        historyCursorRef.current = null;
        setHistoryCursor(null);
        setHistoryLoaded(false);
        setSelectedCommit(null);
        setCommitFiles(null);
        setSelectedCommitHash(null);
      }
    });
  }, [applyStatus, commitMessage, runMutation, t]);

  const handleCommitKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!busy && commitMessage.trim().length > 0 && stagedFiles.length > 0) handleCommit();
    }
  };

  const displayFiles = (status?.files ?? []).filter(
    (file) => settings.git.showUntracked || !file.untracked,
  );
  const stagedFiles = displayFiles.filter((file) => file.staged && !file.conflicted);
  const discardableFiles = displayFiles.filter(
    (file) => !file.conflicted && (file.untracked || file.unstaged),
  );
  const filteredFiles = displayFiles.filter((file) => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return true;
    return (
      file.path.toLowerCase().includes(needle) ||
      (file.origPath?.toLowerCase().includes(needle) ?? false)
    );
  });
  const conflicts = filteredFiles.filter((file) => file.conflicted);
  const stagedGroup = filteredFiles.filter((file) => file.staged && !file.conflicted);
  const changes = filteredFiles.filter(
    (file) => !file.conflicted && !file.untracked && !file.staged && file.unstaged,
  );
  const untracked = filteredFiles.filter((file) => file.untracked);
  const selectedFile = selectedPath
    ? (displayFiles.find((file) => file.path === selectedPath) ?? null)
    : null;

  const stageAll = useCallback(() => {
    const paths = displayFiles
      .filter((file) => !file.staged || file.unstaged || file.conflicted)
      .map((file) => file.path);
    if (paths.length === 0) return;
    void runMutation(async () => {
      applyStatus(await stagePaths(paths));
      setNotice(t("git.notice.updated"));
    });
  }, [applyStatus, displayFiles, runMutation, t]);

  const unstageAll = useCallback(() => {
    const paths = displayFiles
      .filter((file) => file.staged && !file.conflicted)
      .map((file) => file.path);
    if (paths.length === 0) return;
    void runMutation(async () => {
      applyStatus(await unstagePaths(paths));
      setNotice(t("git.notice.updated"));
    });
  }, [applyStatus, displayFiles, runMutation, t]);

  const stageFile = useCallback(
    (path: string) => {
      void runMutation(async () => {
        applyStatus(await stagePaths([path]));
        setNotice(t("git.notice.updated"));
      });
    },
    [applyStatus, runMutation, t],
  );

  const unstageFile = useCallback(
    (path: string) => {
      void runMutation(async () => {
        applyStatus(await unstagePaths([path]));
        setNotice(t("git.notice.updated"));
      });
    },
    [applyStatus, runMutation, t],
  );

  const executeConfirm = useCallback(
    async (state: ConfirmState) => {
      setError(null);
      setNotice(null);
      if (state.kind === "discard-one") {
        const path = state.path;
        await runMutation(async () => {
          applyStatus(await discardPaths([path]));
          setNotice(t("git.notice.updated"));
        });
      } else if (state.kind === "discard-all") {
        const paths = state.paths;
        await runMutation(async () => {
          applyStatus(await discardPaths(paths));
          setNotice(t("git.notice.updated"));
        });
      } else {
        const name = state.name;
        await runMutation(async () => {
          const nextBranches = await deleteBranch(name);
          setBranches(nextBranches);
          setNotice(t("git.notice.branchDeleted", { name }));
        });
      }
    },
    [applyStatus, runMutation, t],
  );

  const confirmOperation = useCallback(async () => {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await executeConfirm(confirm);
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  }, [confirm, confirmBusy, executeConfirm]);

  const requestConfirm = useCallback(
    (state: ConfirmState) => {
      if (gitSettingsRef.current.confirmDestructive) {
        setConfirm(state);
        return;
      }
      void executeConfirm(state);
    },
    [executeConfirm],
  );

  const handleCreateBranch = useCallback(() => {
    const name = newBranch.trim();
    if (!name) return;
    void runMutation(async () => {
      const nextBranches = await createBranch(name);
      setBranches(nextBranches);
      setNewBranch("");
      setNotice(t("git.notice.branchCreated", { name }));
    });
  }, [newBranch, runMutation, t]);

  const handleSwitchBranch = useCallback(
    (name: string) => {
      void runMutation(async () => {
        const nextStatus = await checkoutBranch(name);
        applyStatus(nextStatus);
        if (gitSettingsRef.current.autoRefreshAfterOperations) {
          await loadBranches();
        }
        setNotice(t("git.notice.branchSwitched", { name }));
      });
    },
    [applyStatus, loadBranches, runMutation, t],
  );

  const runNetworkAction = useCallback(
    (action: () => Promise<{ summary: string }>) => {
      void runMutation(async () => {
        const result = await action();
        setNotice(result.summary || t("git.notice.done"));
        if (!gitSettingsRef.current.autoRefreshAfterOperations) return;
        await reloadStatusQuiet();
        await loadBranches();
        await loadRemotes();
        setHistory([]);
        historyCursorRef.current = null;
        setHistoryCursor(null);
        setHistoryLoaded(false);
        setSelectedCommit(null);
        if (tabRef.current === "history") {
          await loadHistory(true);
        }
      });
    },
    [loadBranches, loadHistory, loadRemotes, reloadStatusQuiet, runMutation, t],
  );

  // Optional periodic status refresh while the Git tool is active.
  useEffect(() => {
    if (!active || !repoReady || !settings.git.autoRefresh) return;
    const seconds = Math.max(3, Math.min(3600, settings.git.refreshIntervalSeconds || 10));
    const timer = window.setInterval(() => {
      if (busyRef.current || loading) return;
      void (async () => {
        try {
          const nextStatus = await getGitStatus();
          applyStatus(nextStatus);
          if (tabRef.current === "branches") {
            setBranches(await getGitBranches());
          }
        } catch {
          // Periodic refresh is best-effort and does not replace the visible error.
        }
      })();
    }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [
    active,
    applyStatus,
    loading,
    repoReady,
    settings.git.autoRefresh,
    settings.git.refreshIntervalSeconds,
  ]);

  const handleRefresh = useCallback(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleCancel = useCallback(() => {
    void cancelGit().catch(() => {});
  }, []);

  function renderFileRow(file: GitFileStatus) {
    const selected = selectedPath === file.path;
    return (
      <li key={file.path}>
        <button
          type="button"
          className={`git-file${selected ? " git-file--selected" : ""}`}
          aria-pressed={selected}
          onClick={() => selectFile(file.path)}
          title={file.path}
        >
          <span
            className={`git-file__badge git-file__badge--${file.untracked ? "untracked" : file.conflicted ? "conflict" : file.staged ? "staged" : "modified"}`}
          >
            {statusBadge(file)}
          </span>
          <span className="git-file__path">
            {file.path}
            {file.origPath ? (
              <span className="git-file__orig">{t("git.file.renamedFrom", { path: file.origPath })}</span>
            ) : null}
          </span>
        </button>
      </li>
    );
  }

  function renderGroup(
    key: string,
    label: string,
    items: GitFileStatus[],
  ): ReactNode {
    if (items.length === 0) return null;
    return (
      <section key={key} className="git-group" aria-label={label}>
        <h3 className="git-group__title">{label}</h3>
        <ul className="git-group__list">{items.map(renderFileRow)}</ul>
      </section>
    );
  }

  function renderChangesTab(): ReactNode {
    if (!status) return null;
    const canCommit = !busy && commitMessage.trim().length > 0 && stagedFiles.length > 0;
    return (
      <div className="git-section git-section--changes">
        <div className="git-commit">
          <label className="git-field__label" htmlFor={commitMessageId}>
            {t("git.commit.message")}
          </label>
          <textarea
            id={commitMessageId}
            className="git-commit__input"
            rows={3}
            value={commitMessage}
            placeholder={t("git.commit.placeholder")}
            disabled={busy}
            onChange={(event) => setCommitMessage(event.target.value)}
            onKeyDown={handleCommitKeyDown}
          />
          <div className="git-toolbar">
            <button
              type="button"
              className="button button--compact button--primary"
              disabled={!canCommit}
              onClick={handleCommit}
            >
              {t("git.commit.button")}
            </button>
            <button
              type="button"
              className="button button--compact"
              disabled={busy || status.files.length === 0}
              onClick={stageAll}
            >
              {t("git.stageAll")}
            </button>
            <button
              type="button"
              className="button button--compact"
              disabled={busy || stagedFiles.length === 0}
              onClick={unstageAll}
            >
              {t("git.unstageAll")}
            </button>
            {discardableFiles.length > 0 ? (
              <button
                type="button"
                className="button button--compact button--danger"
                disabled={busy}
                onClick={() =>
                  requestConfirm({
                    kind: "discard-all",
                    paths: discardableFiles.map((file) => file.path),
                  })
                }
              >
                {t("git.action.discardAll")}
              </button>
            ) : null}
          </div>
        </div>
        <div className="git-filter">
          <label className="git-field__label" htmlFor={filterId}>
            {t("git.filter.label")}
          </label>
          <input
            id={filterId}
            className="git-filter__input"
            type="text"
            value={filter}
            placeholder={t("git.filter.placeholder")}
            spellCheck={false}
            onChange={(event) => setFilter(event.target.value)}
          />
        </div>
        <div className="git-scroll" ref={scrollRef} onScroll={handleScroll}>
          {status.files.length === 0 ? (
            <p className="git-empty">{t("git.clean")}</p>
          ) : filteredFiles.length === 0 ? (
            <p className="git-empty">{t("git.noMatches")}</p>
          ) : (
            <>
              {renderGroup("conflicts", t("git.group.conflicts", { count: conflicts.length }), conflicts)}
              {renderGroup("staged", t("git.group.staged", { count: stagedGroup.length }), stagedGroup)}
              {renderGroup("changes", t("git.group.changes", { count: changes.length }), changes)}
              {renderGroup(
                "untracked",
                t("git.group.untracked", { count: untracked.length }),
                untracked,
              )}
            </>
          )}
          {selectedFile ? (
            <div className="git-selected" aria-label={t("git.file.selected", { path: selectedFile.path })}>
              <div className="git-selected__path" title={selectedFile.path}>
                {selectedFile.path}
              </div>
              <div className="git-toolbar">
                {selectedFile.untracked || selectedFile.unstaged ? (
                  <button
                    type="button"
                    className="button button--compact"
                    disabled={!onOpenDiff}
                    onClick={() =>
                      onOpenDiff?.({
                        kind: "git-worktree",
                        path: selectedFile.path,
                        scope: "working",
                      })
                    }
                  >
                    {t("git.action.diffWorking")}
                  </button>
                ) : null}
                {selectedFile.staged ? (
                  <button
                    type="button"
                    className="button button--compact"
                    disabled={!onOpenDiff}
                    onClick={() =>
                      onOpenDiff?.({
                        kind: "git-worktree",
                        path: selectedFile.path,
                        scope: "staged",
                      })
                    }
                  >
                    {t("git.action.diffStaged")}
                  </button>
                ) : null}
                {!selectedFile.untracked ? (
                  <button
                    type="button"
                    className="button button--compact"
                    disabled={!onOpenDiff}
                    onClick={() =>
                      onOpenDiff?.({
                        kind: "git-worktree",
                        path: selectedFile.path,
                        scope: "head",
                      })
                    }
                  >
                    {t("git.action.diffHead")}
                  </button>
                ) : null}
                {selectedFile.unstaged || selectedFile.untracked || selectedFile.conflicted ? (
                  <button
                    type="button"
                    className="button button--compact"
                    disabled={busy}
                    onClick={() => stageFile(selectedFile.path)}
                  >
                    {t("git.action.stage")}
                  </button>
                ) : null}
                {selectedFile.staged && !selectedFile.conflicted ? (
                  <button
                    type="button"
                    className="button button--compact"
                    disabled={busy}
                    onClick={() => unstageFile(selectedFile.path)}
                  >
                    {t("git.action.unstage")}
                  </button>
                ) : null}
                {!selectedFile.conflicted &&
                (selectedFile.unstaged || selectedFile.untracked) ? (
                  <button
                    type="button"
                    className="button button--compact button--danger"
                    disabled={busy}
                    onClick={() =>
                      requestConfirm({ kind: "discard-one", path: selectedFile.path })
                    }
                  >
                    {t("git.action.discard")}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  function renderBranchesTab(): ReactNode {
    if (!branches) return null;
    return (
      <div className="git-section git-section--branches">
        <div className="git-scroll" ref={scrollRef} onScroll={handleScroll}>
          <div className="git-branch-create">
            <label className="git-field__label" htmlFor={branchNameId}>
              {t("git.branches.new.label")}
            </label>
            <div className="git-inline">
              <input
                id={branchNameId}
                className="git-input"
                type="text"
                value={newBranch}
                placeholder={t("git.branches.new.placeholder")}
                spellCheck={false}
                disabled={busy}
                onChange={(event) => setNewBranch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    handleCreateBranch();
                  }
                }}
              />
              <button
                type="button"
                className="button button--compact button--primary"
                disabled={busy || newBranch.trim().length === 0}
                onClick={handleCreateBranch}
              >
                {t("git.branches.create")}
              </button>
            </div>
          </div>
          <h3 className="git-group__title">{t("git.branches.local")}</h3>
          {branches.local.length === 0 ? (
            <p className="git-empty">{t("git.branches.empty")}</p>
          ) : (
            <ul className="git-branch-list">
              {branches.local.map((branch) => (
                <li key={branch.name} className="git-branch">
                  <div className="git-branch__info">
                    <span className="git-branch__name">{branch.name}</span>
                    {branch.isCurrent ? (
                      <span className="git-branch__badge">{t("git.branches.current")}</span>
                    ) : null}
                    {settings.git.showBranchDetails && branch.upstream ? (
                      <span className="git-branch__upstream">
                        {t("git.branches.upstream", { upstream: branch.upstream })}
                      </span>
                    ) : null}
                  </div>
                  <div className="git-toolbar">
                    <button
                      type="button"
                      className="button button--compact"
                      disabled={busy || branch.isCurrent}
                      onClick={() => handleSwitchBranch(branch.name)}
                    >
                      {t("git.branches.switch")}
                    </button>
                    <button
                      type="button"
                      className="button button--compact button--danger"
                      disabled={busy || branch.isCurrent}
                      onClick={() => requestConfirm({ kind: "branch-delete", name: branch.name })}
                    >
                      {t("git.branches.delete")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h3 className="git-group__title">{t("git.branches.remote")}</h3>
          {branches.remote.length === 0 ? (
            <p className="git-empty">{t("git.branches.noneRemote")}</p>
          ) : (
            <ul className="git-branch-list">
              {branches.remote.map((branch) => (
                <li key={branch.name} className="git-branch">
                  <span className="git-branch__name">{branch.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  function renderHistoryTab(): ReactNode {
    const compareBase =
      baseCommitHash && selectedCommit && baseCommitHash !== selectedCommit.hash
        ? baseCommitHash
        : null;
    return (
      <div className="git-section git-section--history">
        <div className="git-scroll" ref={scrollRef} onScroll={handleScroll}>
          {historyLoading && history.length === 0 ? (
            <p className="git-empty">{t("git.history.loading")}</p>
          ) : history.length === 0 && historyLoaded ? (
            <p className="git-empty">{t("git.history.empty")}</p>
          ) : (
            <ul className="git-history" aria-label={t("git.history.listAria")}>
              {history.map((commit) => (
                <li key={commit.hash}>
                  <button
                    type="button"
                    className={`git-history__item${selectedCommit?.hash === commit.hash ? " git-history__item--selected" : ""}${
                      baseCommitHash === commit.hash ? " git-history__item--base" : ""
                    }`}
                    aria-pressed={selectedCommit?.hash === commit.hash}
                    onClick={() => selectCommit(commit)}
                  >
                    <span className="git-history__subject">{commit.subject}</span>
                    <span className="git-history__meta">
                      <span className="git-history__hash">{commit.shortHash}</span>
                      <span>{commit.authorName}</span>
                      <span>{formatDate(commit.date, locale)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {historyCursor ? (
            <button
              type="button"
              className="button button--compact git-history__more"
              disabled={historyLoading}
              onClick={() => void loadHistory(false)}
            >
              {t("git.history.loadMore")}
            </button>
          ) : null}
          {selectedCommit ? (
            <section className="git-commit-details" aria-label={t("git.history.details")}>
              <h3 className="git-group__title">{t("git.history.details")}</h3>
              <dl className="git-details">
                <dt>{t("git.history.hash")}</dt>
                <dd className="git-mono">{selectedCommit.hash}</dd>
                <dt>{t("git.history.author")}</dt>
                <dd>
                  {selectedCommit.authorName} &lt;{selectedCommit.authorEmail}&gt;
                </dd>
                <dt>{t("git.history.date")}</dt>
                <dd>{formatDate(selectedCommit.date, locale)}</dd>
              </dl>
              <p className="git-commit-details__subject">{selectedCommit.subject}</p>
              {selectedCommit.body ? (
                <pre className="git-commit-details__body">{selectedCommit.body}</pre>
              ) : null}
              <div className="git-toolbar">
                {baseCommitHash === selectedCommit.hash ? (
                  <button
                    type="button"
                    className="button button--compact"
                    onClick={() => setBaseCommitHash(null)}
                  >
                    {t("git.history.clearBase")}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button--compact"
                    onClick={() => setBaseCommitHash(selectedCommit.hash)}
                  >
                    {t("git.history.useBase")}
                  </button>
                )}
              </div>
              {compareBase ? (
                <div className="git-toolbar">
                  <p className="git-notice" role="status">
                    {t("git.history.baseBanner", {
                      base: compareBase.slice(0, 7),
                      target: selectedCommit.shortHash,
                    })}
                  </p>
                  <button
                    type="button"
                    className="button button--compact"
                    onClick={() => setBaseCommitHash(null)}
                  >
                    {t("git.history.clearBase")}
                  </button>
                </div>
              ) : null}
              <h3 className="git-group__title">{t("git.history.files")}</h3>
              {commitFilesLoading ? (
                <p className="git-empty">{t("git.history.loadingFiles")}</p>
              ) : commitFiles && commitFiles.length === 0 ? (
                <p className="git-empty">{t("git.history.noFiles")}</p>
              ) : (
                <ul className="git-changed-list">
                  {(commitFiles ?? []).map((file) => (
                    <li key={`${file.path}:${file.origPath ?? ""}`} className="git-changed">
                      <span className="git-file__badge git-file__badge--modified">{file.status}</span>
                      <span className="git-changed__path">
                        {file.path}
                        {file.origPath ? (
                          <span className="git-file__orig">
                            {t("git.file.renamedFrom", { path: file.origPath })}
                          </span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        className="button button--compact"
                        disabled={!onOpenDiff}
                        onClick={() =>
                          onOpenDiff?.(
                            compareBase
                              ? {
                                  kind: "git-commits",
                                  leftHash: compareBase,
                                  rightHash: selectedCommit.hash,
                                  path: file.path,
                                }
                              : {
                                  kind: "git-commit",
                                  hash: selectedCommit.hash,
                                  path: file.path,
                                },
                          )
                        }
                      >
                        {t("git.history.diff")}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <p className="git-empty">{t("git.history.select")}</p>
          )}
        </div>
      </div>
    );
  }

  function renderRemotesTab(): ReactNode {
    return (
      <div className="git-section git-section--remotes">
        <div className="git-scroll" ref={scrollRef} onScroll={handleScroll}>
          <div className="git-toolbar">
            <button
              type="button"
              className="button button--compact"
              disabled={busy}
              onClick={() => runNetworkAction(fetchRemote)}
            >
              {t("git.action.fetch")}
            </button>
            <button
              type="button"
              className="button button--compact"
              disabled={busy}
              onClick={() => runNetworkAction(pullRemote)}
            >
              {t("git.action.pull")}
            </button>
            <button
              type="button"
              className="button button--compact"
              disabled={busy}
              onClick={() => runNetworkAction(pushRemote)}
            >
              {t("git.action.push")}
            </button>
          </div>
          {!remotes || remotes.length === 0 ? (
            <p className="git-empty">{t("git.remotes.empty")}</p>
          ) : (
            <ul className="git-remotes">
              {remotes.map((remote) => (
                <li key={remote.name} className="git-remote">
                  <h3 className="git-remote__name">{remote.name}</h3>
                  <div className="git-remote__urls">
                    <div>
                      <span className="git-remote__label">{t("git.remotes.fetchLabel")}</span>
                      <code className="git-mono">{remote.fetchUrl}</code>
                    </div>
                    {remote.pushUrl !== remote.fetchUrl ? (
                      <div>
                        <span className="git-remote__label">{t("git.remotes.pushLabel")}</span>
                        <code className="git-mono">{remote.pushUrl}</code>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  let unavailable: string | null = null;
  if (probe && !probe.available) {
    unavailable =
      probe.reason === "invalid_executable"
        ? t("git.unavailable.invalidExecutable")
        : t("git.unavailable.notFound");
  } else if (probe && probe.reason === "no_workspace") {
    unavailable = t("git.unavailable.noWorkspace");
  } else if (probe && probe.reason === "not_repository") {
    unavailable = t("git.unavailable.notRepository");
  }

  const branchLabel = status?.detached
    ? t("git.branch.detached")
    : (status?.branch ?? probe?.branch ?? null);
  const totalChanges = displayFiles.length;

  return (
    <div className="git-tool">
      <div className="panel-header git-tool__header">
        <h2 className="panel-title">{t("tools.git")}</h2>
        {repoReady ? (
          <>
            <span className="git-tool__branch" title={probe?.repoRoot ?? undefined}>
              {branchLabel ?? t("git.branch.unknown")}
            </span>
            {settings.git.showBranchDetails &&
            status &&
            !status.detached &&
            (status.ahead > 0 || status.behind > 0) ? (
              <span className="git-tool__aheadbehind" title={t("git.branch.aheadBehindAria")}>
                {t("git.branch.aheadBehind", {
                  ahead: status.ahead,
                  behind: status.behind,
                })}
              </span>
            ) : null}
          </>
        ) : null}
        <span className="git-tool__spacer" />
        {busy ? (
          <button
            type="button"
            className="button button--compact"
            onClick={handleCancel}
          >
            {t("git.cancel")}
          </button>
        ) : null}
        <IconButton
          label={t("git.refresh")}
          icon={<RefreshIcon />}
          disabled={loading || busy}
          onClick={handleRefresh}
        />
      </div>

      {!probe && loading ? <p className="git-empty">{t("git.loading")}</p> : null}
      {unavailable ? (
        <div className="git-unavailable">
          <p>{unavailable}</p>
          {probe?.repoRoot ? (
            <p className="git-tool__root" title={probe.repoRoot}>
              {t("git.repo.root", { path: probe.repoRoot })}
            </p>
          ) : null}
        </div>
      ) : null}

      {repoReady ? (
        <>
          {probe?.repoRoot ? (
            <div className="git-tool__repo" title={probe.repoRoot}>
              {t("git.repo.root", { path: probe.repoRoot })}
            </div>
          ) : null}
          <div className="git-tool__tabs" role="tablist" aria-label={t("git.tabs.aria")}>
            {TABS.map((entry) => (
              <button
                key={entry}
                type="button"
                role="tab"
                aria-selected={tab === entry}
                className={`git-tab${tab === entry ? " git-tab--active" : ""}`}
                onClick={() => setTab(entry)}
              >
                {t(TAB_KEYS[entry])}
                {entry === "changes" && totalChanges > 0 ? (
                  <span className="git-tab__count">{totalChanges}</span>
                ) : null}
              </button>
            ))}
          </div>
          {error ? (
            <p className="git-error" role="alert">
              {formatError(error)}
            </p>
          ) : null}
          {notice ? (
            <p className="git-notice" role="status">
              {notice}
            </p>
          ) : null}
          <div className="git-tool__body" role="tabpanel">
            {tab === "changes" ? renderChangesTab() : null}
            {tab === "branches" ? renderBranchesTab() : null}
            {tab === "history" ? renderHistoryTab() : null}
            {tab === "remotes" ? renderRemotesTab() : null}
          </div>
        </>
      ) : null}

      <Modal
        open={confirm !== null}
        title={
          confirm?.kind === "branch-delete"
            ? t("git.confirm.branchDelete.title")
            : confirm?.kind === "discard-all"
              ? t("git.confirm.discardAll.title")
              : t("git.confirm.discard.title")
        }
        closeLabel={t("common.close")}
        onClose={closeConfirm}
        actions={
          <>
            <button
              type="button"
              className="button"
              disabled={confirmBusy}
              onClick={closeConfirm}
            >
              {t("files.dialog.cancel")}
            </button>
            <button
              type="button"
              className="button button--danger"
              disabled={confirmBusy}
              data-autofocus
              onClick={() => void confirmOperation()}
            >
              {confirm?.kind === "branch-delete"
                ? t("git.confirm.deleteButton")
                : t("git.confirm.discardButton")}
            </button>
          </>
        }
      >
        <p>
          {confirm?.kind === "discard-one"
            ? t("git.confirm.discard.message", { path: confirm.path })
            : confirm?.kind === "discard-all"
              ? t("git.confirm.discardAll.message", { count: confirm.paths.length })
              : confirm?.kind === "branch-delete"
                ? t("git.confirm.branchDelete.message", { name: confirm.name })
                : null}
        </p>
      </Modal>
    </div>
  );
}
