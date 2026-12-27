import { describe, expect, it } from "vitest";

import { en, resolveLanguage, ru, translate } from "./index";

function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? "").sort();
}

describe("i18n catalogs", () => {
  it("RU and EN have exactly the same keys", () => {
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
  });

  it("every translation has the same interpolation placeholders as EN", () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(ru[key]), `placeholders for ${key}`).toEqual(placeholders(en[key]));
      expect(ru[key].trim().length, `empty RU translation for ${key}`).toBeGreaterThan(0);
      expect(en[key].trim().length, `empty EN translation for ${key}`).toBeGreaterThan(0);
    }
  });

  it("translates and interpolates parameters", () => {
    expect(translate("en", "status.version", { version: "0.1.0" })).toBe("Version 0.1.0");
    expect(translate("ru", "status.version", { version: "0.1.0" })).toBe("Версия 0.1.0");
    expect(translate("ru", "about.version", {})).toBe("Версия {version}");
  });

  it("resolves explicit and system language preferences", () => {
    expect(resolveLanguage("ru", "en-US")).toBe("ru");
    expect(resolveLanguage("en", "ru-RU")).toBe("en");
    expect(resolveLanguage("system", "ru-RU")).toBe("ru");
    expect(resolveLanguage("system", "en-GB")).toBe("en");
    expect(resolveLanguage("system", "de-DE")).toBe("en");
    expect(resolveLanguage("system", "")).toBe("en");
  });
});
