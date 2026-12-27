import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ThemePreference } from "../../bindings";
import { useResolvedTheme } from "./useResolvedTheme";
import { applyTheme, DARK_MEDIA_QUERY, resolveTheme } from "./theme";

type Listener = (event: MediaQueryListEvent) => void;

function installMatchMedia(initiallyDark: boolean) {
  const listeners = new Set<Listener>();
  let removed = 0;
  const mql = {
    matches: initiallyDark,
    media: DARK_MEDIA_QUERY,
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => {
      removed++;
      listeners.delete(listener);
    },
  };
  const matchMedia = vi.fn(() => mql as unknown as MediaQueryList);
  vi.stubGlobal("matchMedia", matchMedia);
  return {
    matchMedia,
    setDark(next: boolean) {
      mql.matches = next;
      for (const listener of listeners) listener({ matches: next } as MediaQueryListEvent);
    },
    listenerCount: () => listeners.size,
    removedCount: () => removed,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("theme resolution", () => {
  it("resolves explicit preferences and system preference", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("applies data-theme and color-scheme to the root", () => {
    applyTheme("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("system theme follows live OS changes and removes the listener", () => {
    const media = installMatchMedia(true);
    const { result, unmount } = renderHook(() => useResolvedTheme("system"));

    expect(media.matchMedia).toHaveBeenCalledWith(DARK_MEDIA_QUERY);
    expect(result.current).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");

    act(() => media.setDark(false));
    expect(result.current).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");

    act(() => media.setDark(true));
    expect(result.current).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");

    unmount();
    expect(media.listenerCount()).toBe(0);
    expect(media.removedCount()).toBe(1);
  });

  it("explicit theme ignores system changes", () => {
    const media = installMatchMedia(true);
    const { result, rerender } = renderHook(
      ({ preference }: { preference: ThemePreference }) => useResolvedTheme(preference),
      { initialProps: { preference: "light" as ThemePreference } },
    );
    expect(result.current).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");

    act(() => media.setDark(false));
    expect(result.current).toBe("light");

    rerender({ preference: "dark" as const });
    expect(result.current).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("falls back to light when matchMedia is unavailable", () => {
    vi.stubGlobal("matchMedia", undefined);
    const { result } = renderHook(() => useResolvedTheme("system"));
    expect(result.current).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});
