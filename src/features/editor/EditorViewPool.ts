import { isolateHistory, redo, undo } from "@codemirror/commands";
import type { SearchQuery } from "@codemirror/search";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

import type { EditorSettings } from "../../bindings";
import type { ResolvedLanguage } from "../../i18n";
import { buildSettingsExtension, editorBaseExtensions } from "./editorExtensions";
import { collectMatches, findMatch, replacementFor, type SearchMatch } from "./search";
import {
  isJsxFileName,
  loadLanguageExtension,
  type LanguageId,
} from "./languages";

const languageCompartment = new Compartment();
const settingsCompartment = new Compartment();
const readOnlyCompartment = new Compartment();
const ariaCompartment = new Compartment();

type Entry = {
  view: EditorView;
  docId: string;
  revision: number;
  onChange: (text: string) => void;
  languageId: LanguageId;
  fileName: string;
  languageKey: string;
  pendingLanguageKey: string;
  languageExtension: Extension;
  languageToken: number;
  settingsKey: string;
  readOnly: boolean;
  ariaLabel: string;
};

export type PoolViewOptions = {
  tabId: string;
  docId: string;
  revision: number;
  initialText: string;
  readOnly: boolean;
  ariaLabel: string;
  languageId: LanguageId;
  fileName: string;
  settings: EditorSettings;
  uiLanguage: ResolvedLanguage;
  onChange: (text: string) => void;
};

function languageKey(languageId: LanguageId, fileName: string): string {
  const jsx = (languageId === "javascript" || languageId === "typescript") && isJsxFileName(fileName);
  return `${languageId}${jsx ? ":jsx" : ""}`;
}

function settingsKey(
  settings: EditorSettings,
  languageId: LanguageId,
  uiLanguage: ResolvedLanguage,
): string {
  return JSON.stringify([
    settings.fontSize,
    settings.tabSize,
    settings.insertSpaces,
    settings.wordWrap,
    settings.lineNumbers,
    settings.activeLine,
    settings.autoIndent,
    settings.bracketMatching,
    settings.completion.enabled,
    settings.completion.delayMs,
    languageId,
    uiLanguage,
  ]);
}

function readOnlyExtension(readOnly: boolean): Extension {
  return readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [];
}

function ariaExtension(label: string): Extension {
  return EditorView.contentAttributes.of({ "aria-label": label });
}

/**
 * Keeps one CodeMirror EditorView per open tab alive while tabs are hidden or
 * moved between panes. This preserves each document's independent undo/redo
 * history and selection until the tab is closed; tabs without a mounted pane
 * simply have their DOM node detached from the document.
 */
export class EditorViewPool {
  private entries = new Map<string, Entry>();
  private languageCache = new Map<string, Extension>();

  private buildState(
    tabId: string,
    initialText: string,
    languageExtension: Extension,
    settings: EditorSettings,
    languageId: LanguageId,
    uiLanguage: ResolvedLanguage,
    readOnly: boolean,
    ariaLabel: string,
  ): EditorState {
    return EditorState.create({
      doc: initialText,
      extensions: [
        editorBaseExtensions,
        languageCompartment.of(languageExtension),
        settingsCompartment.of(buildSettingsExtension(settings, languageId, uiLanguage)),
        readOnlyCompartment.of(readOnlyExtension(readOnly)),
        ariaCompartment.of(ariaExtension(ariaLabel)),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          this.entries.get(tabId)?.onChange(update.state.doc.toString());
        }),
      ],
    });
  }

  ensureView(options: PoolViewOptions): EditorView {
    const {
      tabId,
      docId,
      revision,
      initialText,
      readOnly,
      ariaLabel,
      languageId,
      fileName,
      settings,
      uiLanguage,
      onChange,
    } = options;
    const existing = this.entries.get(tabId);
    if (!existing) {
      const langKey = languageKey(languageId, fileName);
      const cached = this.languageCache.get(langKey);
      const extension = cached ?? [];
      const sKey = settingsKey(settings, languageId, uiLanguage);
      const view = new EditorView({
        state: this.buildState(
          tabId,
          initialText,
          extension,
          settings,
          languageId,
          uiLanguage,
          readOnly,
          ariaLabel,
        ),
      });
      const entry: Entry = {
        view,
        docId,
        revision,
        onChange,
        languageId,
        fileName,
        languageKey: cached ? langKey : "",
        pendingLanguageKey: "",
        languageExtension: extension,
        languageToken: 0,
        settingsKey: sKey,
        readOnly,
        ariaLabel,
      };
      this.entries.set(tabId, entry);
      if (!cached) this.scheduleLanguage(tabId, languageId, fileName);
      return view;
    }

    existing.onChange = onChange;

    // A new revision means the buffer was replaced (load/reload/external refresh).
    if (existing.docId !== docId || existing.revision !== revision) {
      const langKey = languageKey(languageId, fileName);
      const cached = this.languageCache.get(langKey);
      const extension = cached ?? [];
      existing.languageToken += 1;
      existing.pendingLanguageKey = "";
      existing.view.setState(
        this.buildState(
          tabId,
          initialText,
          extension,
          settings,
          languageId,
          uiLanguage,
          readOnly,
          ariaLabel,
        ),
      );
      existing.docId = docId;
      existing.revision = revision;
      existing.languageId = languageId;
      existing.fileName = fileName;
      existing.languageKey = cached ? langKey : "";
      existing.languageExtension = extension;
      existing.settingsKey = settingsKey(settings, languageId, uiLanguage);
      existing.readOnly = readOnly;
      existing.ariaLabel = ariaLabel;
      if (!cached) this.scheduleLanguage(tabId, languageId, fileName);
      return existing.view;
    }

    if (existing.readOnly !== readOnly) {
      existing.readOnly = readOnly;
      existing.view.dispatch({ effects: readOnlyCompartment.reconfigure(readOnlyExtension(readOnly)) });
    }
    if (existing.ariaLabel !== ariaLabel) {
      existing.ariaLabel = ariaLabel;
      existing.view.dispatch({ effects: ariaCompartment.reconfigure(ariaExtension(ariaLabel)) });
    }
    const sKey = settingsKey(settings, languageId, uiLanguage);
    if (existing.settingsKey !== sKey) {
      existing.settingsKey = sKey;
      existing.view.dispatch({
        effects: settingsCompartment.reconfigure(
          buildSettingsExtension(settings, languageId, uiLanguage),
        ),
      });
    }
    if (existing.languageId !== languageId || existing.fileName !== fileName) {
      existing.languageId = languageId;
      existing.fileName = fileName;
      this.scheduleLanguage(tabId, languageId, fileName);
    }
    return existing.view;
  }

  private scheduleLanguage(tabId: string, languageId: LanguageId, fileName: string): void {
    const entry = this.entries.get(tabId);
    if (!entry) return;
    const key = languageKey(languageId, fileName);
    const cached = this.languageCache.get(key);
    if (cached !== undefined) {
      entry.languageToken += 1;
      entry.pendingLanguageKey = "";
      entry.languageKey = key;
      entry.languageExtension = cached;
      entry.view.dispatch({ effects: languageCompartment.reconfigure(cached) });
      return;
    }
    if (entry.pendingLanguageKey === key) return;
    const token = ++entry.languageToken;
    entry.pendingLanguageKey = key;
    void loadLanguageExtension(languageId, fileName)
      .then((extension) => {
        this.languageCache.set(key, extension);
        const current = this.entries.get(tabId);
        if (!current || current.languageToken !== token) return;
        if (current.pendingLanguageKey === key) current.pendingLanguageKey = "";
        if (current.languageKey === key) return;
        current.languageKey = key;
        current.languageExtension = extension;
        current.view.dispatch({ effects: languageCompartment.reconfigure(extension) });
      })
      .catch((error: unknown) => {
        const current = this.entries.get(tabId);
        if (current && current.languageToken === token && current.pendingLanguageKey === key) {
          current.pendingLanguageKey = "";
        }
        console.error(`cat# failed to load language ${languageId}`, error);
      });
  }

  has(tabId: string): boolean {
    return this.entries.has(tabId);
  }

  getView(tabId: string): EditorView | null {
    return this.entries.get(tabId)?.view ?? null;
  }

  attach(tabId: string, host: HTMLElement): void {
    const entry = this.entries.get(tabId);
    if (!entry) return;
    if (entry.view.dom.parentElement !== host) {
      host.replaceChildren(entry.view.dom);
    }
    entry.view.requestMeasure();
  }

  detach(tabId: string, host?: HTMLElement): void {
    const entry = this.entries.get(tabId);
    if (!entry) return;
    if (host && entry.view.dom.parentElement !== host) return;
    if (entry.view.dom.parentElement) entry.view.dom.remove();
  }

  destroy(tabId: string): void {
    const entry = this.entries.get(tabId);
    if (!entry) return;
    entry.languageToken += 1;
    this.entries.delete(tabId);
    entry.view.destroy();
  }

  /** Drops views for tabs that were closed; preserves all remaining histories. */
  syncOpenTabs(openTabIds: ReadonlySet<string>): void {
    for (const tabId of [...this.entries.keys()]) {
      if (!openTabIds.has(tabId)) this.destroy(tabId);
    }
  }

  replaceAllText(tabId: string, text: string): boolean {
    const view = this.getView(tabId);
    if (!view) return false;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      annotations: isolateHistory.of("full"),
    });
    return true;
  }

  countMatches(tabId: string, query: SearchQuery): number {
    const view = this.getView(tabId);
    if (!view || !query.valid || query.search.length === 0) return 0;
    return collectMatches(view.state, query).length;
  }

  findMatch(tabId: string, query: SearchQuery, backwards: boolean): SearchMatch | null {
    const view = this.getView(tabId);
    if (!view || !query.valid || query.search.length === 0) return null;
    const selection = view.state.selection.main;
    const match = findMatch(
      view.state,
      query,
      backwards ? selection.from : selection.to,
      backwards,
    );
    if (!match) return null;
    view.dispatch({
      selection: { anchor: match.from, head: match.to },
      effects: EditorView.scrollIntoView(match.from, { y: "center" }),
    });
    return match;
  }

  replaceCurrent(tabId: string, query: SearchQuery): boolean {
    const view = this.getView(tabId);
    if (!view || !query.valid || query.search.length === 0) return false;
    const matches = collectMatches(view.state, query);
    if (matches.length === 0) return false;
    const selection = view.state.selection.main;
    const match =
      matches.find((entry) => entry.from === selection.from && entry.to === selection.to) ??
      matches.find((entry) => entry.from >= selection.from) ??
      matches[0]!;
    const insert = replacementFor(query, view.state.doc, match);
    const anchor = match.from + insert.length;
    view.dispatch({
      changes: { from: match.from, to: match.to, insert },
      selection: { anchor },
      effects: EditorView.scrollIntoView(match.from, { y: "center" }),
    });
    return true;
  }

  replaceAllMatches(tabId: string, query: SearchQuery): number {
    const view = this.getView(tabId);
    if (!view || !query.valid || query.search.length === 0) return 0;
    const matches = collectMatches(view.state, query);
    if (matches.length === 0) return 0;
    const changes = matches.map((match) => ({
      from: match.from,
      to: match.to,
      insert: replacementFor(query, view.state.doc, match),
    }));
    view.dispatch({ changes });
    return matches.length;
  }

  undo(tabId: string): boolean {
    const view = this.getView(tabId);
    return view ? undo(view) : false;
  }

  redo(tabId: string): boolean {
    const view = this.getView(tabId);
    return view ? redo(view) : false;
  }

  focus(tabId: string): boolean {
    const view = this.getView(tabId);
    if (!view) return false;
    view.focus();
    return true;
  }

  /**
   * Selects a one-based line and optional UTF-16 range inside that line,
   * scrolls it into view and focuses the editor. Returns false when the tab
   * has no live view.
   */
  revealRange(
    tabId: string,
    lineNumber: number,
    range?: { start: number; end: number },
  ): boolean {
    const view = this.getView(tabId);
    if (!view) return false;
    const totalLines = view.state.doc.lines;
    const lineNo = Math.max(1, Math.min(totalLines, Math.trunc(lineNumber)));
    const line = view.state.doc.line(lineNo);
    let anchor = line.from;
    let head = line.from;
    if (range) {
      const start = Math.max(0, Math.min(line.length, Math.trunc(range.start)));
      const end = Math.max(start, Math.min(line.length, Math.trunc(range.end)));
      anchor = line.from + start;
      head = line.from + end;
    }
    view.dispatch({
      selection: { anchor, head },
      effects: EditorView.scrollIntoView(anchor, { y: "center" }),
    });
    view.focus();
    return true;
  }

  destroyAll(): void {
    for (const tabId of [...this.entries.keys()]) this.destroy(tabId);
  }
}
