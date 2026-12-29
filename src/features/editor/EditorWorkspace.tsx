import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import type { SearchRange } from "../../bindings";
import { IconButton } from "../../components/IconButton";
import { CloseIcon } from "../../components/icons";
import { useI18n } from "../../i18n";
import { LARGE_FILE_BYTES, useDocuments, type DocumentViewState } from "../../stores/documents";
import { useSettings } from "../../stores/settings";
import { EditorViewPool } from "./EditorViewPool";
import { FindReplaceModal } from "./FindReplaceModal";
import { documentDirectoryHint } from "./documentDisplay";
import {
  DEFAULT_SPLIT_RATIO,
  activeTabOfPane,
  listPaneIds,
  type EditorLayoutState,
  type EditorTab,
  type LayoutNode,
  type PaneState,
  type SplitNode,
} from "./layout";
import {
  SPLIT_KEYBOARD_LARGE_STEP,
  SPLIT_KEYBOARD_STEP,
  SPLIT_RESIZER_SIZE,
  clampRatioForContainer,
  ratioFromDrag,
  splitMinPaneSize,
  stepRatio,
} from "./splitSizing";
import {
  LANGUAGE_IDS,
  LANGUAGE_LABEL_KEYS,
  detectLanguageId,
  resolveLanguageId,
  type LanguageId,
} from "./languages";

export type EditorWorkspaceHandle = {
  findReplace: () => boolean;
  undo: () => boolean;
  redo: () => boolean;
  format: () => Promise<boolean>;
  revealSearchMatch: (docId: string, lineNumber: number, range?: SearchRange) => boolean;
  revealLine: (lineNumber: number) => boolean;
};

type TabBarProps = {
  pane: PaneState;
  tabs: EditorTab[];
  activeTabId: string | null;
  documentStates: Record<string, DocumentViewState>;
};

function TabBar({ pane, tabs, activeTabId, documentStates }: TabBarProps) {
  const documents = useDocuments();
  const { t } = useI18n();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const draggedTabRef = useRef<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const titleFor = (tab: EditorTab) =>
    documentStates[tab.docId]?.document.title ?? t("tabs.empty");
  const dirtyFor = (tab: EditorTab) => documentStates[tab.docId]?.dirty ?? false;
  const closeLabelFor = (tab: EditorTab, title: string) => {
    const documentState = documentStates[tab.docId];
    return documentState ? t("tabs.close", { name: title }) : t("tabs.closeEmpty");
  };

  const focusTab = (index: number) => {
    const tab = tabs[index];
    if (!tab) return;
    documents.activateTab(pane.id, tab.id);
    tabRefs.current[tab.id]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusTab((index - 1 + tabs.length) % tabs.length);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusTab((index + 1) % tabs.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusTab(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusTab(tabs.length - 1);
    }
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>, tab: EditorTab) => {
    draggedTabRef.current = tab.id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", tab.id);
  };

  const handleDragEnd = () => {
    draggedTabRef.current = null;
    setDropIndex(null);
  };

  const draggedTabId = (event: DragEvent): string | null => {
    const fromData = event.dataTransfer.getData("text/plain");
    return fromData || draggedTabRef.current;
  };

  return (
    <div
      className="tab-bar"
      role="tablist"
      aria-label={t("tabs.aria")}
      aria-orientation="horizontal"
      onDragOver={(event) => {
        if (draggedTabRef.current) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        const tabId = draggedTabId(event);
        if (tabId) documents.moveTab(tabId, pane.id, tabs.length);
        handleDragEnd();
      }}
    >
      {tabs.map((tab, index) => {
        const title = titleFor(tab);
        const active = tab.id === activeTabId;
        const dirty = dirtyFor(tab);
        const accessibleName = dirty ? `${title} — ${t("tabs.dirty")}` : title;
        return (
          <div
            key={tab.id}
            className={`tab${active ? " tab--active" : ""}${dirty ? " tab--dirty" : ""}${
              dropIndex === index ? " tab--drop-target" : ""
            }`}
            role="presentation"
            draggable
            onDragStart={(event) => handleDragStart(event, tab)}
            onDragEnd={handleDragEnd}
            onDragOver={(event) => {
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = "move";
              if (dropIndex !== index) setDropIndex(index);
            }}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const tabId = draggedTabId(event);
              if (tabId) documents.moveTab(tabId, pane.id, index);
              handleDragEnd();
            }}
          >
            <button
              ref={(element) => {
                tabRefs.current[tab.id] = element;
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={active}
              aria-controls={`pane-editor-${pane.id}`}
              aria-label={accessibleName}
              tabIndex={active ? 0 : -1}
              className="tab__button"
              title={documentStates[tab.docId]?.document.displayPath ?? title}
              onClick={() => documents.activateTab(pane.id, tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <span className="tab__label">{title}</span>
              {dirty ? (
                <span className="tab__dirty" aria-hidden="true" title={t("editor.unsaved")}>
                  •
                </span>
              ) : null}
            </button>
            <IconButton
              className="tab__close"
              label={closeLabelFor(tab, title)}
              icon={<CloseIcon />}
              onClick={(event) => {
                event.stopPropagation();
                void documents.closeTab(pane.id, tab.id);
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

type PaneEditorProps = {
  tab: EditorTab;
  state: DocumentViewState;
  pool: EditorViewPool;
};

function PaneEditor({ tab, state, pool }: PaneEditorProps) {
  const { setTextForDocument } = useDocuments();
  const { settings } = useSettings();
  const { t, language } = useI18n();
  const hostRef = useRef<HTMLDivElement>(null);
  const textRef = useRef(state.text);
  textRef.current = state.text;

  const onChange = useCallback(
    (text: string) => {
      setTextForDocument(tab.docId, text);
    },
    [setTextForDocument, tab.docId],
  );
  const languageId = resolveLanguageId(state.document.title, tab.languageOverride);
  const ariaLabel = `${state.document.title} — ${t("editor.title")}`;
  // Large documents use the lightweight profile (Q-31): no completion or active-line work.
  const lightweight =
    (state.document.stamp?.size ?? 0) > LARGE_FILE_BYTES || state.text.length > LARGE_FILE_BYTES;
  const editorSettings = useMemo(
    () =>
      lightweight
        ? {
            ...settings.editor,
            activeLine: false,
            completion: { ...settings.editor.completion, enabled: false },
          }
        : settings.editor,
    [lightweight, settings.editor],
  );

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    pool.ensureView({
      tabId: tab.id,
      docId: tab.docId,
      revision: state.revision,
      initialText: textRef.current,
      readOnly: state.document.readOnly,
      ariaLabel,
      languageId,
      fileName: state.document.title,
      settings: editorSettings,
      uiLanguage: language,
      onChange,
    });
    pool.attach(tab.id, host);
    // `state.text` is intentionally read through a ref: typing must never reset
    // or detach the editor view; only revision/settings/language are structural.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pool,
    tab.id,
    tab.docId,
    state.revision,
    state.document.readOnly,
    state.document.title,
    languageId,
    editorSettings,
    language,
    onChange,
    ariaLabel,
  ]);

  useLayoutEffect(
    () => () => {
      pool.detach(tab.id);
    },
    [pool, tab.id],
  );

  return (
    <div
      ref={hostRef}
      className="stage1-editor"
      data-testid="codemirror-host"
      data-tab-id={tab.id}
      data-doc-id={tab.docId}
    />
  );
}

type PaneViewProps = {
  paneId: string;
  paneIndex: number;
  isActivePane: boolean;
  layout: EditorLayoutState;
  documentStates: Record<string, DocumentViewState>;
  pool: EditorViewPool;
};

function PaneView({
  paneId,
  paneIndex,
  isActivePane,
  layout,
  documentStates,
  pool,
}: PaneViewProps) {
  const documents = useDocuments();
  const { t } = useI18n();
  const pane = layout.panes[paneId];
  if (!pane) return null;
  const tabs = pane.tabIds.map((id) => layout.tabs[id]).filter((tab): tab is EditorTab => Boolean(tab));
  const activeTab = pane.activeTabId ? layout.tabs[pane.activeTabId] ?? null : null;
  const activeState = activeTab ? documentStates[activeTab.docId] : undefined;
  const document = activeState?.document ?? null;
  const dirty = activeState?.dirty ?? false;
  const directoryHint = document ? documentDirectoryHint(document) : null;
  const detected = document ? detectLanguageId(document.title) : "plaintext";
  const isMarkdown =
    document && activeTab
      ? resolveLanguageId(document.title, activeTab.languageOverride) === "markdown"
      : false;
  const previewOpen =
    isActivePane && documents.activeTool === "markdown" && documents.sidebarVisible;
  const panelProps = activeTab
    ? { role: "tabpanel", "aria-labelledby": `tab-${activeTab.id}` }
    : {};

  const changeLanguage = (value: string) => {
    if (!activeTab) return;
    documents.setTabLanguage(activeTab.id, value === "" ? null : (value as LanguageId));
  };

  return (
    <section
      className={`editor-pane${isActivePane ? " editor-pane--active" : ""}`}
      data-pane-id={paneId}
      data-active-pane={isActivePane ? "true" : "false"}
      aria-label={t("editor.pane.aria", { index: paneIndex })}
      onMouseDownCapture={() => {
        if (!isActivePane) documents.activatePane(paneId);
      }}
      onFocusCapture={() => {
        if (!isActivePane) documents.activatePane(paneId);
      }}
    >
      {tabs.length > 0 ? (
        <TabBar
          pane={pane}
          tabs={tabs}
          activeTabId={pane.activeTabId}
          documentStates={documentStates}
        />
      ) : null}

      <div className="editor-pane__main">
        <div className="editor-header">
        {isActivePane ? (
          <h2 className="editor-header__title">{t("editor.title")}</h2>
        ) : (
          <span className="editor-header__title">{t("editor.title")}</span>
        )}
        {document && activeTab ? (
          <>
            <div className="editor-document">
              <span
                className="editor-document__title"
                data-testid={isActivePane ? "document-title" : "pane-document-title"}
                data-doc-id={document.docId}
                title={document.displayPath}
              >
                {document.title}
                {dirty ? (
                  <span
                    className="editor-dirty"
                    title={t("editor.unsaved")}
                    aria-label={t("editor.unsaved")}
                  >
                    {" "}
                    •
                  </span>
                ) : null}
              </span>
              {directoryHint ? (
                <span
                  className="editor-document__path"
                  data-testid={isActivePane ? "document-path" : "pane-document-path"}
                  title={document.displayPath}
                >
                  {directoryHint}
                </span>
              ) : null}
              <span className="editor-badge">{t(`editor.encoding.${document.encoding}`)}</span>
              <span className="editor-badge">{document.eol.toUpperCase()}</span>
              {document.readOnly ? (
                <span className="editor-badge editor-badge--readonly">{t("editor.readOnly")}</span>
              ) : null}
            </div>
            <select
              className="editor-language__select"
              aria-label={t("editor.language.label")}
              value={activeTab.languageOverride ?? ""}
              onChange={(event) => changeLanguage(event.target.value)}
            >
              <option value="">
                {t("editor.language.auto", {
                  language: t(LANGUAGE_LABEL_KEYS[detected]),
                })}
              </option>
              {LANGUAGE_IDS.map((id) => (
                <option key={id} value={id}>
                  {t(LANGUAGE_LABEL_KEYS[id])}
                </option>
              ))}
            </select>
            {isActivePane && isMarkdown ? (
              <button
                type="button"
                className={`button button--compact editor-preview-button${
                  previewOpen ? " button--primary" : ""
                }`}
                aria-pressed={previewOpen}
                title={t("markdownPreview.toggleHint")}
                onClick={() => documents.toggleTool("markdown")}
              >
                {t("markdownPreview.open")}
              </button>
            ) : null}
          </>
          ) : (
            <span className="editor-header__note">{t("editor.placeholder.hint")}</span>
          )}
        </div>

        <div
          className="editor-host"
          id={`pane-editor-${paneId}`}
          data-pane-editor={paneId}
          {...panelProps}
        >
          {activeTab && activeState ? (
            <PaneEditor key={activeTab.id} tab={activeTab} state={activeState} pool={pool} />
          ) : (
            <div className="editor-empty">
              {activeTab && !activeState ? (
                <IconButton
                  className="editor-empty__close"
                  label={t("editor.closeEmptyTab")}
                  icon={<CloseIcon />}
                  onClick={() => {
                    void documents.closeTab(paneId, activeTab.id);
                  }}
                />
              ) : null}
              <h3 className="editor-empty__title">{t("editor.placeholder.title")}</h3>
              <p>{t("editor.placeholder.hint")}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

type SplitViewProps = {
  node: SplitNode;
  renderChild: (node: LayoutNode) => ReactNode;
  onRatioChange: (splitId: string, ratio: number) => void;
};

function SplitView({ node, renderChild, onRatioChange }: SplitViewProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const [containerSize, setContainerSize] = useState(0);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  const minPane = splitMinPaneSize(node.direction);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const size = node.direction === "row" ? rect.width : rect.height;
      if (Number.isFinite(size) && size > 0) {
        setContainerSize((current) => (Math.abs(current - size) > 0.5 ? size : current));
      }
    };
    measure();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const size = node.direction === "row" ? entry.contentRect.width : entry.contentRect.height;
        if (Number.isFinite(size) && size > 0) {
          setContainerSize((current) => (Math.abs(current - size) > 0.5 ? size : current));
        }
      });
      observer.observe(element);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [node.direction]);

  useEffect(
    () => () => {
      cleanupRef.current?.();
    },
    [],
  );

  const effectiveRatio = dragRatio ?? node.ratio;
  const shownRatio =
    containerSize > 0
      ? clampRatioForContainer(effectiveRatio, containerSize, minPane, SPLIT_RESIZER_SIZE)
      : effectiveRatio;

  const commitRatio = (ratio: number) => {
    if (Math.abs(ratio - node.ratio) > 0.0001) onRatioChange(node.id, ratio);
  };

  const handleMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    cleanupRef.current?.();
    const element = containerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const size = node.direction === "row" ? rect.width : rect.height;
    const startPointer = node.direction === "row" ? event.clientX : event.clientY;
    const startRatio = shownRatio;
    let latestRatio = startRatio;
    const onMove = (moveEvent: MouseEvent) => {
      const pointer = node.direction === "row" ? moveEvent.clientX : moveEvent.clientY;
      latestRatio = ratioFromDrag(startRatio, startPointer, pointer, size, minPane);
      setDragRatio(latestRatio);
    };
    const cleanup = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.classList.remove("split-pane-resizing", `split-pane-resizing--${node.direction}`);
      cleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      setResizing(false);
      setDragRatio(null);
      commitRatio(latestRatio);
    };
    cleanupRef.current = cleanup;
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    document.body.classList.add("split-pane-resizing", `split-pane-resizing--${node.direction}`);
    setResizing(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? SPLIT_KEYBOARD_LARGE_STEP : SPLIT_KEYBOARD_STEP;
    let direction = 0;
    if (node.direction === "row") {
      if (event.key === "ArrowLeft") direction = -1;
      else if (event.key === "ArrowRight") direction = 1;
    } else {
      if (event.key === "ArrowUp") direction = -1;
      else if (event.key === "ArrowDown") direction = 1;
    }
    if (direction === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const next =
      containerSize > 0
        ? stepRatio(shownRatio, direction * step, containerSize, minPane, SPLIT_RESIZER_SIZE)
        : Math.max(0.05, Math.min(0.95, shownRatio + direction * step));
    commitRatio(next);
  };

  const minPercent =
    containerSize > SPLIT_RESIZER_SIZE
      ? Math.min(50, Math.round((minPane / (containerSize - SPLIT_RESIZER_SIZE)) * 100))
      : 5;

  return (
    <div
      ref={containerRef}
      className={`editor-split editor-split--${node.direction}${resizing ? " editor-split--dragging" : ""}`}
      role="group"
      data-split-id={node.id}
    >
      <div
        className="editor-split__child editor-split__child--first"
        data-split-child="first"
        style={{ flexGrow: shownRatio }}
      >
        {renderChild(node.first)}
      </div>
      <div
        className="editor-split__resizer"
        role="separator"
        tabIndex={0}
        aria-orientation={node.direction === "row" ? "vertical" : "horizontal"}
        aria-label={t("split.resizer.aria")}
        aria-valuemin={minPercent}
        aria-valuemax={100 - minPercent}
        aria-valuenow={Math.round(shownRatio * 100)}
        title={t("split.resizer.hint")}
        onMouseDown={handleMouseDown}
        onDoubleClick={() => commitRatio(DEFAULT_SPLIT_RATIO)}
        onKeyDown={handleKeyDown}
      />
      <div
        className="editor-split__child editor-split__child--second"
        data-split-child="second"
        style={{ flexGrow: 1 - shownRatio }}
      >
        {renderChild(node.second)}
      </div>
    </div>
  );
}

/**
 * Editor area with arbitrary split panes, tabs and one persistent CodeMirror
 * view per open tab. Formatting/find/undo commands are exposed through a ref so
 * the existing app menu stays the single command surface.
 */
export const EditorWorkspace = forwardRef<EditorWorkspaceHandle>(function EditorWorkspace(
  _props,
  ref,
) {
  const documents = useDocuments();
  const poolRef = useRef<EditorViewPool | null>(null);
  if (!poolRef.current) poolRef.current = new EditorViewPool();
  const pool = poolRef.current;
  const [findOpen, setFindOpen] = useState(false);
  const [findSignal, setFindSignal] = useState(0);
  const pendingRevealRef = useRef<{
    docId: string;
    lineNumber: number;
    range: SearchRange | undefined;
  } | null>(null);

  const tryRevealPending = useCallback((): boolean => {
    const pending = pendingRevealRef.current;
    if (!pending) return false;
    const tab = Object.values(documents.layout.tabs).find(
      (item) => item.docId === pending.docId,
    );
    if (!tab) return false;
    const revealed = pool.revealRange(tab.id, pending.lineNumber, pending.range);
    if (revealed) pendingRevealRef.current = null;
    return revealed;
  }, [documents.layout.tabs, pool]);

  useEffect(() => {
    if (pendingRevealRef.current) tryRevealPending();
  }, [tryRevealPending, documents.documentStates]);

  useEffect(
    () => () => {
      pool.destroyAll();
    },
    [pool],
  );

  const openTabSignature = useMemo(
    () => Object.keys(documents.layout.tabs).sort().join("\u0000"),
    [documents.layout.tabs],
  );
  useEffect(() => {
    const openIds = new Set(openTabSignature ? openTabSignature.split("\u0000") : []);
    pool.syncOpenTabs(openIds);
  }, [pool, openTabSignature]);

  const activeTabId = activeTabOfPane(documents.layout, documents.layout.activePaneId)?.id ?? null;

  useEffect(() => {
    if (!activeTabId) setFindOpen(false);
  }, [activeTabId]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() !== "f" && event.code !== "KeyF") return;
      if (!activeTabId || !pool.getView(activeTabId)) return;
      event.preventDefault();
      setFindOpen(true);
      setFindSignal((value) => value + 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTabId, pool]);

  useImperativeHandle(
    ref,
    () => ({
      findReplace: () => {
        if (!activeTabId || !pool.getView(activeTabId)) return false;
        setFindOpen(true);
        setFindSignal((value) => value + 1);
        return true;
      },
      undo: () => (activeTabId ? pool.undo(activeTabId) : false),
      redo: () => (activeTabId ? pool.redo(activeTabId) : false),
      format: async () => {
        const result = await documents.formatActive();
        if (!result) return false;
        const applied = pool.replaceAllText(result.tabId, result.text);
        if (!applied) documents.setTextForDocument(result.docId, result.text);
        return true;
      },
      revealSearchMatch: (docId, lineNumber, range) => {
        pendingRevealRef.current = { docId, lineNumber, range };
        return tryRevealPending();
      },
      revealLine: (lineNumber) =>
        activeTabId ? pool.revealRange(activeTabId, lineNumber) : false,
    }),
    [activeTabId, documents, pool, tryRevealPending],
  );

  const paneIds = listPaneIds(documents.layout.tree);
  const paneIndex = new Map(paneIds.map((id, index) => [id, index + 1]));

  const renderNode = (node: LayoutNode): ReactNode => {
    if (node.type === "pane") {
      return (
        <PaneView
          key={node.paneId}
          paneId={node.paneId}
          paneIndex={paneIndex.get(node.paneId) ?? 1}
          isActivePane={documents.layout.activePaneId === node.paneId}
          layout={documents.layout}
          documentStates={documents.documentStates}
          pool={pool}
        />
      );
    }
    return (
      <SplitView
        key={node.id}
        node={node}
        renderChild={renderNode}
        onRatioChange={documents.setSplitRatio}
      />
    );
  };

  return (
    <>
      <div className="editor-workspace">{renderNode(documents.layout.tree)}</div>
      <FindReplaceModal
        open={findOpen}
        tabId={activeTabId}
        pool={pool}
        focusSignal={findSignal}
        onClose={() => setFindOpen(false)}
        restoreFocus={() => {
          if (activeTabId) pool.focus(activeTabId);
        }}
      />
    </>
  );
});
