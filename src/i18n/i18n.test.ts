import { describe, expect, it } from "vitest";

import { en, enErrors, formatError, resolveLanguage, ru, ruErrors, translate } from "./index";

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

  it("covers every backend error code in RU and EN with matching placeholders", () => {
    const codes = Object.keys(enErrors).sort();
    expect(codes.length).toBeGreaterThanOrEqual(30);
    expect(Object.keys(ruErrors).sort()).toEqual(codes);
    for (const code of codes as (keyof typeof enErrors)[]) {
      expect(enErrors[code].trim().length, `empty EN message for ${code}`).toBeGreaterThan(0);
      expect(ruErrors[code].trim().length, `empty RU message for ${code}`).toBeGreaterThan(0);
      expect(placeholders(ruErrors[code])).toEqual(placeholders(enErrors[code]));
    }
  });

  it("formats user and system errors with localized templates and code hint", () => {
    expect(
      formatError("en", { code: "BINARY_FILE", kind: "user", params: {} }),
    ).toBe("The file is binary and cannot be opened as text.");
    expect(
      formatError("ru", { code: "BINARY_FILE", kind: "user", params: {} }),
    ).toBe("Файл двоичный и не может быть открыт как текст.");
    const systemEn = formatError("en", { code: "SETTINGS_IO", kind: "system", params: {} });
    expect(systemEn).toContain("The settings file could not be read or written.");
    expect(systemEn).toContain("Error code: SETTINGS_IO");
    const systemRu = formatError("ru", { code: "SETTINGS_IO", kind: "system", params: {} });
    expect(systemRu).toContain("Код ошибки: SETTINGS_IO");
    // Unknown runtime codes (for example from a mismatched build) never throw.
    const unknown = formatError("en", {
      code: "FUTURE_CODE" as keyof typeof enErrors,
      kind: "user",
      params: {},
    });
    expect(unknown).toBe("Unknown error. See the log for details.");
  });
});
