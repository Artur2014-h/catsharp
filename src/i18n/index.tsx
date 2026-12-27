import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";

import type { LanguagePreference } from "../bindings";
import { useSettings } from "../stores/settings";
import { en, type MessageKey } from "./en";
import { ru } from "./ru";

export type ResolvedLanguage = "ru" | "en";

const catalogs: Record<ResolvedLanguage, Readonly<Record<MessageKey, string>>> = { en, ru };

export function resolveLanguage(
  preference: LanguagePreference,
  systemLocale: string | undefined = typeof navigator === "undefined" ? undefined : navigator.language,
): ResolvedLanguage {
  if (preference === "ru" || preference === "en") {
    return preference;
  }
  return (systemLocale ?? "en").toLowerCase().startsWith("ru") ? "ru" : "en";
}

export function translate(
  language: ResolvedLanguage,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = catalogs[language]?.[key] ?? catalogs.en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function formatMessage(
  language: ResolvedLanguage,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  return translate(language, key, params);
}

type I18nContextValue = {
  preference: LanguagePreference;
  language: ResolvedLanguage;
  locale: string;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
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

export { en, ru };
export type { MessageKey };
