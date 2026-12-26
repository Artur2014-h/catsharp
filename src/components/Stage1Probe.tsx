import { useCallback, useEffect, useState } from "react";

import {
  getAppInfo,
  isCommandRejected,
  isInlineScriptBlocked,
  loadAssetProbe,
  runRawChannelProbe,
  runTypedChannelProbe,
} from "../services/app";
import { formatAppError, toAppError } from "../services/errors";

type ProbeStatus = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
};

async function collectProbes(): Promise<ProbeStatus[]> {
  const results: ProbeStatus[] = [];

  try {
    const info = await getAppInfo();
    results.push({ id: "ipc", label: "Typed IPC (app_info)", ok: true, detail: `${info.name} ${info.version}` });
  } catch (error) {
    const appError = toAppError(error);
    results.push({ id: "ipc", label: "Typed IPC (app_info)", ok: false, detail: formatAppError(appError) });
  }

  try {
    const messages = await runTypedChannelProbe();
    const ordered = messages.every((message, index) => message.sequence === index + 1);
    results.push({
      id: "typed-channel",
      label: "Typed channel (3 ordered messages)",
      ok: ordered && messages.length === 3,
      detail: messages.map((message) => message.text).join(" → "),
    });
  } catch (error) {
    results.push({ id: "typed-channel", label: "Typed channel (3 ordered messages)", ok: false, detail: String(error) });
  }

  try {
    const raw = await runRawChannelProbe();
    results.push({
      id: "raw-channel",
      label: "Raw channel (ArrayBuffer)",
      ok: raw === "raw-channel:one|raw-channel:two|raw-channel:three",
      detail: raw,
    });
  } catch (error) {
    results.push({ id: "raw-channel", label: "Raw channel (ArrayBuffer)", ok: false, detail: String(error) });
  }

  const unknownRejected = await isCommandRejected("__stage1_unknown_command");
  results.push({
    id: "unknown-command",
    label: "Unknown command rejected",
    ok: unknownRejected,
    detail: unknownRejected ? "rejected" : "unexpectedly allowed",
  });

  const unlistedRejected = await isCommandRejected("stage1_unlisted_probe");
  results.push({
    id: "unlisted-command",
    label: "Registered but not in capability rejected",
    ok: unlistedRejected,
    detail: unlistedRejected ? "denied by ACL" : "missing capability permission was not enforced",
  });

  const inlineBlocked = await isInlineScriptBlocked();
  results.push({
    id: "csp-inline-script",
    label: "CSP blocks dynamically injected inline script",
    ok: inlineBlocked,
    detail: inlineBlocked ? "blocked" : "inline script executed",
  });

  const assetLoaded = await loadAssetProbe();
  results.push({
    id: "cat-asset",
    label: "CSP allows cat-asset.localhost image",
    ok: assetLoaded,
    detail: assetLoaded ? "loaded http://cat-asset.localhost/stage1/pixel.png" : "image failed to load",
  });

  return results;
}

/** Temporary Stage 1 compatibility panel. It is replaced by the real UI in Stage 2+. */
export function Stage1Probe() {
  const [results, setResults] = useState<ProbeStatus[]>([]);
  const [running, setRunning] = useState(false);

  const run = useCallback(async () => {
    setRunning(true);
    try {
      setResults(await collectProbes());
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  return (
    <section className="stage1-probe" aria-label="Stage 1 compatibility probe">
      <div className="stage1-probe-head">
        <h2>Compatibility probe</h2>
        <button type="button" onClick={() => void run()} disabled={running}>
          {running ? "Running…" : "Re-run probe"}
        </button>
      </div>
      <ul>
        {results.map((result) => (
          <li key={result.id} data-probe={result.id} data-ok={String(result.ok)}>
            <span className={result.ok ? "probe-ok" : "probe-fail"}>{result.ok ? "OK" : "FAIL"}</span>
            <span>{result.label}</span>
            <code>{result.detail}</code>
          </li>
        ))}
      </ul>
      <p className="stage1-hint">
        This panel only verifies Stage 1 plumbing. It is not part of the product UI.
      </p>
    </section>
  );
}
