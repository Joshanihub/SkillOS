"use client";

import { useState, useEffect } from "react";
import { Robot, Sparkle, QuestionMark } from "@phosphor-icons/react";
import { LiveAssistant } from "./LiveAssistant";
import { UserGuideAssistant } from "./UserGuideAssistant";
import styles from "./DualAssistantInterface.module.css";

interface DualAssistantInterfaceProps {
  onboardingState?: {
    apiKeyCreated: boolean;
    registryOpened: boolean;
    skillActivated: boolean;
    isFirstVisit: boolean;
  };
  pageContext?: {
    path?: string;
    skillName?: string;
  };
}

export function DualAssistantInterface({
  onboardingState,
  pageContext
}: DualAssistantInterfaceProps): React.JSX.Element {
  const [selectedAssistant, setSelectedAssistant] = useState<"live" | "guide" | null>(null);
  const [showLiveAssistant, setShowLiveAssistant] = useState(false);
  const [showGuideAssistant, setShowGuideAssistant] = useState(false);

  // Show proactive tip for new users
  const hasProactiveTip = onboardingState ?
    (onboardingState.isFirstVisit ||
      (!onboardingState.apiKeyCreated && !onboardingState.registryOpened && !onboardingState.skillActivated))
    : false;

  // Auto-suggest Live Assistant for new users
  useEffect(() => {
    if (hasProactiveTip && !selectedAssistant) {
      // Small delay to let page load
      const timer = setTimeout(() => {
        if (!showLiveAssistant && !showGuideAssistant) {
          // Subtle animation to draw attention to Live Assistant
          const liveButton = document.getElementById('live-assistant-trigger');
          if (liveButton) {
            liveButton.style.animation = 'gentleBounce 2s ease-in-out';
            setTimeout(() => {
              liveButton.style.animation = '';
            }, 2000);
          }
        }
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [hasProactiveTip, selectedAssistant, showLiveAssistant, showGuideAssistant]);

  const handleLiveAssistantClick = () => {
    setSelectedAssistant("live");
    setShowLiveAssistant(!showLiveAssistant);
    setShowGuideAssistant(false);
  };

  const handleGuideAssistantClick = () => {
    setSelectedAssistant("guide");
    setShowGuideAssistant(!showGuideAssistant);
    setShowLiveAssistant(false);
  };

  const handleCloseLive = () => {
    setShowLiveAssistant(false);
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
        {/* SkillOS Live Assistant (Proactive Onboarding) */}
        <button
          id="live-assistant-trigger"
          type="button"
          className={`${styles.assistantTrigger} ${styles.liveAssistant} ${selectedAssistant === "live" ? styles.active : ""}`}
          onClick={handleLiveAssistantClick}
          aria-label="Open SkillOS Live Assistant for onboarding guidance"
          data-has-tip={hasProactiveTip}
        >
          <div className={styles.triggerIcon}>
            <Robot size={20} weight="fill" />
            {hasProactiveTip && (
              <div className={styles.proactiveBadge} aria-label="New guidance available">
                <div className={styles.badgePulse} />
              </div>
            )}
          </div>
          <div className={styles.triggerContent}>
            <span className={styles.triggerTitle}>SkillOS Assistant</span>
            <span className={styles.triggerDescription}>
              {hasProactiveTip ? "Get started with guidance" : "Live onboarding & discovery"}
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

      {/* Assistant Panels */}
      {showLiveAssistant && (
        <div className={styles.assistantPanel}>
          <LiveAssistant
            isOpen={showLiveAssistant}
            onClose={handleCloseLive}
            onboardingState={onboardingState || {
              apiKeyCreated: false,
              registryOpened: false,
              skillActivated: false,
              isFirstVisit: false
            }}
            pageContext={pageContext}
          />
        </div>
      )}

      {showGuideAssistant && (
        <div className={styles.assistantPanel}>
          <UserGuideAssistant
            isOpen={showGuideAssistant}
            onClose={handleCloseGuide}
            hideFloatingButton={true}
          />
        </div>
      )}

      <style jsx>{`
        @keyframes gentleBounce {
          0%, 20%, 50%, 80%, 100% {
            transform: translateY(0) scale(1);
          }
          40% {
            transform: translateY(-3px) scale(1.02);
          }
          60% {
            transform: translateY(-1px) scale(1.01);
          }
        }
      `}</style>
    </div>
  );
}