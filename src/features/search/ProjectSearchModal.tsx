import {
  useCallback,
  useId,
  useLayoutEffect,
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

export function ProjectSearchModal({
  open,
  workspace,
  onClose,
  onOpenResult,
}: ProjectSearchModalProps) {
  const { t, formatError } = useI18n();
  const queryId = useId();
  const extensionsId = useId();

  const [query, setQuery] = useState("");
  const [regex, setRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [extensions, setExtensions] = useState("");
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

  // Reset the previous result view when the dialog opens and cancel any
  // background search when it closes or unmounts.
  useLayoutEffect(() => {
    if (!open) return;
    setMatches([]);
    setSummary(null);
    setErrorMessage(null);
    setStatus("idle");
    setOpening(false);
    return () => {
      cancelRun(activeRunRef.current, true);
    };
  }, [open, cancelRun]);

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

  const handleClose = useCallback(() => {
    cancelRun(activeRunRef.current, true);
    onClose();
  }, [cancelRun, onClose]);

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
    <Modal
      open={open}
      title={t("projectSearch.title")}
      closeLabel={t("common.close")}
      onClose={handleClose}
      panelClassName="project-search-modal"
      actions={
        <>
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
        </>
      }
    >
      <div className="project-search">
        {!workspace ? <p className="project-search__note">{t("projectSearch.noWorkspace")}</p> : null}
        <label className="project-search__label" htmlFor={queryId}>
          {t("projectSearch.query")}
        </label>
        <input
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
    </Modal>
  );
}
