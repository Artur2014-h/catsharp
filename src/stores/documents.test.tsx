import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "../components/Tooltip";
import { ToastProvider } from "../components/Toast";
import type { Bootstrap_Serialize, Settings_Serialize } from "../bindings";
import { I18nProvider } from "../i18n";
import { DEFAULT_SETTINGS, SettingsProvider } from "./settings";
import { DocumentsProvider, useDocuments } from "./documents";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  getBootstrap: vi.fn(),
  saveSession: vi.fn(),
  draftBegin: vi.fn(),
  draftAppend: vi.fn(),
  draftCheckpoint: vi.fn(),
  draftRead: vi.fn(),
  draftDelete: vi.fn(),
  closeDocument: vi.fn(),
  onCloseRequested: vi.fn(),
  acknowledgeClose: vi.fn(),
}));

vi.mock("../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
}));
vi.mock("../services/session", () => ({
  getBootstrap: mocks.getBootstrap,
  saveSession: mocks.saveSession,
  draftBegin: mocks.draftBegin,
  draftAppend: mocks.draftAppend,
  draftCheckpoint: mocks.draftCheckpoint,
  draftRead: mocks.draftRead,
  draftDelete: mocks.draftDelete,
}));
vi.mock("../services/files", () => ({
  closeDocument: mocks.closeDocument,
}));
vi.mock("../services/window", () => ({
  onCloseRequested: mocks.onCloseRequested,
  acknowledgeClose: mocks.acknowledgeClose,
}));

let latest: ReturnType<typeof useDocuments> | null = null;

function Probe() {
  const documents = useDocuments();
  latest = documents;
  return <output data-testid="pane-count">{Object.keys(documents.layout.panes).length}</output>;
}

function makeBootstrap(documentCount: number): Bootstrap_Serialize {
  const documents = Array.from({ length: documentCount }, (_, index) => ({
    docId: `doc-${index + 1}`,
    title: `file-${index + 1}.txt`,
    kind: "workspace" as const,
    displayPath: `file-${index + 1}.txt`,
    encoding: "utf8" as const,
    eol: "lf" as const,
    stamp: null,
    readOnly: false,
    missing: true,
  }));
  const tabs = documents.map((doc, index) => ({
    tabId: `t${index + 1}`,
    docId: doc.docId,
    paneId: "pane-1",
    position: index,
    active: index === documents.length - 1,
    languageOverride: null,
    draftId: null,
  }));
  return {
    app: {
      name: "cat#",
      version: "0.10.0",
      identifier: "com.catsharp.desktop",
      settingsSchemaVersion: 1,
      dbSchemaVersion: 2,
    },
    settings: structuredClone(DEFAULT_SETTINGS) as Settings_Serialize,
    session: {
      layout: { type: "pane", paneId: "pane-1" },
      panes: [{ paneId: "pane-1" }],
      tabs,
      sidebarVisible: true,
      terminalVisible: false,
      sidebarWidth: 260,
      activePaneId: "pane-1",
      activeTool: "explorer",
      toolStatesJson: "{}",
      documents,
    },
    workspace: null,
    systemLocale: "en-US",
    settingsError: null,
    settingsPath: "C:\\data\\settings.json",
  };
}

function renderDocuments() {
  return render(
    <SettingsProvider>
      <I18nProvider>
        <TooltipProvider>
          <ToastProvider>
            <DocumentsProvider>
              <Probe />
            </DocumentsProvider>
          </ToastProvider>
        </TooltipProvider>
      </I18nProvider>
    </SettingsProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  latest = null;
  mocks.getSettings.mockResolvedValue(structuredClone(DEFAULT_SETTINGS));
  mocks.saveSettings.mockImplementation(async (settings) => settings);
  mocks.getBootstrap.mockResolvedValue(makeBootstrap(3));
  mocks.saveSession.mockResolvedValue(undefined);
  mocks.draftBegin.mockResolvedValue({ draftId: "draft", generation: 0, nextSeq: 1 });
  mocks.draftAppend.mockResolvedValue({ draftId: "draft", generation: 0, lastSeq: 1, nextSeq: 2 });
  mocks.draftCheckpoint.mockResolvedValue({ draftId: "draft", generation: 1, nextSeq: 1 });
  mocks.draftDelete.mockResolvedValue(undefined);
  mocks.draftRead.mockRejectedValue({ code: "DRAFT_NOT_FOUND", kind: "user", params: {} });
  mocks.closeDocument.mockResolvedValue(undefined);
  mocks.onCloseRequested.mockResolvedValue(() => undefined);
  mocks.acknowledgeClose.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Split View store guard", () => {
  it("rejects repeated split calls through the internal handler and re-enables splitting after collapse", async () => {
    renderDocuments();
    await waitFor(() => expect(latest?.sessionReady).toBe(true));
    expect(latest?.canSplit).toBe(true);
    expect(latest?.splitBlockReason).toBeNull();

    act(() => {
      latest?.splitActive("row");
    });
    await waitFor(() => expect(Object.keys(latest!.layout.panes)).toHaveLength(2));
    expect(latest?.canSplit).toBe(false);
    expect(latest?.splitBlockReason).toBe("alreadySplit");

    // Direct internal calls in either direction must be rejected while split,
    // regardless of how many live tabs are open.
    const paneIdsBefore = Object.keys(latest!.layout.panes).sort();
    await act(async () => {
      latest?.splitActive("row");
      latest?.splitActive("column");
      await Promise.resolve();
    });
    expect(Object.keys(latest!.layout.panes).sort()).toEqual(paneIdsBefore);
    expect(latest!.layout.tree.type).toBe("split");
    if (latest!.layout.tree.type === "split") {
      expect(latest!.layout.tree.direction).toBe("row");
    }

    // Closing the moved tab in the second pane removes that empty pane and
    // keeps the two documents; splitting becomes available again.
    const newPaneId = Object.keys(latest!.layout.panes).find((id) => id !== "pane-1");
    expect(newPaneId).toBeTruthy();
    const movedTabId = latest!.layout.panes[newPaneId!]?.activeTabId;
    expect(movedTabId).toBe("t3");
    await act(async () => {
      await latest!.closeTab(newPaneId!, movedTabId!);
    });
    await waitFor(() => expect(Object.keys(latest!.layout.panes)).toHaveLength(1));

    expect(latest!.canSplit).toBe(true);
    expect(latest!.splitBlockReason).toBeNull();
    expect(Object.keys(latest!.layout.tabs).sort()).toEqual(["t1", "t2"]);
    expect(latest!.layout.tabs["t3"]).toBeUndefined();
    expect(latest!.documentStates["doc-1"]).toBeTruthy();
    expect(latest!.documentStates["doc-2"]).toBeTruthy();
    expect(latest!.documentStates["doc-3"]).toBeUndefined();
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-3");
  });
});
