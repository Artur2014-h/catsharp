import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { TerminalShell } from "../../bindings";
import { Modal } from "../../components/Modal";
import { useI18n } from "../../i18n";
import { toAppError } from "../../services/errors";
import {
  closeTerminal,
  openTerminal,
  resizeTerminal,
  writeTerminal,
} from "../../services/terminal";
import { useSettings } from "../../stores/settings";
import { encodeTerminalInput } from "./terminalEncoding";
import { createXtermEmulator, type XtermEmulator } from "./xtermEmulator";
import { terminalThemeFor, terminalThemeName } from "./xtermTheme";

export type TerminalPanelProps = {
  /** Panel visibility from Tool Views; hiding keeps the shell session alive. */
  visible: boolean;
};

type TerminalStatus = "idle" | "starting" | "running" | "exited" | "closed" | "failed";

type SessionInfo = {
  shell: TerminalShell;
  cwd: string;
};

function shellLabel(shell: TerminalShell): string {
  return shell === "powershell" ? "PowerShell" : "CMD";
}

/**
 * Terminal Tool View backed by one ConPTY session in cat-core. The panel
 * stays mounted while hidden so switching tools or collapsing the tool panel
 * does not terminate the running shell; unmounting/app exit closes it (Job
 * Object kills the tree). Controls wrap adaptively so narrow tool panels stay
 * usable without horizontal scrolling.
 */
export function TerminalPanel({ visible }: TerminalPanelProps) {
  const { settings } = useSettings();
  const { t, formatError } = useI18n();

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const containerRef = useRef<HTMLDivElement>(null);
  const emulatorRef = useRef<XtermEmulator | null>(null);
  const dataDisposableRef = useRef<(() => void) | null>(null);
  const terminalIdRef = useRef<string | null>(null);
  const pendingInputRef = useRef<string[]>([]);
  const runTokenRef = useRef(0);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const exitedRef = useRef(false);

  const [status, setStatus] = useState<TerminalStatus>("idle");
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false);

  const disposeEmulator = useCallback(() => {
    dataDisposableRef.current?.();
    dataDisposableRef.current = null;
    emulatorRef.current?.dispose();
    emulatorRef.current = null;
  }, []);

  const readTheme = useCallback(() => {
    const name = terminalThemeName();
    const styles =
      typeof window === "undefined" || typeof window.getComputedStyle !== "function"
        ? undefined
        : window.getComputedStyle(document.documentElement);
    return terminalThemeFor(name, styles);
  }, []);

  const startSession = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;

    const previousId = terminalIdRef.current;
    terminalIdRef.current = null;
    if (previousId) {
      void closeTerminal(previousId).catch(() => {});
    }

    const token = ++runTokenRef.current;
    exitedRef.current = false;
    pendingInputRef.current = [];
    disposeEmulator();
    container.replaceChildren();
    setStatus("starting");
    setSessionInfo(null);
    setExitCode(null);
    setErrorMessage(null);
    setStopConfirmOpen(false);

    const emulator = createXtermEmulator({
      fontSize: settingsRef.current.editor.fontSize,
      theme: readTheme(),
    });
    emulatorRef.current = emulator;
    emulator.open(container);
    const initialSize = emulator.fit();

    const sendInput = (id: string, dataBase64: string) => {
      void writeTerminal(id, dataBase64).catch((error: unknown) => {
        if (runTokenRef.current !== token) return;
        setErrorMessage(formatError(toAppError(error)));
      });
    };

    dataDisposableRef.current = emulator.onData((data) => {
      if (runTokenRef.current !== token) return;
      const encoded = encodeTerminalInput(data);
      const id = terminalIdRef.current;
      if (!id) {
        // xterm answers ConPTY queries (e.g. DSR cursor position) as soon as
        // output arrives, which can race with the terminal_open response.
        if (pendingInputRef.current.length >= 256) pendingInputRef.current.shift();
        pendingInputRef.current.push(encoded);
        return;
      }
      sendInput(id, encoded);
    });

    let gotExit = false;
    try {
      const info = await openTerminal(
        { cols: initialSize.cols, rows: initialSize.rows },
        {
          onOutput: (bytes) => {
            if (runTokenRef.current === token) emulator.write(bytes);
          },
          onExit: (exit) => {
            if (runTokenRef.current !== token) return;
            gotExit = true;
            exitedRef.current = true;
            terminalIdRef.current = null;
            pendingInputRef.current = [];
            setStopConfirmOpen(false);
            setExitCode(exit.exitCode ?? null);
            if (exit.error) {
              setErrorMessage(formatError(exit.error));
              setStatus("failed");
            } else {
              setStatus("exited");
            }
          },
        },
      );
      if (runTokenRef.current !== token) {
        // The panel was unmounted/restarted while the session was opening.
        void closeTerminal(info.terminalId).catch(() => {});
        return;
      }
      setSessionInfo({ shell: info.shell, cwd: info.cwd });
      if (gotExit) {
        pendingInputRef.current = [];
        return;
      }
      terminalIdRef.current = info.terminalId;
      const queued = pendingInputRef.current;
      pendingInputRef.current = [];
      for (const encoded of queued) {
        sendInput(info.terminalId, encoded);
      }
      setStatus("running");
      if (settingsRef.current.terminal.autoResize) {
        const latestSize = emulatorRef.current?.fit();
        if (latestSize) {
          void resizeTerminal(info.terminalId, latestSize.cols, latestSize.rows).catch(() => {});
        }
      }
      emulatorRef.current?.focus();
    } catch (error) {
      if (runTokenRef.current !== token) return;
      pendingInputRef.current = [];
      disposeEmulator();
      setStatus("failed");
      setErrorMessage(formatError(toAppError(error)));
    }
  }, [disposeEmulator, formatError, readTheme]);

  // Open the shell lazily the first time the panel becomes visible.
  useEffect(() => {
    if (!visible || status !== "idle") return;
    void startSession();
  }, [startSession, status, visible]);

  // Dismiss a pending stop confirmation when the tool panel is hidden.
  useEffect(() => {
    if (!visible) setStopConfirmOpen(false);
  }, [visible]);

  // Refit and focus an already-running session whenever the panel is shown
  // again; hiding never closes the PTY session.
  useEffect(() => {
    if (!visible) return;
    const emulator = emulatorRef.current;
    if (!emulator) return;
    if (settingsRef.current.terminal.autoResize) {
      const size = emulator.fit();
      const id = terminalIdRef.current;
      if (id) {
        void resizeTerminal(id, size.cols, size.rows).catch(() => {});
      }
    }
    emulator.focus();
  }, [visible]);

  // Track layout changes while the panel is visible and resize the PTY.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleResize = () => {
      if (!visibleRef.current) return;
      if (!settingsRef.current.terminal.autoResize) return;
      const emulator = emulatorRef.current;
      if (!emulator) return;
      const size = emulator.fit();
      const id = terminalIdRef.current;
      if (id) {
        void resizeTerminal(id, size.cols, size.rows).catch(() => {});
      }
    };
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(handleResize);
      observer.observe(container);
    }
    window.addEventListener("resize", handleResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // Keep xterm colors in sync with the application light/dark theme.
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      if (!emulatorRef.current) return;
      emulatorRef.current.setTheme(readTheme());
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, [readTheme]);

  // Unmounting the app (or the panel being removed) terminates the session.
  useEffect(
    () => () => {
      runTokenRef.current += 1;
      pendingInputRef.current = [];
      const id = terminalIdRef.current;
      terminalIdRef.current = null;
      if (id) {
        void closeTerminal(id).catch(() => {});
      }
      disposeEmulator();
    },
    [disposeEmulator],
  );

  const stopSession = useCallback(async () => {
    const id = terminalIdRef.current;
    if (!id) return;
    terminalIdRef.current = null;
    pendingInputRef.current = [];
    setStopConfirmOpen(false);
    const token = runTokenRef.current;
    try {
      await closeTerminal(id);
      if (runTokenRef.current === token && !exitedRef.current) {
        setStatus("closed");
      }
    } catch (error) {
      const appError = toAppError(error);
      if (appError.code === "TERMINAL_NOT_FOUND") return;
      if (runTokenRef.current === token) {
        setErrorMessage(formatError(appError));
      }
    }
  }, [formatError]);

  const requestStop = useCallback(() => {
    if (settingsRef.current.terminal.confirmStop) {
      setStopConfirmOpen(true);
      return;
    }
    void stopSession();
  }, [stopSession]);

  const startNewSession = useCallback(() => {
    if (status === "starting" || status === "running") return;
    void startSession();
  }, [startSession, status]);

  const confirmStop = useCallback(() => {
    setStopConfirmOpen(false);
    void stopSession();
  }, [stopSession]);

  const shell = sessionInfo?.shell ?? settings.terminal.shell;
  const cwd = sessionInfo?.cwd ?? null;
  const running = status === "running";
  const canRestart = status === "exited" || status === "closed" || status === "failed";

  let statusMessage: string;
  switch (status) {
    case "running":
      statusMessage = t("terminal.running");
      break;
    case "exited":
      statusMessage =
        exitCode === null ? t("terminal.exited") : t("terminal.exitedCode", { code: exitCode });
      break;
    case "closed":
      statusMessage = t("terminal.closed");
      break;
    case "failed":
      statusMessage = t("terminal.failed");
      break;
    case "starting":
    case "idle":
    default:
      statusMessage = t("terminal.starting");
      break;
  }

  return (
    <section className="terminal-panel" aria-label={t("terminal.title")} hidden={!visible}>
      <div className="panel-header terminal-panel__header">
        <div className="terminal-panel__heading">
          <h2 className="panel-title">{t("terminal.title")}</h2>
          {visible && settings.terminal.showShell ? (
            <span className="terminal-panel__shell">{shellLabel(shell)}</span>
          ) : null}
        </div>
        {visible ? (
          <div className="terminal-panel__controls">
            {settings.terminal.showCwd && cwd ? (
              <span className="terminal-panel__cwd" title={t("terminal.cwd", { path: cwd })}>
                {cwd}
              </span>
            ) : null}
            <span
              className={`terminal-panel__status terminal-panel__status--${status}`}
              role="status"
              aria-live="polite"
            >
              {statusMessage}
            </span>
            <div className="terminal-panel__actions">
              {running ? (
                <button
                  type="button"
                  className="button button--compact terminal-panel__action"
                  onClick={requestStop}
                >
                  {t("terminal.stop")}
                </button>
              ) : null}
              {canRestart ? (
                <button
                  type="button"
                  className="button button--compact terminal-panel__action"
                  onClick={startNewSession}
                >
                  {t("terminal.new")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      <div className="terminal-panel__body">
        {visible && errorMessage ? (
          <p className="terminal-panel__error" role="alert">
            {errorMessage}
          </p>
        ) : null}
        <div
          ref={containerRef}
          className="terminal-panel__screen"
          role="group"
          aria-label={t("terminal.sessionAria")}
        />
      </div>

      <Modal
        open={stopConfirmOpen}
        title={t("terminal.confirmStop.title")}
        closeLabel={t("common.close")}
        onClose={() => setStopConfirmOpen(false)}
        actions={
          <>
            <button
              type="button"
              className="button"
              data-autofocus
              onClick={() => setStopConfirmOpen(false)}
            >
              {t("files.dialog.cancel")}
            </button>
            <button
              type="button"
              className="button button--danger"
              onClick={confirmStop}
            >
              {t("terminal.confirmStop.confirm")}
            </button>
          </>
        }
      >
        <p>{t("terminal.confirmStop.message")}</p>
      </Modal>
    </section>
  );
}
