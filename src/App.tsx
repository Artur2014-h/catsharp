import { AppShell } from "./components/AppShell";
import { Stage1Probe } from "./components/Stage1Probe";
import { ToastProvider } from "./components/Toast";
import { TooltipProvider } from "./components/Tooltip";
import { useCloseHandshake } from "./features/session/useCloseHandshake";
import { useResolvedTheme } from "./features/themes/useResolvedTheme";
import { I18nProvider } from "./i18n";
import { DocumentsProvider } from "./stores/documents";
import { SettingsProvider, useSettings } from "./stores/settings";

/**
 * Applies the resolved theme (including live system theme changes) and
 * subscribes to the backend safe-close handshake. Renders no UI itself.
 */
function RuntimeBridge() {
  const { settings } = useSettings();
  useResolvedTheme(settings.interface.theme);
  useCloseHandshake();
  return null;
}

function stage1ProbeEnabled(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("stage1Probe");
}

export default function App() {
  return (
    <SettingsProvider>
      <I18nProvider>
        <TooltipProvider>
          <ToastProvider>
            <RuntimeBridge />
            <DocumentsProvider>
              <AppShell />
            </DocumentsProvider>
            {stage1ProbeEnabled() ? (
              <div className="dev-probe-overlay">
                <Stage1Probe />
              </div>
            ) : null}
          </ToastProvider>
        </TooltipProvider>
      </I18nProvider>
    </SettingsProvider>
  );
}
