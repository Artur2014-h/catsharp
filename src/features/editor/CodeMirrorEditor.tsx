import { useEffect, useRef } from "react";
import { minimalSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";

// Minimal theme bridge: CodeMirror surfaces follow the application CSS tokens.
// Full syntax highlight themes arrive with the editor stages.
const catTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--color-bg-surface)",
    color: "var(--color-text)",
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
});

export type CodeMirrorEditorProps = {
  /** Opaque document identity; changing it recreates the editor buffer. */
  docKey?: string;
  /** Incremented by the document store when the buffer must be replaced. */
  revision?: number;
  initialText?: string;
  readOnly?: boolean;
  ariaLabel?: string;
  onChange?: (text: string) => void;
};

/**
 * Reused CodeMirror 6 host. It only edits the plain-text buffer; file I/O,
 * encoding/EOL and dirty tracking belong to the Documents store/backend.
 */
export function CodeMirrorEditor({
  docKey = "initial",
  revision = 0,
  initialText = "",
  readOnly = false,
  ariaLabel,
  onChange,
}: CodeMirrorEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const initialTextRef = useRef(initialText);
  initialTextRef.current = initialText;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const extensions = [
      minimalSetup,
      lineNumbers(),
      EditorView.lineWrapping,
      catTheme,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChangeRef.current?.(update.state.doc.toString());
        }
      }),
    ];
    if (ariaLabel) {
      extensions.push(EditorView.contentAttributes.of({ "aria-label": ariaLabel }));
    }
    if (readOnly) {
      extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false));
    }

    const view = new EditorView({
      parent: host,
      state: EditorState.create({ doc: initialTextRef.current, extensions }),
    });

    return () => {
      view.destroy();
    };
    // `initialText` is read only when the document/revision changes; typing
    // updates the prop on every keystroke and must not recreate the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ariaLabel, docKey, readOnly, revision]);

  return <div ref={hostRef} className="stage1-editor" data-testid="codemirror-host" />;
}
