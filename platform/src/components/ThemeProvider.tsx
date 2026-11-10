"use client";

/**
 * ThemeProvider.tsx
 *
 * Persists dark/light mode to localStorage and applies
 * `data-theme="light"` attribute to <html> for CSS variable switching.
 *
 * Default: light mode. Dark mode is an explicit preference.
 */

import { createContext, useContext, useEffect, useState } from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { hasConsentCategory } from "@/lib/consent";

type Theme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggle: () => { },
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const hasConsent = hasConsentCategory("preferences");
    let saved: Theme | null = null;
    if (hasConsent) {
      try {
        saved = localStorage.getItem("skillos-theme") as Theme | null;
      } catch { }
    }
    const preferred = window.matchMedia("(prefers-color-scheme: light)").matches
      ? "light"
      : "light";
    const initial = saved ?? preferred;
    setTheme(initial);
    applyTheme(initial);

    const handleConsentChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ preferences: boolean }>;
      if (!customEvent.detail?.preferences) {
        try {
          localStorage.removeItem("skillos-theme");
        } catch { }
      }
    };

    window.addEventListener("skillos-consent-change", handleConsentChange);
    return () => window.removeEventListener("skillos-consent-change", handleConsentChange);
  }, []);

  function applyTheme(t: Theme) {
    const html = document.documentElement;
    html.setAttribute("data-theme", t);
    html.style.colorScheme = t;
  }

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    if (hasConsentCategory("preferences")) {
      try {
        localStorage.setItem("skillos-theme", next);
      } catch { }
    }
  }

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      onClick={toggle}
      className="inline-grid size-9 place-items-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      id="theme-toggle"
    >
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}
