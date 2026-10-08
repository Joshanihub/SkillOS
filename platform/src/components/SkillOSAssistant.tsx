"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { X, CheckCircle, ArrowRight, Sparkle } from "@phosphor-icons/react";
import Link from "next/link";
import { useBuddy } from "./buddy/BuddyContext";
import styles from "./UserGuideAssistant.module.css"; // Reuse the same styles

interface SkillOSAssistantProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SkillOSAssistant({ isOpen, onClose }: SkillOSAssistantProps) {
  const { state, setCurrentStep, completeStep, setMessage, setMood } = useBuddy();
  const [displayedMessage, setDisplayedMessage] = useState("");
  const [typewriterIndex, setTypewriterIndex] = useState(0);
  const [isTyping, setIsTyping] = useState(false);

  // Typewriter effect for messages
  useEffect(() => {
    if (isTyping && typewriterIndex < state.message.length) {
      const timer = setTimeout(() => {
        setDisplayedMessage(state.message.slice(0, typewriterIndex + 1));
        setTypewriterIndex(typewriterIndex + 1);
      }, 30);
      return () => clearTimeout(timer);
    } else if (isTyping && typewriterIndex >= state.message.length) {
      setIsTyping(false);
    }
  }, [isTyping, state.message, typewriterIndex]);

  // Start typewriter when message changes
  useEffect(() => {
    if (state.message && state.message !== displayedMessage) {
      setDisplayedMessage("");
      setTypewriterIndex(0);
      setIsTyping(true);
    }
  }, [state.message]);

  // Initialize with welcome message
  useEffect(() => {
    if (isOpen && !displayedMessage) {
      setMessage("👋 Hi! I'm your SkillOS Assistant. I'll help you get started with the platform step by step.");
      setMood("excited");
    }
  }, [isOpen, displayedMessage, setMessage, setMood]);

  const handleStepClick = (stepId: string) => {
    const step = state.steps.find(s => s.id === stepId);
    if (step && !step.completed) {
      setCurrentStep(stepId);
      setMessage(`Let's work on: ${step.title}. ${step.description}`);
      setMood("pointing");
    }
  };

  const handleCompleteStep = (stepId: string) => {
    completeStep(stepId);
    setMessage("🎉 Great job! You completed that step!");
    setMood("celebrating");
  };

  if (!isOpen) return null;

  return (
    <div
      id="skillos-assistant-dialog"
      className={styles.drawer}
      role="dialog"
      aria-modal="true"
      aria-labelledby="skillos-assistant-header-title"
    >
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.headerTitleRow}>
            <Sparkle size={17} style={{ color: "var(--accent)" }} />
            <span id="skillos-assistant-header-title" className={styles.headerTitle}>
              SkillOS Assistant
            </span>
            <span className={`${styles.statusBadge} ${styles.statusReady}`}>
              ● {state.isGraduated ? "Graduated!" : `${state.competencyLevel.toFixed(0)}% Complete`}
            </span>
          </div>
          <div className={styles.headerSubtitle}>
            Interactive onboarding & step-by-step guidance
          </div>
        </div>

        <div className={styles.headerControls}>
          <button
            type="button"
            className={styles.controlButton}
            onClick={onClose}
            aria-label="Close Assistant"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Content Body */}
      <div className={styles.chatBody}>
        {/* Current Message with Typewriter Effect */}
        <div className={`${styles.messageContainer} ${styles.assistantContainer}`}>
          <div className={`${styles.messageBubble} ${styles.assistantBubble}`}>
            {displayedMessage}
            {isTyping && <span className={styles.streamingCursor} aria-hidden="true" />}
          </div>
        </div>

        {/* Onboarding Steps */}
        <div style={{ marginTop: "var(--space-4)" }}>
          <h3 style={{ 
            fontSize: "var(--text-sm)", 
            fontWeight: 600, 
            marginBottom: "var(--space-3)",
            color: "var(--text-secondary)"
          }}>
            Your Onboarding Journey
          </h3>
          
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            {state.steps.map((step) => (
              <div
                key={step.id}
                style={{
                  padding: "var(--space-3)",
                  background: step.completed 
                    ? "var(--surface-success)" 
                    : step.id === state.currentStep
                    ? "var(--surface-warning)"
                    : "var(--surface-secondary)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid",
                  borderColor: step.completed
                    ? "var(--border-success)"
                    : step.id === state.currentStep
                    ? "var(--border-warning)"
                    : "var(--border-secondary)",
                  cursor: step.completed ? "default" : "pointer",
                  transition: "all 0.2s ease"
                }}
                onClick={() => !step.completed && handleStepClick(step.id)}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-2)" }}>
                  {step.completed ? (
                    <CheckCircle size={20} weight="fill" style={{ color: "var(--success)", flexShrink: 0 }} />
                  ) : (
                    <div style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      border: "2px solid var(--border-tertiary)",
                      flexShrink: 0
                    }} />
                  )}
                  <div style={{ flex: 1 }}>
                    <div style={{ 
                      fontSize: "var(--text-sm)", 
                      fontWeight: 600,
                      marginBottom: "var(--space-1)",
                      color: step.completed ? "var(--text-tertiary)" : "var(--text-primary)"
                    }}>
                      {step.title}
                    </div>
                    <div style={{ 
                      fontSize: "var(--text-xs)", 
                      color: "var(--text-secondary)"
                    }}>
                      {step.description}
                    </div>
                    {step.targetElement && !step.completed && (
                      <Link
                        href="#"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleCompleteStep(step.id);
                        }}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "var(--space-1)",
                          marginTop: "var(--space-2)",
                          fontSize: "var(--text-xs)",
                          color: "var(--accent)",
                          textDecoration: "none"
                        }}
                      >
                        Mark as complete
                        <ArrowRight size={12} />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Graduation Message */}
        {state.isGraduated && (
          <div style={{
            marginTop: "var(--space-4)",
            padding: "var(--space-4)",
            background: "linear-gradient(135deg, var(--surface-success) 0%, var(--surface-secondary) 100%)",
            borderRadius: "var(--radius-lg)",
            textAlign: "center"
          }}>
            <div style={{ fontSize: "2rem", marginBottom: "var(--space-2)" }}>🎉</div>
            <div style={{ fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-1)" }}>
              Congratulations!
            </div>
            <div style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
              You've completed the onboarding journey. You're ready to use SkillOS!
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
