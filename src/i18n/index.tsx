import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";

import type { AppError, ErrorCode, LanguagePreference } from "../bindings";
import { useSettings } from "../stores/settings";
import { en, enErrors, type MessageKey } from "./en";
import { ru, ruErrors } from "./ru";

export type ResolvedLanguage = "ru" | "en";

const catalogs: Record<ResolvedLanguage, Readonly<Record<MessageKey, string>>> = { en, ru };
const errorCatalogs: Record<ResolvedLanguage, Readonly<Record<ErrorCode, string>>> = {
  en: enErrors,
  ru: ruErrors,
};

export function resolveLanguage(
  preference: LanguagePreference,
  systemLocale: string | undefined = typeof navigator === "undefined" ? undefined : navigator.language,
): ResolvedLanguage {
  if (preference === "ru" || preference === "en") {
    return preference;
  }
  return (systemLocale ?? "en").toLowerCase().startsWith("ru") ? "ru" : "en";
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function translate(
  language: ResolvedLanguage,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = catalogs[language]?.[key] ?? catalogs.en[key] ?? key;
  return interpolate(template, params);
}

export function formatMessage(
  language: ResolvedLanguage,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  return translate(language, key, params);
}

/**
 * Localizes a backend/frontend `AppError`. `user` errors show the specific
 * message with safe interpolation params; `system` errors additionally show
 * the stable error code and point to the log (technical details stay in Rust).
 */
export function formatError(language: ResolvedLanguage, error: AppError): string {
  const template = errorCatalogs[language]?.[error.code] ?? translate(language, "errors.unknown");
  const message = interpolate(template, error.params);
  if (error.kind === "system") {
    return `${message} ${translate(language, "errors.detailsInLog", { code: error.code })}`;
  }
  return message;
}

type I18nContextValue = {
  preference: LanguagePreference;
  language: ResolvedLanguage;
  locale: string;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  formatError: (error: AppError) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const preference = settings.interface.language;
  const language = resolveLanguage(preference);
  const locale = language === "ru" ? "ru-RU" : "en-US";

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      preference,
      language,
      locale,
      t: (key, params) => translate(language, key, params),
      formatError: (error) => formatError(language, error),
    }),
    [language, locale, preference],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return context;
}

export { en, enErrors, ru, ruErrors };
export type { MessageKey };
