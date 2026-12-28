import "@xterm/xterm/css/xterm.css";

import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import type { ITheme } from "@xterm/xterm";

export type TerminalDimensions = {
  cols: number;
  rows: number;
};

export type XtermEmulator = {
  open(container: HTMLElement): void;
  write(bytes: Uint8Array): void;
  onData(listener: (data: string) => void): () => void;
  fit(): TerminalDimensions;
  focus(): void;
  setTheme(theme: ITheme): void;
  dispose(): void;
};

export type XtermEmulatorOptions = {
  fontSize: number;
  theme: ITheme;
};

const MAX_TERMINAL_DIMENSION = 1000;

function clampDimension(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(MAX_TERMINAL_DIMENSION, Math.max(1, Math.trunc(value)));
}

/** Real xterm.js implementation of the terminal screen adapter. */
export function createXtermEmulator(options: XtermEmulatorOptions): XtermEmulator {
  const terminal = new Terminal({
    cursorBlink: true,
    fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace',
    fontSize: options.fontSize,
    lineHeight: 1.2,
    scrollback: 5000,
    theme: options.theme,
  });
  const fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);
  let disposed = false;

  return {
    open(container) {
      if (disposed) return;
      terminal.open(container);
      try {
        fitAddon.fit();
      } catch {
        // jsdom/zero-size containers: keep xterm's default 80x24.
      }
    },
    write(bytes) {
      if (disposed) return;
      terminal.write(bytes);
    },
    onData(listener) {
      const subscription = terminal.onData(listener);
      return () => subscription.dispose();
    },
    fit() {
      if (!disposed) {
        try {
          fitAddon.fit();
        } catch {
          // Ignore fit failures when the panel has no measurable layout.
        }
      }
      return {
        cols: clampDimension(terminal.cols, 80),
        rows: clampDimension(terminal.rows, 24),
      };
    },
    focus() {
      if (!disposed) terminal.focus();
    },
    setTheme(theme) {
      if (!disposed) terminal.options.theme = theme;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      terminal.dispose();
    },
  };
}
