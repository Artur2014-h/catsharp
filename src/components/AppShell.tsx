import { useCallback, useEffect, useRef, useState } from "react";

import type { AppInfo, LanguagePreference, ThemePreference } from "../bindings";
import { CodeMirrorEditor } from "../features/editor/CodeMirrorEditor";
import { documentDirectoryHint } from "../features/editor/documentDisplay";
import { FileTree } from "../features/files/FileTree";
import { useI18n } from "../i18n";
import { getAppInfo } from "../services/app";
import { useDocuments } from "../stores/documents";
import { useSettings } from "../stores/settings";
import { MenuBar } from "./MenuBar";
import { Modal } from "./Modal";
import { ResizableSidePanel, useResizablePanel } from "./SidePanel";
import { StatusBar } from "./StatusBar";
import { useToast } from "./Toast";
import { Toolbar } from "./Toolbar";

/** Main application shell: menu, toolbar, fixed panels, editor area and status bar. */
export function AppShell() {
  const { settings, loadError, setTheme, setLanguage } = useSettings();
  const documents = useDocuments();
  const { document, dirty, busy } = documents;
  const { t } = useI18n();
  const toast = useToast();
  const sidebarPanel = useResizablePanel();

  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [terminalVisible, setTerminalVisible] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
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

  const toggleSidebar = useCallback(() => setSidebarVisible((visible) => !visible), []);
  const toggleTerminal = useCallback(() => setTerminalVisible((visible) => !visible), []);
  const versionLabel = appInfo ? `v${appInfo.version}` : null;

  const canSave = document !== null && (document.kind === "untitled" || !document.readOnly);
  const canSaveAs = document !== null;
  const canReload = document !== null && document.kind !== "untitled";
  const canClose = document !== null;
  const directoryHint = document ? documentDirectoryHint(document) : null;

  return (
    <div className="app-shell">
      <MenuBar
        sidebarVisible={sidebarVisible}
        terminalVisible={terminalVisible}
        theme={settings.interface.theme}
        language={settings.interface.language}
        onToggleSidebar={toggleSidebar}
        onToggleTerminal={toggleTerminal}
        onThemeChange={(theme) => void handleThemeChange(theme)}
        onLanguageChange={(language) => void handleLanguageChange(language)}
        onShowAbout={() => setAboutOpen(true)}
        onNewFile={() => void documents.newUntitled()}
        onOpenFile={() => void documents.openExternalFile()}
        onSaveFile={() => void documents.save()}
        onSaveAsFile={() => void documents.saveAs()}
        onCloseFile={() => void documents.close()}
        canSave={canSave}
        canSaveAs={canSaveAs}
        canClose={canClose}
      />
      <Toolbar
        sidebarVisible={sidebarVisible}
        terminalVisible={terminalVisible}
        onToggleSidebar={toggleSidebar}
        onToggleTerminal={toggleTerminal}
        onNewFile={() => void documents.newUntitled()}
        onOpenFile={() => void documents.openExternalFile()}
        onSaveFile={() => void documents.save()}
        onSaveAsFile={() => void documents.saveAs()}
        onReloadFile={() => void documents.reload()}
        onCloseFile={() => void documents.close()}
        canSave={canSave}
        canSaveAs={canSaveAs}
        canReload={canReload}
        canClose={canClose}
        busy={busy}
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
            className="sidebar"
          >
            <div className="panel-header">
              <h2 className="panel-title">{t("sidebar.title")}</h2>
            </div>
            <FileTree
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
          <div className="editor-header">
            <h2 className="editor-header__title">{t("editor.title")}</h2>
            {document ? (
              <div className="editor-document">
                <span
                  className="editor-document__title"
                  data-testid="document-title"
                  title={document.displayPath}
                >
                  {document.title}
                  {dirty ? (
                    <span className="editor-dirty" title={t("editor.unsaved")} aria-label={t("editor.unsaved")}>
                      {" "}
                      •
                    </span>
                  ) : null}
                </span>
                {directoryHint ? (
                  <span
                    className="editor-document__path"
                    data-testid="document-path"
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
            ) : (
              <span className="editor-header__note">{t("editor.placeholder.hint")}</span>
            )}
          </div>
          <div className="editor-host">
            {document ? (
              <CodeMirrorEditor
                docKey={document.docId}
                revision={documents.revision}
                initialText={documents.text}
                readOnly={document.readOnly}
                ariaLabel={`${document.title} — ${t("editor.title")}`}
                onChange={documents.setText}
              />
            ) : (
              <div className="editor-empty">
                <h3 className="editor-empty__title">{t("editor.placeholder.title")}</h3>
                <p>{t("editor.placeholder.hint")}</p>
              </div>
            )}
          </div>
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
        <p className="about__name">{t("app.name")}</p>
        <p>{t("about.description")}</p>
        {appInfo ? (
          <p className="about__version">{t("about.version", { version: versionLabel ?? appInfo.version })}</p>
        ) : null}
      </Modal>
    </div>
  );
}
