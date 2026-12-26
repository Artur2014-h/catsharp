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

/**
 * Minimal Stage 1 CodeMirror 6 integration.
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
        extensions: [minimalSetup, lineNumbers(), EditorView.lineWrapping],
      }),
    });

    return () => {
      view.destroy();
    };
  }, []);

  return <div ref={hostRef} className="stage1-editor" data-testid="codemirror-host" />;
}
