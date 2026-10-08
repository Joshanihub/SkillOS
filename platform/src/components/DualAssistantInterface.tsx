"use client";

import { useState } from "react";
import { Robot, Sparkle } from "@phosphor-icons/react";
import { InteractiveBuddy } from "./buddy/InteractiveBuddy";
import { BuddyProvider, useBuddy } from "./buddy/BuddyContext";
import { UserGuideAssistant } from "./UserGuideAssistant";
import styles from "./DualAssistantInterface.module.css";

interface DualAssistantInterfaceProps {
  // Props kept for compatibility but buddy doesn't need them
}

function DualAssistantInterfaceInner(): React.JSX.Element {
  const { state: buddyState, setVisibility: setBuddyVisibility } = useBuddy();
  const [selectedAssistant, setSelectedAssistant] = useState<"buddy" | "guide" | null>(null);
  const [showGuideAssistant, setShowGuideAssistant] = useState(false);

  const handleBuddyClick = () => {
    const newVisibility = !buddyState.isVisible;
    setBuddyVisibility(newVisibility);
    setSelectedAssistant(newVisibility ? "buddy" : null);
    if (newVisibility) {
      setShowGuideAssistant(false);
    }
  };

  const handleGuideAssistantClick = () => {
    setSelectedAssistant("guide");
    setShowGuideAssistant(!showGuideAssistant);
    // Hide buddy when guide is shown
    if (!showGuideAssistant) {
      setBuddyVisibility(false);
    }
  };

  const handleCloseGuide = () => {
    setShowGuideAssistant(false);
    setSelectedAssistant(null);
  };

  return (
    <div className={styles.assistantContainer}>
      {/* Assistant Selection Buttons */}
      <div className={styles.assistantButtons}>
        {/* Interactive Buddy (Animated Onboarding Guide) */}
        <button
          id="buddy-assistant-trigger"
          type="button"
          className={`${styles.assistantTrigger} ${styles.liveAssistant} ${selectedAssistant === "buddy" ? styles.active : ""}`}
          onClick={handleBuddyClick}
          aria-label="Toggle Interactive Buddy for onboarding guidance"
        >
          <div className={styles.triggerIcon}>
            <Robot size={20} weight="fill" />
          </div>
          <div className={styles.triggerContent}>
            <span className={styles.triggerTitle}>SkillOS Buddy</span>
            <span className={styles.triggerDescription}>
              Interactive onboarding guide
            </span>
          </div>
        </button>

        {/* User Guide Assistant (Documentation Help) */}
        <button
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
              Product docs & how-to help
            </span>
          </div>
        </button>
      </div>

      {/* Interactive Buddy */}
      <InteractiveBuddy />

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
