"use client";

import { useState, useEffect, useRef } from "react";
import { X, CheckCircle, Circle, ArrowRight, Sparkle, PaperPlaneTilt } from "@phosphor-icons/react";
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

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: `user_${Date.now()}`,
      role: "user",
      content: input.trim()
    };

    setMessages(prev => [...prev, userMessage]);
    const userQuery = input.trim();
    setInput("");
    setIsLoading(true);

    try {
      // Call the actual API endpoint
      const response = await fetch("/api/skillos-assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: userQuery,
          history: messages.slice(-4), // Last 4 messages for context
          pageContext: {
            path: window.location.pathname
          },
          onboardingState: {
            apiKeyCreated: state.steps.find(s => s.id === "api-keys")?.completed || false,
            registryOpened: state.steps.find(s => s.id === "explore-skills")?.completed || false,
            skillActivated: state.steps.find(s => s.id === "first-skill")?.completed || false,
            isFirstVisit: state.steps.filter(s => s.completed).length === 0
          }
        })
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();

      const assistantResponse: ChatMessage = {
        id: `assistant_${Date.now()}`,
        role: "assistant",
        content: data.answer || "I'm here to help! Ask me anything about SkillOS."
      };

      setMessages(prev => [...prev, assistantResponse]);
    } catch (error) {
      console.error("Assistant API error:", error);

      // Fallback response if API fails
      const fallbackResponse: ChatMessage = {
        id: `assistant_${Date.now()}`,
        role: "assistant",
        content: "I'm having trouble connecting right now. In the meantime, you can explore the steps below or ask me another question!"
      };

      setMessages(prev => [...prev, fallbackResponse]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMarkComplete = (stepId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    completeStep(stepId);
    setMood("celebrating");

    setMessages(prev => [...prev, {
      id: `complete_${Date.now()}`,
      role: "assistant",
      content: "🎉 Awesome! Step completed! Keep up the great work!"
    }]);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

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
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.headerTitleRow}>
            <Sparkle size={17} style={{ color: "var(--accent)" }} />
            <span id="skillos-assistant-header-title" className={styles.headerTitle}>
              SkillOS Assistant
            </span>
            <span className={`${styles.statusBadge} ${styles.statusReady}`}>
              ● {state.competencyLevel.toFixed(0)}%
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

      {/* Chat Body */}
      <div className={styles.chatBody}>
        {/* Messages */}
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

        {/* Onboarding Steps - Always Visible and Clickable */}
        <div style={{ marginTop: "var(--space-4)", marginBottom: "var(--space-20)" }}>
          <h3 style={{
            fontSize: "var(--text-sm)",
            fontWeight: 600,
            marginBottom: "var(--space-3)",
            color: "var(--text-secondary)"
          }}>
            Your Onboarding Journey
          </h3>

          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            {state.steps.map((step) => {
              const targetRoute = stepRoutes[step.id] || "/dashboard";
              const isCompleted = step.completed;

              return (
                <div
                  key={step.id}
                  style={{
                    padding: "var(--space-3)",
                    background: isCompleted
                      ? "rgba(34, 197, 94, 0.1)"
                      : "var(--surface-secondary)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid",
                    borderColor: isCompleted
                      ? "rgba(34, 197, 94, 0.3)"
                      : "var(--border-secondary)",
                    transition: "all 0.2s ease"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-2)" }}>
                    {/* Status Icon */}
                    {isCompleted ? (
                      <CheckCircle size={20} weight="fill" style={{ color: "var(--success)", flexShrink: 0, marginTop: 2 }} />
                    ) : (
                      <Circle size={20} weight="regular" style={{ color: "var(--text-tertiary)", flexShrink: 0, marginTop: 2 }} />
                    )}

                    {/* Step Content */}
                    <div style={{ flex: 1 }}>
                      <div style={{
                        fontSize: "var(--text-sm)",
                        fontWeight: 600,
                        marginBottom: "var(--space-1)",
                        color: isCompleted ? "var(--text-secondary)" : "var(--text-primary)",
                        textDecoration: isCompleted ? "line-through" : "none"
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

                      {/* Action Buttons */}
                      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                        {/* Navigate Link - Always Available */}
                        <Link
                          href={targetRoute}
                          onClick={() => {
                            setCurrentStep(step.id);
                            setMessages(prev => [...prev, {
                              id: `nav_${Date.now()}`,
                              role: "assistant",
                              content: `Opening **${step.title}**. Good luck!`
                            }]);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "var(--space-1)",
                            padding: "var(--space-1) var(--space-2)",
                            fontSize: "var(--text-xs)",
                            fontWeight: 500,
                            color: "var(--accent)",
                            background: "var(--surface-primary)",
                            border: "1px solid var(--accent)",
                            borderRadius: "var(--radius-sm)",
                            textDecoration: "none",
                            transition: "all 0.2s ease"
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "var(--accent)";
                            e.currentTarget.style.color = "white";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "var(--surface-primary)";
                            e.currentTarget.style.color = "var(--accent)";
                          }}
                        >
                          Go to step
                          <ArrowRight size={12} />
                        </Link>

                        {/* Mark Complete Button - Only if Not Completed */}
                        {!isCompleted && (
                          <button
                            onClick={(e) => handleMarkComplete(step.id, e)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "var(--space-1)",
                              padding: "var(--space-1) var(--space-2)",
                              fontSize: "var(--text-xs)",
                              fontWeight: 500,
                              color: "var(--success)",
                              background: "var(--surface-primary)",
                              border: "1px solid var(--success)",
                              borderRadius: "var(--radius-sm)",
                              cursor: "pointer",
                              transition: "all 0.2s ease"
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = "var(--success)";
                              e.currentTarget.style.color = "white";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = "var(--surface-primary)";
                              e.currentTarget.style.color = "var(--success)";
                            }}
                          >
                            <CheckCircle size={12} />
                            Mark complete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Graduation Message */}
          {state.isGraduated && (
            <div style={{
              marginTop: "var(--space-4)",
              padding: "var(--space-4)",
              background: "linear-gradient(135deg, rgba(34, 197, 94, 0.1) 0%, var(--surface-secondary) 100%)",
              borderRadius: "var(--radius-lg)",
              border: "1px solid rgba(34, 197, 94, 0.3)",
              textAlign: "center"
            }}>
              <div style={{ fontSize: "2rem", marginBottom: "var(--space-2)" }}>🎉</div>
              <div style={{ fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-1)", color: "var(--text-primary)" }}>
                Congratulations!
              </div>
              <div style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                You've completed the onboarding. You're ready to use SkillOS!
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input Area - Fixed at Bottom */}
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
