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
 */

import { useState, useEffect } from "react";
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
  const [selectedAssistant, setSelectedAssistant] = useState<"assistant" | "guide" | null>(null);
  const [showSkillOSAssistant, setShowSkillOSAssistant] = useState(false);
  const [showGuideAssistant, setShowGuideAssistant] = useState(false);

  // ── PRIMARY: context-based signal ────────────────────────────────────────
  const { pending, clearSignal, heroDockMounted, scrolledPastHero } = useAssistantSignal();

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

  // ── SECONDARY: CustomEvent escape hatch for out-of-tree callers ──────────
  // This is intentionally kept lean. Internal navigation should use the context.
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

  // ── Toggle handlers (direct button clicks in the dock) ───────────────────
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
  // 1. Any other page by default (!heroDockMounted)
  // 2. On the home page, ONLY after the user scrolls down past the hero section (scrolledPastHero)
  const shouldShowFloatingButtons = !heroDockMounted || scrolledPastHero;

  return (
    <div className={styles.assistantContainer}>
      {/* Assistant Selection Buttons — bottom-right triggers */}
      {shouldShowFloatingButtons && (
        <div className={styles.assistantButtons}>
          {/* SkillOS Assistant (Panel-based with Buddy functionality) */}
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

          {/* User Guide Assistant (Documentation Help) */}
          <button
            id="guide-assistant-trigger"
            type="button"
            className={`${styles.assistantTrigger} ${styles.guideAssistant} ${selectedAssistant === "guide" ? styles.active : ""}`}
            onClick={handleGuideAssistantClick}
            aria-label="Open User Guide Assistant for documentation help"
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
      )}

      {/* SkillOS Assistant Panel (with all buddy features, NO floating robot) */}
      {showSkillOSAssistant && (
        <div className={styles.assistantPanel}>
          <SkillOSAssistant
            isOpen={showSkillOSAssistant}
            onClose={handleCloseAssistant}
          />
        </div>
      )}

      {/* User Guide Assistant Panel */}
      {showGuideAssistant && (
        <div className={styles.assistantPanel}>
          <UserGuideAssistant
            isOpen={showGuideAssistant}
            onClose={handleCloseGuide}
            hideFloatingButton={true}
          />
        </div>
      )}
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
