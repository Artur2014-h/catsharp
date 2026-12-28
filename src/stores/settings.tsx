import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { LanguagePreference, Settings, ThemePreference } from "../bindings";
import { toAppError } from "../services/errors";
import { getSettings, saveSettings } from "../services/settings";

/** Technical defaults mirroring cat-core::settings::Settings::default(). */
export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: 1,
  interface: { language: "system", theme: "system" },
  editor: {
    fontSize: 14,
    tabSize: 4,
    insertSpaces: true,
    wordWrap: false,
    lineNumbers: true,
    activeLine: true,
    autoIndent: true,
    bracketMatching: true,
    completion: { enabled: true, delayMs: 250 },
    autosave: { enabled: false, intervalSeconds: 30 },
  },
  tabs: { vertical: false },
  terminal: { shell: "powershell", workingDirectory: null },
  git: { executablePath: null },
  keybindings: {},
};

export type SettingsUpdateResult = { ok: true } | { ok: false; error: ReturnType<typeof toAppError> };

type SettingsContextValue = {
  settings: Settings;
  loaded: boolean;
  loadError: ReturnType<typeof toAppError> | null;
  setTheme: (theme: ThemePreference) => Promise<SettingsUpdateResult>;
  setLanguage: (language: LanguagePreference) => Promise<SettingsUpdateResult>;
  setTabsVertical: (vertical: boolean) => Promise<SettingsUpdateResult>;
  updateSettings: (next: Settings) => Promise<SettingsUpdateResult>;
  applyImportedSettings: (settings: Settings) => void;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<ReturnType<typeof toAppError> | null>(null);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const saveChain = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((loadedSettings) => {
        if (cancelled) return;
        settingsRef.current = loadedSettings;
        setSettingsState(loadedSettings);
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(toAppError(error));
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback((next: Settings): Promise<SettingsUpdateResult> => {
    let settle!: (result: SettingsUpdateResult) => void;
    const result = new Promise<SettingsUpdateResult>((resolve) => {
      settle = resolve;
    });

    // Serialize saves so rapid theme/language switches are persisted in order.
    saveChain.current = saveChain.current.then(async () => {
      try {
        const saved = await saveSettings(next);
        if (settingsRef.current === next) {
          settingsRef.current = saved;
          setSettingsState(saved);
        }
        settle({ ok: true });
      } catch (error) {
        settle({ ok: false, error: toAppError(error) });
      }
    });

    return result;
  }, []);

  const applyInterface = useCallback(
    (patch: Partial<Settings["interface"]>): Promise<SettingsUpdateResult> => {
      const current = settingsRef.current;
      const next: Settings = {
        ...current,
        interface: { ...current.interface, ...patch },
      };
      settingsRef.current = next;
      setSettingsState(next);
      return persist(next);
    },
    [persist],
  );

  const applyTabs = useCallback(
    (patch: Partial<Settings["tabs"]>): Promise<SettingsUpdateResult> => {
      const current = settingsRef.current;
      const next: Settings = {
        ...current,
        tabs: { ...current.tabs, ...patch },
      };
      settingsRef.current = next;
      setSettingsState(next);
      return persist(next);
    },
    [persist],
  );

  const setTheme = useCallback(
    (theme: ThemePreference) => applyInterface({ theme }),
    [applyInterface],
  );
  const setLanguage = useCallback(
    (language: LanguagePreference) => applyInterface({ language }),
    [applyInterface],
  );
  const setTabsVertical = useCallback(
    (vertical: boolean) => applyTabs({ vertical }),
    [applyTabs],
  );
  const updateSettings = useCallback(
    (next: Settings): Promise<SettingsUpdateResult> => {
      settingsRef.current = next;
      setSettingsState(next);
      setLoadError(null);
      return persist(next);
    },
    [persist],
  );
  const applyImportedSettings = useCallback((imported: Settings) => {
    settingsRef.current = imported;
    setSettingsState(imported);
    setLoadError(null);
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      loaded,
      loadError,
      setTheme,
      setLanguage,
      setTabsVertical,
      updateSettings,
      applyImportedSettings,
    }),
    [
      applyImportedSettings,
      loadError,
      loaded,
      setLanguage,
      setTabsVertical,
      setTheme,
      settings,
      updateSettings,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error("useSettings must be used within SettingsProvider");
  }
  return context;
}
