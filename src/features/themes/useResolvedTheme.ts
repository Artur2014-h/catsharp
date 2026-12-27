import { useEffect, useMemo, useState } from "react";

import type { ThemePreference } from "../../bindings";
import { applyTheme, DARK_MEDIA_QUERY, resolveTheme, type ResolvedTheme } from "./theme";

/**
 * Converts the settings preference into a concrete light/dark theme.
 * In `system` mode it follows Windows (prefers-color-scheme) live.
 */
export function useResolvedTheme(preference: ThemePreference): ResolvedTheme {
  const query = useMemo(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return null;
    }
    return window.matchMedia(DARK_MEDIA_QUERY);
  }, []);

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => query?.matches ?? false);

  useEffect(() => {
    if (!query) return;
    const update = () => setSystemPrefersDark(query.matches);
    update();

    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", update);
      return () => query.removeEventListener("change", update);
    }
    // Older WebView2 fallback.
    query.addListener?.(update);
    return () => query.removeListener?.(update);
  }, [query]);

  const resolved = resolveTheme(preference, systemPrefersDark);

  useEffect(() => {
    applyTheme(resolved);
  }, [resolved]);

  return resolved;
}
