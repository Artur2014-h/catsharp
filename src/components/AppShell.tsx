import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { AppInfo, Settings } from "../bindings";
import { DiffTool, type DiffViewState } from "../features/diff/DiffTool";
import { EditorWorkspace, type EditorWorkspaceHandle } from "../features/editor/EditorWorkspace";
import { activeTabOfPane } from "../features/editor/layout";
import { canFormatLanguage, resolveLanguageId } from "../features/editor/languages";
import { FileTree, type ExplorerViewState } from "../features/files/FileTree";
import { GitTool, type GitViewState } from "../features/git/GitTool";
import { MarkdownOutline } from "../features/markdown/MarkdownOutline";
import { MarkdownPreview } from "../features/markdown/MarkdownPreview";
import { ProjectSearchPanel, type SearchViewState } from "../features/search/ProjectSearchModal";
import { SettingsModal } from "../features/settings/SettingsModal";
import { TerminalPanel } from "../features/terminal/TerminalPanel";
import { ToolRail } from "../features/tools/ToolRail";
import { nextDiffRequestId, type GitDiffTarget } from "../features/tools/toolEvents";
import { useI18n } from "../i18n";
import { getAppInfo } from "../services/app";
import { toAppError } from "../services/errors";
import type { WorkspaceInfo } from "../services/files";
import type { SearchMatch } from "../services/search";
import { exportSettings, importSettings } from "../services/settings";
import { useDocuments } from "../stores/documents";
import { useSettings, type SettingsUpdateResult } from "../stores/settings";
import { MenuBar } from "./MenuBar";
import { Modal } from "./Modal";
import { ResizableSidePanel, useResizablePanel } from "./SidePanel";
import { StatusBar } from "./StatusBar";
import { useToast } from "./Toast";
import { CatLogoIcon } from "./icons";

function sanitizeExplorerState(value: unknown): ExplorerViewState | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.expanded)) return null;
  return {
    expanded: raw.expanded.filter((entry): entry is string => typeof entry === "string"),
    selected: typeof raw.selected === "string" ? raw.selected : null,
    scrollTop:
      typeof raw.scrollTop === "number" && Number.isFinite(raw.scrollTop)
        ? raw.scrollTop
        : 0,
  };
}

function sanitizeSearchState(value: unknown): SearchViewState | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  return {
    query: typeof raw.query === "string" ? raw.query : "",
    regex: raw.regex === true,
    caseSensitive: raw.caseSensitive === true,
    extensions: typeof raw.extensions === "string" ? raw.extensions : "",
  };
}

function ToolPane({
  active,
  title,
  className,
  children,
}: {
  active: boolean;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`tool-pane${className ? ` ${className}` : ""}`}
      hidden={!active}
      aria-label={title}
    >
      {title ? (
        <div className="panel-header">
          <h2 className="panel-title">{title}</h2>
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Main application shell: menu, Tool Views rail/panel, editor area and status bar. */
export function AppShell() {
  const {
    settings,
    loadError,
    updateSettings,
    applyImportedSettings,
  } = useSettings();
  const documents = useDocuments();
  const {
    document,
    layout,
    busy,
    sidebarVisible,
    activeTool,
    toolStates,
    sessionReady,
    workspace,
    settingsError,
    settingsPath,
  } = documents;
  const { toggleSidebar, toggleTool, activateTool, setToolState } = documents;
  const { t, formatError: formatAppError } = useI18n();
  const toast = useToast();
  const sidebarPanel = useResizablePanel({ initialWidth: documents.sidebarWidth });
  const editorWorkspaceRef = useRef<EditorWorkspaceHandle>(null);

  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [diffRequest, setDiffRequest] = useState<(GitDiffTarget & { id: number }) | null>(null);
  // FileTree owns the workspace picker; keep the search/git tools in sync with
  // both the restored session workspace and folders opened from the explorer.
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceInfo | null>(workspace);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const loadErrorShown = useRef(false);

  useEffect(() => {
    setActiveWorkspace(workspace);
  }, [workspace]);

  useEffect(() => {
    if (loadError && !loadErrorShown.current) {
      loadErrorShown.current = true;
      toast.error(t("toast.loadFailed"));
    }
  }, [loadError, t, toast]);

  useEffect(() => {
    let cancelled = false;
    getAppInfo()
      .then((info) => {
        if (!cancelled) setAppInfo(info);
      })
      .catch((error: unknown) => {
        console.error("cat# failed to load app info", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveSettings = useCallback(
    async (next: Settings): Promise<SettingsUpdateResult> => {
      const result = await updateSettings(next);
      if (result.ok) toast.success(t("settings.saved"));
      return result;
    },
    [t, toast, updateSettings],
  );

  const handleImportSettings = useCallback(async (): Promise<Settings | null> => {
    try {
      const imported = await importSettings();
      if (!imported) return null;
      applyImportedSettings(imported);
      toast.success(t("settings.imported"));
      return imported;
    } catch (error) {
      toast.error(formatAppError(toAppError(error)));
      return null;
    }
  }, [applyImportedSettings, formatAppError, t, toast]);

  const handleExportSettings = useCallback(async () => {
    try {
      const path = await exportSettings();
      if (path) toast.success(t("settings.exported", { path }));
    } catch (error) {
      toast.error(formatAppError(toAppError(error)));
    }
  }, [formatAppError, t, toast]);

  const handleOpenSearchResult = useCallback(
    async (match: SearchMatch) => {
      const docId = await documents.openWorkspaceFile(match.relativePath);
      if (!docId) return;
      editorWorkspaceRef.current?.revealSearchMatch(
        docId,
        match.lineNumber,
        match.matchRanges[0],
      );
    },
    [documents],
  );

  const handleSelectTool = useCallback(
    (tool: Parameters<typeof toggleTool>[0]) => {
      toggleTool(tool);
    },
    [toggleTool],
  );

  const handleOpenDiff = useCallback(
    (target: GitDiffTarget) => {
      setDiffRequest({ ...target, id: nextDiffRequestId() });
      activateTool("diff");
    },
    [activateTool],
  );

  const explorerViewState = useMemo(
    () => sanitizeExplorerState(toolStates.explorer),
    [toolStates.explorer],
  );
  const searchViewState = useMemo(
    () => sanitizeSearchState(toolStates.search),
    [toolStates.search],
  );

  const versionLabel = appInfo ? `v${appInfo.version}` : null;

  const activeTab = activeTabOfPane(layout, layout.activePaneId);
  const canSave = document !== null && (document.kind === "untitled" || !document.readOnly);
  const canSaveAs = document !== null;
  const canReload = document !== null && document.kind !== "untitled";
  const canClose = activeTab !== null;
  const canEdit = document !== null && !document.readOnly;
  const canFind = document !== null;
  const activeLanguage =
    document && activeTab
      ? resolveLanguageId(document.title, activeTab.languageOverride)
      : "plaintext";
  const canFormat = canEdit && canFormatLanguage(activeLanguage) && !busy;
  const splitBlockReason = documents.splitBlockReason;
  const canClosePane = Object.keys(layout.panes).length > 1;

  return (
    <div className="app-shell">
      <MenuBar
        sidebarVisible={sidebarVisible}
        onToggleSidebar={toggleSidebar}
        onShowAbout={() => setAboutOpen(true)}
        onNewFile={() => void documents.newUntitled()}
        onOpenFile={() => void documents.openExternalFile()}
        onSaveFile={() => void documents.save()}
        onSaveAsFile={() => void documents.saveAs()}
        onReloadFile={() => void documents.reload()}
        onCloseFile={() => void documents.close()}
        onUndo={() => {
          editorWorkspaceRef.current?.undo();
        }}
        onRedo={() => {
          editorWorkspaceRef.current?.redo();
        }}
        onFindReplace={() => {
          editorWorkspaceRef.current?.findReplace();
        }}
        onFormatDocument={() => {
          void editorWorkspaceRef.current?.format();
        }}
        onSplitRight={() => documents.splitActive("row")}
        onSplitDown={() => documents.splitActive("column")}
        onClosePane={() => void documents.closePane(layout.activePaneId)}
        onOpenSettings={() => setSettingsOpen(true)}
        onImportSettings={() => void handleImportSettings()}
        onExportSettings={() => void handleExportSettings()}
        canSave={canSave}
        canSaveAs={canSaveAs}
        canReload={canReload}
        canClose={canClose}
        canEdit={canEdit}
        canFind={canFind}
        canFormat={canFormat}
        splitBlockReason={splitBlockReason}
        canClosePane={canClosePane}
        version={versionLabel}
      />

      <div className={`workbench${sidebarVisible ? "" : " workbench--sidebar-hidden"}`}>
        <ToolRail
          activeTool={activeTool}
          panelVisible={sidebarVisible}
          onSelect={handleSelectTool}
        />

        <ResizableSidePanel
          panelId="sidebar-panel"
          panelLabel={t("tools.panel.aria")}
          label={t("sidebar.resizer.label")}
          hint={t("sidebar.resizer.hint")}
          width={sidebarPanel.width}
          minWidth={sidebarPanel.minWidth}
          maxWidth={sidebarPanel.maxWidth}
          onWidthChange={sidebarPanel.setWidth}
          onWidthCommit={documents.setSidebarWidth}
          className="sidebar tool-panel"
          hidden={!sidebarVisible}
        >
          {sessionReady ? (
          <div className="tool-panel__stack">
            <ToolPane active={activeTool === "explorer"} title={t("sidebar.title")}>
              <div className="tool-pane__content">
                <FileTree
                  initialWorkspace={workspace}
                  initialViewState={explorerViewState}
                  onViewStateChange={(state) => setToolState("explorer", state)}
                  onOpenFile={(relPath) => {
                    void documents.openWorkspaceFile(relPath);
                  }}
                  onEntryRenamed={documents.noteWorkspaceRenamed}
                  onEntryMoved={documents.noteWorkspaceMoved}
                  onEntryDeleted={documents.noteWorkspaceDeleted}
                  onBeforeWorkspaceClose={documents.confirmWorkspaceClose}
                  onWorkspaceClosed={documents.noteWorkspaceClosed}
                  onWorkspaceReplaced={documents.noteWorkspaceReplaced}
                  onWorkspaceChanged={setActiveWorkspace}
                />
              </div>
            </ToolPane>

            <ToolPane active={activeTool === "search"} title={t("projectSearch.title")}>
              <div className="tool-pane__content">
                <ProjectSearchPanel
                  active={activeTool === "search" && sidebarVisible}
                  focusOnActive
                  workspace={activeWorkspace}
                  initialViewState={searchViewState}
                  onViewStateChange={(state) => setToolState("search", state)}
                  onOpenResult={handleOpenSearchResult}
                />
              </div>
            </ToolPane>

            <ToolPane active={activeTool === "terminal"} className="tool-pane--terminal">
              <TerminalPanel visible={activeTool === "terminal" && sidebarVisible} />
            </ToolPane>

            <ToolPane active={activeTool === "git"} className="tool-pane--flush">
              <GitTool
                workspace={activeWorkspace}
                active={activeTool === "git" && sidebarVisible}
                initialViewState={(toolStates.git as GitViewState | undefined) ?? null}
                onViewStateChange={(state) => setToolState("git", state)}
                onOpenDiff={handleOpenDiff}
              />
            </ToolPane>

            <ToolPane active={activeTool === "diff"} className="tool-pane--flush">
              <DiffTool
                active={activeTool === "diff" && sidebarVisible}
                request={diffRequest}
                documents={documents.documentStates}
                initialViewState={(toolStates.diff as DiffViewState | undefined) ?? null}
                onViewStateChange={(state) => setToolState("diff", state)}
              />
            </ToolPane>

            <ToolPane active={activeTool === "markdown"} className="tool-pane--flush">
              <MarkdownPreview active={activeTool === "markdown" && sidebarVisible} />
            </ToolPane>

            <ToolPane active={activeTool === "outline"} title={t("tools.outline")}>
              <div className="tool-pane__content">
                <MarkdownOutline
                  active={activeTool === "outline" && sidebarVisible}
                  onNavigate={(line) => {
                    editorWorkspaceRef.current?.revealLine(line);
                  }}
                />
              </div>
            </ToolPane>
          </div>
          ) : null}
        </ResizableSidePanel>

        <main className="editor-area">
          <EditorWorkspace ref={editorWorkspaceRef} />
        </main>
      </div>

      <StatusBar version={versionLabel} />

      <Modal
        open={aboutOpen}
        title={t("about.title")}
        closeLabel={t("about.close")}
        onClose={() => setAboutOpen(false)}
        actions={
          <button
            type="button"
            className="button button--primary"
            data-autofocus
            onClick={() => setAboutOpen(false)}
          >
            {t("about.close")}
          </button>
        }
      >
        <div className="about__brand">
          <CatLogoIcon className="about__logo" />
          <p className="about__name">{t("app.name")}</p>
        </div>
        <p>{t("about.description")}</p>
        {appInfo ? (
          <p className="about__version">{t("about.version", { version: versionLabel ?? appInfo.version })}</p>
        ) : null}
      </Modal>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onImport={handleImportSettings}
        onExport={handleExportSettings}
      />

      <Modal
        open={settingsError !== null}
        title={t("settings.error.title")}
        closeLabel={t("common.close")}
        onClose={documents.dismissSettingsError}
        actions={
          <button
            type="button"
            className="button button--primary"
            data-autofocus
            onClick={documents.dismissSettingsError}
          >
            {t("common.close")}
          </button>
        }
      >
        {settingsError ? (
          <>
            <p>{formatAppError(settingsError)}</p>
            <p className="settings-error__path">
              {t("settings.error.path", { path: settingsPath ?? "settings.json" })}
            </p>
            <p>{t("settings.error.logHint")}</p>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
