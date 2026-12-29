import type { LayoutNode as SessionLayoutNode, SessionState_Serialize } from "../../bindings";
import type { SplitDirection as BackendSplitDirection } from "../../bindings";
import {
  DEFAULT_SPLIT_RATIO,
  clampSplitRatio,
  listPaneIds,
  type EditorLayoutState,
  type EditorTab,
  type LayoutNode,
  type PaneState,
} from "../editor/layout";
import type { LanguageId } from "../editor/languages";
import type { SessionSnapshot } from "../../services/session";
import {
  DEFAULT_TOOL_ID,
  parseToolStatesJson,
  serializeToolStates,
  type ToolId,
} from "../tools/types";

function serializeNode(node: LayoutNode): SessionLayoutNode {
  if (node.type === "pane") return { type: "pane", paneId: node.paneId };
  return {
    type: "split",
    dir: node.direction,
    a: serializeNode(node.first),
    b: serializeNode(node.second),
    ratio: node.ratio,
  };
}

type MutableRestore = {
  nextSplit: () => string;
};

function restoreNode(node: SessionLayoutNode, restore: MutableRestore): LayoutNode {
  if (node.type === "pane") return { type: "pane", paneId: node.paneId };
  return {
    type: "split",
    id: restore.nextSplit(),
    direction: node.dir as BackendSplitDirection,
    ratio:
      typeof node.ratio === "number" && Number.isFinite(node.ratio) && node.ratio > 0 && node.ratio < 1
        ? clampSplitRatio(node.ratio)
        : DEFAULT_SPLIT_RATIO,
    first: restoreNode(node.a, restore),
    second: restoreNode(node.b, restore),
  };
}

/**
 * Builds the IPC session snapshot from the in-memory layout and panel state.
 * Paths and document contents are never part of this payload.
 */
export function buildSessionSnapshot(
  layout: EditorLayoutState,
  sidebarVisible: boolean,
  activeTool: ToolId,
  sidebarWidth: number,
  draftIds: Record<string, string>,
  toolStates: Record<string, unknown> = {},
): SessionSnapshot {
  const paneIds = listPaneIds(layout.tree);
  const panes = paneIds.map((paneId) => ({ paneId }));
  const tabs: SessionSnapshot["tabs"] = [];
  for (const paneId of paneIds) {
    const pane = layout.panes[paneId];
    if (!pane) continue;
    pane.tabIds.forEach((tabId, position) => {
      const tab = layout.tabs[tabId];
      if (!tab) return;
      tabs.push({
        tabId: tab.id,
        docId: tab.docId,
        paneId,
        position,
        active: pane.activeTabId === tabId,
        languageOverride: tab.languageOverride,
        draftId: draftIds[tab.docId] ?? null,
      });
    });
  }
  return {
    layout: serializeNode(layout.tree),
    panes,
    tabs,
    sidebarVisible,
    terminalVisible: sidebarVisible && activeTool === "terminal",
    sidebarWidth: Math.round(sidebarWidth),
    activePaneId: layout.activePaneId,
    activeTool,
    toolStatesJson: serializeToolStates(toolStates),
  };
}

/**
 * Restores the active Tool Views tab from the persisted session. Older
 * snapshots have no `activeTool`; a visible terminal panel maps to the
 * terminal tool for backward compatibility.
 */
export function restoreActiveTool(session: SessionState_Serialize): ToolId {
  const raw = session.activeTool;
  if (
    raw === "explorer" ||
    raw === "search" ||
    raw === "terminal" ||
    raw === "git" ||
    raw === "diff" ||
    raw === "markdown" ||
    raw === "outline"
  ) {
    return raw;
  }
  if (session.terminalVisible && session.sidebarVisible) return "terminal";
  return DEFAULT_TOOL_ID;
}

export function restoreToolStates(session: SessionState_Serialize): Record<string, unknown> {
  if (!session.toolStatesJson) return {};
  return parseToolStatesJson(session.toolStatesJson);
}

/**
 * Converts a backend-validated session state into the in-memory split tree,
 * generating fresh split IDs and preserving tab order/active selections.
 */
export function restoreLayoutState(session: SessionState_Serialize): EditorLayoutState {
  let splitCounter = 0;
  const tree = restoreNode(session.layout, {
    nextSplit: () => `split-restored-${++splitCounter}`,
  });
  const paneIds = listPaneIds(tree);
  const tabsById: EditorLayoutState["tabs"] = {};
  const paneTabs: Record<string, string[]> = {};
  const activeByPane: Record<string, string> = {};

  const orderedTabs = [...session.tabs].sort(
    (a, b) => a.position - b.position || a.tabId.localeCompare(b.tabId),
  );
  for (const snapshot of orderedTabs) {
    if (!paneIds.includes(snapshot.paneId)) continue;
    if (tabsById[snapshot.tabId]) continue;
    const tab: EditorTab = {
      id: snapshot.tabId,
      docId: snapshot.docId,
      languageOverride: snapshot.languageOverride as LanguageId | null,
    };
    tabsById[tab.id] = tab;
    (paneTabs[snapshot.paneId] ??= []).push(tab.id);
    if (snapshot.active) activeByPane[snapshot.paneId] = tab.id;
  }

  const panes: Record<string, PaneState> = {};
  for (const paneId of paneIds) {
    const tabIds = paneTabs[paneId] ?? [];
    const activeTabId: string | null =
      activeByPane[paneId] ?? (tabIds.length > 0 ? (tabIds[tabIds.length - 1] ?? null) : null);
    panes[paneId] = { id: paneId, tabIds, activeTabId };
  }
  const requestedActivePane = session.activePaneId ?? null;
  const activePaneId =
    requestedActivePane && paneIds.includes(requestedActivePane)
      ? requestedActivePane
      : (paneIds[0] ?? "pane-1");

  return {
    tree,
    panes,
    tabs: tabsById,
    activePaneId,
  };
}

export function maxNumericSuffix(ids: Iterable<string>, prefix: string): number {
  let max = 0;
  for (const id of ids) {
    if (!id.startsWith(prefix)) continue;
    const value = Number.parseInt(id.slice(prefix.length), 10);
    if (Number.isFinite(value) && value > max) max = value;
  }
  return max;
}
