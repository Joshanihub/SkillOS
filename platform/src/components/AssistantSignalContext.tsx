"use client";

/**
 * AssistantSignalContext.tsx
 *
 * A deterministic, store-based signal bus for opening the platform's assistant
 * panels. This replaces the earlier DOM-click + CustomEvent dual-fallback pattern
 * that was identified as a "decision to revisit" in the hero redesign commit.
 *
 * Architecture:
 *   AssistantSignalProvider (in Providers.tsx)
 *     ├── HeroAssistantDock  → calls openAssistant("assistant" | "guide")
 *     │                        + registers itself so DualAssistantInterface
 *     │                          hides its duplicate trigger buttons
 *     └── DualAssistantInterface → reads pending signal, resets after handling;
 *                                   hides own trigger buttons when heroDockMounted
 *
 * The CustomEvent ("skillos:open-assistant") is retained as an *external* escape
 * hatch for third-party embeds, browser extensions, or future pages that sit
 * outside the React tree, but DualAssistantInterface no longer depends on it.
 */

import { createContext, useContext, useState, useCallback } from "react";

export type AssistantTarget = "assistant" | "guide";

interface AssistantSignalState {
  /** Pending panel to open, or null when nothing is queued. */
  pending: AssistantTarget | null;
  /** Request a panel to open. */
  openAssistant: (target: AssistantTarget) => void;
  /** Called by DualAssistantInterface after applying the signal. */
  clearSignal: () => void;
  /**
   * True when HeroAssistantDock is mounted on the page.
   * DualAssistantInterface hides its own trigger buttons to avoid duplication.
   */
  heroDockMounted: boolean;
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

  const openAssistant = useCallback((target: AssistantTarget) => {
    setPending(target);
  }, []);

  const clearSignal = useCallback(() => {
    setPending(null);
  }, []);

  const registerHeroDock = useCallback(() => {
    setHeroDockMounted(true);
    return () => setHeroDockMounted(false);
  }, []);

  return (
    <AssistantSignalContext.Provider
      value={{ pending, openAssistant, clearSignal, heroDockMounted, registerHeroDock }}
    >
      {children}
    </AssistantSignalContext.Provider>
  );
}

/**
 * Hook for components that *write* to the signal bus (e.g. HeroAssistantDock).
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
 * Hook for components that *read* the signal bus (DualAssistantInterface).
 */
export function useAssistantSignal(): {
  pending: AssistantTarget | null;
  clearSignal: () => void;
  heroDockMounted: boolean;
} {
  const ctx = useContext(AssistantSignalContext);
  if (!ctx) {
    throw new Error(
      "useAssistantSignal must be used inside <AssistantSignalProvider>."
    );
  }
  return { pending: ctx.pending, clearSignal: ctx.clearSignal, heroDockMounted: ctx.heroDockMounted };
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
