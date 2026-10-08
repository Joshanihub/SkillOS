"use client";

import { useState, useEffect, useRef } from "react";
import { X, CheckCircle, ArrowRight, Sparkle, PaperPlaneTilt } from "@phosphor-icons/react";
import Link from "next/link";
import { useBuddy } from "./buddy/BuddyContext";
import styles from "./UserGuideAssistant.module.css";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface SkillOSAssistantProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SkillOSAssistant({ isOpen, onClose }: SkillOSAssistantProps) {
  const { state, setCurrentStep, completeStep, setMood } = useBuddy();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && messages.length === 0) {
      setMessages([{
        id: "welcome",
        role: "assistant",
        content: "👋 Hi! I'm your SkillOS Assistant. I can help you with onboarding, guide you through the platform, or answer any questions. What would you like to know?"
      }]);
    }
  }, [isOpen, messages.length]);

  const generateResponse = (userInput: string): string => {
    const lower = userInput.toLowerCase();

    if (lower.includes("step") || lower.includes("next") || lower.includes("start")) {
      const nextStep = state.steps.find(s => !s.completed);
      if (nextStep) {
        return `Let's work on the next step: **${nextStep.title}**. ${nextStep.description}. Click on the card below to get started!`;
      }
      return "Great job! You've completed all the onboarding steps. 🎉";
    }

    if (lower.includes("progress") || lower.includes("how am i doing")) {
      return `You're doing great! You're ${state.competencyLevel.toFixed(0)}% through the onboarding. ${state.steps.filter(s => s.completed).length} out of ${state.steps.length} steps completed.`;
    }

    if (lower.includes("help") || lower.includes("what can you do")) {
      return "I can help you with:\n• Guiding you through onboarding steps\n• Answering questions about SkillOS\n• Tracking your progress\n• Providing tips and best practices\n\nJust ask me anything!";
    }

    if (lower.includes("api") || lower.includes("key")) {
      return "To create an API key, go to the API Keys section in your dashboard. Click the 'API Keys' card below to navigate there!";
    }

    if (lower.includes("skill")) {
      return "Skills are specialized capabilities you can activate for your AI. Click the 'Browse Available Skills' card below to explore our registry!";
    }

    return "That's a great question! I'm here to help you navigate SkillOS. You can ask me about onboarding steps, features, or how to use the platform. What would you like to know more about?";
  };

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: `user_${Date.now()}`,
      role: "user",
      content: input.trim()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    const assistantResponse: ChatMessage = {
      id: `assistant_${Date.now()}`,
      role: "assistant",
      content: generateResponse(userMessage.content)
    };

    setTimeout(() => {
      setMessages(prev => [...prev, assistantResponse]);
      setIsLoading(false);
    }, 500);
  };

  const handleStepClick = (stepId: string) => {
    const step = state.steps.find(s => s.id === stepId);
    if (step && !step.completed) {
      setCurrentStep(stepId);
      setMessages(prev => [...prev, {
        id: `assistant_step_${Date.now()}`,
        role: "assistant",
        content: `Great! Opening **${step.title}**. I'll guide you through it!`
      }]);
      setMood("pointing");
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Map step IDs to actual routes
  const stepRoutes: Record<string, string> = {
    "welcome": "/dashboard",
    "explore-skills": "/skills",
    "api-keys": "/dashboard/api-keys",
    "first-skill": "/skills",
    "advanced-features": "/dashboard/workflow-drafts"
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
            Interactive onboarding & guidance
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

      <div className={styles.chatBody}>
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`${styles.messageContainer} ${msg.role === "user" ? styles.userContainer : styles.assistantContainer
              }`}
          >
            <div className={`${styles.messageBubble} ${msg.role === "user" ? styles.userBubble : styles.assistantBubble
              }`}>
              {msg.content}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className={`${styles.messageContainer} ${styles.assistantContainer}`}>
            <div className={`${styles.messageBubble} ${styles.assistantBubble}`}>
              <span className={styles.streamingCursor} aria-hidden="true" />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />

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
            {state.steps.map((step) => {
              const targetRoute = stepRoutes[step.id] || "/dashboard";

              return step.completed ? (
                <div
                  key={step.id}
                  style={{
                    padding: "var(--space-3)",
                    background: "var(--surface-success)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border-success)",
                    opacity: 0.7
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-2)" }}>
                    <CheckCircle size={20} weight="fill" style={{ color: "var(--success)", flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{
                        fontSize: "var(--text-sm)",
                        fontWeight: 600,
                        color: "var(--text-tertiary)",
                        textDecoration: "line-through"
                      }}>
                        {step.title}
                      </div>
                      <div style={{
                        fontSize: "var(--text-xs)",
                        color: "var(--text-secondary)"
                      }}>
                        Completed ✓
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <Link
                  key={step.id}
                  href={targetRoute}
                  onClick={() => {
                    handleStepClick(step.id);
                    setTimeout(() => {
                      if (step.id !== "welcome") {
                        onClose();
                      }
                    }, 300);
                  }}
                  style={{
                    display: "block",
                    padding: "var(--space-3)",
                    background: step.id === state.currentStep
                      ? "var(--surface-warning)"
                      : "var(--surface-secondary)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid",
                    borderColor: step.id === state.currentStep
                      ? "var(--border-warning)"
                      : "var(--border-secondary)",
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                    textDecoration: "none"
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-2px)";
                    e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.1)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = "none";
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-2)" }}>
                    <div style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      border: "2px solid var(--accent)",
                      flexShrink: 0,
                      background: step.id === state.currentStep ? "var(--accent)" : "transparent"
                    }} />
                    <div style={{ flex: 1 }}>
                      <div style={{
                        fontSize: "var(--text-sm)",
                        fontWeight: 600,
                        marginBottom: "var(--space-1)",
                        color: "var(--text-primary)"
                      }}>
                        {step.title}
                      </div>
                      <div style={{
                        fontSize: "var(--text-xs)",
                        color: "var(--text-secondary)",
                        marginBottom: "var(--space-2)"
                      }}>
                        {step.description}
                      </div>
                      <div style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "var(--space-1)",
                        fontSize: "var(--text-xs)",
                        color: "var(--accent)",
                        fontWeight: 500
                      }}>
                        Go to this step
                        <ArrowRight size={12} />
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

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

      <div className={styles.inputArea}>
        <input
          ref={inputRef}
          type="text"
          className={styles.inputField}
          placeholder="Ask me anything about SkillOS..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyPress}
          disabled={isLoading}
        />
        <button
          type="button"
          className={styles.sendButton}
          onClick={handleSendMessage}
          disabled={!input.trim() || isLoading}
          aria-label="Send message"
        >
          <PaperPlaneTilt size={16} weight="fill" />
        </button>
      </div>
    </div>
  );
}
