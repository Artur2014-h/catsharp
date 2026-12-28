import { completionStatus, startCompletion } from "@codemirror/autocomplete";
import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS } from "../../stores/settings";
import { EditorViewPool } from "./EditorViewPool";
import { buildSearchQuery } from "./search";

function host(): HTMLDivElement {
  const element = document.createElement("div");
  document.body.appendChild(element);
  return element;
}

function options(overrides: Partial<Parameters<EditorViewPool["ensureView"]>[0]> = {}) {
  return {
    tabId: "tab-1",
    docId: "doc-1",
    revision: 1,
    initialText: "hello",
    readOnly: false,
    ariaLabel: "doc-1 — Editor",
    languageId: "plaintext" as const,
    fileName: "doc-1.txt",
    settings: DEFAULT_SETTINGS.editor,
    uiLanguage: "en" as const,
    onChange: () => {},
    ...overrides,
  };
}

describe("EditorViewPool", () => {
  it("keeps independent editors and undo history across detach/attach", () => {
    const pool = new EditorViewPool();
    const firstHost = host();
    const secondHost = host();
    const texts: Record<string, string> = {};
    const viewA = pool.ensureView(
      options({ tabId: "tab-a", docId: "doc-a", initialText: "A", onChange: (text) => (texts.a = text) }),
    );
    const viewB = pool.ensureView(
      options({ tabId: "tab-b", docId: "doc-b", initialText: "B", onChange: (text) => (texts.b = text) }),
    );
    pool.attach("tab-a", firstHost);
    pool.attach("tab-b", secondHost);
    expect(firstHost.contains(viewA.dom)).toBe(true);
    expect(secondHost.contains(viewB.dom)).toBe(true);

    viewA.dispatch({ changes: { from: 1, insert: "!" } });
    expect(texts.a).toBe("A!");
    expect(viewA.state.doc.toString()).toBe("A!");
    expect(viewB.state.doc.toString()).toBe("B");

    // Switching away and back keeps the same view and its undo stack.
    pool.detach("tab-a");
    expect(viewA.dom.isConnected).toBe(false);
    pool.attach("tab-a", firstHost);
    expect(viewA.dom.isConnected).toBe(true);
    expect(pool.undo("tab-a")).toBe(true);
    expect(viewA.state.doc.toString()).toBe("A");
    expect(texts.a).toBe("A");
    expect(pool.redo("tab-a")).toBe(true);
    expect(viewA.state.doc.toString()).toBe("A!");

    // Reconfigured settings/language must not drop history either.
    pool.ensureView(
      options({
        tabId: "tab-a",
        docId: "doc-a",
        initialText: "ignored-while-same-revision",
        languageId: "rust",
        fileName: "main.rs",
        settings: { ...DEFAULT_SETTINGS.editor, tabSize: 2, wordWrap: true },
        onChange: (text) => (texts.a = text),
      }),
    );
    expect(pool.getView("tab-a")).toBe(viewA);
    expect(viewA.state.doc.toString()).toBe("A!");
    expect(pool.undo("tab-a")).toBe(true);
    expect(viewA.state.doc.toString()).toBe("A");

    pool.destroyAll();
    firstHost.remove();
    secondHost.remove();
  });

  it("replaces buffer only on a new revision and replaces all text as one undoable transaction", () => {
    const pool = new EditorViewPool();
    const element = host();
    let latest = "";
    const view = pool.ensureView(options({ onChange: (text) => (latest = text) }));
    pool.attach("tab-1", element);
    expect(view.state.doc.toString()).toBe("hello");

    expect(pool.replaceAllText("tab-1", "formatted")).toBe(true);
    expect(latest).toBe("formatted");
    expect(view.state.doc.toString()).toBe("formatted");
    expect(pool.undo("tab-1")).toBe(true);
    expect(view.state.doc.toString()).toBe("hello");

    pool.ensureView(options({ revision: 2, initialText: "from disk" }));
    expect(view.state.doc.toString()).toBe("from disk");
    expect(pool.undo("tab-1")).toBe(false);

    pool.ensureView(options({ revision: 2, readOnly: true }));
    expect(view.state.readOnly).toBe(true);
    pool.syncOpenTabs(new Set());
    expect(pool.has("tab-1")).toBe(false);
    element.remove();
  });

  it("wires document/language completion and respects the enabled setting", () => {
    const pool = new EditorViewPool();
    const element = host();
    const changed: string[] = [];
    const view = pool.ensureView(
      options({
        initialText: "const alpha = 1;\nal",
        fileName: "app.js",
        languageId: "javascript",
        onChange: (text) => changed.push(text),
      }),
    );
    pool.attach("tab-1", element);
    view.focus();
    expect(startCompletion(view)).toBe(true);
    expect(completionStatus(view.state)).not.toBeNull();
    pool.destroyAll();

    const disabledPool = new EditorViewPool();
    const disabledView = disabledPool.ensureView(
      options({
        tabId: "tab-disabled",
        settings: {
          ...DEFAULT_SETTINGS.editor,
          completion: { enabled: false, delayMs: 250 },
        },
      }),
    );
    disabledView.focus();
    expect(startCompletion(disabledView)).toBe(false);
    expect(completionStatus(disabledView.state)).toBeNull();
    disabledPool.destroyAll();
    element.remove();
  });

  it("finds, replaces one and replaces all through undoable editor transactions", () => {
    const pool = new EditorViewPool();
    const element = host();
    const texts: string[] = [];
    const view = pool.ensureView(
      options({ initialText: "alpha beta alpha", onChange: (text) => texts.push(text) }),
    );
    pool.attach("tab-1", element);
    const query = buildSearchQuery("alpha", "gamma", {
      caseSensitive: true,
      regexp: false,
      wholeWord: false,
    });
    expect(pool.countMatches("tab-1", query)).toBe(2);
    expect(pool.findMatch("tab-1", query, false)).toEqual({ from: 0, to: 5 });
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(5);
    expect(pool.findMatch("tab-1", query, false)).toEqual({ from: 11, to: 16 });
    expect(pool.findMatch("tab-1", query, true)).toEqual({ from: 0, to: 5 });
    expect(pool.replaceCurrent("tab-1", query)).toBe(true);
    expect(view.state.doc.toString()).toBe("gamma beta alpha");
    expect(texts.at(-1)).toBe("gamma beta alpha");
    expect(pool.undo("tab-1")).toBe(true);
    expect(view.state.doc.toString()).toBe("alpha beta alpha");
    expect(pool.replaceAllMatches("tab-1", query)).toBe(2);
    expect(view.state.doc.toString()).toBe("gamma beta gamma");
    expect(pool.undo("tab-1")).toBe(true);
    expect(view.state.doc.toString()).toBe("alpha beta alpha");
    pool.destroyAll();
    element.remove();
  });

  it("reveals a line and a UTF-16 match range for project search results", () => {
    const pool = new EditorViewPool();
    const element = host();
    const view = pool.ensureView(
      options({ initialText: "first\n😀 foo бар foo\nlast" }),
    );
    pool.attach("tab-1", element);
    expect(pool.revealRange("tab-1", 2, { start: 3, end: 6 })).toBe(true);
    const line = view.state.doc.line(2);
    expect(line.text).toBe("😀 foo бар foo");
    expect(view.state.selection.main.from).toBe(line.from + 3);
    expect(view.state.selection.main.to).toBe(line.from + 6);

    expect(pool.revealRange("tab-1", 2, { start: 11, end: 14 })).toBe(true);
    expect(view.state.selection.main.from).toBe(line.from + 11);
    expect(view.state.selection.main.to).toBe(line.from + 14);

    // Out-of-range line/range values clamp instead of throwing.
    expect(pool.revealRange("tab-1", 999, { start: 999, end: 1000 })).toBe(true);
    expect(pool.revealRange("missing-tab", 1)).toBe(false);
    pool.destroyAll();
    element.remove();
  });
});
