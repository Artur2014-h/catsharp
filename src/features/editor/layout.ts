import type { LanguageId } from "./languages";

export type PaneId = string;
export type SplitDirection = "row" | "column";

export const DEFAULT_SPLIT_RATIO = 0.5;
export const MIN_SPLIT_RATIO = 0.05;
export const MAX_SPLIT_RATIO = 0.95;

export type PaneNode = { type: "pane"; paneId: PaneId };
export type SplitNode = {
  type: "split";
  id: string;
  direction: SplitDirection;
  /** Share of the available space given to the first child (0..1). */
  ratio: number;
  first: LayoutNode;
  second: LayoutNode;
};
export type LayoutNode = PaneNode | SplitNode;

export type EditorTab = {
  id: string;
  docId: string;
  languageOverride: LanguageId | null;
};

export type PaneState = {
  id: PaneId;
  tabIds: string[];
  activeTabId: string | null;
};

/**
 * In-memory editor layout: an arbitrary binary split tree (no two-pane limit)
 * plus ordered tabs per pane. Each open document has exactly one tab; the
 * store enforces document uniqueness, these functions are pure tree/list ops.
 */
export type EditorLayoutState = {
  tree: LayoutNode;
  panes: Record<PaneId, PaneState>;
  tabs: Record<string, EditorTab>;
  activePaneId: PaneId;
};

export function createInitialLayout(paneId: PaneId): EditorLayoutState {
  return {
    tree: { type: "pane", paneId },
    panes: { [paneId]: { id: paneId, tabIds: [], activeTabId: null } },
    tabs: {},
    activePaneId: paneId,
  };
}

export function listPaneIds(node: LayoutNode): PaneId[] {
  if (node.type === "pane") return [node.paneId];
  return [...listPaneIds(node.first), ...listPaneIds(node.second)];
}

export type SplitBlockReason = "needsTabs" | "alreadySplit";

/**
 * Why creating another split is currently unavailable, or `null` when a new
 * split pane may be created. A split layout is only allowed from a single-pane
 * layout with at least two eligible open tabs; once the editor is split
 * (horizontally or vertically), further splitting is rejected on every pane
 * regardless of how many tabs are open.
 */
export function splitBlockReason(
  state: EditorLayoutState,
  isEligible: (tab: EditorTab) => boolean,
): SplitBlockReason | null {
  if (listPaneIds(state.tree).length > 1 || Object.keys(state.panes).length > 1) {
    return "alreadySplit";
  }
  return countEligibleTabs(state, isEligible) >= 2 ? null : "needsTabs";
}

/**
 * True only when the editor is a single pane and at least two eligible open
 * tabs exist. `isEligible` lets the store ignore placeholder tabs without a
 * live document session and avoids counting EditorView instances instead of
 * actual tabs.
 */
export function canSplitLayout(
  state: EditorLayoutState,
  isEligible: (tab: EditorTab) => boolean,
): boolean {
  return splitBlockReason(state, isEligible) === null;
}

/** Number of eligible tabs (used by the store and tests). */
export function countEligibleTabs(
  state: EditorLayoutState,
  isEligible: (tab: EditorTab) => boolean,
): number {
  let count = 0;
  for (const tab of Object.values(state.tabs)) {
    if (isEligible(tab)) count += 1;
  }
  return count;
}

/**
 * Collapses an existing split layout back to one pane without closing any
 * remaining tab/document. All tab IDs stay in place (so EditorViewPool keeps
 * their views); only empty pane containers and the split tree are removed.
 */
export function collapseToSinglePane(
  state: EditorLayoutState,
  preferredTabId?: string | null,
): EditorLayoutState {
  const paneIds = listPaneIds(state.tree);
  if (paneIds.length <= 1) return state;
  const orderedTabs: string[] = [];
  for (const paneId of paneIds) {
    for (const tabId of state.panes[paneId]?.tabIds ?? []) {
      if (state.tabs[tabId] && !orderedTabs.includes(tabId)) orderedTabs.push(tabId);
    }
  }
  const currentPane = state.panes[state.activePaneId];
  const activeTabId =
    (preferredTabId && orderedTabs.includes(preferredTabId) ? preferredTabId : null) ??
    (currentPane?.activeTabId && orderedTabs.includes(currentPane.activeTabId)
      ? currentPane.activeTabId
      : null) ??
    orderedTabs[orderedTabs.length - 1] ??
    null;
  const activePaneId = activeTabId
    ? (paneContainingTab(state, activeTabId)?.id ?? paneIds[0] ?? state.activePaneId)
    : paneIds.includes(state.activePaneId)
      ? state.activePaneId
      : (paneIds[0] ?? state.activePaneId);
  return {
    tree: { type: "pane", paneId: activePaneId },
    panes: {
      [activePaneId]: { id: activePaneId, tabIds: orderedTabs, activeTabId },
    },
    tabs: { ...state.tabs },
    activePaneId,
  };
}

function replacePane(node: LayoutNode, paneId: PaneId, replacement: LayoutNode): LayoutNode {
  if (node.type === "pane") return node.paneId === paneId ? replacement : node;
  const first = replacePane(node.first, paneId, replacement);
  const second = replacePane(node.second, paneId, replacement);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

function removePaneNode(node: LayoutNode, paneId: PaneId): LayoutNode | null {
  if (node.type === "pane") return node.paneId === paneId ? null : node;
  const first = removePaneNode(node.first, paneId);
  const second = removePaneNode(node.second, paneId);
  if (first === null) return second;
  if (second === null) return first;
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return length;
  return Math.max(0, Math.min(length, Math.trunc(index)));
}

function paneContainingTab(state: EditorLayoutState, tabId: string): PaneState | null {
  for (const pane of Object.values(state.panes)) {
    if (pane.tabIds.includes(tabId)) return pane;
  }
  return null;
}

export function findPaneIdForTab(state: EditorLayoutState, tabId: string): PaneId | null {
  return paneContainingTab(state, tabId)?.id ?? null;
}

export function findTabIdForDocument(state: EditorLayoutState, docId: string): string | null {
  for (const tab of Object.values(state.tabs)) {
    if (tab.docId === docId) return tab.id;
  }
  return null;
}

export function activeTabOfPane(state: EditorLayoutState, paneId: PaneId): EditorTab | null {
  const pane = state.panes[paneId];
  if (!pane?.activeTabId) return null;
  return state.tabs[pane.activeTabId] ?? null;
}

export function insertTab(
  state: EditorLayoutState,
  paneId: PaneId,
  tab: EditorTab,
  index?: number,
): EditorLayoutState {
  const pane = state.panes[paneId] ?? state.panes[state.activePaneId];
  if (!pane) return state;
  if (state.tabs[tab.id]) {
    return activateTab(state, pane.id, tab.id);
  }
  const tabIds = [...pane.tabIds];
  const at = clampIndex(index ?? tabIds.length, tabIds.length);
  tabIds.splice(at, 0, tab.id);
  return {
    ...state,
    tabs: { ...state.tabs, [tab.id]: tab },
    panes: {
      ...state.panes,
      [pane.id]: { ...pane, tabIds, activeTabId: tab.id },
    },
    activePaneId: pane.id,
  };
}

export function activateTab(state: EditorLayoutState, paneId: PaneId, tabId: string): EditorLayoutState {
  const pane = state.panes[paneId];
  if (!pane || !pane.tabIds.includes(tabId)) return state;
  if (state.activePaneId === paneId && pane.activeTabId === tabId) return state;
  return {
    ...state,
    panes: {
      ...state.panes,
      [paneId]: { ...pane, activeTabId: tabId },
    },
    activePaneId: paneId,
  };
}

export function activatePane(state: EditorLayoutState, paneId: PaneId): EditorLayoutState {
  if (!state.panes[paneId] || state.activePaneId === paneId) return state;
  return { ...state, activePaneId: paneId };
}

export type RemoveTabResult = {
  state: EditorLayoutState;
  paneId: PaneId | null;
  removedPane: boolean;
};

/** Removes one tab; collapses an empty secondary pane automatically. */
export function removeTab(state: EditorLayoutState, tabId: string): RemoveTabResult {
  const pane = paneContainingTab(state, tabId);
  if (!pane || !state.tabs[tabId]) return { state, paneId: null, removedPane: false };

  const index = pane.tabIds.indexOf(tabId);
  const tabIds = pane.tabIds.filter((id) => id !== tabId);
  const tabs = { ...state.tabs };
  delete tabs[tabId];

  let activeTabId = pane.activeTabId;
  if (activeTabId === tabId) {
    activeTabId = tabIds[Math.min(index, tabIds.length - 1)] ?? null;
  }

  const panes = {
    ...state.panes,
    [pane.id]: { ...pane, tabIds, activeTabId },
  };

  if (tabIds.length === 0 && Object.keys(state.panes).length > 1) {
    const tree = removePaneNode(state.tree, pane.id);
    if (tree) {
      delete panes[pane.id];
      const remaining = listPaneIds(tree);
      const activePaneId =
        state.activePaneId === pane.id
          ? remaining[remaining.length - 1] ?? pane.id
          : state.activePaneId;
      return {
        state: { tree, panes, tabs, activePaneId },
        paneId: pane.id,
        removedPane: true,
      };
    }
  }

  return {
    state: { ...state, panes, tabs },
    paneId: pane.id,
    removedPane: false,
  };
}

/** Moves/reorders a tab across panes without duplicating it. */
export function moveTab(
  state: EditorLayoutState,
  tabId: string,
  targetPaneId: PaneId,
  index?: number,
): EditorLayoutState {
  const source = paneContainingTab(state, tabId);
  const target = state.panes[targetPaneId];
  const tab = state.tabs[tabId];
  if (!source || !target || !tab) return state;

  if (source.id === target.id) {
    const remaining = source.tabIds.filter((id) => id !== tabId);
    const at = clampIndex(index ?? remaining.length, remaining.length);
    remaining.splice(at, 0, tabId);
    return {
      ...state,
      panes: {
        ...state.panes,
        [source.id]: { ...source, tabIds: remaining, activeTabId: tabId },
      },
      activePaneId: source.id,
    };
  }

  const sourceIndex = source.tabIds.indexOf(tabId);
  const sourceTabIds = source.tabIds.filter((id) => id !== tabId);
  let sourceActive = source.activeTabId;
  if (sourceActive === tabId) {
    sourceActive = sourceTabIds[Math.min(sourceIndex, sourceTabIds.length - 1)] ?? null;
  }

  const targetTabIds = [...target.tabIds];
  const at = clampIndex(index ?? targetTabIds.length, targetTabIds.length);
  targetTabIds.splice(at, 0, tabId);

  let panes: Record<PaneId, PaneState> = {
    ...state.panes,
    [source.id]: { ...source, tabIds: sourceTabIds, activeTabId: sourceActive },
    [target.id]: { ...target, tabIds: targetTabIds, activeTabId: tabId },
  };
  // The source pane may be left empty (for example after moving the only tab
  // into a fresh split). Empty secondary panes stay until explicitly closed or
  // until closeTab/closePane removes their last tab; this keeps Split Right/Down
  // from collapsing immediately when the active pane had a single tab.
  return {
    tree: state.tree,
    panes,
    tabs: state.tabs,
    activePaneId: target.id,
  };
}

/** Splits a pane into two (existing pane first, new pane second). */
export function splitPane(
  state: EditorLayoutState,
  paneId: PaneId,
  direction: SplitDirection,
  newPaneId: PaneId,
  splitId: string,
): EditorLayoutState {
  if (!state.panes[paneId] || state.panes[newPaneId]) return state;
  const target: PaneNode = { type: "pane", paneId };
  const replacement: SplitNode = {
    type: "split",
    id: splitId,
    direction,
    ratio: DEFAULT_SPLIT_RATIO,
    first: target,
    second: { type: "pane", paneId: newPaneId },
  };
  const tree = replacePane(state.tree, paneId, replacement);
  return {
    ...state,
    tree,
    panes: {
      ...state.panes,
      [newPaneId]: { id: newPaneId, tabIds: [], activeTabId: null },
    },
    activePaneId: newPaneId,
  };
}

/** Removes a secondary pane (and any tabs still in it); never removes the last pane. */
export function removePane(state: EditorLayoutState, paneId: PaneId): EditorLayoutState {
  const pane = state.panes[paneId];
  if (!pane || Object.keys(state.panes).length <= 1) return state;
  const tree = removePaneNode(state.tree, paneId);
  if (!tree) return state;
  const panes = { ...state.panes };
  delete panes[paneId];
  const tabs = { ...state.tabs };
  for (const tabId of pane.tabIds) delete tabs[tabId];
  const remaining = listPaneIds(tree);
  return {
    tree,
    panes,
    tabs,
    activePaneId:
      state.activePaneId === paneId ? remaining[remaining.length - 1] ?? paneId : state.activePaneId,
  };
}

export function setTabLanguageOverride(
  state: EditorLayoutState,
  tabId: string,
  languageOverride: LanguageId | null,
): EditorLayoutState {
  const tab = state.tabs[tabId];
  if (!tab || tab.languageOverride === languageOverride) return state;
  return {
    ...state,
    tabs: { ...state.tabs, [tabId]: { ...tab, languageOverride } },
  };
}

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, ratio));
}

function setSplitRatioNode(node: LayoutNode, splitId: string, ratio: number): LayoutNode {
  if (node.type === "pane") return node;
  if (node.id === splitId) {
    return node.ratio === ratio ? node : { ...node, ratio };
  }
  const first = setSplitRatioNode(node.first, splitId, ratio);
  const second = setSplitRatioNode(node.second, splitId, ratio);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function setSplitRatio(
  state: EditorLayoutState,
  splitId: string,
  ratio: number,
): EditorLayoutState {
  const clamped = clampSplitRatio(ratio);
  const tree = setSplitRatioNode(state.tree, splitId, clamped);
  return tree === state.tree ? state : { ...state, tree };
}
