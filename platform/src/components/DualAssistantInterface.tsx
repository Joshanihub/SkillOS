"use client";

import { useState, useEffect } from "react";
import { Robot, Sparkle } from "@phosphor-icons/react";
import { SkillOSAssistant } from "./SkillOSAssistant";
import { BuddyProvider } from "./buddy/BuddyContext";
import { UserGuideAssistant } from "./UserGuideAssistant";
import styles from "./DualAssistantInterface.module.css";

interface DualAssistantInterfaceProps {
  // Props kept for compatibility
}

function DualAssistantInterfaceInner(): React.JSX.Element {
  const [selectedAssistant, setSelectedAssistant] = useState<"assistant" | "guide" | null>(null);
  const [showSkillOSAssistant, setShowSkillOSAssistant] = useState(false);
  const [showGuideAssistant, setShowGuideAssistant] = useState(false);

  useEffect(() => {
    const handleCustomOpen = (event: Event) => {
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

    window.addEventListener("skillos:open-assistant", handleCustomOpen);
    return () => {
      window.removeEventListener("skillos:open-assistant", handleCustomOpen);
    };
  }, []);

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

  return (
    <div className={styles.assistantContainer}>
      {/* Assistant Selection Buttons */}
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
              Product docs & how-to help
            </span>
          </div>
        </button>
      </div>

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
