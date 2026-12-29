import { describe, expect, it } from "vitest";

import {
  DEFAULT_SPLIT_RATIO,
  activatePane,
  activateTab,
  activeTabOfPane,
  canSplitLayout,
  clampSplitRatio,
  collapseToSinglePane,
  countEligibleTabs,
  createInitialLayout,
  findPaneIdForTab,
  findTabIdForDocument,
  insertTab,
  listPaneIds,
  moveTab,
  removePane,
  removeTab,
  setSplitRatio,
  setTabLanguageOverride,
  splitBlockReason,
  splitPane,
  type EditorTab,
} from "./layout";

function tab(id: string, docId = `doc-${id}`): EditorTab {
  return { id, docId, languageOverride: null };
}

describe("editor layout model", () => {
  it("inserts, activates and reorders tabs without duplicating a document", () => {
    let state = createInitialLayout("pane-1");
    state = insertTab(state, "pane-1", tab("t1"));
    state = insertTab(state, "pane-1", tab("t2"));
    state = insertTab(state, "pane-1", tab("t3"), 1);
    expect(state.panes["pane-1"]?.tabIds).toEqual(["t1", "t3", "t2"]);
    expect(state.panes["pane-1"]?.activeTabId).toBe("t3");
    expect(activeTabOfPane(state, "pane-1")?.docId).toBe("doc-t3");
    expect(findTabIdForDocument(state, "doc-t2")).toBe("t2");
    expect(findPaneIdForTab(state, "t2")).toBe("pane-1");

    // Re-inserting an existing tab id only activates it (no duplicate).
    state = insertTab(state, "pane-1", tab("t1"));
    expect(state.panes["pane-1"]?.tabIds).toEqual(["t1", "t3", "t2"]);
    expect(state.panes["pane-1"]?.activeTabId).toBe("t1");

    state = activateTab(state, "pane-1", "t3");
    expect(activeTabOfPane(state, "pane-1")?.id).toBe("t3");
  });

  it("splits into nested panes without a two-pane limit", () => {
    let state = createInitialLayout("pane-1");
    state = insertTab(state, "pane-1", tab("t1"));
    state = splitPane(state, "pane-1", "row", "pane-2", "split-1");
    state = moveTab(state, "t1", "pane-2");
    expect(state.panes["pane-1"]?.tabIds).toEqual([]);
    expect(state.panes["pane-2"]?.tabIds).toEqual(["t1"]);
    expect(state.activePaneId).toBe("pane-2");

    state = insertTab(state, "pane-2", tab("t2"));
    state = splitPane(state, "pane-2", "column", "pane-3", "split-2");
    state = moveTab(state, "t2", "pane-3");
    state = splitPane(state, "pane-3", "row", "pane-4", "split-3");
    const t4 = tab("t4");
    state = insertTab(state, "pane-4", t4);
    expect(listPaneIds(state.tree)).toEqual(["pane-1", "pane-2", "pane-3", "pane-4"]);
    expect(Object.keys(state.panes)).toHaveLength(4);
    expect(state.tree.type).toBe("split");
    if (state.tree.type === "split") expect(state.tree.id).toBe("split-1");

    // Tabs and documents remain unique after moves/splits.
    const tabIds = Object.values(state.panes).flatMap((pane) => pane.tabIds);
    expect(new Set(tabIds).size).toBe(tabIds.length);
    const docIds = Object.values(state.tabs).map((entry) => entry.docId);
    expect(new Set(docIds).size).toBe(docIds.length);

    // Closing panes collapses the tree one sibling at a time, min one pane.
    state = removePane(state, "pane-4");
    expect(listPaneIds(state.tree)).toEqual(["pane-1", "pane-2", "pane-3"]);
    state = removePane(state, "pane-3");
    state = removePane(state, "pane-2");
    expect(listPaneIds(state.tree)).toEqual(["pane-1"]);
    const unchanged = removePane(state, "pane-1");
    expect(unchanged).toBe(state);
  });

  it("reorders tabs inside a pane and moves tabs between panes", () => {
    let state = createInitialLayout("pane-1");
    state = insertTab(state, "pane-1", tab("t1"));
    state = insertTab(state, "pane-1", tab("t2"));
    state = insertTab(state, "pane-1", tab("t3"));
    state = moveTab(state, "t1", "pane-1", 2);
    expect(state.panes["pane-1"]?.tabIds).toEqual(["t2", "t3", "t1"]);
    expect(state.panes["pane-1"]?.activeTabId).toBe("t1");

    state = splitPane(state, "pane-1", "row", "pane-2", "split-1");
    state = moveTab(state, "t3", "pane-2", 0);
    expect(state.panes["pane-1"]?.tabIds).toEqual(["t2", "t1"]);
    expect(state.panes["pane-2"]?.tabIds).toEqual(["t3"]);
    expect(state.panes["pane-2"]?.activeTabId).toBe("t3");
    expect(findPaneIdForTab(state, "t3")).toBe("pane-2");

    // Moving the last tab out leaves the source pane empty until it is closed.
    state = moveTab(state, "t3", "pane-1", 1);
    expect(state.panes["pane-2"]?.tabIds).toEqual([]);
    expect(state.panes["pane-1"]?.tabIds).toEqual(["t2", "t3", "t1"]);
    const withoutPane2 = removePane(state, "pane-2");
    expect(withoutPane2.panes["pane-2"]).toBeUndefined();
    expect(listPaneIds(withoutPane2.tree)).toEqual(["pane-1"]);
  });

  it("closing the active tab picks its neighbour and closing a pane's last tab collapses it", () => {
    let state = createInitialLayout("pane-1");
    state = insertTab(state, "pane-1", tab("t1"));
    state = insertTab(state, "pane-1", tab("t2"));
    state = insertTab(state, "pane-1", tab("t3"));
    state = activateTab(state, "pane-1", "t2");

    const removedMiddle = removeTab(state, "t2");
    expect(removedMiddle.state.panes["pane-1"]?.tabIds).toEqual(["t1", "t3"]);
    expect(removedMiddle.state.panes["pane-1"]?.activeTabId).toBe("t3");
    expect(removedMiddle.state.tabs["t2"]).toBeUndefined();

    state = removedMiddle.state;
    state = activateTab(state, "pane-1", "t3");
    const removedLast = removeTab(state, "t3");
    expect(removedLast.state.panes["pane-1"]?.activeTabId).toBe("t1");

    state = splitPane(removedLast.state, "pane-1", "row", "pane-2", "split-1");
    state = moveTab(state, "t1", "pane-2");
    const collapsed = removeTab(state, "t1");
    expect(collapsed.removedPane).toBe(true);
    expect(collapsed.state.panes["pane-2"]).toBeUndefined();
    expect(collapsed.state.panes["pane-1"]).toBeDefined();
    expect(listPaneIds(collapsed.state.tree)).toEqual(["pane-1"]);
  });

  it("keeps language overrides per tab and supports pane activation", () => {
    let state = createInitialLayout("pane-1");
    state = insertTab(state, "pane-1", tab("t1"));
    state = splitPane(state, "pane-1", "column", "pane-2", "split-1");
    state = moveTab(state, "t1", "pane-2");
    state = insertTab(state, "pane-1", tab("t2"));
    state = setTabLanguageOverride(state, "t1", "cpp");
    state = setTabLanguageOverride(state, "t2", "c");
    expect(state.tabs["t1"]?.languageOverride).toBe("cpp");
    expect(state.tabs["t2"]?.languageOverride).toBe("c");
    expect(state.tabs["t1"]?.docId).toBe("doc-t1");

    state = activatePane(state, "pane-2");
    expect(state.activePaneId).toBe("pane-2");
    expect(activeTabOfPane(state, "pane-2")?.id).toBe("t1");
    const cleared = setTabLanguageOverride(state, "t1", null);
    expect(cleared.tabs["t1"]?.languageOverride).toBeNull();
  });

  it("stores split ratios, clamps invalid values and updates nested splits independently", () => {
    let state = createInitialLayout("pane-1");
    state = splitPane(state, "pane-1", "row", "pane-2", "split-1");
    expect(state.tree.type).toBe("split");
    if (state.tree.type === "split") {
      expect(state.tree.ratio).toBe(DEFAULT_SPLIT_RATIO);
    }
    state = splitPane(state, "pane-2", "column", "pane-3", "split-2");
    state = setSplitRatio(state, "split-1", 0.35);
    state = setSplitRatio(state, "split-2", 0.7);
    expect(state.tree.type).toBe("split");
    if (state.tree.type === "split") {
      expect(state.tree.ratio).toBe(0.35);
      expect(state.tree.second.type).toBe("split");
      if (state.tree.second.type === "split") {
        expect(state.tree.second.ratio).toBe(0.7);
      }
    }
    expect(setSplitRatio(state, "missing", 0.4)).toBe(state);
    const low = setSplitRatio(state, "split-1", -2);
    const high = setSplitRatio(state, "split-1", 4);
    expect(low.tree.type === "split" ? low.tree.ratio : -1).toBe(0.05);
    expect(high.tree.type === "split" ? high.tree.ratio : -1).toBe(0.95);
    expect(clampSplitRatio(Number.NaN)).toBe(0.5);
    expect(clampSplitRatio(Number.POSITIVE_INFINITY)).toBe(0.5);
  });

  it("requires two eligible tabs for splitting and collapses panes while keeping every tab", () => {
    let state = createInitialLayout("pane-1");
    state = insertTab(state, "pane-1", tab("t1", "doc-live-1"));
    state = insertTab(state, "pane-1", tab("t2", "doc-empty"));
    const isLive = (entry: EditorTab) => entry.docId === "doc-live-1";
    expect(countEligibleTabs(state, isLive)).toBe(1);
    expect(canSplitLayout(state, isLive)).toBe(false);
    expect(splitBlockReason(state, isLive)).toBe("needsTabs");

    state = insertTab(state, "pane-1", tab("t3", "doc-live-2"));
    const isLive2 = (entry: EditorTab) =>
      entry.docId === "doc-live-1" || entry.docId === "doc-live-2";
    expect(countEligibleTabs(state, isLive2)).toBe(2);
    expect(canSplitLayout(state, isLive2)).toBe(true);
    expect(splitBlockReason(state, isLive2)).toBeNull();
    // No split yet: collapsing is a no-op.
    expect(collapseToSinglePane(state, "t1")).toBe(state);

    state = splitPane(state, "pane-1", "row", "pane-2", "split-1");
    state = moveTab(state, "t3", "pane-2");
    expect(canSplitLayout(state, isLive2)).toBe(false);
    expect(splitBlockReason(state, isLive2)).toBe("alreadySplit");
    state = splitPane(state, "pane-2", "column", "pane-3", "split-2");
    state = moveTab(state, "t3", "pane-3");
    state = activateTab(state, "pane-3", "t3");
    expect(listPaneIds(state.tree)).toEqual(["pane-1", "pane-2", "pane-3"]);
    // Even with three live tabs, an already split layout cannot split again.
    const allLive = () => true;
    expect(canSplitLayout(state, allLive)).toBe(false);
    expect(splitBlockReason(state, allLive)).toBe("alreadySplit");

    const collapsed = collapseToSinglePane(state, "t3");
    expect(listPaneIds(collapsed.tree)).toHaveLength(1);
    expect(Object.keys(collapsed.panes)).toHaveLength(1);
    expect(Object.keys(collapsed.tabs).sort()).toEqual(["t1", "t2", "t3"]);
    const pane = collapsed.panes[collapsed.activePaneId];
    expect(pane?.tabIds).toEqual(["t1", "t2", "t3"]);
    expect(pane?.activeTabId).toBe("t3");
    expect(activeTabOfPane(collapsed, collapsed.activePaneId)?.docId).toBe("doc-live-2");
    expect(collapsed.activePaneId).toBe("pane-3");
    expect(canSplitLayout(collapsed, allLive)).toBe(true);
    expect(splitBlockReason(collapsed, allLive)).toBeNull();

    // Without a preferred tab the active pane's tab is preserved.
    const defaultCollapsed = collapseToSinglePane(state);
    expect(defaultCollapsed.panes[defaultCollapsed.activePaneId]?.activeTabId).toBe("t3");
  });

  it("blocks repeated splitting in both directions regardless of tab count", () => {
    const build = (tabCount: number, direction: "row" | "column") => {
      let state = createInitialLayout("pane-1");
      for (let index = 0; index < tabCount; index += 1) {
        state = insertTab(state, "pane-1", tab(`t${index + 1}`, `doc-${index + 1}`));
      }
      return splitPane(state, "pane-1", direction, "pane-2", "split-1");
    };
    for (const direction of ["row", "column"] as const) {
      for (const tabCount of [2, 3, 4, 5]) {
        const split = build(tabCount, direction);
        expect(countEligibleTabs(split, () => true)).toBe(tabCount);
        expect(canSplitLayout(split, () => true)).toBe(false);
        expect(splitBlockReason(split, () => true)).toBe("alreadySplit");
        const single = collapseToSinglePane(split);
        expect(canSplitLayout(single, () => true)).toBe(true);
        expect(splitBlockReason(single, () => true)).toBeNull();
      }
    }
  });
});
