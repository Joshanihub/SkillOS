"use client";

import { useState, useEffect } from "react";
import { X, GraduationCap, Robot, Confetti } from "@phosphor-icons/react";
import { useBuddy } from "./BuddyContext";
import styles from "./BuddyProgressBar.module.css";

interface BuddyProgressBarProps {
  onClose?: () => void;
  className?: string;
}

const MILESTONE_THRESHOLDS = [25, 50, 75, 100];

export function BuddyProgressBar({ onClose, className }: BuddyProgressBarProps) {
  const { state } = useBuddy();
  const [isVisible, setIsVisible] = useState(true);
  const [showCelebration, setShowCelebration] = useState(false);
  const [previousLevel, setPreviousLevel] = useState(0);

  // Handle celebration animation when reaching milestones
  useEffect(() => {
    const currentMilestone = MILESTONE_THRESHOLDS.find(threshold =>
      state.competencyLevel >= threshold && previousLevel < threshold
    );

    if (currentMilestone) {
      setShowCelebration(true);
      setTimeout(() => setShowCelebration(false), 3000);
    }

    setPreviousLevel(state.competencyLevel);
  }, [state.competencyLevel, previousLevel]);

  const handleClose = () => {
    setIsVisible(false);
    setTimeout(() => onClose?.(), 300);
  };

  if (!isVisible) {
    return null;
  }

  const completedSteps = state.steps.filter(step => step.completed).length;
  const totalSteps = state.steps.length;
  const currentStepData = state.currentStep ?
    state.steps.find(step => step.id === state.currentStep) : null;

  const progressWidth = Math.min(state.competencyLevel, 100);
  const isGraduated = state.isGraduated || state.competencyLevel >= 100;

  return (
    <div
      className={`${styles.progressContainer} ${isVisible ? styles["progressContainer--visible"] : ""
        } ${isGraduated ? styles["progressContainer--graduated"] : ""
        } ${className || ""}`}
      role="region"
      aria-label="Learning Progress"
    >
      {/* Celebration overlay */}
      {showCelebration && (
        <div
          className={`${styles.celebrationOverlay} ${styles["celebrationOverlay--active"]}`}
          aria-hidden="true"
        />
      )}

      {/* Header */}
      <div className={styles.progressHeader}>
        <div className={styles.progressTitle}>
          <div className={`${styles.progressIcon} ${isGraduated ? styles["progressIcon--graduated"] : ""}`}>
            {isGraduated ? <GraduationCap size={16} /> : <Robot size={16} />}
          </div>
          SkillOS Learning
        </div>
        <button
          className={styles.closeButton}
          onClick={handleClose}
          aria-label="Close progress bar"
          type="button"
        >
          <X size={16} />
        </button>
      </div>

      {/* Progress Level Display */}
      <div className={styles.progressLevel}>
        <div className={`${styles.competencyNumber} ${isGraduated ? styles["competencyNumber--graduated"] : ""}`}>
          {Math.round(state.competencyLevel)}%
        </div>
        <div className={styles.competencyLabel}>
          {isGraduated ? "Graduated!" : "Platform Competency"}
        </div>
        {isGraduated && (
          <div className={styles.graduationBadge}>
            <Confetti size={16} className="inline mr-1" />
            Ready to work independently!
          </div>
        )}
      </div>

      {/* Progress Bar */}
      <div className={styles.progressTrack} role="progressbar" aria-valuenow={state.competencyLevel} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`${styles.progressFill} ${isGraduated ? styles["progressFill--graduated"] : ""}`}
          style={{ width: `${progressWidth}%` }}
        />

        {/* Milestone Markers */}
        <div className={styles.milestoneMarkers} aria-hidden="true">
          {MILESTONE_THRESHOLDS.map((threshold, index) => (
            <div
              key={threshold}
              className={`${styles.milestoneMarker} ${state.competencyLevel >= threshold ?
                (isGraduated && threshold === 100 ? styles["milestoneMarker--graduated"] : styles["milestoneMarker--reached"]) :
                ""
                }`}
              style={{ left: `${threshold}%` }}
              title={`${threshold}% Milestone`}
            />
          ))}
        </div>
      </div>

      {/* Step Counter */}
      <div className={styles.stepCounter}>
        <span className={styles.stepLabel}>Steps Completed:</span>
        <span className={`${styles.stepCount} ${isGraduated ? styles["stepCount--graduated"] : ""}`}>
          {completedSteps} / {totalSteps}
        </span>
      </div>

      {/* Current Step Indicator */}
      {currentStepData && !currentStepData.completed && (
        <div className={`${styles.currentStep} ${isGraduated ? styles["currentStep--graduated"] : ""}`}>
          <div className={styles.currentStepTitle}>
            Current Step: {currentStepData.title}
          </div>
          <div className={styles.currentStepDescription}>
            {currentStepData.description}
          </div>
        </div>
      )}

      {/* Graduation Message */}
      {isGraduated && !currentStepData && (
        <div className={`${styles.currentStep} ${styles["currentStep--graduated"]}`}>
          <div className={styles.currentStepTitle}>
            <Confetti size={16} className="inline mr-1" />
            Congratulations!
          </div>
          <div className={styles.currentStepDescription}>
            You've mastered SkillOS! You can now use the platform independently.
          </div>
        </div>
      )}
    </div>
  );
}