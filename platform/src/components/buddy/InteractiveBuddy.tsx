"use client";

import { useEffect, useState, useCallback } from "react";
import { useBuddy } from "./BuddyContext";
import styles from "./InteractiveBuddy.module.css";

interface InteractiveBuddyProps {
  className?: string;
}

export function InteractiveBuddy({ className }: InteractiveBuddyProps) {
  const { state, setMood, setMessage, setTyping } = useBuddy();
  const [showBubble, setShowBubble] = useState(false);
  const [displayedMessage, setDisplayedMessage] = useState("");
  const [typewriterIndex, setTypewriterIndex] = useState(0);

  // Typewriter effect for messages
  useEffect(() => {
    if (state.isTyping && typewriterIndex < state.message.length) {
      const timer = setTimeout(() => {
        setDisplayedMessage(state.message.slice(0, typewriterIndex + 1));
        setTypewriterIndex(typewriterIndex + 1);
      }, 50); // Typing speed

      return () => clearTimeout(timer);
    } else if (state.isTyping && typewriterIndex >= state.message.length) {
      // Finished typing
      setTyping(false);
      setTimeout(() => setShowBubble(false), 3000); // Hide bubble after 3 seconds
    } else if (!state.isTyping && state.message !== displayedMessage) {
      // New message arrived, start typing
      setDisplayedMessage("");
      setTypewriterIndex(0);
      setTyping(true);
      setShowBubble(true);
    }
  }, [state.isTyping, state.message, typewriterIndex, displayedMessage, setTyping]);

  // Show bubble when message changes
  useEffect(() => {
    if (state.message && !state.isTyping) {
      setShowBubble(true);
      setDisplayedMessage(state.message);
      setTimeout(() => setShowBubble(false), 4000);
    }
  }, [state.message, state.isTyping]);

  const handleBuddyClick = useCallback(() => {
    if (state.currentStep) {
      const currentStepData = state.steps.find(step => step.id === state.currentStep);
      if (currentStepData) {
        setMessage(`Let me help you with: ${currentStepData.title}`);
        setMood("supportive");
      }
    } else {
      setMessage("Hi! I'm here to help you learn SkillOS. What would you like to know?");
      setMood("excited");
    }
  }, [state.currentStep, state.steps, setMessage, setMood]);

  if (!state.isVisible) {
    return null;
  }

  return (
    <div
      className={`${styles.buddyContainer} ${
        state.isVisible ? styles["buddyContainer--visible"] : styles["buddyContainer--hidden"]
      } ${className || ""}`}
      style={{
        left: `${state.buddyPosition.x}%`,
        top: `${state.buddyPosition.y}%`,
        transform: "translate(-50%, -50%)"
      }}
    >
      {/* Speech Bubble */}
      <div
        className={`${styles.speechBubble} ${
          showBubble ? styles["speechBubble--visible"] : ""
        }`}
      >
        <div className={styles.bubbleContent}>
          {displayedMessage}
          {state.isTyping && (
            <span className={styles.typewriterCursor} aria-hidden="true" />
          )}
        </div>
      </div>

      {/* Buddy Character */}
      <div
        className={`${styles.buddyCharacter} ${styles[`buddyCharacter--${state.buddyMood}`]}`}
        onClick={handleBuddyClick}
        role="button"
        tabIndex={0}
        aria-label="SkillOS Interactive Buddy - Click for help"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleBuddyClick();
          }
        }}
      >
        <div className={styles.buddyFace}>
          {/* Eyes */}
          <div className={styles.buddyEyes}>
            <div className={styles.buddyEye} />
            <div className={styles.buddyEye} />
          </div>

          {/* Mouth */}
          <div className={styles.buddyMouth} />

          {/* Pointing Arrow (only visible in pointing mood) */}
          {state.buddyMood === "pointing" && (
            <div className={styles.pointingArrow} aria-hidden="true" />
          )}

          {/* Thinking Dots (only visible in thinking mood) */}
          {state.buddyMood === "thinking" && (
            <div className={styles.thinkingDots} aria-hidden="true">
              <div className={styles.thinkingDot} />
              <div className={styles.thinkingDot} />
              <div className={styles.thinkingDot} />
            </div>
          )}
        </div>

        {/* Confetti for celebration */}
        {state.buddyMood === "celebrating" && (
          <div className={styles.confettiContainer} aria-hidden="true">
            <div className={`${styles.confettiParticle} ${styles["confettiParticle--1"]}`} />
            <div className={`${styles.confettiParticle} ${styles["confettiParticle--2"]}`} />
            <div className={`${styles.confettiParticle} ${styles["confettiParticle--3"]}`} />
            <div className={`${styles.confettiParticle} ${styles["confettiParticle--4"]}`} />
          </div>
        )}
      </div>
    </div>
  );
}