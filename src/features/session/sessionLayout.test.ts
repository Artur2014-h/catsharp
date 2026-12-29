import { describe, expect, it } from "vitest";

import {
  activatePane,
  activateTab,
  createInitialLayout,
  insertTab,
  listPaneIds,
  moveTab,
  setSplitRatio,
  splitPane,
} from "../editor/layout";
import {
  buildSessionSnapshot,
  maxNumericSuffix,
  restoreActiveTool,
  restoreLayoutState,
} from "./sessionLayout";
import type { SessionState_Serialize } from "../../bindings";

function sampleLayout() {
  let state = createInitialLayout("pane-1");
  state = insertTab(state, "pane-1", { id: "tab-1", docId: "doc-1", languageOverride: null });
  state = insertTab(state, "pane-1", { id: "tab-2", docId: "doc-2", languageOverride: "rust" });
  state = activateTab(state, "pane-1", "tab-1");
  state = splitPane(state, "pane-1", "row", "pane-2", "split-1");
  state = moveTab(state, "tab-2", "pane-2");
  state = splitPane(state, "pane-2", "column", "pane-3", "split-2");
  state = insertTab(state, "pane-3", { id: "tab-3", docId: "doc-3", languageOverride: "markdown" });
  state = setSplitRatio(state, "split-1", 0.35);
  state = setSplitRatio(state, "split-2", 0.7);
  state = activatePane(state, "pane-2");
  return state;
}

describe("session layout serialization", () => {
  it("serializes canonical layout, pane order, tab positions, active flags and drafts", () => {
    const state = sampleLayout();
    const snapshot = buildSessionSnapshot(state, false, "terminal", 341.4, { "doc-3": "draft-3" });
    expect(snapshot.layout).toEqual({
      type: "split",
      dir: "row",
      ratio: 0.35,
      a: { type: "pane", paneId: "pane-1" },
      b: {
        type: "split",
        dir: "column",
        ratio: 0.7,
        a: { type: "pane", paneId: "pane-2" },
        b: { type: "pane", paneId: "pane-3" },
      },
    });
    expect(snapshot.panes.map((pane) => pane.paneId)).toEqual(["pane-1", "pane-2", "pane-3"]);
    expect(snapshot.sidebarVisible).toBe(false);
    expect(snapshot.activeTool).toBe("terminal");
    expect(snapshot.terminalVisible).toBe(false);
    expect(snapshot.toolStatesJson).toBe("{}");
    expect(snapshot.sidebarWidth).toBe(341);
    expect(snapshot.activePaneId).toBe("pane-2");
    expect(snapshot.tabs).toEqual([
      {
        tabId: "tab-1",
        docId: "doc-1",
        paneId: "pane-1",
        position: 0,
        active: true,
        languageOverride: null,
        draftId: null,
      },
      {
        tabId: "tab-2",
        docId: "doc-2",
        paneId: "pane-2",
        position: 0,
        active: true,
        languageOverride: "rust",
        draftId: null,
      },
      {
        tabId: "tab-3",
        docId: "doc-3",
        paneId: "pane-3",
        position: 0,
        active: true,
        languageOverride: "markdown",
        draftId: "draft-3",
      },
    ]);
  });

  it("restores arbitrary split trees with order, active tabs, overrides and active pane", () => {
    const original = sampleLayout();
    const snapshot = buildSessionSnapshot(
      original,
      true,
      "explorer",
      300,
      { "doc-3": "draft-3" },
      { explorer: { expanded: ["src"], selected: "src/a.ts", scrollTop: 12 } },
    );
    expect(snapshot.terminalVisible).toBe(false);
    expect(JSON.parse(snapshot.toolStatesJson ?? "{}")).toEqual({
      explorer: { expanded: ["src"], selected: "src/a.ts", scrollTop: 12 },
    });
    const restored = restoreLayoutState({
      layout: snapshot.layout as SessionState_Serialize["layout"],
      panes: snapshot.panes,
      tabs: snapshot.tabs.map((tab) => ({
        ...tab,
        languageOverride: tab.languageOverride ?? null,
        draftId: tab.draftId ?? null,
      })),
      sidebarVisible: true,
      terminalVisible: false,
      sidebarWidth: 300,
      activePaneId: snapshot.activePaneId ?? null,
      activeTool: snapshot.activeTool ?? "explorer",
      toolStatesJson: snapshot.toolStatesJson ?? "{}",
      documents: [],
    });
    expect(listPaneIds(restored.tree)).toEqual(["pane-1", "pane-2", "pane-3"]);
    expect(restored.activePaneId).toBe("pane-2");
    expect(restored.panes["pane-1"]?.tabIds).toEqual(["tab-1"]);
    expect(restored.panes["pane-2"]?.tabIds).toEqual(["tab-2"]);
    expect(restored.panes["pane-3"]?.tabIds).toEqual(["tab-3"]);
    expect(restored.panes["pane-3"]?.activeTabId).toBe("tab-3");
    expect(restored.tabs["tab-2"]?.languageOverride).toBe("rust");
    expect(restored.tabs["tab-3"]?.languageOverride).toBe("markdown");
    const root = restored.tree;
    expect(root.type).toBe("split");
    if (root.type === "split") {
      expect(root.direction).toBe("row");
      expect(root.ratio).toBe(0.35);
      expect(root.second.type).toBe("split");
      if (root.second.type === "split") {
        expect(root.second.direction).toBe("column");
        expect(root.second.ratio).toBe(0.7);
      }
      expect(root.id).toMatch(/^split-restored-/);
    }
  });

  it("defaults old layouts without ratio to 0.5 and sanitizes invalid ratios", () => {
    const restored = restoreLayoutState({
      layout: {
        type: "split",
        dir: "row",
        a: { type: "pane", paneId: "p1" },
        b: {
          type: "split",
          dir: "column",
          ratio: 1.5,
          a: { type: "pane", paneId: "p2" },
          b: { type: "pane", paneId: "p3" },
        },
      },
      panes: [{ paneId: "p1" }, { paneId: "p2" }, { paneId: "p3" }],
      tabs: [],
      sidebarVisible: true,
      terminalVisible: false,
      sidebarWidth: 260,
      activePaneId: "p1",
      activeTool: "explorer",
      toolStatesJson: "{}",
      documents: [],
    } as unknown as SessionState_Serialize);
    expect(restored.tree.type).toBe("split");
    if (restored.tree.type === "split") {
      expect(restored.tree.ratio).toBe(0.5);
      expect(restored.tree.second.type).toBe("split");
      if (restored.tree.second.type === "split") {
        expect(restored.tree.second.ratio).toBe(0.5);
      }
    }
  });

  it("falls back to the first pane when activePaneId is unknown and sorts tab order", () => {
    const restored = restoreLayoutState({
      layout: {
        type: "split",
        dir: "row",
        ratio: 0.5,
        a: { type: "pane", paneId: "p1" },
        b: { type: "pane", paneId: "p2" },
      },
      panes: [{ paneId: "p1" }, { paneId: "p2" }],
      tabs: [
        {
          tabId: "t2",
          docId: "d2",
          paneId: "p1",
          position: 3,
          active: false,
          languageOverride: null,
          draftId: null,
        },
        {
          tabId: "t1",
          docId: "d1",
          paneId: "p1",
          position: 1,
          active: true,
          languageOverride: null,
          draftId: null,
        },
      ],
      sidebarVisible: true,
      terminalVisible: false,
      sidebarWidth: 260,
      activePaneId: "missing",
      activeTool: "explorer",
      toolStatesJson: "{}",
      documents: [],
    } as SessionState_Serialize);
    expect(restored.activePaneId).toBe("p1");
    expect(restored.panes.p1?.tabIds).toEqual(["t1", "t2"]);
    expect(restored.panes.p1?.activeTabId).toBe("t1");
  });

  it("restores the Markdown Preview tool id and falls back for unknown ids", () => {
    const session = (activeTool: string, terminalVisible = false) =>
      ({
        layout: { type: "pane", paneId: "pane-1" },
        panes: [{ paneId: "pane-1" }],
        tabs: [],
        sidebarVisible: true,
        terminalVisible,
        sidebarWidth: 260,
        activePaneId: "pane-1",
        activeTool,
        toolStatesJson: "{}",
        documents: [],
      }) as unknown as SessionState_Serialize;
    expect(restoreActiveTool(session("markdown"))).toBe("markdown");
    expect(restoreActiveTool(session("outline"))).toBe("outline");
    expect(restoreActiveTool(session("unknown-tool"))).toBe("explorer");
    expect(restoreActiveTool(session("unknown-tool", true))).toBe("terminal");
  });

  it("extracts numeric counters from restored ids without collisions", () => {
    expect(maxNumericSuffix(["tab-1", "tab-9", "other"], "tab-")).toBe(9);
    expect(maxNumericSuffix(["tab-x", "tab-"], "tab-")).toBe(0);
    expect(maxNumericSuffix([], "pane-")).toBe(0);
  });
});
