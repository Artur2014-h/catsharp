import { useCallback, useEffect, useRef, useState } from "react";

import type { AppInfo, LanguagePreference, Settings, ThemePreference } from "../bindings";
import { EditorWorkspace, type EditorWorkspaceHandle } from "../features/editor/EditorWorkspace";
import { activeTabOfPane } from "../features/editor/layout";
import { canFormatLanguage, resolveLanguageId } from "../features/editor/languages";
import { FileTree } from "../features/files/FileTree";
import { SettingsModal } from "../features/settings/SettingsModal";
import { useI18n } from "../i18n";
import { getAppInfo } from "../services/app";
import { toAppError } from "../services/errors";
import { exportSettings, importSettings } from "../services/settings";
import { useDocuments } from "../stores/documents";
import { useSettings, type SettingsUpdateResult } from "../stores/settings";
import { MenuBar } from "./MenuBar";
import { Modal } from "./Modal";
import { ResizableSidePanel, useResizablePanel } from "./SidePanel";
import { StatusBar } from "./StatusBar";
import { useToast } from "./Toast";
import { CatLogoIcon } from "./icons";

/** Main application shell: menu, fixed panels, editor area and status bar. */
export function AppShell() {
  const {
    settings,
    loadError,
    setTheme,
    setLanguage,
    setTabsVertical,
    updateSettings,
    applyImportedSettings,
  } = useSettings();
  const documents = useDocuments();
  const {
    document,
    layout,
    busy,
    sidebarVisible,
    terminalVisible,
    workspace,
    settingsError,
    settingsPath,
  } = documents;
  const { t, formatError: formatAppError } = useI18n();
  const toast = useToast();
  const sidebarPanel = useResizablePanel({ initialWidth: documents.sidebarWidth });
  const editorWorkspaceRef = useRef<EditorWorkspaceHandle>(null);

  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const loadErrorShown = useRef(false);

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

  const handleThemeChange = useCallback(
    async (theme: ThemePreference) => {
      const result = await setTheme(theme);
      if (!result.ok) toast.error(t("toast.saveFailed"));
    },
    [setTheme, t, toast],
  );

  const handleLanguageChange = useCallback(
    async (language: LanguagePreference) => {
      const result = await setLanguage(language);
      if (!result.ok) toast.error(t("toast.saveFailed"));
    },
    [setLanguage, t, toast],
  );

  const handleTabsVerticalChange = useCallback(
    async (vertical: boolean) => {
      const result = await setTabsVertical(vertical);
      if (!result.ok) toast.error(t("toast.saveFailed"));
    },
    [setTabsVertical, t, toast],
  );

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

  const versionLabel = appInfo ? `v${appInfo.version}` : null;

  const canSave = document !== null && (document.kind === "untitled" || !document.readOnly);
  const canSaveAs = document !== null;
  const canReload = document !== null && document.kind !== "untitled";
  const canClose = document !== null;
  const canEdit = document !== null && !document.readOnly;
  const canFind = document !== null;
  const activeTab = activeTabOfPane(layout, layout.activePaneId);
  const activeLanguage =
    document && activeTab
      ? resolveLanguageId(document.title, activeTab.languageOverride)
      : "plaintext";
  const canFormat = canEdit && canFormatLanguage(activeLanguage) && !busy;
  const canSplit = document !== null;
  const canClosePane = Object.keys(layout.panes).length > 1;

  return (
    <div className="app-shell">
      <MenuBar
        sidebarVisible={sidebarVisible}
        terminalVisible={terminalVisible}
        tabsVertical={settings.tabs.vertical}
        theme={settings.interface.theme}
        language={settings.interface.language}
        onToggleSidebar={documents.toggleSidebar}
        onToggleTerminal={documents.toggleTerminal}
        onToggleTabsVertical={() => void handleTabsVerticalChange(!settings.tabs.vertical)}
        onThemeChange={(theme) => void handleThemeChange(theme)}
        onLanguageChange={(language) => void handleLanguageChange(language)}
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
        onFind={() => {
          editorWorkspaceRef.current?.find();
        }}
        onReplace={() => {
          editorWorkspaceRef.current?.replace();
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
        canSplit={canSplit}
        canClosePane={canClosePane}
        version={versionLabel}
      />

      <div className={`workbench${sidebarVisible ? "" : " workbench--sidebar-hidden"}`}>
        {sidebarVisible ? (
          <ResizableSidePanel
            panelId="sidebar-panel"
            panelLabel={t("sidebar.title")}
            label={t("sidebar.resizer.label")}
            hint={t("sidebar.resizer.hint")}
            width={sidebarPanel.width}
            minWidth={sidebarPanel.minWidth}
            maxWidth={sidebarPanel.maxWidth}
            onWidthChange={sidebarPanel.setWidth}
            onWidthCommit={documents.setSidebarWidth}
            className="sidebar"
          >
            <div className="panel-header">
              <h2 className="panel-title">{t("sidebar.title")}</h2>
            </div>
            <FileTree
              initialWorkspace={workspace}
              onOpenFile={(relPath) => documents.openWorkspaceFile(relPath)}
              onEntryRenamed={documents.noteWorkspaceRenamed}
              onEntryMoved={documents.noteWorkspaceMoved}
              onEntryDeleted={documents.noteWorkspaceDeleted}
              onBeforeWorkspaceClose={documents.confirmWorkspaceClose}
              onWorkspaceClosed={documents.noteWorkspaceClosed}
              onWorkspaceReplaced={documents.noteWorkspaceReplaced}
            />
          </ResizableSidePanel>
        ) : null}

        <main className="editor-area">
          <EditorWorkspace ref={editorWorkspaceRef} />
        </main>

        {terminalVisible ? (
          <section className="terminal-panel" aria-label={t("terminal.title")}>
            <div className="panel-header">
              <h2 className="panel-title">{t("terminal.title")}</h2>
            </div>
            <div className="panel-placeholder">
              <p>{t("terminal.placeholder")}</p>
            </div>
          </section>
        ) : null}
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
