/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("Hotfix v0.5.2 visual style tokens", () => {
  it("uses a centralized blue palette with accent, hover and active levels", () => {
    const tokens = read("src/styles/tokens.css");
    for (const name of [
      "--color-accent",
      "--color-accent-hover",
      "--color-accent-active",
      "--color-accent-text",
      "--color-bg-hover",
      "--color-bg-selected",
      "--color-bg-active",
      "--color-border",
    ]) {
      expect(tokens).toContain(`${name}:`);
    }
    const values = (name: string) =>
      [...tokens.matchAll(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`, "g"))].map((match) =>
        match[1]!.toLowerCase(),
      );
    const accent = values("--color-accent");
    const hover = values("--color-accent-hover");
    const active = values("--color-accent-active");
    expect(accent.length).toBeGreaterThanOrEqual(2);
    expect(hover.length).toBeGreaterThanOrEqual(2);
    expect(active.length).toBeGreaterThanOrEqual(2);
    expect(new Set([accent[0], hover[0], active[0]]).size).toBe(3);
    expect(new Set([accent[1], hover[1], active[1]]).size).toBe(3);
    expect(tokens).not.toMatch(/--radius-/);
  });

  it("has no rounded corners anywhere in the app styles", () => {
    for (const file of ["src/styles/base.css", "src/styles/layout.css", "src/styles/components.css"]) {
      expect(read(file)).not.toMatch(/border-radius\s*:/);
    }
    expect(read("src/features/editor/editorExtensions.ts")).not.toMatch(/borderRadius\s*:/);
  });

  it("keeps terminal controls adaptive and diff/settings layouts token-based", () => {
    const layout = read("src/styles/layout.css");
    const components = read("src/styles/components.css");
    expect(layout).toMatch(/\.terminal-panel__header\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(layout).toMatch(/\.terminal-panel__header\s*\{[^}]*min-width:\s*0/);
    expect(layout).toMatch(/\.terminal-panel__controls\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(layout).toMatch(/\.terminal-panel__actions\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(layout).not.toMatch(/\.terminal-panel__header\s*\{[^}]*overflow-x:\s*auto/);
    expect(layout).toMatch(/\.terminal-panel__body\s*\{[^}]*flex:\s*1/);
    expect(layout).toMatch(/\.terminal-panel__screen\s*\{[^}]*flex:\s*1/);
    expect(components).toMatch(/\.diff-split\s*\{[^}]*display:\s*flex/);
    expect(components).toMatch(/\.diff-files__grid\s*\{[^}]*display:\s*grid/);
    expect(components).toMatch(/\.settings-field__hint\s*\{/);
    expect(components).toMatch(/\.menu__hint\s*\{/);
  });

  it("has horizontal settings tabs and no vertical tab styles", () => {
    const layout = read("src/styles/layout.css");
    const components = read("src/styles/components.css");
    expect(layout).not.toMatch(/tab-bar--vertical|editor-pane--vertical-tabs/);
    expect(components).toMatch(/\.settings-modal\s*\{[^}]*width:\s*min\(760px,\s*100%\)/);
    expect(components).toMatch(/\.settings-tabs\s*\{[^}]*overflow-x:\s*auto/);
    expect(layout).toMatch(/\.editor-empty__close\s*\{[^}]*position:\s*absolute/);
    expect(layout).toMatch(/\.editor-empty__close\s*\{[^}]*top:\s*var\(--space-2\)/);
    expect(layout).toMatch(/\.editor-empty__close\s*\{[^}]*right:\s*var\(--space-2\)/);
  });
});
