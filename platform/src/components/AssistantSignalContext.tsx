"use client";

/**
 * AssistantSignalContext.tsx
 *
 * A deterministic signal bus for opening the platform's assistant panels.
 *
 * Architecture:
 *   AssistantSignalProvider (in Providers.tsx)
 *     ├── HeroAssistantDock  → calls openAssistant("assistant" | "guide")
 *     │                        + registers itself via registerHeroDock()
 *     └── DualAssistantInterface → reads pending signal, resets after handling;
 *                                   suppresses floating buttons ONLY when
 *                                   heroDockMounted is true AND user has not
 *                                   scrolled past the hero section.
 */

import { createContext, useContext, useState, useCallback, useEffect } from "react";

export type AssistantTarget = "assistant" | "guide";

interface AssistantSignalState {
  /** Pending panel to open, or null when nothing is queued. */
  pending: AssistantTarget | null;
  /** Request a panel to open. */
  openAssistant: (target: AssistantTarget) => void;
  /** Called by DualAssistantInterface after applying the signal. */
  clearSignal: () => void;
  /**
   * True when HeroAssistantDock is currently mounted on the page.
   */
  heroDockMounted: boolean;
  /**
   * True when user has scrolled down past the hero section (scrollY > hero height).
   * When scrolledPastHero is true, the bottom-right floating triggers appear even on the home page!
   */
  scrolledPastHero: boolean;
  /**
   * Called by HeroAssistantDock on mount. Returns a cleanup function that
   * sets heroDockMounted back to false on unmount.
   */
  registerHeroDock: () => () => void;
}

const AssistantSignalContext = createContext<AssistantSignalState | null>(null);

export function AssistantSignalProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [pending, setPending] = useState<AssistantTarget | null>(null);
  const [heroDockMounted, setHeroDockMounted] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  const openAssistant = useCallback((target: AssistantTarget) => {
    setPending(target);
  }, []);

  const clearSignal = useCallback(() => {
    setPending(null);
  }, []);

  const registerHeroDock = useCallback(() => {
    setHeroDockMounted(true);
    return () => {
      setHeroDockMounted(false);
      setScrolledPastHero(false);
    };
  }, []);

  // Monitor scroll position to reveal bottom-right triggers when scrolling downwards past the hero
  useEffect(() => {
    if (!heroDockMounted) {
      setScrolledPastHero(false);
      return;
    }

    const checkScroll = () => {
      const heroEl = document.getElementById("main-hero");
      if (heroEl) {
        const heroBottom = heroEl.getBoundingClientRect().bottom;
        // When hero bottom is near or above the viewport top (scrolled past), show floating triggers
        setScrolledPastHero(heroBottom < 160);
      } else {
        setScrolledPastHero(window.scrollY > 450);
      }
    };

    checkScroll();
    window.addEventListener("scroll", checkScroll, { passive: true });
    return () => window.removeEventListener("scroll", checkScroll);
  }, [heroDockMounted]);

  return (
    <AssistantSignalContext.Provider
      value={{
        pending,
        openAssistant,
        clearSignal,
        heroDockMounted,
        scrolledPastHero,
        registerHeroDock,
      }}
    >
      {children}
    </AssistantSignalContext.Provider>
  );
}

/**
 * Hook for components that *write* to the signal bus.
 */
export function useOpenAssistant(): (target: AssistantTarget) => void {
  const ctx = useContext(AssistantSignalContext);
  if (!ctx) {
    throw new Error(
      "useOpenAssistant must be used inside <AssistantSignalProvider>."
    );
  }
  return ctx.openAssistant;
}

/**
 * Hook for DualAssistantInterface to read signal and visibility conditions.
 */
export function useAssistantSignal(): {
  pending: AssistantTarget | null;
  clearSignal: () => void;
  heroDockMounted: boolean;
  scrolledPastHero: boolean;
} {
  const ctx = useContext(AssistantSignalContext);
  if (!ctx) {
    throw new Error(
      "useAssistantSignal must be used inside <AssistantSignalProvider>."
    );
  }
  return {
    pending: ctx.pending,
    clearSignal: ctx.clearSignal,
    heroDockMounted: ctx.heroDockMounted,
    scrolledPastHero: ctx.scrolledPastHero,
  };
}

/**
 * Hook for HeroAssistantDock to register itself and signal openAssistant.
 */
export function useHeroDock(): {
  registerHeroDock: () => () => void;
  openAssistant: (target: AssistantTarget) => void;
} {
  const ctx = useContext(AssistantSignalContext);
  if (!ctx) {
    throw new Error(
      "useHeroDock must be used inside <AssistantSignalProvider>."
    );
  }
  return { registerHeroDock: ctx.registerHeroDock, openAssistant: ctx.openAssistant };
}
