"use client";

/**
 * DualAssistantInterface.tsx
 *
 * Renders two globally-scoped assistant trigger buttons and their associated
 * right-side panels. Lives in layout.tsx so it is present on every page.
 *
 * Panel open/close is driven by two signal sources, processed in priority order:
 *   1. AssistantSignalContext (primary) — written by HeroAssistantDock and any
 *      component inside the React tree. Deterministic, type-safe, testable.
 *   2. CustomEvent "skillos:open-assistant" (secondary escape hatch) — retained
 *      for third-party embeds, browser extensions, or bookmarklets that sit
 *      outside the React tree. DualAssistantInterface no longer depends on it
 *      for internal navigation; it merely bridges the event into local state.
 *
 * 3AM test: if this fails, the assistant buttons simply won't open.
 * Check Providers.tsx for AssistantSignalProvider mounting, then
 * AssistantSignalContext.tsx for the pending state logic.
 *
 * Visibility behaviour:
 *   - On any non-home page: Floating buttons in bottom-right appear by default.
 *   - On the homepage (`/`): Floating buttons in bottom-right are HIDDEN while
 *     the user is viewing the hero section (HeroAssistantDock provides access).
 *   - On the homepage (`/`): As soon as the user scrolls down past the hero
 *     section, the bottom-right floating buttons appear smoothly.
 */

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { Robot, Sparkle } from "@phosphor-icons/react";
import { SkillOSAssistant } from "./SkillOSAssistant";
import { BuddyProvider } from "./buddy/BuddyContext";
import { UserGuideAssistant } from "./UserGuideAssistant";
import { useAssistantSignal } from "./AssistantSignalContext";
import styles from "./DualAssistantInterface.module.css";

interface DualAssistantInterfaceProps {
  // Props kept for compatibility
}

function DualAssistantInterfaceInner(): React.JSX.Element {
  const pathname = usePathname();
  const isHomePage = !pathname || pathname === "/" || pathname === "";

  const [selectedAssistant, setSelectedAssistant] = useState<"assistant" | "guide" | null>(null);
  const [showSkillOSAssistant, setShowSkillOSAssistant] = useState(false);
  const [showGuideAssistant, setShowGuideAssistant] = useState(false);

  // Scroll-past-hero state: driven by local scroll listener and context state.
  const [localScrolledPastHero, setLocalScrolledPastHero] = useState(false);

  // ── PRIMARY: context-based signal from HeroAssistantDock or other callers ──
  const { pending, clearSignal, heroDockMounted, scrolledPastHero: contextScrolledPastHero } = useAssistantSignal();

  useEffect(() => {
    if (pending === "assistant") {
      setSelectedAssistant("assistant");
      setShowSkillOSAssistant(true);
      setShowGuideAssistant(false);
      clearSignal();
    } else if (pending === "guide") {
      setSelectedAssistant("guide");
      setShowGuideAssistant(true);
      setShowSkillOSAssistant(false);
      clearSignal();
    }
  }, [pending, clearSignal]);

  // ── Scroll listener — detects when user has scrolled past the hero ─────────
  useEffect(() => {
    // On any page other than home, floating buttons should always be visible.
    if (!isHomePage && !heroDockMounted) {
      setLocalScrolledPastHero(true);
      return;
    }

    const checkScroll = () => {
      // If user is within the first 100px of the page, hero dock is definitively in view
      if (typeof window !== "undefined" && window.scrollY <= 100) {
        setLocalScrolledPastHero(false);
        return;
      }

      const heroEl = document.getElementById("main-hero");
      if (heroEl) {
        const rect = heroEl.getBoundingClientRect();
        // When hero bottom is at or above 120 px from the viewport top, user has scrolled past it.
        setLocalScrolledPastHero(rect.bottom <= 120);
      } else {
        setLocalScrolledPastHero(window.scrollY > 400);
      }
    };

    // Run once immediately in case page loads mid-scroll.
    checkScroll();
    window.addEventListener("scroll", checkScroll, { passive: true });
    return () => window.removeEventListener("scroll", checkScroll);
  }, [isHomePage, heroDockMounted]);

  // ── SECONDARY: CustomEvent escape hatch for out-of-tree callers ───────────
  // Internal navigation must use AssistantSignalContext, not this event.
  useEffect(() => {
    const handleExternalOpen = (event: Event) => {
      const customEvent = event as CustomEvent<{ target?: "assistant" | "guide" } | undefined>;
      const target = customEvent.detail?.target;
      if (target === "assistant") {
        setSelectedAssistant("assistant");
        setShowSkillOSAssistant(true);
        setShowGuideAssistant(false);
      } else if (target === "guide") {
        setSelectedAssistant("guide");
        setShowGuideAssistant(true);
        setShowSkillOSAssistant(false);
      }
    };

    window.addEventListener("skillos:open-assistant", handleExternalOpen);
    return () => {
      window.removeEventListener("skillos:open-assistant", handleExternalOpen);
    };
  }, []);

  // ── Toggle handlers ──────────────────────────────────────────────────────
  const handleAssistantClick = () => {
    setSelectedAssistant(showSkillOSAssistant ? null : "assistant");
    setShowSkillOSAssistant(!showSkillOSAssistant);
    if (!showSkillOSAssistant) {
      setShowGuideAssistant(false);
    }
  };

  const handleGuideAssistantClick = () => {
    setSelectedAssistant(showGuideAssistant ? null : "guide");
    setShowGuideAssistant(!showGuideAssistant);
    if (!showGuideAssistant) {
      setShowSkillOSAssistant(false);
    }
  };

  const handleCloseAssistant = () => {
    setShowSkillOSAssistant(false);
    setSelectedAssistant(null);
  };

  const handleCloseGuide = () => {
    setShowGuideAssistant(false);
    setSelectedAssistant(null);
  };

  // Floating bottom-right triggers are visible on:
  //   • Any non-home page (always)
  //   • Home page ONLY after the user scrolls down past the hero section
  const isPastHero = localScrolledPastHero || contextScrolledPastHero;
  const showFloatingButtons = (!heroDockMounted && !isHomePage) || isPastHero;

  return (
    <div className={styles.assistantContainer}>
      {/* Floating Bottom-Right Assistant Buttons */}
      {showFloatingButtons ? (
        <div className={styles.assistantButtons}>
          {/* SkillOS Assistant */}
          <button
            id="skillos-assistant-trigger"
            type="button"
            className={`${styles.assistantTrigger} ${styles.liveAssistant} ${selectedAssistant === "assistant" ? styles.active : ""}`}
            onClick={handleAssistantClick}
            aria-label="Toggle SkillOS Assistant for onboarding guidance"
          >
            <div className={styles.triggerIcon}>
              <Robot size={20} weight="fill" />
            </div>
            <div className={styles.triggerContent}>
              <span className={styles.triggerTitle}>SkillOS Assistant</span>
              <span className={styles.triggerDescription}>
                Interactive onboarding guide
              </span>
            </div>
          </button>

          {/* Ask Guide (Documentation Help) */}
          <button
            id="guide-assistant-trigger"
            type="button"
            className={`${styles.assistantTrigger} ${styles.guideAssistant} ${selectedAssistant === "guide" ? styles.active : ""}`}
            onClick={handleGuideAssistantClick}
            aria-label="Open Ask Guide for documentation help"
          >
            <div className={styles.triggerIcon}>
              <Sparkle size={20} weight="fill" />
            </div>
            <div className={styles.triggerContent}>
              <span className={styles.triggerTitle}>Ask Guide</span>
              <span className={styles.triggerDescription}>
                Product docs &amp; how-to help
              </span>
            </div>
          </button>
        </div>
      ) : null}

      {/* SkillOS Assistant Panel */}
      {showSkillOSAssistant ? (
        <div className={styles.assistantPanel}>
          <SkillOSAssistant
            isOpen={showSkillOSAssistant}
            onClose={handleCloseAssistant}
          />
        </div>
      ) : null}

      {/* Ask Guide Panel */}
      {showGuideAssistant ? (
        <div className={styles.assistantPanel}>
          <UserGuideAssistant
            isOpen={showGuideAssistant}
            onClose={handleCloseGuide}
            hideFloatingButton={true}
          />
        </div>
      ) : null}
    </div>
  );
}

export function DualAssistantInterface(props: DualAssistantInterfaceProps): React.JSX.Element {
  return (
    <BuddyProvider>
      <DualAssistantInterfaceInner />
    </BuddyProvider>
  );
}
