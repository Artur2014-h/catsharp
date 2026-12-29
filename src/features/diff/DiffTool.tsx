import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import type { AppError } from "../../bindings";
import { IconButton } from "../../components/IconButton";
import { Modal } from "../../components/Modal";
import { RefreshIcon } from "../../components/icons";
import { useI18n, type MessageKey } from "../../i18n";
import {
  computeDiff,
  readDocumentDiskText,
  type DiffResult,
  type DiffRow,
} from "../../services/diff";
import { toAppError } from "../../services/errors";
import { pickSingleFileForCompare, readGrantText } from "../../services/files";
import { useSettings } from "../../stores/settings";
import {
  compareCommits,
  getCommitDiff,
  getCommitFiles,
  getGitStatus,
  getWorktreeDiff,
  type GitChangedFile,
  type GitDiffPair,
  type GitDiffScope,
  type GitFileStatus,
} from "../../services/git";
import type { DocumentViewState } from "../../stores/documents";
import {
  buildDiffPresentation,
  DIFF_LARGE_WARNING_BYTES,
  DIFF_MAX_SIDE_BYTES,
  DIFF_ROW_HEIGHT,
  findLineIndex,
  intralineSegments,
  mapRowsToOriginalTexts,
  normalizeWhitespaceForDiff,
  utf8ByteLength,
  type IntralineSegment,
} from "./diffRender";
import type { GitDiffTarget } from "../tools/toolEvents";

export type DiffMode = "split" | "unified";

export type DiffSourceKind =
  | "files"
  | "buffers"
  | "buffer-disk"
  | "git-file"
  | "git-commit"
  | "git-commits";

export type DiffSourceSpec =
  | { kind: "files"; leftLabel?: string | null; rightLabel?: string | null }
  | { kind: "buffers"; leftDocId: string; rightDocId: string }
  | { kind: "buffer-disk"; docId: string }
  | { kind: "git-worktree"; path: string; scope: GitDiffScope }
  | { kind: "git-commit"; hash: string; path: string }
  | { kind: "git-commits"; leftHash: string; rightHash: string; path: string };

export type DiffViewState = {
  mode: DiffMode;
  ignoreWhitespace: boolean;
  source: DiffSourceSpec | null;
  scrollTop: number;
};

export type DiffToolProps = {
  active: boolean;
  /** Git → Diff navigation request (unique id per request). */
  request: (GitDiffTarget & { id: number }) | null;
  documents: Record<string, DocumentViewState>;
  initialViewState?: DiffViewState | null;
  onViewStateChange?: (state: DiffViewState) => void;
};

type DiffSides = {
  leftLabel: string;
  rightLabel: string;
  leftText: string;
  rightText: string;
};

type SelectedFileSide = {
  label: string;
  /** `null` when labels were restored from the session without file contents. */
  text: string | null;
};

function normalizeFileLabel(label: string): string {
  return label.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/\/$/, "").toLowerCase();
}

function sameFileLabel(left: string, right: string): boolean {
  return normalizeFileLabel(left) === normalizeFileLabel(right);
}

type PendingLarge = {
  sides: DiffSides;
  token: number;
  restoreScroll: boolean;
};

type CompareOptions = {
  restoreScroll?: boolean;
  silent?: boolean;
};

const SOURCE_KINDS: DiffSourceKind[] = [
  "files",
  "buffers",
  "buffer-disk",
  "git-file",
  "git-commit",
  "git-commits",
];

const SOURCE_KIND_KEYS: Record<DiffSourceKind, MessageKey> = {
  files: "diff.source.files",
  buffers: "diff.source.buffers",
  "buffer-disk": "diff.source.bufferDisk",
  "git-file": "diff.source.gitFile",
  "git-commit": "diff.source.gitCommit",
  "git-commits": "diff.source.gitCommits",
};

const SCOPE_KEYS: Record<GitDiffScope, MessageKey> = {
  working: "diff.scope.working",
  staged: "diff.scope.staged",
  head: "diff.scope.head",
};

function userError(code: AppError["code"]): AppError {
  return { code, kind: "user", params: {} };
}

function isDiffMode(value: unknown): value is DiffMode {
  return value === "split" || value === "unified";
}

function isGitScope(value: unknown): value is GitDiffScope {
  return value === "working" || value === "staged" || value === "head";
}

function isDiffSourceKind(value: unknown): value is DiffSourceKind {
  return typeof value === "string" && (SOURCE_KINDS as string[]).includes(value);
}

function sanitizeSource(value: unknown): DiffSourceSpec | null {
  if (!value || typeof value !== "object") return null;
  const spec = value as Record<string, unknown>;
  switch (spec.kind) {
    case "files":
      return {
        kind: "files",
        leftLabel: typeof spec.leftLabel === "string" ? spec.leftLabel : null,
        rightLabel: typeof spec.rightLabel === "string" ? spec.rightLabel : null,
      };
    case "buffers":
      return typeof spec.leftDocId === "string" && typeof spec.rightDocId === "string"
        ? { kind: "buffers", leftDocId: spec.leftDocId, rightDocId: spec.rightDocId }
        : null;
    case "buffer-disk":
      return typeof spec.docId === "string" ? { kind: "buffer-disk", docId: spec.docId } : null;
    case "git-worktree":
      return typeof spec.path === "string" && isGitScope(spec.scope)
        ? { kind: "git-worktree", path: spec.path, scope: spec.scope }
        : null;
    case "git-commit":
      return typeof spec.hash === "string" && typeof spec.path === "string"
        ? { kind: "git-commit", hash: spec.hash, path: spec.path }
        : null;
    case "git-commits":
      return typeof spec.leftHash === "string" &&
        typeof spec.rightHash === "string" &&
        typeof spec.path === "string"
        ? {
            kind: "git-commits",
            leftHash: spec.leftHash,
            rightHash: spec.rightHash,
            path: spec.path,
          }
        : null;
    default:
      return null;
  }
}

function sourceKindOf(source: DiffSourceSpec | null): DiffSourceKind {
  if (!source) return "files";
  switch (source.kind) {
    case "files":
      return "files";
    case "buffers":
      return "buffers";
    case "buffer-disk":
      return "buffer-disk";
    case "git-worktree":
      return "git-file";
    case "git-commit":
      return "git-commit";
    case "git-commits":
      return "git-commits";
  }
}

function pairToSides(pair: GitDiffPair, fallbackPath: string): DiffSides {
  return {
    leftLabel: pair.left?.label ?? fallbackPath,
    rightLabel: pair.right?.label ?? fallbackPath,
    leftText: pair.left?.text ?? "",
    rightText: pair.right?.text ?? "",
  };
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderSegments(parts: IntralineSegment[]): ReactNode {
  return parts.map((part, index) =>
    part.highlight ? (
      <mark key={index} className="diff-intraline">
        {part.text}
      </mark>
    ) : (
      <span key={index}>{part.text}</span>
    ),
  );
}

/** Read-only Tool View comparing two text sources with line navigation. */
export function DiffTool({
  active,
  request,
  documents,
  initialViewState,
  onViewStateChange,
}: DiffToolProps) {
  const { t, formatError } = useI18n();
  const { settings, loaded: settingsLoaded } = useSettings();
  const sourceKindId = useId();
  const bufferLeftId = useId();
  const bufferRightId = useId();
  const diskDocInputId = useId();
  const gitPathId = useId();
  const gitScopeId = useId();
  const commitHashId = useId();
  const commitPathId = useId();
  const compareLeftId = useId();
  const compareRightId = useId();
  const comparePathId = useId();
  const goLineId = useId();

  const initial = useRef(initialViewState ?? null).current;
  const initialSource = useRef(sanitizeSource(initial?.source)).current;
  const initialKind = sourceKindOf(initialSource);
  const initialFileSource = initialSource?.kind === "files" ? initialSource : null;

  const [sourceKind, setSourceKind] = useState<DiffSourceKind>(initialKind);
  const [mode, setMode] = useState<DiffMode>(
    isDiffMode(initial?.mode) ? initial.mode : settings.diff.defaultViewMode,
  );
  const initialScrollTop =
    typeof initial?.scrollTop === "number" &&
    Number.isFinite(initial.scrollTop) &&
    initial.scrollTop > 0
      ? initial.scrollTop
      : 0;
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(
    typeof initial?.ignoreWhitespace === "boolean"
      ? initial.ignoreWhitespace
      : settings.diff.ignoreWhitespace,
  );
  const [fileA, setFileA] = useState<SelectedFileSide | null>(
    initialFileSource?.leftLabel ? { label: initialFileSource.leftLabel, text: null } : null,
  );
  const [fileB, setFileB] = useState<SelectedFileSide | null>(
    initialFileSource?.rightLabel ? { label: initialFileSource.rightLabel, text: null } : null,
  );
  const [fileLoadingSide, setFileLoadingSide] = useState<"a" | "b" | null>(null);
  const [bufferLeftDocId, setBufferLeftDocId] = useState(
    initialSource?.kind === "buffers" ? initialSource.leftDocId : "",
  );
  const [bufferRightDocId, setBufferRightDocId] = useState(
    initialSource?.kind === "buffers" ? initialSource.rightDocId : "",
  );
  const [diskDocId, setDiskDocId] = useState(
    initialSource?.kind === "buffer-disk" ? initialSource.docId : "",
  );
  const [gitPath, setGitPath] = useState(
    initialSource?.kind === "git-worktree" ? initialSource.path : "",
  );
  const [gitScope, setGitScope] = useState<GitDiffScope>(
    initialSource?.kind === "git-worktree" ? initialSource.scope : "working",
  );
  const [commitHash, setCommitHash] = useState(
    initialSource?.kind === "git-commit" ? initialSource.hash : "",
  );
  const [commitPath, setCommitPath] = useState(
    initialSource?.kind === "git-commit" ? initialSource.path : "",
  );
  const [compareLeftHash, setCompareLeftHash] = useState(
    initialSource?.kind === "git-commits" ? initialSource.leftHash : "",
  );
  const [compareRightHash, setCompareRightHash] = useState(
    initialSource?.kind === "git-commits" ? initialSource.rightHash : "",
  );
  const [comparePath, setComparePath] = useState(
    initialSource?.kind === "git-commits" ? initialSource.path : "",
  );

  const [loadedSource, setLoadedSource] = useState<DiffSourceSpec | null>(initialSource);
  const [sides, setSides] = useState<DiffSides | null>(null);
  const [result, setResult] = useState<DiffResult | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingLarge, setPendingLarge] = useState<PendingLarge | null>(null);
  const [currentChange, setCurrentChange] = useState(0);
  const [targetIndex, setTargetIndex] = useState<number | null>(null);
  const [goLine, setGoLine] = useState("");
  const [goLineError, setGoLineError] = useState(false);
  const [leftScrollTop, setLeftScrollTop] = useState(0);
  const [rightScrollTop, setRightScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(420);
  const [gitFiles, setGitFiles] = useState<GitFileStatus[]>([]);
  const [gitFilesError, setGitFilesError] = useState<AppError | null>(null);
  const [commitFiles, setCommitFiles] = useState<GitChangedFile[] | null>(null);
  const [commitFilesLoading, setCommitFilesLoading] = useState(false);
  const [commitFilesError, setCommitFilesError] = useState<AppError | null>(null);

  const leftScrollRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const loadTokenRef = useRef(0);
  const loadedSourceRef = useRef<DiffSourceSpec | null>(initialSource);
  const sidesRef = useRef<DiffSides | null>(null);
  const fileARef = useRef<SelectedFileSide | null>(fileA);
  fileARef.current = fileA;
  const fileBRef = useRef<SelectedFileSide | null>(fileB);
  fileBRef.current = fileB;
  const fileLoadingRef = useRef<"a" | "b" | null>(null);
  const syncScrollRef = useRef(settings.diff.syncScroll);
  syncScrollRef.current = settings.diff.syncScroll;
  const documentsRef = useRef(documents);
  documentsRef.current = documents;
  const ignoreWhitespaceRef = useRef(ignoreWhitespace);
  ignoreWhitespaceRef.current = ignoreWhitespace;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const onViewStateChangeRef = useRef(onViewStateChange);
  onViewStateChangeRef.current = onViewStateChange;
  const savedScrollRef = useRef(initialScrollTop);
  const pendingScrollRef = useRef<number | null>(initialScrollTop > 0 ? initialScrollTop : null);
  const scrollEmitTimerRef = useRef<number | null>(null);
  const lastRequestIdRef = useRef<number | null>(null);
  const lastAttemptSpecRef = useRef<DiffSourceSpec | null>(initialSource);
  const lastBufferSignatureRef = useRef("");
  const wasActiveRef = useRef(active);
  const suppressNextActivationRefreshRef = useRef(false);
  const initialSourceRefDone = useRef(false);
  const hasInteractedRef = useRef(Boolean(initialViewState));

  const emitViewState = useCallback(() => {
    onViewStateChangeRef.current?.({
      mode: modeRef.current,
      ignoreWhitespace: ignoreWhitespaceRef.current,
      source: loadedSourceRef.current,
      scrollTop: savedScrollRef.current,
    });
  }, []);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    emitViewState();
  }, [emitViewState, ignoreWhitespace, loadedSource, mode]);

  // Apply configured defaults once settings finish loading when the user has
  // not yet interacted with Diff and no explicit view state was restored.
  useEffect(() => {
    if (!settingsLoaded || hasInteractedRef.current) return;
    if (!isDiffMode(initial?.mode)) setMode(settings.diff.defaultViewMode);
    if (typeof initial?.ignoreWhitespace !== "boolean") {
      setIgnoreWhitespace(settings.diff.ignoreWhitespace);
      ignoreWhitespaceRef.current = settings.diff.ignoreWhitespace;
    }
  }, [
    initial?.ignoreWhitespace,
    initial?.mode,
    settings.diff.defaultViewMode,
    settings.diff.ignoreWhitespace,
    settingsLoaded,
  ]);

  useEffect(
    () => () => {
      if (scrollEmitTimerRef.current !== null) {
        window.clearTimeout(scrollEmitTimerRef.current);
        scrollEmitTimerRef.current = null;
      }
    },
    [],
  );

  const applySpecToForm = useCallback((spec: DiffSourceSpec) => {
    setSourceKind(sourceKindOf(spec));
    switch (spec.kind) {
      case "buffers":
        setBufferLeftDocId(spec.leftDocId);
        setBufferRightDocId(spec.rightDocId);
        break;
      case "buffer-disk":
        setDiskDocId(spec.docId);
        break;
      case "git-worktree":
        setGitPath(spec.path);
        setGitScope(spec.scope);
        break;
      case "git-commit":
        setCommitHash(spec.hash);
        setCommitPath(spec.path);
        break;
      case "git-commits":
        setCompareLeftHash(spec.leftHash);
        setCompareRightHash(spec.rightHash);
        setComparePath(spec.path);
        break;
      default:
        break;
    }
  }, []);

  const runDiffOnSides = useCallback(
    async (nextSides: DiffSides, token: number, options?: CompareOptions) => {
      const ignore = ignoreWhitespaceRef.current;
      const leftText = ignore ? normalizeWhitespaceForDiff(nextSides.leftText) : nextSides.leftText;
      const rightText = ignore
        ? normalizeWhitespaceForDiff(nextSides.rightText)
        : nextSides.rightText;
      try {
        const computed = await computeDiff({
          leftLabel: nextSides.leftLabel,
          rightLabel: nextSides.rightLabel,
          leftText,
          rightText,
        });
        if (token !== loadTokenRef.current) return;
        const rows: DiffRow[] = mapRowsToOriginalTexts(
          computed.rows,
          nextSides.leftText,
          nextSides.rightText,
        );
        sidesRef.current = nextSides;
        pendingScrollRef.current = options?.restoreScroll ? savedScrollRef.current : 0;
        setSides(nextSides);
        setResult({ ...computed, rows });
        setCurrentChange(0);
        setTargetIndex(null);
        setGoLineError(false);
        setPendingLarge(null);
        setError(null);
        setLoading(false);
      } catch (caught) {
        if (token !== loadTokenRef.current) return;
        setError(toAppError(caught));
        setLoading(false);
      }
    },
    [],
  );

  const acceptSides = useCallback(
    async (nextSides: DiffSides, token: number, options?: CompareOptions) => {
      if (token !== loadTokenRef.current) return;
      const leftBytes = utf8ByteLength(nextSides.leftText);
      const rightBytes = utf8ByteLength(nextSides.rightText);
      if (leftBytes > DIFF_MAX_SIDE_BYTES || rightBytes > DIFF_MAX_SIDE_BYTES) {
        setError(userError("DIFF_TOO_LARGE"));
        setLoading(false);
        return;
      }
      if (leftBytes > DIFF_LARGE_WARNING_BYTES || rightBytes > DIFF_LARGE_WARNING_BYTES) {
        setPendingLarge({
          sides: nextSides,
          token,
          restoreScroll: options?.restoreScroll ?? false,
        });
        setLoading(false);
        return;
      }
      await runDiffOnSides(nextSides, token, options);
    },
    [runDiffOnSides],
  );

  const compareSpec = useCallback(
    async (spec: DiffSourceSpec, options?: CompareOptions) => {
      if (spec.kind === "files") return;
      const token = ++loadTokenRef.current;
      lastAttemptSpecRef.current = spec;
      if (!options?.silent) {
        setLoading(true);
        setResult(null);
        setError(null);
        setPendingLarge(null);
      } else {
        setError(null);
      }
      try {
        let nextSides: DiffSides;
        switch (spec.kind) {
          case "buffers": {
            const left = documentsRef.current[spec.leftDocId];
            const right = documentsRef.current[spec.rightDocId];
            if (!left || !right) throw userError("DIFF_SOURCE_NOT_FOUND");
            nextSides = {
              leftLabel: t("diff.label.buffer", { name: left.document.title }),
              rightLabel: t("diff.label.buffer", { name: right.document.title }),
              leftText: left.text,
              rightText: right.text,
            };
            break;
          }
          case "buffer-disk": {
            const doc = documentsRef.current[spec.docId];
            if (!doc) throw userError("DIFF_SOURCE_NOT_FOUND");
            const disk = await readDocumentDiskText(spec.docId);
            if (token !== loadTokenRef.current) return;
            nextSides = {
              leftLabel: disk.label,
              rightLabel: t("diff.label.buffer", { name: doc.document.title }),
              leftText: disk.text,
              rightText: doc.text,
            };
            break;
          }
          case "git-worktree": {
            const pair = await getWorktreeDiff(spec.path, spec.scope);
            if (token !== loadTokenRef.current) return;
            if (!pair.left && !pair.right) throw userError("DIFF_SOURCE_NOT_FOUND");
            nextSides = pairToSides(pair, spec.path);
            break;
          }
          case "git-commit": {
            const pair = await getCommitDiff(spec.hash, spec.path);
            if (token !== loadTokenRef.current) return;
            if (!pair.left && !pair.right) throw userError("DIFF_SOURCE_NOT_FOUND");
            nextSides = pairToSides(pair, spec.path);
            break;
          }
          case "git-commits": {
            const pair = await compareCommits(spec.leftHash, spec.rightHash, spec.path);
            if (token !== loadTokenRef.current) return;
            if (!pair.left && !pair.right) throw userError("DIFF_SOURCE_NOT_FOUND");
            nextSides = pairToSides(pair, spec.path);
            break;
          }
          default:
            return;
        }
        if (token !== loadTokenRef.current) return;
        loadedSourceRef.current = spec;
        setLoadedSource(spec);
        await acceptSides(nextSides, token, options);
      } catch (caught) {
        if (token !== loadTokenRef.current) return;
        setError(toAppError(caught));
        setLoading(false);
      }
    },
    [acceptSides, t],
  );

  const compareFiles = useCallback(
    async (
      leftFile: SelectedFileSide | null,
      rightFile: SelectedFileSide | null,
      options?: CompareOptions,
    ) => {
      hasInteractedRef.current = true;
      const spec: DiffSourceSpec = {
        kind: "files",
        leftLabel: leftFile?.label ?? null,
        rightLabel: rightFile?.label ?? null,
      };
      loadedSourceRef.current = spec;
      setLoadedSource(spec);
      lastAttemptSpecRef.current = leftFile && rightFile ? spec : null;
      if (
        !leftFile ||
        !rightFile ||
        leftFile.text === null ||
        rightFile.text === null ||
        sameFileLabel(leftFile.label, rightFile.label)
      ) {
        loadTokenRef.current += 1;
        sidesRef.current = null;
        setSides(null);
        setResult(null);
        setError(null);
        setPendingLarge(null);
        setLoading(false);
        return;
      }
      const token = ++loadTokenRef.current;
      lastAttemptSpecRef.current = spec;
      if (!options?.silent) {
        setLoading(true);
        setResult(null);
        setError(null);
        setPendingLarge(null);
      }
      await acceptSides(
        {
          leftLabel: leftFile.label,
          rightLabel: rightFile.label,
          leftText: leftFile.text,
          rightText: rightFile.text,
        },
        token,
        options,
      );
    },
    [acceptSides],
  );

  const pickFile = useCallback(
    async (side: "a" | "b") => {
      if (fileLoadingRef.current) return;
      fileLoadingRef.current = side;
      setFileLoadingSide(side);
      setError(null);
      try {
        const grant = await pickSingleFileForCompare();
        if (!grant) return;
        const blob = await readGrantText(grant.grantId);
        const picked: SelectedFileSide = { label: blob.label, text: blob.text };
        const nextA = side === "a" ? picked : fileARef.current;
        const nextB = side === "b" ? picked : fileBRef.current;
        fileARef.current = nextA;
        fileBRef.current = nextB;
        setFileA(nextA);
        setFileB(nextB);
        savedScrollRef.current = 0;
        await compareFiles(nextA, nextB);
      } catch (caught) {
        setError(toAppError(caught));
        setLoading(false);
      } finally {
        fileLoadingRef.current = null;
        setFileLoadingSide(null);
      }
    },
    [compareFiles],
  );

  const clearFile = useCallback(
    (side: "a" | "b") => {
      const nextA = side === "a" ? null : fileARef.current;
      const nextB = side === "b" ? null : fileBRef.current;
      fileARef.current = nextA;
      fileBRef.current = nextB;
      setFileA(nextA);
      setFileB(nextB);
      void compareFiles(nextA, nextB);
    },
    [compareFiles],
  );

  const swapFiles = useCallback(() => {
    const nextA = fileBRef.current;
    const nextB = fileARef.current;
    fileARef.current = nextA;
    fileBRef.current = nextB;
    setFileA(nextA);
    setFileB(nextB);
    void compareFiles(nextA, nextB);
  }, [compareFiles]);

  const resetFiles = useCallback(() => {
    hasInteractedRef.current = true;
    loadTokenRef.current += 1;
    fileARef.current = null;
    fileBRef.current = null;
    fileLoadingRef.current = null;
    setFileA(null);
    setFileB(null);
    setFileLoadingSide(null);
    sidesRef.current = null;
    setSides(null);
    setResult(null);
    setError(null);
    setPendingLarge(null);
    setLoading(false);
    setCurrentChange(0);
    setTargetIndex(null);
    setGoLineError(false);
    savedScrollRef.current = 0;
    setLeftScrollTop(0);
    setRightScrollTop(0);
    if (leftScrollRef.current) leftScrollRef.current.scrollTop = 0;
    if (rightScrollRef.current) rightScrollRef.current.scrollTop = 0;
    lastAttemptSpecRef.current = null;
    const spec: DiffSourceSpec = { kind: "files", leftLabel: null, rightLabel: null };
    loadedSourceRef.current = spec;
    setLoadedSource(spec);
  }, []);

  // Restore the persisted source once documents are available. Files picked
  // through one-shot grants cannot be restored and prompt for a new pick.
  useEffect(() => {
    if (initialSourceRefDone.current) return;
    if (!initialSource || initialSource.kind === "files") {
      initialSourceRefDone.current = true;
      return;
    }
    if (initialSource.kind === "buffers" || initialSource.kind === "buffer-disk") {
      if (Object.keys(documentsRef.current).length === 0) return;
    }
    initialSourceRefDone.current = true;
    pendingScrollRef.current = savedScrollRef.current > 0 ? savedScrollRef.current : null;
    void compareSpec(initialSource, { restoreScroll: true });
  }, [documents, compareSpec, initialSource]);

  // Git → Diff navigation requests always reload fresh data.
  useEffect(() => {
    if (!request || request.id === lastRequestIdRef.current) return;
    lastRequestIdRef.current = request.id;
    hasInteractedRef.current = true;
    // The request handler also activates the Diff tool; skip the duplicate
    // activation refresh triggered by the same state update.
    suppressNextActivationRefreshRef.current = !wasActiveRef.current && active;
    const spec: DiffSourceSpec =
      request.kind === "git-worktree"
        ? { kind: "git-worktree", path: request.path, scope: request.scope }
        : request.kind === "git-commit"
          ? { kind: "git-commit", hash: request.hash, path: request.path }
          : {
              kind: "git-commits",
              leftHash: request.leftHash,
              rightHash: request.rightHash,
              path: request.path,
            };
    applySpecToForm(spec);
    savedScrollRef.current = 0;
    setResult(null);
    setSides(null);
    sidesRef.current = null;
    setCurrentChange(0);
    setTargetIndex(null);
    void compareSpec(spec);
  }, [active, applySpecToForm, compareSpec, request]);

  // Refreshing on activation prevents stale Git/disk comparisons after the
  // user changed files or Git state in another tool.
  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = active;
    if (!active) return;
    if (!wasActive) {
      if (suppressNextActivationRefreshRef.current) {
        suppressNextActivationRefreshRef.current = false;
        return;
      }
      const spec = loadedSourceRef.current;
      if (spec && spec.kind !== "files") {
        void compareSpec(spec, { restoreScroll: true, silent: true });
      } else if (leftScrollRef.current) {
        leftScrollRef.current.scrollTop = savedScrollRef.current;
        if (rightScrollRef.current) rightScrollRef.current.scrollTop = savedScrollRef.current;
        setLeftScrollTop(savedScrollRef.current);
        setRightScrollTop(savedScrollRef.current);
      }
    }
  }, [active, compareSpec]);

  // Keep the right pane aligned with the left when returning to Side-by-Side.
  useEffect(() => {
    if (mode !== "split") return;
    const left = leftScrollRef.current;
    const right = rightScrollRef.current;
    if (!left || !right) return;
    right.scrollTop = left.scrollTop;
    setRightScrollTop(left.scrollTop);
  }, [mode, result]);

  // Load changed Git files for the Git-file source picker.
  useEffect(() => {
    if (sourceKind !== "git-file" || !active) return;
    let cancelled = false;
    getGitStatus()
      .then((status) => {
        if (cancelled) return;
        setGitFiles(status.files);
        setGitFilesError(null);
      })
      .catch((caught) => {
        if (cancelled) return;
        setGitFiles([]);
        setGitFilesError(toAppError(caught));
      });
    return () => {
      cancelled = true;
    };
  }, [active, sourceKind]);

  const bufferSignature = useMemo(() => {
    if (!loadedSource) return "";
    const ids =
      loadedSource.kind === "buffers"
        ? [loadedSource.leftDocId, loadedSource.rightDocId]
        : loadedSource.kind === "buffer-disk"
          ? [loadedSource.docId]
          : [];
    if (ids.length === 0) return "";
    return JSON.stringify(
      ids.map((id) => {
        const doc = documents[id];
        if (!doc) return null;
        return [
          doc.text,
          doc.dirty,
          doc.document.stamp?.mtimeMs ?? 0,
          doc.document.stamp?.sha256 ?? "",
        ];
      }),
    );
  }, [documents, loadedSource]);

  // Sync the baseline signature whenever the source changes so switching
  // sources does not trigger an extra auto refresh. Document edits do not
  // change `loadedSource`, so they still trigger the debounce below.
  useEffect(() => {
    lastBufferSignatureRef.current = bufferSignature;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedSource]);

  useEffect(() => {
    if (!settings.diff.autoRefresh) {
      lastBufferSignatureRef.current = bufferSignature;
      return;
    }
    if (!bufferSignature || bufferSignature === lastBufferSignatureRef.current) return;
    if (!active || !loadedSource) {
      lastBufferSignatureRef.current = bufferSignature;
      return;
    }
    const timer = window.setTimeout(() => {
      lastBufferSignatureRef.current = bufferSignature;
      const spec = loadedSourceRef.current;
      if (spec && (spec.kind === "buffers" || spec.kind === "buffer-disk")) {
        void compareSpec(spec, { restoreScroll: true, silent: true });
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [active, bufferSignature, compareSpec, loadedSource, settings.diff.autoRefresh]);

  // Measure the scroll viewport for windowed rendering.
  useEffect(() => {
    const element = leftScrollRef.current;
    if (!element || !result) return;
    const measure = () => {
      const height = element.clientHeight;
      setViewportHeight(height > 0 ? height : 420);
    };
    measure();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measure);
      observer.observe(element);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [result, mode]);

  // Apply one-shot scroll restoration after the diff DOM has rendered.
  useEffect(() => {
    if (pendingScrollRef.current === null) return;
    const target = pendingScrollRef.current;
    pendingScrollRef.current = null;
    const left = leftScrollRef.current;
    if (!left) return;
    left.scrollTop = target;
    if (rightScrollRef.current) rightScrollRef.current.scrollTop = target;
    const actual = left.scrollTop;
    savedScrollRef.current = actual;
    setLeftScrollTop(actual);
    setRightScrollTop(actual);
  }, [result]);

  const rows = result?.rows ?? [];
  const presentation = useMemo(() => buildDiffPresentation(rows), [rows]);
  const changeBlocks =
    mode === "split" ? presentation.splitChangeStarts : presentation.unifiedChangeStarts;
  const totalLines = mode === "split" ? rows.length : presentation.unified.length;
  const windowCount = Math.ceil((viewportHeight || 420) / DIFF_ROW_HEIGHT) + 8;
  const leftStart = Math.max(0, Math.floor(leftScrollTop / DIFF_ROW_HEIGHT) - 4);
  const leftEnd = Math.min(totalLines, leftStart + windowCount);
  const rightStart = Math.max(0, Math.floor(rightScrollTop / DIFF_ROW_HEIGHT) - 4);
  const rightEnd = Math.min(totalLines, rightStart + windowCount);

  const emitScrollSoon = useCallback(() => {
    if (scrollEmitTimerRef.current !== null) return;
    scrollEmitTimerRef.current = window.setTimeout(() => {
      scrollEmitTimerRef.current = null;
      emitViewState();
    }, 150);
  }, [emitViewState]);

  const handlePaneScroll = useCallback(
    (side: "left" | "right") => {
      const element = side === "left" ? leftScrollRef.current : rightScrollRef.current;
      if (!element) return;
      hasInteractedRef.current = true;
      const top = element.scrollTop;
      if (side === "left") setLeftScrollTop(top);
      else setRightScrollTop(top);
      savedScrollRef.current = top;
      if (modeRef.current === "split" && syncScrollRef.current) {
        const other = side === "left" ? rightScrollRef.current : leftScrollRef.current;
        if (other && other.scrollTop !== top) {
          other.scrollTop = top;
          if (side === "left") setRightScrollTop(top);
          else setLeftScrollTop(top);
        }
      }
      emitScrollSoon();
    },
    [emitScrollSoon],
  );

  const scrollToIndex = useCallback(
    (index: number) => {
      const element = leftScrollRef.current;
      if (!element) return;
      const height = element.clientHeight > 0 ? element.clientHeight : 420;
      const top = Math.max(0, index * DIFF_ROW_HEIGHT - height / 2 + DIFF_ROW_HEIGHT);
      element.scrollTop = top;
      if (rightScrollRef.current) rightScrollRef.current.scrollTop = top;
      const actual = element.scrollTop;
      savedScrollRef.current = actual;
      setLeftScrollTop(actual);
      setRightScrollTop(actual);
      emitViewState();
    },
    [emitViewState],
  );

  const goToChange = useCallback(
    (delta: number) => {
      if (changeBlocks.length === 0) return;
      const next =
        (currentChange + delta + changeBlocks.length) % changeBlocks.length;
      setCurrentChange(next);
      setTargetIndex(null);
      const target = changeBlocks[next];
      if (target !== undefined) scrollToIndex(target);
    },
    [changeBlocks, currentChange, scrollToIndex],
  );

  const handleGoToLine = useCallback(() => {
    const parsed = Number.parseInt(goLine, 10);
    if (!Number.isFinite(parsed) || parsed <= 0 || `${parsed}` !== goLine.trim()) {
      setGoLineError(true);
      return;
    }
    const index = findLineIndex(presentation, rows, mode, parsed);
    if (index < 0) {
      setGoLineError(true);
      return;
    }
    setGoLineError(false);
    setTargetIndex(index);
    scrollToIndex(index);
  }, [goLine, mode, presentation, rows, scrollToIndex]);

  const handleModeChange = useCallback((nextMode: DiffMode) => {
    hasInteractedRef.current = true;
    setMode(nextMode);
    setTargetIndex(null);
  }, []);

  const handleToggleIgnoreWhitespace = useCallback(
    (checked: boolean) => {
      hasInteractedRef.current = true;
      setIgnoreWhitespace(checked);
      ignoreWhitespaceRef.current = checked;
      const currentSides = sidesRef.current;
      if (!currentSides) return;
      const token = ++loadTokenRef.current;
      setLoading(true);
      void runDiffOnSides(currentSides, token, { restoreScroll: true });
    },
    [runDiffOnSides],
  );

  const handleSourceKindChange = useCallback(
    (kind: DiffSourceKind) => {
      if (!isDiffSourceKind(kind)) return;
      hasInteractedRef.current = true;
      loadTokenRef.current += 1;
      setSourceKind(kind);
      sidesRef.current = null;
      setSides(null);
      setResult(null);
      setError(null);
      setPendingLarge(null);
      setLoading(false);
      setCurrentChange(0);
      setTargetIndex(null);
      setGoLineError(false);
      if (kind === "files") {
        void compareFiles(fileARef.current, fileBRef.current);
        return;
      }
      loadedSourceRef.current = null;
      setLoadedSource(null);
    },
    [compareFiles],
  );

  const beginCompareFromForm = useCallback(() => {
    let spec: DiffSourceSpec | null = null;
    switch (sourceKind) {
      case "buffers":
        if (bufferLeftDocId && bufferRightDocId) {
          spec = { kind: "buffers", leftDocId: bufferLeftDocId, rightDocId: bufferRightDocId };
        }
        break;
      case "buffer-disk":
        if (diskDocId) spec = { kind: "buffer-disk", docId: diskDocId };
        break;
      case "git-file":
        if (gitPath.trim()) {
          spec = { kind: "git-worktree", path: gitPath.trim(), scope: gitScope };
        }
        break;
      case "git-commit":
        if (commitHash.trim() && commitPath.trim()) {
          spec = { kind: "git-commit", hash: commitHash.trim(), path: commitPath.trim() };
        }
        break;
      case "git-commits":
        if (compareLeftHash.trim() && compareRightHash.trim() && comparePath.trim()) {
          spec = {
            kind: "git-commits",
            leftHash: compareLeftHash.trim(),
            rightHash: compareRightHash.trim(),
            path: comparePath.trim(),
          };
        }
        break;
      default:
        break;
    }
    if (!spec) return;
    savedScrollRef.current = 0;
    void compareSpec(spec);
  }, [
    bufferLeftDocId,
    bufferRightDocId,
    commitHash,
    commitPath,
    compareLeftHash,
    comparePath,
    compareRightHash,
    compareSpec,
    diskDocId,
    gitPath,
    gitScope,
    sourceKind,
  ]);

  const handleRefresh = useCallback(() => {
    const spec = loadedSourceRef.current;
    if (!spec) {
      if (sourceKind !== "files") beginCompareFromForm();
      return;
    }
    if (spec.kind === "files") {
      void compareFiles(fileARef.current, fileBRef.current, { restoreScroll: true });
      return;
    }
    void compareSpec(spec, { restoreScroll: true });
  }, [beginCompareFromForm, compareFiles, compareSpec, sourceKind]);

  const handleLoadCommitFiles = useCallback(async () => {
    const hash = commitHash.trim();
    if (!hash) return;
    setCommitFilesLoading(true);
    setCommitFilesError(null);
    try {
      const files = await getCommitFiles(hash);
      setCommitFiles(files);
    } catch (caught) {
      setCommitFiles([]);
      setCommitFilesError(toAppError(caught));
    } finally {
      setCommitFilesLoading(false);
    }
  }, [commitHash]);

  const handleConfirmLarge = useCallback(() => {
    const pending = pendingLarge;
    if (!pending) return;
    setPendingLarge(null);
    setLoading(true);
    void runDiffOnSides(pending.sides, pending.token, {
      restoreScroll: pending.restoreScroll,
    });
  }, [pendingLarge, runDiffOnSides]);

  const handleRetry = useCallback(() => {
    const spec = lastAttemptSpecRef.current;
    if (!spec) return;
    if (spec.kind === "files") {
      void compareFiles(fileARef.current, fileBRef.current, { restoreScroll: true });
      return;
    }
    void compareSpec(spec);
  }, [compareFiles, compareSpec]);

  const documentOptions = useMemo(
    () =>
      Object.values(documents)
        .map((state) => ({
          docId: state.document.docId,
          title: state.document.title,
          displayPath: state.document.displayPath,
        }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [documents],
  );

  const canCompareBuffers = bufferLeftDocId !== "" && bufferRightDocId !== "";
  const duplicateFiles =
    fileA !== null && fileB !== null && sameFileLabel(fileA.label, fileB.label);
  const missingFileSide: "a" | "b" | null = !fileA ? "a" : !fileB ? "b" : null;
  const filesHaveContent = fileA?.text != null && fileB?.text != null;
  const needsReselect =
    (fileA !== null && fileA.text === null) || (fileB !== null && fileB.text === null);
  const showLineNumbers = settings.diff.showLineNumbers;
  const showIntraline = settings.diff.showIntraline;
  const syncScroll = settings.diff.syncScroll;
  const maxChars = presentation.maxChars;
  const paneWidth = Math.max(0, Math.ceil(maxChars * 7.2) + 72);
  const changesCount = changeBlocks.length;
  const bothSidesEmpty =
    result !== null &&
    rows.length === 0 &&
    sides !== null &&
    sides.leftText === "" &&
    sides.rightText === "";
  const noDifferences = result !== null && result.stats.changes === 0 && !bothSidesEmpty;
  const canRefresh =
    loading === false &&
    (sourceKind === "files"
      ? filesHaveContent && !duplicateFiles && fileLoadingSide === null
      : true);

  const renderFileCard = (side: "a" | "b", label: string, file: SelectedFileSide | null) => (
    <div className="diff-file-card" data-file-side={side}>
      <div className="diff-file-card__head">
        <span className="diff-file-card__badge" aria-hidden="true">
          {side === "a" ? "A" : "B"}
        </span>
        <span>{label}</span>
      </div>
      <div
        className={`diff-file-card__path${file ? "" : " diff-file-card__path--empty"}`}
        title={file?.label}
      >
        {file ? file.label : t("diff.files.notSelected")}
      </div>
      <div className="diff-file-card__actions">
        <button
          type="button"
          className="button button--compact button--primary"
          aria-label={t(file ? "diff.files.changeFile" : "diff.files.chooseFile", {
            file: label,
          })}
          disabled={fileLoadingSide !== null}
          onClick={() => void pickFile(side)}
        >
          {file ? t("diff.files.change") : t("diff.files.choose")}
        </button>
        <button
          type="button"
          className="button button--compact"
          aria-label={t("diff.files.clearFile", { file: label })}
          disabled={!file || fileLoadingSide !== null}
          onClick={() => clearFile(side)}
        >
          {t("diff.files.clear")}
        </button>
      </div>
    </div>
  );

  let sourceControls: ReactNode = null;
  if (sourceKind === "files") {
    sourceControls = (
      <div className="diff-source__controls">
        <div className="diff-files" role="group" aria-label={t("diff.files.aria")}>
          <p className="diff-source__hint">{t("diff.files.hint")}</p>
          <div className="diff-files__grid">
            {renderFileCard("a", t("diff.files.fileA"), fileA)}
            {renderFileCard("b", t("diff.files.fileB"), fileB)}
          </div>
          <div className="diff-files__actions">
            <button
              type="button"
              className="button button--compact"
              disabled={(!fileA && !fileB) || fileLoadingSide !== null}
              onClick={swapFiles}
            >
              {t("diff.files.swap")}
            </button>
            <button
              type="button"
              className="button button--compact"
              disabled={(!fileA && !fileB && !result) || fileLoadingSide !== null}
              onClick={resetFiles}
            >
              {t("diff.files.reset")}
            </button>
          </div>
          {duplicateFiles ? (
            <p className="diff-files__warning" role="alert">
              {t("diff.files.sameFile")}
            </p>
          ) : null}
          {needsReselect ? <p className="diff-files__note">{t("diff.files.reselect")}</p> : null}
          {fileLoadingSide ? (
            <p className="diff-files__status" role="status">
              {t("diff.files.loading")}
            </p>
          ) : null}
          {!duplicateFiles && !needsReselect && !fileLoadingSide && missingFileSide ? (
            <p className="diff-files__status" role="status">
              {fileA || fileB
                ? t("diff.files.waitingFor", {
                    missing:
                      missingFileSide === "a" ? t("diff.files.fileA") : t("diff.files.fileB"),
                  })
                : t("diff.files.needTwo")}
            </p>
          ) : null}
        </div>
      </div>
    );
  } else if (sourceKind === "buffers") {
    sourceControls = (
      <div className="diff-source__controls">
        {documentOptions.length === 0 ? (
          <p className="diff-source__hint">{t("diff.source.noDocuments")}</p>
        ) : null}
        <label className="diff-field__label" htmlFor={bufferLeftId}>
          {t("diff.source.leftDocument")}
        </label>
        <select
          id={bufferLeftId}
          className="diff-input"
          value={bufferLeftDocId}
          onChange={(event) => setBufferLeftDocId(event.target.value)}
        >
          <option value="">{t("diff.source.selectDocument")}</option>
          {documentOptions.map((doc) => (
            <option key={doc.docId} value={doc.docId}>
              {doc.title}
            </option>
          ))}
        </select>
        <label className="diff-field__label" htmlFor={bufferRightId}>
          {t("diff.source.rightDocument")}
        </label>
        <select
          id={bufferRightId}
          className="diff-input"
          value={bufferRightDocId}
          onChange={(event) => setBufferRightDocId(event.target.value)}
        >
          <option value="">{t("diff.source.selectDocument")}</option>
          {documentOptions.map((doc) => (
            <option key={doc.docId} value={doc.docId}>
              {doc.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button button--compact button--primary"
          disabled={!canCompareBuffers || loading}
          onClick={beginCompareFromForm}
        >
          {t("diff.compare")}
        </button>
      </div>
    );
  } else if (sourceKind === "buffer-disk") {
    sourceControls = (
      <div className="diff-source__controls">
        {documentOptions.length === 0 ? (
          <p className="diff-source__hint">{t("diff.source.noDocuments")}</p>
        ) : null}
        <label className="diff-field__label" htmlFor={diskDocInputId}>
          {t("diff.source.document")}
        </label>
        <select
          id={diskDocInputId}
          className="diff-input"
          value={diskDocId}
          onChange={(event) => setDiskDocId(event.target.value)}
        >
          <option value="">{t("diff.source.selectDocument")}</option>
          {documentOptions.map((doc) => (
            <option key={doc.docId} value={doc.docId}>
              {doc.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button button--compact button--primary"
          disabled={!diskDocId || loading}
          onClick={beginCompareFromForm}
        >
          {t("diff.compare")}
        </button>
      </div>
    );
  } else if (sourceKind === "git-file") {
    const datalistId = `${gitPathId}-files`;
    sourceControls = (
      <div className="diff-source__controls">
        {gitFilesError ? (
          <p className="diff-source__error" role="alert">
            {formatError(gitFilesError)}
          </p>
        ) : null}
        <label className="diff-field__label" htmlFor={gitPathId}>
          {t("diff.source.gitPath")}
        </label>
        <input
          id={gitPathId}
          className="diff-input"
          type="text"
          list={datalistId}
          value={gitPath}
          placeholder={t("diff.source.gitPathPlaceholder")}
          spellCheck={false}
          onChange={(event) => setGitPath(event.target.value)}
        />
        <datalist id={datalistId}>
          {gitFiles.map((file) => (
            <option key={file.path} value={file.path}>
              {file.path}
            </option>
          ))}
        </datalist>
        <label className="diff-field__label" htmlFor={gitScopeId}>
          {t("diff.source.gitScope")}
        </label>
        <select
          id={gitScopeId}
          className="diff-input"
          value={gitScope}
          onChange={(event) => setGitScope(event.target.value as GitDiffScope)}
        >
          {(Object.keys(SCOPE_KEYS) as GitDiffScope[]).map((scope) => (
            <option key={scope} value={scope}>
              {t(SCOPE_KEYS[scope])}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button button--compact button--primary"
          disabled={!gitPath.trim() || loading}
          onClick={beginCompareFromForm}
        >
          {t("diff.compare")}
        </button>
      </div>
    );
  } else if (sourceKind === "git-commit") {
    const datalistId = `${commitPathId}-files`;
    sourceControls = (
      <div className="diff-source__controls">
        <label className="diff-field__label" htmlFor={commitHashId}>
          {t("diff.source.commitHash")}
        </label>
        <input
          id={commitHashId}
          className="diff-input"
          type="text"
          value={commitHash}
          placeholder={t("diff.source.commitHashPlaceholder")}
          spellCheck={false}
          onChange={(event) => setCommitHash(event.target.value)}
        />
        <label className="diff-field__label" htmlFor={commitPathId}>
          {t("diff.source.gitPath")}
        </label>
        <input
          id={commitPathId}
          className="diff-input"
          type="text"
          list={datalistId}
          value={commitPath}
          placeholder={t("diff.source.gitPathPlaceholder")}
          spellCheck={false}
          onChange={(event) => setCommitPath(event.target.value)}
        />
        <datalist id={datalistId}>
          {(commitFiles ?? []).map((file) => (
            <option key={file.path} value={file.path}>
              {file.path}
            </option>
          ))}
        </datalist>
        <div className="diff-source__row">
          <button
            type="button"
            className="button button--compact"
            disabled={!commitHash.trim() || commitFilesLoading}
            onClick={() => void handleLoadCommitFiles()}
          >
            {t("diff.source.loadCommitFiles")}
          </button>
          <button
            type="button"
            className="button button--compact button--primary"
            disabled={!commitHash.trim() || !commitPath.trim() || loading}
            onClick={beginCompareFromForm}
          >
            {t("diff.compare")}
          </button>
        </div>
        {commitFilesError ? (
          <p className="diff-source__error" role="alert">
            {formatError(commitFilesError)}
          </p>
        ) : null}
        {commitFiles && commitFiles.length > 0 ? (
          <select
            className="diff-input"
            aria-label={t("diff.source.commitFile")}
            value={commitFiles.some((file) => file.path === commitPath) ? commitPath : ""}
            onChange={(event) => {
              const nextPath = event.target.value;
              setCommitPath(nextPath);
              if (nextPath && commitHash.trim()) {
                savedScrollRef.current = 0;
                void compareSpec({
                  kind: "git-commit",
                  hash: commitHash.trim(),
                  path: nextPath,
                });
              }
            }}
          >
            <option value="">{t("diff.source.commitFile")}</option>
            {commitFiles.map((file) => (
              <option key={file.path} value={file.path}>
                {file.status} {file.path}
              </option>
            ))}
          </select>
        ) : null}
      </div>
    );
  } else if (sourceKind === "git-commits") {
    sourceControls = (
      <div className="diff-source__controls">
        <label className="diff-field__label" htmlFor={compareLeftId}>
          {t("diff.source.leftCommitHash")}
        </label>
        <input
          id={compareLeftId}
          className="diff-input"
          type="text"
          value={compareLeftHash}
          placeholder={t("diff.source.commitHashPlaceholder")}
          spellCheck={false}
          onChange={(event) => setCompareLeftHash(event.target.value)}
        />
        <label className="diff-field__label" htmlFor={compareRightId}>
          {t("diff.source.rightCommitHash")}
        </label>
        <input
          id={compareRightId}
          className="diff-input"
          type="text"
          value={compareRightHash}
          placeholder={t("diff.source.commitHashPlaceholder")}
          spellCheck={false}
          onChange={(event) => setCompareRightHash(event.target.value)}
        />
        <label className="diff-field__label" htmlFor={comparePathId}>
          {t("diff.source.gitPath")}
        </label>
        <input
          id={comparePathId}
          className="diff-input"
          type="text"
          value={comparePath}
          placeholder={t("diff.source.gitPathPlaceholder")}
          spellCheck={false}
          onChange={(event) => setComparePath(event.target.value)}
        />
        <button
          type="button"
          className="button button--compact button--primary"
          disabled={
            !compareLeftHash.trim() ||
            !compareRightHash.trim() ||
            !comparePath.trim() ||
            loading
          }
          onClick={beginCompareFromForm}
        >
          {t("diff.compare")}
        </button>
      </div>
    );
  }

  function renderSplitCell(
    row: DiffRow,
    index: number,
    side: "left" | "right",
  ): ReactNode {
    const oldKind =
      row.kind === "add"
        ? "empty"
        : row.kind === "delete"
          ? "delete"
          : row.kind === "change"
            ? "change"
            : "equal";
    const newKind =
      row.kind === "delete"
        ? "empty"
        : row.kind === "add"
          ? "add"
          : row.kind === "change"
            ? "change"
            : "equal";
    const oldText = row.oldText ?? "";
    const newText = row.kind === "equal" ? (row.newText ?? row.oldText ?? "") : (row.newText ?? "");
    const parts =
      showIntraline && row.kind === "change" ? intralineSegments(oldText, newText) : null;
    const kind = side === "left" ? oldKind : newKind;
    const line = side === "left" ? row.oldLine : row.newLine;
    const text = side === "left" ? oldText : newText;
    const marker =
      side === "left"
        ? row.kind === "delete" || row.kind === "change"
          ? "-"
          : row.kind === "equal"
            ? " "
            : ""
        : row.kind === "add" || row.kind === "change"
          ? "+"
          : row.kind === "equal"
            ? " "
            : "";
    const target = index === targetIndex;
    return (
      <div
        key={`${side}-${index}`}
        className="diff-row diff-row--split"
        data-row={index}
        data-side={side}
      >
        <div
          className={`diff-cell diff-cell--${kind}${target ? " diff-cell--target" : ""}`}
        >
          {showLineNumbers ? <span className="diff-ln">{line ?? ""}</span> : null}
          <span className="diff-marker">{marker}</span>
          <span className="diff-text">
            {parts
              ? renderSegments(side === "left" ? parts.oldParts : parts.newParts)
              : text}
          </span>
        </div>
      </div>
    );
  }

  function renderUnifiedLine(index: number): ReactNode {
    const line = presentation.unified[index];
    if (!line) return null;
    let parts: IntralineSegment[] | null = null;
    if (showIntraline && line.pairId !== null) {
      const pair = rows[line.pairId];
      if (pair) {
        const segments = intralineSegments(pair.oldText ?? "", pair.newText ?? "");
        parts = line.kind === "delete" ? segments.oldParts : segments.newParts;
      }
    }
    const target = index === targetIndex;
    return (
      <div key={index} className={`diff-row diff-row--unified diff-row--${line.kind}`} data-row={index}>
        <div className={`diff-cell diff-cell--${line.kind}${target ? " diff-cell--target" : ""}`}>
          {showLineNumbers ? (
            <>
              <span className="diff-ln">{line.oldLine ?? ""}</span>
              <span className="diff-ln">{line.newLine ?? ""}</span>
            </>
          ) : null}
          <span className="diff-marker">{line.marker}</span>
          <span className="diff-text">
            {parts ? renderSegments(parts) : line.text}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="diff-tool">
      <div className="panel-header diff-tool__header">
        <h2 className="panel-title">{t("tools.diff")}</h2>
        <span className="diff-tool__spacer" />
        <IconButton
          label={t("diff.refresh")}
          icon={<RefreshIcon />}
          disabled={!canRefresh}
          onClick={handleRefresh}
        />
      </div>

      <div className="diff-source">
        <label className="diff-field__label" htmlFor={sourceKindId}>
          {t("diff.source.aria")}
        </label>
        <select
          id={sourceKindId}
          className="diff-input"
          value={sourceKind}
          disabled={loading}
          onChange={(event) => handleSourceKindChange(event.target.value as DiffSourceKind)}
        >
          {SOURCE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(SOURCE_KIND_KEYS[kind])}
            </option>
          ))}
        </select>
        {sourceControls}
      </div>

      <div className="diff-controls">
        <div className="diff-modes" role="group" aria-label={t("diff.mode.aria")}>
          <button
            type="button"
            className={`button button--compact${mode === "split" ? " button--primary" : ""}`}
            aria-pressed={mode === "split"}
            onClick={() => handleModeChange("split")}
          >
            {t("diff.mode.split")}
          </button>
          <button
            type="button"
            className={`button button--compact${mode === "unified" ? " button--primary" : ""}`}
            aria-pressed={mode === "unified"}
            onClick={() => handleModeChange("unified")}
          >
            {t("diff.mode.unified")}
          </button>
        </div>
        <label className="diff-option">
          <input
            type="checkbox"
            checked={ignoreWhitespace}
            onChange={(event) => handleToggleIgnoreWhitespace(event.target.checked)}
          />
          {t("diff.ignoreWhitespace")}
        </label>
        <div className="diff-nav">
          <button
            type="button"
            className="button button--compact"
            disabled={changesCount === 0}
            aria-label={t("diff.nav.previous")}
            onClick={() => goToChange(-1)}
          >
            {t("diff.nav.previousShort")}
          </button>
          <span className="diff-nav__counter" role="status">
            {changesCount === 0
              ? t("diff.nav.none")
              : t("diff.nav.counter", {
                  current: Math.min(currentChange + 1, changesCount),
                  total: changesCount,
                })}
          </span>
          <button
            type="button"
            className="button button--compact"
            disabled={changesCount === 0}
            aria-label={t("diff.nav.next")}
            onClick={() => goToChange(1)}
          >
            {t("diff.nav.nextShort")}
          </button>
        </div>
        <div className="diff-goto">
          <label className="diff-field__label" htmlFor={goLineId}>
            {t("diff.goto.label")}
          </label>
          <input
            id={goLineId}
            className="diff-input diff-input--line"
            type="text"
            inputMode="numeric"
            value={goLine}
            placeholder={t("diff.goto.placeholder")}
            onChange={(event) => {
              setGoLine(event.target.value);
              setGoLineError(false);
            }}
            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleGoToLine();
              }
            }}
          />
          <button
            type="button"
            className="button button--compact"
            disabled={!result || totalLines === 0}
            onClick={handleGoToLine}
          >
            {t("diff.goto.button")}
          </button>
        </div>
        {goLineError ? (
          <p className="diff-error" role="alert">
            {t("diff.goto.notFound")}
          </p>
        ) : null}
      </div>

      {result ? (
        <div className="diff-meta">
          <div className="diff-labels">
            <span className="diff-label" title={result.leftLabel}>
              {result.leftLabel}
            </span>
            <span className="diff-label-arrow" aria-hidden="true">
              {t("diff.label.arrow")}
            </span>
            <span className="diff-label" title={result.rightLabel}>
              {result.rightLabel}
            </span>
          </div>
          <div className="diff-stats" role="status">
            <span className="diff-stats__add">+{result.stats.additions}</span>{" "}
            <span className="diff-stats__del">-{result.stats.deletions}</span>{" "}
            <span>
              {t("diff.stats.changes", { count: result.stats.changes })}
            </span>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="diff-error" role="alert">
          <p>{formatError(error)}</p>
          {lastAttemptSpecRef.current ? (
            <button type="button" className="button button--compact" onClick={handleRetry}>
              {t("diff.retry")}
            </button>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <p className="diff-status" role="status">
          {t("diff.loading")}
        </p>
      ) : null}

      {!result && !loading && !error ? (
        <div className="diff-empty">
          <p>{t("diff.emptyHint")}</p>
        </div>
      ) : null}

      {result && noDifferences ? (
        <p className="diff-status diff-status--equal" role="status">
          {sourceKind === "files" ? t("diff.files.identical") : t("diff.noDifferences")}
        </p>
      ) : null}

      {result && bothSidesEmpty ? (
        <div className="diff-empty">
          <p>{t("diff.emptyBoth")}</p>
        </div>
      ) : null}

      {result && rows.length > 0 ? (
        mode === "split" ? (
          <div
            className="diff-split"
            data-mode="split"
            data-sync-scroll={syncScroll ? "true" : "false"}
          >
            <div
              ref={leftScrollRef}
              className="diff-view diff-view--side"
              tabIndex={0}
              aria-label={t("diff.view.leftAria")}
              data-mode="split"
              data-side="left"
              onScroll={() => handlePaneScroll("left")}
            >
              <div
                className="diff-view__canvas diff-view__canvas--split"
                style={{ height: totalLines * DIFF_ROW_HEIGHT, width: paneWidth }}
              >
                <div
                  className="diff-view__rows"
                  style={{ transform: `translateY(${leftStart * DIFF_ROW_HEIGHT}px)` }}
                >
                  {rows
                    .slice(leftStart, leftEnd)
                    .map((row, offset) => renderSplitCell(row, leftStart + offset, "left"))}
                </div>
              </div>
            </div>
            <div
              ref={rightScrollRef}
              className="diff-view diff-view--side"
              tabIndex={0}
              aria-label={t("diff.view.rightAria")}
              data-mode="split"
              data-side="right"
              onScroll={() => handlePaneScroll("right")}
            >
              <div
                className="diff-view__canvas diff-view__canvas--split"
                style={{ height: totalLines * DIFF_ROW_HEIGHT, width: paneWidth }}
              >
                <div
                  className="diff-view__rows"
                  style={{ transform: `translateY(${rightStart * DIFF_ROW_HEIGHT}px)` }}
                >
                  {rows
                    .slice(rightStart, rightEnd)
                    .map((row, offset) => renderSplitCell(row, rightStart + offset, "right"))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            ref={leftScrollRef}
            className="diff-view diff-view--unified"
            tabIndex={0}
            aria-label={t("diff.view.aria")}
            data-mode="unified"
            onScroll={() => handlePaneScroll("left")}
          >
            <div
              className="diff-view__canvas diff-view__canvas--unified"
              style={{ height: totalLines * DIFF_ROW_HEIGHT, width: paneWidth }}
            >
              <div
                className="diff-view__rows"
                style={{ transform: `translateY(${leftStart * DIFF_ROW_HEIGHT}px)` }}
              >
                {presentation.unified
                  .slice(leftStart, leftEnd)
                  .map((_, offset) => renderUnifiedLine(leftStart + offset))}
              </div>
            </div>
          </div>
        )
      ) : null}

      <Modal
        open={pendingLarge !== null}
        title={t("diff.large.title")}
        closeLabel={t("common.close")}
        onClose={() => setPendingLarge(null)}
        actions={
          <>
            <button
              type="button"
              className="button"
              data-autofocus
              onClick={() => setPendingLarge(null)}
            >
              {t("diff.large.cancel")}
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={handleConfirmLarge}
            >
              {t("diff.large.confirm")}
            </button>
          </>
        }
      >
        {pendingLarge ? (
          <p>
            {t("diff.large.message", {
              left: formatMegabytes(utf8ByteLength(pendingLarge.sides.leftText)),
              right: formatMegabytes(utf8ByteLength(pendingLarge.sides.rightText)),
            })}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
