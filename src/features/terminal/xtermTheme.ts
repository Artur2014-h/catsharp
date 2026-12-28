import type { ITheme } from "@xterm/xterm";

export type TerminalThemeName = "light" | "dark";

type StyleReader = Pick<CSSStyleDeclaration, "getPropertyValue">;

const FALLBACK_THEMES: Record<TerminalThemeName, ITheme> = {
  light: {
    background: "#f8fafd",
    foreground: "#16202b",
    cursor: "#0b5cab",
    cursorAccent: "#ffffff",
    selectionBackground: "#c2dbf5",
    selectionForeground: "#16202b",
    black: "#16202b",
    red: "#b42318",
    green: "#0f7b52",
    yellow: "#8a5a00",
    blue: "#0b5cab",
    magenta: "#7a3e9d",
    cyan: "#267f99",
    white: "#e1e9f2",
    brightBlack: "#6f8091",
    brightRed: "#b42318",
    brightGreen: "#0f7b52",
    brightYellow: "#8a5a00",
    brightBlue: "#1c74c9",
    brightMagenta: "#7a3e9d",
    brightCyan: "#267f99",
    brightWhite: "#ffffff",
  },
  dark: {
    background: "#131c25",
    foreground: "#e6f0fb",
    cursor: "#3b9eff",
    cursorAccent: "#071523",
    selectionBackground: "#1f456e",
    selectionForeground: "#e6f0fb",
    black: "#0e161e",
    red: "#ff7b72",
    green: "#4cc38a",
    yellow: "#e2b203",
    blue: "#3b9eff",
    magenta: "#c586c0",
    cyan: "#4ec9b0",
    white: "#b3c5d8",
    brightBlack: "#5a6c80",
    brightRed: "#ff7b72",
    brightGreen: "#4cc38a",
    brightYellow: "#e2b203",
    brightBlue: "#6cb6ff",
    brightMagenta: "#c586c0",
    brightCyan: "#4ec9b0",
    brightWhite: "#e6f0fb",
  },
};

/** Reads the resolved theme marker applied by RuntimeBridge to <html>. */
export function terminalThemeName(root?: HTMLElement): TerminalThemeName {
  const element = root ?? (typeof document === "undefined" ? undefined : document.documentElement);
  return element?.dataset.theme === "dark" ? "dark" : "light";
}

/**
 * Builds an xterm theme from the application CSS tokens so the terminal follows
 * the existing light/dark palette instead of introducing a separate theme.
 */
export function terminalThemeFor(
  theme: TerminalThemeName,
  styles?: StyleReader | null,
): ITheme {
  const fallback = FALLBACK_THEMES[theme];
  if (!styles) return { ...fallback };
  const read = (name: string, fallbackColor: string | undefined) =>
    (fallbackColor && styles.getPropertyValue(name).trim()) || fallbackColor || "";
  return {
    ...fallback,
    background: read("--color-bg-terminal", fallback.background),
    foreground: read("--color-text", fallback.foreground),
    cursor: read("--color-accent", fallback.cursor),
    selectionBackground: read("--color-bg-selected", fallback.selectionBackground),
    selectionForeground: read("--color-text", fallback.selectionForeground),
    red: read("--color-error", fallback.red),
    green: read("--color-success", fallback.green),
    yellow: read("--color-warning", fallback.yellow),
    blue: read("--color-accent", fallback.blue),
    magenta: read("--color-syntax-meta", fallback.magenta),
    cyan: read("--color-syntax-type", fallback.cyan),
    white: read("--color-text-secondary", fallback.white),
    brightRed: read("--color-error", fallback.brightRed),
    brightGreen: read("--color-success", fallback.brightGreen),
    brightYellow: read("--color-warning", fallback.brightYellow),
    brightBlue: read("--color-accent-hover", fallback.brightBlue),
    brightCyan: read("--color-syntax-type", fallback.brightCyan),
    brightWhite: read("--color-text", fallback.brightWhite),
  };
}
