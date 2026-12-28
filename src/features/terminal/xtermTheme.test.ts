import { describe, expect, it } from "vitest";

import { terminalThemeFor, terminalThemeName } from "./xtermTheme";

describe("xterm theme helpers", () => {
  it("resolves light/dark from the document theme marker", () => {
    const root = document.createElement("div");
    expect(terminalThemeName(root)).toBe("light");
    root.dataset.theme = "dark";
    expect(terminalThemeName(root)).toBe("dark");
  });

  it("uses light and dark fallbacks with distinct terminal backgrounds", () => {
    const light = terminalThemeFor("light");
    const dark = terminalThemeFor("dark");
    expect(light.background).toBe("#f8fafd");
    expect(dark.background).toBe("#131c25");
    expect(light.foreground).not.toBe(dark.foreground);
  });

  it("reads application CSS tokens when available", () => {
    const styles = {
      getPropertyValue: (name: string) => {
        if (name === "--color-bg-terminal") return " #010203 ";
        if (name === "--color-accent") return "#abcdef";
        return "";
      },
    };
    const theme = terminalThemeFor("dark", styles);
    expect(theme.background).toBe("#010203");
    expect(theme.cursor).toBe("#abcdef");
    expect(theme.foreground).toBe("#e6f0fb");
  });
});
