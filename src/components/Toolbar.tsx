import { useI18n } from "../i18n";

export type ToolbarProps = {
  sidebarVisible: boolean;
  terminalVisible: boolean;
  onToggleSidebar: () => void;
  onToggleTerminal: () => void;
};

function SidebarIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <rect x="1.5" y="2.5" width="13" height="11" rx="1" fill="none" stroke="currentColor" />
      <path d="M6 2.5v11" stroke="currentColor" />
      <rect x="2.5" y="3.5" width="3" height="9" fill="currentColor" opacity="0.28" />
    </svg>
  );
}

function TerminalIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <rect x="1.5" y="2.5" width="13" height="11" rx="1" fill="none" stroke="currentColor" />
      <path d="M4 6l2.5 2L4 10M8.5 10.5H12" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Compact toolbar with only the panel toggles available in Stage 2. */
export function Toolbar({ sidebarVisible, terminalVisible, onToggleSidebar, onToggleTerminal }: ToolbarProps) {
  const { t } = useI18n();
  const sidebarLabel = t(sidebarVisible ? "toolbar.sidebar.hide" : "toolbar.sidebar.show");
  const terminalLabel = t(terminalVisible ? "toolbar.terminal.hide" : "toolbar.terminal.show");

  return (
    <div className="toolbar" role="toolbar" aria-label={t("toolbar.aria")}>
      <button
        type="button"
        className="icon-button"
        aria-label={sidebarLabel}
        title={sidebarLabel}
        aria-pressed={sidebarVisible}
        onClick={onToggleSidebar}
      >
        <SidebarIcon />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={terminalLabel}
        title={terminalLabel}
        aria-pressed={terminalVisible}
        onClick={onToggleTerminal}
      >
        <TerminalIcon />
      </button>
    </div>
  );
}
