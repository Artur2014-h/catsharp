import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  insertNewline,
  redo,
  undo,
} from "@codemirror/commands";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";

import type { EditorSettings } from "../../bindings";
import type { ResolvedLanguage } from "../../i18n";
import { createCatCompletionSource } from "./completion";
import type { LanguageId } from "./languages";
import { editorPhrases } from "./searchPhrases";

/** Theme bridge: all CodeMirror surfaces and panels follow cat# CSS tokens. */
const catTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--color-bg-surface)",
    color: "var(--color-text)",
    fontSize: "14px",
  },
  ".cm-content": {
    caretColor: "var(--color-text)",
    fontFamily: "var(--font-family-mono)",
  },
  ".cm-scroller": {
    fontFamily: "var(--font-family-mono)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--color-bg-subtle)",
    color: "var(--color-text-muted)",
    borderRight: "1px solid var(--color-border)",
  },
  ".cm-activeLine": { backgroundColor: "var(--color-bg-hover)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--color-bg-hover)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--color-bg-selected)",
  },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--color-text)" },
  "&.cm-focused": { outline: "none" },
  ".cm-matchingBracket": {
    backgroundColor: "var(--color-bg-selected)",
    outline: "1px solid var(--color-accent)",
  },
  ".cm-nonmatchingBracket": { color: "var(--color-error)" },
  ".cm-panels": {
    backgroundColor: "var(--color-bg-subtle)",
    color: "var(--color-text)",
    borderBottom: "1px solid var(--color-border)",
  },
  ".cm-panel.cm-search": {
    padding: "var(--space-1) var(--space-2)",
    fontFamily: "var(--font-family-ui)",
    fontSize: "var(--font-size-sm)",
  },
  ".cm-textfield": {
    backgroundColor: "var(--color-bg-surface)",
    color: "var(--color-text)",
    border: "1px solid var(--color-border-strong)",
    borderRadius: "var(--radius-sm)",
  },
  ".cm-button": {
    backgroundImage: "none",
    backgroundColor: "var(--color-bg-surface)",
    color: "var(--color-text)",
    border: "1px solid var(--color-border-strong)",
    borderRadius: "var(--radius-sm)",
  },
  ".cm-button:hover": { backgroundColor: "var(--color-bg-hover)" },
  ".cm-tooltip": {
    backgroundColor: "var(--color-bg-surface)",
    color: "var(--color-text)",
    border: "1px solid var(--color-border-strong)",
    borderRadius: "var(--radius-sm)",
    boxShadow: "var(--shadow-menu)",
  },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--color-bg-selected)",
    color: "var(--color-text)",
  },
  ".cm-completionIcon": { color: "var(--color-text-secondary)" },
});

/** Syntax colors use theme tokens so highlighting follows light/dark mode. */
const catHighlightStyle = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.operatorKeyword],
    color: "var(--color-syntax-keyword)",
    fontWeight: "var(--font-weight-semibold)",
  },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: "var(--color-syntax-string)" },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: "var(--color-syntax-comment)",
    fontStyle: "italic",
  },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--color-syntax-number)" },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.definition(tags.variableName)),
      tags.function(tags.propertyName),
    ],
    color: "var(--color-syntax-function)",
  },
  {
    tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.typeName)],
    color: "var(--color-syntax-type)",
  },
  { tag: [tags.propertyName, tags.attributeName, tags.labelName], color: "var(--color-syntax-property)" },
  {
    tag: [tags.tagName, tags.heading, tags.strong],
    color: "var(--color-syntax-keyword)",
    fontWeight: "var(--font-weight-semibold)",
  },
  { tag: [tags.link, tags.url], color: "var(--color-syntax-link)", textDecoration: "underline" },
  { tag: [tags.meta, tags.processingInstruction, tags.annotation], color: "var(--color-syntax-meta)" },
  { tag: tags.operator, color: "var(--color-syntax-operator)" },
  { tag: tags.invalid, color: "var(--color-error)" },
]);

/** Shared, non-reconfigured base extensions (history survives settings edits). */
export const editorBaseExtensions: Extension = [
  history({ minDepth: 100_000 }),
  drawSelection(),
  dropCursor(),
  highlightSpecialChars(),
  EditorState.allowMultipleSelections.of(true),
  search({ top: true }),
  catTheme,
  syntaxHighlighting(catHighlightStyle),
];

/**
 * Compartment content for editor settings + localized CM phrases. Reconfigured
 * in place so switching settings or UI language never drops undo history.
 */
export function buildSettingsExtension(
  settings: EditorSettings,
  languageId: LanguageId,
  uiLanguage: ResolvedLanguage,
): Extension {
  const extensions: Extension[] = [
    EditorState.tabSize.of(settings.tabSize),
    indentUnit.of(settings.insertSpaces ? " ".repeat(settings.tabSize) : "\t"),
    EditorState.phrases.of(editorPhrases(uiLanguage)),
    EditorView.theme({ "&": { fontSize: `${settings.fontSize}px` } }),
  ];
  if (settings.lineNumbers) extensions.push(lineNumbers());
  if (settings.activeLine) {
    extensions.push(highlightActiveLine());
    if (settings.lineNumbers) extensions.push(highlightActiveLineGutter());
  }
  if (settings.wordWrap) extensions.push(EditorView.lineWrapping);
  if (settings.autoIndent) extensions.push(indentOnInput());
  if (settings.bracketMatching) extensions.push(bracketMatching(), closeBrackets());
  if (settings.completion.enabled) {
    extensions.push(
      autocompletion({
        override: [createCatCompletionSource(languageId)],
        activateOnTyping: true,
        activateOnTypingDelay: settings.completion.delayMs,
      }),
    );
  }

  const keyBindings = [
    ...(settings.bracketMatching ? closeBracketsKeymap : []),
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...(settings.completion.enabled ? completionKeymap : []),
    indentWithTab,
  ];
  extensions.push(keymap.of(keyBindings));
  if (!settings.autoIndent) {
    extensions.push(Prec.high(keymap.of([{ key: "Enter", run: insertNewline }])));
  }
  return extensions;
}

export { redo, undo };
