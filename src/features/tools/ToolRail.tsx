import type { ReactElement } from "react";

import { IconButton } from "../../components/IconButton";
import {
  DiffIcon,
  ExplorerIcon,
  GitIcon,
  MarkdownIcon,
  OutlineIcon,
  SearchIcon,
  TerminalIcon,
  type IconProps,
} from "../../components/icons";
import { useI18n, type MessageKey } from "../../i18n";
import { TOOL_IDS, type ToolId } from "./types";

const TOOL_ICONS: Record<ToolId, (props: IconProps) => ReactElement> = {
  explorer: ExplorerIcon,
  search: SearchIcon,
  terminal: TerminalIcon,
  git: GitIcon,
  diff: DiffIcon,
  markdown: MarkdownIcon,
  outline: OutlineIcon,
};

export const TOOL_LABEL_KEYS: Record<ToolId, MessageKey> = {
  explorer: "tools.explorer",
  search: "tools.search",
  terminal: "tools.terminal",
  git: "tools.git",
  diff: "tools.diff",
  markdown: "tools.markdown",
  outline: "tools.outline",
};

export type ToolRailProps = {
  activeTool: ToolId;
  panelVisible: boolean;
  onSelect: (tool: ToolId) => void;
};

/**
 * Vertical Kate-style tool rail. Buttons stay visible while the tool area is
 * collapsed so every tool can be reopened with one click.
 */
export function ToolRail({ activeTool, panelVisible, onSelect }: ToolRailProps) {
  const { t } = useI18n();
  return (
    <nav className="tool-rail" aria-label={t("tools.rail.aria")}>
      {TOOL_IDS.map((tool) => {
        const Icon = TOOL_ICONS[tool];
        const isActive = tool === activeTool && panelVisible;
        return (
          <IconButton
            key={tool}
            label={t(TOOL_LABEL_KEYS[tool])}
            icon={<Icon />}
            className={`tool-rail__button${isActive ? " tool-rail__button--active" : ""}`}
            aria-pressed={isActive}
            data-tool={tool}
            onClick={() => onSelect(tool)}
          />
        );
      })}
    </nav>
  );
}
