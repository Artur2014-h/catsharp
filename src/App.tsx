import { useEffect, useState } from "react";

import { Stage1Probe } from "./components/Stage1Probe";
import { CodeMirrorEditor } from "./features/editor/CodeMirrorEditor";
import { getAppInfo } from "./services/app";
import type { AppInfo } from "./bindings";

export default function App() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getAppInfo()
      .then((info) => {
        if (!cancelled) setAppInfo(info);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "IPC failed");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="stage1-shell">
      <header className="stage1-header">
        <h1>cat#</h1>
        <span>Stage 1 — project foundation</span>
        <span className="stage1-version">
          {appInfo ? `v${appInfo.version}` : loadError ? "IPC unavailable" : "connecting…"}
        </span>
      </header>

      <main className="stage1-main">
        <section className="stage1-editor-card" aria-label="Editor foundation">
          <h2>CodeMirror 6 foundation</h2>
          <p className="stage1-hint">
            Minimal CodeMirror integration only. Languages, completion, tabs and the full editor
            arrive in later roadmap stages.
          </p>
          <CodeMirrorEditor />
        </section>

        <Stage1Probe />
      </main>
    </div>
  );
}
