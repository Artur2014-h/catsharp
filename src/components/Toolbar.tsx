import { useI18n } from "../i18n";
import { IconButton } from "./IconButton";
import {
  CloseIcon,
  NewFileIcon,
  OpenIcon,
  RefreshIcon,
  SaveAsIcon,
  SaveIcon,
  SidebarIcon,
  TerminalIcon,
} from "./icons";

export type ToolbarProps = {
  sidebarVisible: boolean;
  terminalVisible: boolean;
  onToggleSidebar: () => void;
  onToggleTerminal: () => void;
  onNewFile: () => void;
  onOpenFile: () => void;
  onSaveFile: () => void;
  onSaveAsFile: () => void;
  onReloadFile: () => void;
  onCloseFile: () => void;
  canSave: boolean;
  canSaveAs: boolean;
  canReload: boolean;
  canClose: boolean;
  busy: boolean;
};

/**
 * Compact top toolbar: panel visibility toggles and the single primary set of
 * editor action buttons. The same handlers are reused by the File menu.
 */
export function Toolbar({
  sidebarVisible,
  terminalVisible,
  onToggleSidebar,
  onToggleTerminal,
  onNewFile,
  onOpenFile,
  onSaveFile,
  onSaveAsFile,
  onReloadFile,
  onCloseFile,
  canSave,
  canSaveAs,
  canReload,
  canClose,
  busy,
}: ToolbarProps) {
  const { t } = useI18n();
  const sidebarLabel = t(sidebarVisible ? "toolbar.sidebar.hide" : "toolbar.sidebar.show");
  const terminalLabel = t(terminalVisible ? "toolbar.terminal.hide" : "toolbar.terminal.show");

  return (
    <div className="toolbar" role="toolbar" aria-label={t("toolbar.aria")}>
      <div className="toolbar__group" role="group" aria-label={t("toolbar.views.aria")}>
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
      <span className="toolbar__separator" aria-hidden="true" />
      <div className="toolbar__group" role="group" aria-label={t("editor.actions.aria")}>
        <IconButton
          label={t("editor.action.new")}
          icon={<NewFileIcon />}
          onClick={onNewFile}
          disabled={busy}
        />
        <IconButton
          label={t("editor.action.open")}
          icon={<OpenIcon />}
          onClick={onOpenFile}
          disabled={busy}
        />
        <IconButton
          label={t("editor.action.save")}
          icon={<SaveIcon />}
          onClick={onSaveFile}
          disabled={busy || !canSave}
        />
        <IconButton
          label={t("editor.action.saveAs")}
          icon={<SaveAsIcon />}
          onClick={onSaveAsFile}
          disabled={busy || !canSaveAs}
        />
        <IconButton
          label={t("editor.action.reload")}
          icon={<RefreshIcon />}
          onClick={onReloadFile}
          disabled={busy || !canReload}
        />
        <IconButton
          label={t("editor.action.close")}
          icon={<CloseIcon />}
          onClick={onCloseFile}
          disabled={busy || !canClose}
        />
      </div>
    </div>
  );
}
