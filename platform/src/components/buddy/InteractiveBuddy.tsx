"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useBuddy } from "./BuddyContext";
import styles from "./InteractiveBuddy.module.css";

interface InteractiveBuddyProps {
  className?: string;
}

export function InteractiveBuddy({ className }: InteractiveBuddyProps) {
  const { state, setMood, setMessage, setTyping, setCurrentStep, setHighlight } = useBuddy();
  const [showBubble, setShowBubble] = useState(false);
  const [displayedMessage, setDisplayedMessage] = useState("");
  const [typewriterIndex, setTypewriterIndex] = useState(0);

  // Performance optimization: Check if reduced motion is preferred
  const prefersReducedMotion = useMemo(() => {
    if (typeof window !== "undefined") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  }, []);

  // Performance optimization: Throttle position updates for slower devices
  const isSlowerDevice = useMemo(() => {
    if (typeof navigator !== "undefined") {
      // Basic heuristic for device performance based on hardware concurrency and memory
      const cores = navigator.hardwareConcurrency || 4;
      const memory = (navigator as any).deviceMemory || 4;
      return cores < 4 || memory < 4;
    }
    return false;
  }, []);

  // Typewriter effect for messages (optimized for performance)
  useEffect(() => {
    if (state.isTyping && typewriterIndex < state.message.length) {
      // Adjust typing speed based on device performance and user preferences
      const typingSpeed = prefersReducedMotion ? 20 : isSlowerDevice ? 80 : 50;

      const timer = setTimeout(() => {
        setDisplayedMessage(state.message.slice(0, typewriterIndex + 1));
        setTypewriterIndex(typewriterIndex + 1);
      }, typingSpeed);

      return () => clearTimeout(timer);
    } else if (state.isTyping && typewriterIndex >= state.message.length) {
      // Finished typing
      setTyping(false);
      setTimeout(() => setShowBubble(false), prefersReducedMotion ? 2000 : 3000);
    } else if (!state.isTyping && state.message !== displayedMessage) {
      // New message arrived, start typing (or skip animation if reduced motion)
      if (prefersReducedMotion) {
        setDisplayedMessage(state.message);
        setShowBubble(true);
        setTimeout(() => setShowBubble(false), 2000);
      } else {
        setDisplayedMessage("");
        setTypewriterIndex(0);
        setTyping(true);
        setShowBubble(true);
      }
    }
  }, [state.isTyping, state.message, typewriterIndex, displayedMessage, setTyping, prefersReducedMotion, isSlowerDevice]);

  // Show bubble when message changes
  useEffect(() => {
    if (state.message && !state.isTyping && prefersReducedMotion) {
      setShowBubble(true);
      setDisplayedMessage(state.message);
      setTimeout(() => setShowBubble(false), 2000);
    } else if (state.message && !state.isTyping) {
      setShowBubble(true);
      setDisplayedMessage(state.message);
      setTimeout(() => setShowBubble(false), 4000);
    }
  }, [state.message, state.isTyping, prefersReducedMotion]);

  const handleBuddyClick = useCallback(() => {
    if (state.currentStep) {
      const currentStepData = state.steps.find(step => step.id === state.currentStep);
      if (currentStepData) {
        setMessage(`Let me guide you through: ${currentStepData.title}. ${currentStepData.description}`);
        setMood("pointing");
        // Highlight the target element
        if (currentStepData.targetElement) {
          setHighlight(currentStepData.targetElement);
          // Remove highlight after 5 seconds
          setTimeout(() => setHighlight(null), 5000);
        }
      }
    } else if (state.steps.length > 0 && !state.isGraduated) {
      // Start the first incomplete step
      const nextStep = state.steps.find(step => !step.completed);
      if (nextStep) {
        setCurrentStep(nextStep.id);
        setMessage(`Let's start with: ${nextStep.title}. ${nextStep.description}`);
        setMood("excited");
        if (nextStep.targetElement) {
          setHighlight(nextStep.targetElement);
          setTimeout(() => setHighlight(null), 5000);
        }
      }
    } else {
      setMessage("Hi! I'm here to help you learn SkillOS. What would you like to know?");
      setMood("excited");
    }
  }, [state.currentStep, state.steps, state.isGraduated, setMessage, setMood, setCurrentStep, setHighlight]);

  if (!state.isVisible) {
    return null;
  }

  return (
    <div
      className={`${styles.buddyContainer} ${state.isVisible ? styles["buddyContainer--visible"] : styles["buddyContainer--hidden"]
        } ${className || ""} ${prefersReducedMotion ? styles["buddyContainer--reduced-motion"] : ""} ${isSlowerDevice ? styles["buddyContainer--slower-device"] : ""}`}
      style={{
        left: `${state.buddyPosition.x}%`,
        top: `${state.buddyPosition.y}%`,
        transform: "translate(-50%, -50%)"
      }}
    >
      {/* Speech Bubble */}
      <div
        className={`${styles.speechBubble} ${showBubble ? styles["speechBubble--visible"] : ""
          }`}
      >
        <div className={styles.bubbleContent}>
          {displayedMessage}
          {state.isTyping && !prefersReducedMotion && (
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

        {/* Confetti for celebration (skip on slower devices or reduced motion) */}
        {state.buddyMood === "celebrating" && !prefersReducedMotion && !isSlowerDevice && (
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