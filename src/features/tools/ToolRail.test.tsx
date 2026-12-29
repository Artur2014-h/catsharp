import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../../i18n";
import { SettingsProvider } from "../../stores/settings";
import { ToolRail } from "./ToolRail";

vi.mock("../../services/settings", () => ({
  getSettings: vi.fn(() => new Promise(() => {})),
  saveSettings: vi.fn(async (settings) => settings),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ToolRail", () => {
  it("renders all tool buttons with localized labels, active state and selection callback", () => {
    const onSelect = vi.fn();
    render(
      <SettingsProvider>
        <I18nProvider>
          <ToolRail activeTool="git" panelVisible onSelect={onSelect} />
        </I18nProvider>
      </SettingsProvider>,
    );
    const rail = screen.getByRole("navigation", { name: "Tool views" });
    const labels = ["Explorer", "Search", "Terminal", "Git", "Diff", "Markdown Preview", "Outline"];
    for (const label of labels) {
      expect(within(rail).getByRole("button", { name: label })).toBeTruthy();
    }
    expect(
      within(rail).getByRole("button", { name: "Git" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(rail).getByRole("button", { name: "Explorer" }).getAttribute("aria-pressed"),
    ).toBe("false");
    fireEvent.click(within(rail).getByRole("button", { name: "Diff" }));
    expect(onSelect).toHaveBeenCalledWith("diff");
  });

  it("marks no tool active when the tool panel is collapsed", () => {
    const onSelect = vi.fn();
    render(
      <SettingsProvider>
        <I18nProvider>
          <ToolRail activeTool="git" panelVisible={false} onSelect={onSelect} />
        </I18nProvider>
      </SettingsProvider>,
    );
    const rail = screen.getByRole("navigation", { name: "Tool views" });
    for (const button of within(rail).getAllByRole("button")) {
      expect(button.getAttribute("aria-pressed")).toBe("false");
    }
    fireEvent.click(within(rail).getByRole("button", { name: "Outline" }));
    expect(onSelect).toHaveBeenCalledWith("outline");
  });
});
