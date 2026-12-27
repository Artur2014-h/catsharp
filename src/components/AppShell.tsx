import { useCallback, useEffect, useRef, useState } from "react";

import type { AppInfo, LanguagePreference, ThemePreference } from "../bindings";
import { CodeMirrorEditor } from "../features/editor/CodeMirrorEditor";
import { useI18n } from "../i18n";
import { getAppInfo } from "../services/app";
import { useSettings } from "../stores/settings";
import { MenuBar } from "./MenuBar";
import { Modal } from "./Modal";
import { StatusBar } from "./StatusBar";
import { useToast } from "./Toast";
import { Toolbar } from "./Toolbar";

/** Main application shell: menu, toolbar, fixed panels, editor area and status bar. */
export function AppShell() {
  const { settings, loadError, setTheme, setLanguage } = useSettings();
  const { t } = useI18n();
  const toast = useToast();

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
      />
      <Toolbar
        sidebarVisible={sidebarVisible}
        terminalVisible={terminalVisible}
        onToggleSidebar={toggleSidebar}
        onToggleTerminal={toggleTerminal}
      />

      <div className={`workbench${sidebarVisible ? "" : " workbench--sidebar-hidden"}`}>
        {sidebarVisible ? (
          <aside className="sidebar" aria-label={t("sidebar.title")}>
            <div className="panel-header">
              <h2 className="panel-title">{t("sidebar.title")}</h2>
            </div>
            <div className="panel-placeholder">
              <p>{t("sidebar.placeholder")}</p>
            </div>
          </aside>
        ) : null}

        <main className="editor-area">
          <div className="editor-header">
            <h2 className="editor-header__title">{t("editor.title")}</h2>
            <span className="editor-header__note">{t("editor.foundationNote")}</span>
          </div>
          <div className="editor-host">
            <CodeMirrorEditor />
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
