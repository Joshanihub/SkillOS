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
  epistemicStatus?: "verified" | "contextual" | "celebration";
  actions?: Array<{
    id: string;
    label: string;
    url?: string;
  }>;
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
  const [shouldAutoScroll, setShouldAutoScroll] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Ready");
  const [activeStreamingId, setActiveStreamingId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    // Only auto-scroll when explicitly enabled (after user interaction)
    if (shouldAutoScroll && messages.length > 0) {
      console.log('[SkillOS Assistant] Auto-scrolling to bottom');
      scrollToBottom();
      setShouldAutoScroll(false);
    }
  }, [messages, shouldAutoScroll]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && messages.length === 0) {
      // Add welcome message but don't trigger scroll
      console.log('[SkillOS Assistant] Adding welcome message, scroll disabled');
      setMessages([{
        id: "welcome",
        role: "assistant",
        content: "👋 Hi! I'm your SkillOS Assistant. I can help you with onboarding, guide you through the platform, or answer any questions. What would you like to know?"
      }]);
      // Explicitly set shouldAutoScroll to false for welcome message
      setShouldAutoScroll(false);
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
    setShouldAutoScroll(true); // Enable scroll for user message
    const userQuery = input.trim();
    setInput("");
    setIsLoading(true);
    setStatusMessage("Thinking about your question...");

    // Create placeholder for assistant response with streaming
    const assistantMsgId = `assistant_${Date.now()}`;
    setActiveStreamingId(assistantMsgId);

    try {
      setStatusMessage("Searching SkillOS knowledge...");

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

      setStatusMessage("Writing response...");
      const data = await response.json();

      const assistantResponse: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: data.answer || "I'm here to help! Ask me anything about SkillOS.",
        epistemicStatus: data.epistemicStatus || "verified"
      };

      setMessages(prev => [...prev, assistantResponse]);
      setShouldAutoScroll(true); // Enable scroll for assistant response
    } catch (error) {
      console.error("Assistant API error:", error);

      // Fallback response if API fails
      const fallbackResponse: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: "I'm having trouble connecting right now. In the meantime, you can explore the steps below or ask me another question!",
        epistemicStatus: "contextual"
      };

      setMessages(prev => [...prev, fallbackResponse]);
      setShouldAutoScroll(true); // Enable scroll for fallback response
    } finally {
      setIsLoading(false);
      setActiveStreamingId(null);
      setStatusMessage("Ready");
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
      content: "🎉 Awesome! Step completed! Keep up the great work!",
      epistemicStatus: "celebration"
    }]);
    setShouldAutoScroll(true); // Enable scroll for completion message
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

      {/* Unified Scroll Container */}
      <div className={styles.scrollContainer}>
        {/* Onboarding Checklist Section */}
        <div className={styles.checklistSection}>
          <div className={styles.checklistHeader}>
            <h3 className={styles.checklistTitle}>Your Onboarding Journey</h3>
            <span className={styles.checklistProgress}>
              {state.steps.filter(s => s.completed).length} / {state.steps.length}
            </span>
          </div>

          <div className={styles.checklistCards}>
            {state.steps.map((step) => {
              const targetRoute = stepRoutes[step.id] || "/dashboard";
              const isCompleted = step.completed;

              return (
                <div
                  key={step.id}
                  className={`${styles.stepCard} ${isCompleted ? styles.stepCardCompleted : ""}`}
                >
                  <div className={styles.stepCardContent}>
                    {/* Status Icon */}
                    {isCompleted ? (
                      <CheckCircle size={20} weight="fill" className={styles.stepIconCompleted} />
                    ) : (
                      <Circle size={20} weight="regular" className={styles.stepIconPending} />
                    )}

                    {/* Step Content */}
                    <div className={styles.stepTextContent}>
                      <div className={`${styles.stepTitle} ${isCompleted ? styles.stepTitleCompleted : ""}`}>
                        {step.title}
                      </div>
                      <div className={styles.stepDescription}>
                        {step.description}
                      </div>

                      {/* Action Buttons */}
                      <div className={styles.stepActions}>
                        <Link
                          href={targetRoute}
                          onClick={() => {
                            setCurrentStep(step.id);
                            setMessages(prev => [...prev, {
                              id: `nav_${Date.now()}`,
                              role: "assistant",
                              content: `Opening **${step.title}**. Good luck!`
                            }]);
                            setShouldAutoScroll(true); // Enable scroll for navigation message
                          }}
                          className={styles.stepActionLink}
                        >
                          Go to step
                          <ArrowRight size={12} />
                        </Link>

                        {!isCompleted && (
                          <button
                            onClick={(e) => handleMarkComplete(step.id, e)}
                            className={styles.stepActionComplete}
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
            <div className={styles.graduationBanner}>
              <div className={styles.graduationEmoji}>🎉</div>
              <div className={styles.graduationTitle}>Congratulations!</div>
              <div className={styles.graduationText}>
                You've completed the onboarding. You're ready to use SkillOS!
              </div>
            </div>
          )}
        </div>

        {/* Chat Section Divider */}
        <div className={styles.chatDivider}>
          <span className={styles.chatDividerText}>Chat with Assistant</span>
        </div>

        {/* Chat Messages - Flows Naturally Below Checklist */}
        <div className={styles.chatSection}>
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`${styles.messageContainer} ${msg.role === "user" ? styles.userContainer : styles.assistantContainer}`}
            >
              {/* Epistemic Status Badge for Assistant Messages */}
              {msg.role === "assistant" && msg.epistemicStatus && (
                <div className={styles.provenanceChip}>
                  {msg.epistemicStatus === "verified" && (
                    <>
                      <CheckCircle size={11} weight="fill" style={{ color: "var(--accent)" }} />
                      <span>Verified SkillOS guidance</span>
                    </>
                  )}
                  {msg.epistemicStatus === "celebration" && (
                    <>
                      <CheckCircle size={11} weight="fill" style={{ color: "var(--success)" }} />
                      <span>Progress update</span>
                    </>
                  )}
                  {msg.epistemicStatus === "contextual" && (
                    <>
                      <Sparkle size={11} style={{ color: "var(--text-tertiary)" }} />
                      <span>Contextual help</span>
                    </>
                  )}
                </div>
              )}

              <div className={`${styles.messageBubble} ${msg.role === "user" ? styles.userBubble : styles.assistantBubble}`}>
                {msg.content}
                {msg.id === activeStreamingId && (
                  <span className={styles.streamingCursor} aria-hidden="true" />
                )}
              </div>
            </div>
          ))}

          {/* Activity Indicator - Shows while loading */}
          {isLoading && (
            <div className={`${styles.messageContainer} ${styles.assistantContainer}`}>
              <div className={styles.activityIndicator} role="status">
                <div className={styles.activityOrb} />
                <div className={styles.activityDots}>
                  <span className={styles.statusDot} />
                  <span className={styles.statusDot} />
                  <span className={styles.statusDot} />
                </div>
                <span className={styles.activityText}>{statusMessage}</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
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
