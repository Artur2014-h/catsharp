import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import type { AppError } from "../../bindings";
import { Modal } from "../../components/Modal";
import { useI18n } from "../../i18n";
import type { WorkspaceInfo } from "../../services/files";
import {
  cancelProjectSearch,
  startProjectSearch,
  type SearchEvent,
  type SearchId,
  type SearchMatch,
  type SearchRequest,
} from "../../services/search";
import { toAppError } from "../../services/errors";
import { parseExtensionFilter, splitHighlightedLine } from "./searchHighlight";

/** Persisted Project Search view state (query and options; results live while mounted). */
export type SearchViewState = {
  query: string;
  regex: boolean;
  caseSensitive: boolean;
  extensions: string;
};

export type ProjectSearchPanelProps = {
  /** True while the Search tool view is visible (used to focus the query input). */
  active: boolean;
  workspace: WorkspaceInfo | null;
  onOpenResult: (match: SearchMatch) => Promise<void> | void;
  initialViewState?: SearchViewState | null;
  onViewStateChange?: (state: SearchViewState) => void;
  /** Focus the query field when the tool becomes active in Tool Views. */
  focusOnActive?: boolean;
  /** Lets the modal wrapper request cancellation before closing. */
  cancelRef?: { current: (() => void) | null };
};

export type ProjectSearchModalProps = {
  open: boolean;
  workspace: WorkspaceInfo | null;
  onClose: () => void;
  onOpenResult: (match: SearchMatch) => Promise<void> | void;
};

type SearchStatus = "idle" | "running" | "completed" | "cancelled" | "failed";

type SearchSummary = {
  totalMatches: number;
  filesScanned: number;
  skippedFiles: number;
  truncated: boolean;
  elapsedMs: number;
};

type ActiveRun = {
  token: number;
  id: SearchId | null;
  finished: boolean;
  cancelRequested: boolean;
};

export function ProjectSearchPanel({
  active,
  workspace,
  onOpenResult,
  initialViewState,
  onViewStateChange,
  focusOnActive = false,
  cancelRef,
}: ProjectSearchPanelProps) {
  const { t, formatError } = useI18n();
  const queryId = useId();
  const extensionsId = useId();
  const queryInputRef = useRef<HTMLInputElement>(null);
  const onViewStateChangeRef = useRef(onViewStateChange);
  onViewStateChangeRef.current = onViewStateChange;

  const [query, setQuery] = useState(initialViewState?.query ?? "");
  const [regex, setRegex] = useState(initialViewState?.regex ?? false);
  const [caseSensitive, setCaseSensitive] = useState(initialViewState?.caseSensitive ?? false);
  const [extensions, setExtensions] = useState(initialViewState?.extensions ?? "");
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [summary, setSummary] = useState<SearchSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const runTokenRef = useRef(0);
  const activeRunRef = useRef<ActiveRun | null>(null);

  const cancelRun = useCallback((run: ActiveRun | null, invalidate: boolean) => {
    if (run && !run.finished && run.id) {
      void cancelProjectSearch(run.id).catch(() => {});
    }
    if (invalidate) {
      activeRunRef.current = null;
      runTokenRef.current += 1;
    }
  }, []);

  // Cancel any background search when the panel unmounts (tool/app closed,
  // or the modal was dismissed). Switching tool tabs keeps the panel mounted
  // so results and a running search survive.
  useEffect(
    () => () => {
      cancelRun(activeRunRef.current, true);
    },
    [cancelRun],
  );

  useEffect(() => {
    if (!cancelRef) return;
    cancelRef.current = () => cancelRun(activeRunRef.current, true);
    return () => {
      cancelRef.current = null;
    };
  }, [cancelRef, cancelRun]);

  useEffect(() => {
    if (!focusOnActive || !active) return;
    queryInputRef.current?.focus();
  }, [active, focusOnActive]);

  useEffect(() => {
    onViewStateChangeRef.current?.({ query, regex, caseSensitive, extensions });
  }, [caseSensitive, extensions, query, regex]);

  const runSearch = useCallback(async () => {
    if (!workspace || query.length === 0) return;
    cancelRun(activeRunRef.current, false);

    const token = ++runTokenRef.current;
    const run: ActiveRun = { token, id: null, finished: false, cancelRequested: false };
    activeRunRef.current = run;
    setMatches([]);
    setSummary(null);
    setErrorMessage(null);
    setStatus("running");

    const request: SearchRequest = {
      query,
      regex,
      caseSensitive,
      extensions: parseExtensionFilter(extensions),
    };
    let hadError = false;

    const handleEvent = (event: SearchEvent) => {
      const current = activeRunRef.current;
      if (runTokenRef.current !== token || !current || current.token !== token) return;
      if (event.type === "batch") {
        setMatches((previous) => [...previous, ...event.matches]);
        return;
      }
      if (event.type === "error") {
        hadError = true;
        setErrorMessage(formatError(event.error));
        return;
      }
      if (event.type === "done") {
        current.finished = true;
        setStatus(event.status);
        setSummary({
          totalMatches: event.totalMatches,
          filesScanned: event.filesScanned,
          skippedFiles: event.skippedFiles,
          truncated: event.truncated,
          elapsedMs: event.elapsedMs,
        });
        if (event.status === "failed" && !hadError) {
          setErrorMessage(t("projectSearch.failed"));
        }
      }
    };

    try {
      const id = await startProjectSearch(request, handleEvent);
      const current = activeRunRef.current;
      if (!current || current.token !== token || current.finished) {
        void cancelProjectSearch(id).catch(() => {});
        return;
      }
      current.id = id;
      if (current.cancelRequested) {
        // The user pressed Cancel before the backend returned the SearchId.
        void cancelProjectSearch(id).catch(() => {});
      }
    } catch (error) {
      if (runTokenRef.current !== token) return;
      activeRunRef.current = null;
      setStatus("failed");
      setSummary(null);
      setErrorMessage(formatError(toAppError(error) as AppError));
    }
  }, [workspace, query, regex, caseSensitive, extensions, formatError, t, cancelRun]);

  const cancelSearch = useCallback(async () => {
    const run = activeRunRef.current;
    if (!run || run.finished) return;
    if (!run.id) {
      run.cancelRequested = true;
      return;
    }
    try {
      await cancelProjectSearch(run.id);
    } catch (error) {
      const appError = toAppError(error);
      if (appError.code === "SEARCH_NOT_FOUND") return;
      if (runTokenRef.current === run.token) {
        setStatus("failed");
        setErrorMessage(formatError(appError));
        activeRunRef.current = null;
      }
    }
  }, [formatError]);

  const handleQueryKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (status !== "running") void runSearch();
  };

  const openResult = async (match: SearchMatch) => {
    if (opening) return;
    setOpening(true);
    try {
      await onOpenResult(match);
    } finally {
      setOpening(false);
    }
  };

  const running = status === "running";
  let statusMessage: string | null = null;
  if (running) {
    statusMessage =
      matches.length > 0
        ? t("projectSearch.searchingMatches", { count: matches.length })
        : t("projectSearch.searching");
  } else if (status === "completed" && summary) {
    statusMessage = t("projectSearch.summary", {
      matches: summary.totalMatches,
      files: summary.filesScanned,
    });
  } else if (status === "cancelled") {
    statusMessage = t("projectSearch.cancelled");
  }

  const canSearch = workspace !== null && query.length > 0 && !running && !opening;

  return (
    <div className="project-search project-search--tool">
      {!workspace ? <p className="project-search__note">{t("projectSearch.noWorkspace")}</p> : null}
      <label className="project-search__label" htmlFor={queryId}>
        {t("projectSearch.query")}
      </label>
      <input
        ref={queryInputRef}
        id={queryId}
        className="project-search__input"
        data-autofocus
        type="text"
        value={query}
        placeholder={t("projectSearch.queryPlaceholder")}
        spellCheck={false}
        disabled={!workspace}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={handleQueryKeyDown}
      />
      <label className="project-search__label" htmlFor={extensionsId}>
        {t("projectSearch.extensions")}
      </label>
      <input
        id={extensionsId}
        className="project-search__input"
        type="text"
        value={extensions}
        placeholder={t("projectSearch.extensionsPlaceholder")}
        spellCheck={false}
        disabled={!workspace}
        onChange={(event) => setExtensions(event.target.value)}
      />
      <div className="project-search__options">
        <label className="project-search__option">
          <input
            type="checkbox"
            checked={regex}
            disabled={!workspace}
            onChange={(event) => setRegex(event.target.checked)}
          />
          {t("projectSearch.regexp")}
        </label>
        <label className="project-search__option">
          <input
            type="checkbox"
            checked={caseSensitive}
            disabled={!workspace}
            onChange={(event) => setCaseSensitive(event.target.checked)}
          />
          {t("projectSearch.caseSensitive")}
        </label>
      </div>
      <div className="project-search__actions">
        {running ? (
          <button
            type="button"
            className="button button--compact"
            onClick={() => void cancelSearch()}
          >
            {t("projectSearch.cancel")}
          </button>
        ) : null}
        <button
          type="button"
          className="button button--compact button--primary"
          disabled={!canSearch}
          onClick={() => void runSearch()}
        >
          {t("projectSearch.search")}
        </button>
      </div>
      {statusMessage ? (
        <p className="project-search__status" role="status">
          {statusMessage}
        </p>
      ) : null}
      {errorMessage ? (
        <p className="project-search__error" role="alert">
          {errorMessage}
        </p>
      ) : null}
      {summary?.truncated ? (
        <p className="project-search__warning" role="status">
          {t("projectSearch.truncated", { count: summary.totalMatches })}
        </p>
      ) : null}
      {summary && summary.skippedFiles > 0 ? (
        <p className="project-search__warning" role="status">
          {t("projectSearch.skippedDetails", { count: summary.skippedFiles })}
        </p>
      ) : null}
      <div className="project-search__results-wrap">
        {status === "completed" && matches.length === 0 ? (
          <p className="project-search__empty">{t("projectSearch.noMatches")}</p>
        ) : null}
        {matches.length > 0 ? (
          <ul className="project-search__results" aria-label={t("projectSearch.results")}>
            {matches.map((match, index) => (
              <li key={`${match.relativePath}:${match.lineNumber}:${index}`}>
                <button
                  type="button"
                  className="project-search__result"
                  disabled={opening}
                  aria-label={t("projectSearch.openResult", {
                    path: match.relativePath,
                    line: match.lineNumber,
                  })}
                  onClick={() => void openResult(match)}
                >
                  <span className="project-search__path">
                    {match.relativePath}:{match.lineNumber}
                  </span>
                  <span className="project-search__line">
                    {splitHighlightedLine(match.lineText, match.matchRanges).map(
                      (segment, segmentIndex) =>
                        segment.highlighted ? (
                          <mark
                            key={segmentIndex}
                            className="project-search__highlight"
                          >
                            {segment.text}
                          </mark>
                        ) : (
                          <span key={segmentIndex}>{segment.text}</span>
                        ),
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Legacy modal presentation of project search (kept for focused workflows and
 * compatibility). The primary surface is the Search tool view in Tool Views.
 */
export function ProjectSearchModal({
  open,
  workspace,
  onClose,
  onOpenResult,
}: ProjectSearchModalProps) {
  const { t } = useI18n();
  const cancelRef = useRef<(() => void) | null>(null);
  const handleClose = useCallback(() => {
    cancelRef.current?.();
    onClose();
  }, [onClose]);
  return (
    <Modal
      open={open}
      title={t("projectSearch.title")}
      closeLabel={t("common.close")}
      onClose={handleClose}
      panelClassName="project-search-modal"
    >
      <ProjectSearchPanel
        active={open}
        workspace={workspace}
        onOpenResult={onOpenResult}
        cancelRef={cancelRef}
      />
    </Modal>
  );
}
