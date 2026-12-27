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
  type ReactNode,
} from "react";

import { IconButton } from "../../components/IconButton";
import { CloseIcon } from "../../components/icons";
import { useI18n } from "../../i18n";
import { LARGE_FILE_BYTES, useDocuments, type DocumentViewState } from "../../stores/documents";
import { useSettings } from "../../stores/settings";
import { EditorViewPool } from "./EditorViewPool";
import { documentDirectoryHint } from "./documentDisplay";
import {
  activeTabOfPane,
  listPaneIds,
  type EditorLayoutState,
  type EditorTab,
  type LayoutNode,
  type PaneState,
} from "./layout";
import {
  LANGUAGE_IDS,
  LANGUAGE_LABEL_KEYS,
  detectLanguageId,
  resolveLanguageId,
  type LanguageId,
} from "./languages";

export type EditorWorkspaceHandle = {
  find: () => boolean;
  replace: () => boolean;
  undo: () => boolean;
  redo: () => boolean;
  format: () => Promise<boolean>;
};

type TabBarProps = {
  pane: PaneState;
  tabs: EditorTab[];
  activeTabId: string | null;
  vertical: boolean;
  documentStates: Record<string, DocumentViewState>;
};

function TabBar({ pane, tabs, activeTabId, vertical, documentStates }: TabBarProps) {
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
    const previousKey = vertical ? "ArrowUp" : "ArrowLeft";
    const nextKey = vertical ? "ArrowDown" : "ArrowRight";
    if (event.key === previousKey) {
      event.preventDefault();
      focusTab((index - 1 + tabs.length) % tabs.length);
    } else if (event.key === nextKey) {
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
      className={`tab-bar${vertical ? " tab-bar--vertical" : ""}`}
      role="tablist"
      aria-label={t("tabs.aria")}
      aria-orientation={vertical ? "vertical" : "horizontal"}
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
  verticalTabs: boolean;
};

function PaneView({
  paneId,
  paneIndex,
  isActivePane,
  layout,
  documentStates,
  pool,
  verticalTabs,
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
  const panelProps = activeTab
    ? { role: "tabpanel", "aria-labelledby": `tab-${activeTab.id}` }
    : {};

  const changeLanguage = (value: string) => {
    if (!activeTab) return;
    documents.setTabLanguage(activeTab.id, value === "" ? null : (value as LanguageId));
  };

  return (
    <section
      className={`editor-pane${isActivePane ? " editor-pane--active" : ""}${
        verticalTabs && tabs.length > 0 ? " editor-pane--vertical-tabs" : ""
      }`}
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
          vertical={verticalTabs}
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
              <h3 className="editor-empty__title">{t("editor.placeholder.title")}</h3>
              <p>{t("editor.placeholder.hint")}</p>
            </div>
          )}
        </div>
      </div>
    </section>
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
  const { settings } = useSettings();
  const poolRef = useRef<EditorViewPool | null>(null);
  if (!poolRef.current) poolRef.current = new EditorViewPool();
  const pool = poolRef.current;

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

  useImperativeHandle(
    ref,
    () => ({
      find: () => (activeTabId ? pool.openSearch(activeTabId, false) : false),
      replace: () => (activeTabId ? pool.openSearch(activeTabId, true) : false),
      undo: () => (activeTabId ? pool.undo(activeTabId) : false),
      redo: () => (activeTabId ? pool.redo(activeTabId) : false),
      format: async () => {
        const result = await documents.formatActive();
        if (!result) return false;
        const applied = pool.replaceAllText(result.tabId, result.text);
        if (!applied) documents.setTextForDocument(result.docId, result.text);
        return true;
      },
    }),
    [activeTabId, documents, pool],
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
          verticalTabs={settings.tabs.vertical}
        />
      );
    }
    return (
      <div key={node.id} className={`editor-split editor-split--${node.direction}`} role="group">
        <div className="editor-split__child">{renderNode(node.first)}</div>
        <div className="editor-split__child">{renderNode(node.second)}</div>
      </div>
    );
  };

  return <div className="editor-workspace">{renderNode(documents.layout.tree)}</div>;
});
