import { useEffect, useRef } from "react";
import { minimalSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";

const INITIAL_DOCUMENT = `// cat# — Stage 1 foundation
// Edit this text to verify the CodeMirror integration.
fn main() {
    println!("Hello from cat#");
}
`;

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

/**
 * Minimal CodeMirror 6 integration.
 * The full editor controller (languages, tabs, panes, search) is Stage 4.
 */
export function CodeMirrorEditor() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: INITIAL_DOCUMENT,
        extensions: [minimalSetup, lineNumbers(), EditorView.lineWrapping, catTheme],
      }),
    });

    return () => {
      view.destroy();
    };
  }, []);

  return <div ref={hostRef} className="stage1-editor" data-testid="codemirror-host" />;
}
