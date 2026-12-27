import { useI18n } from "../i18n";
import { IconButton } from "./IconButton";
import { SidebarIcon, TerminalIcon } from "./icons";

export type ToolbarProps = {
  sidebarVisible: boolean;
  terminalVisible: boolean;
  onToggleSidebar: () => void;
  onToggleTerminal: () => void;
};

/** Compact toolbar with only the panel toggles available in Stage 2. */
export function Toolbar({ sidebarVisible, terminalVisible, onToggleSidebar, onToggleTerminal }: ToolbarProps) {
  const { t } = useI18n();
  const sidebarLabel = t(sidebarVisible ? "toolbar.sidebar.hide" : "toolbar.sidebar.show");
  const terminalLabel = t(terminalVisible ? "toolbar.terminal.hide" : "toolbar.terminal.show");

  return (
    <div className="toolbar" role="toolbar" aria-label={t("toolbar.aria")}>
      <IconButton
        label={sidebarLabel}
        icon={<SidebarIcon />}
        aria-pressed={sidebarVisible}
        onClick={onToggleSidebar}
      />
      <IconButton
        label={terminalLabel}
        icon={<TerminalIcon />}
        aria-pressed={terminalVisible}
        onClick={onToggleTerminal}
      />
    </div>
  );
}
