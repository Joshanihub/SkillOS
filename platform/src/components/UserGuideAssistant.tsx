"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Sparkle,
  PaperPlaneTilt,
  X,
  ArrowSquareOut,
  Copy,
  CheckCircle,
  ThumbsUp,
  ThumbsDown,
  Lifebuoy,
  Warning,
  ArrowCounterClockwise,
  ArrowRight,
} from "@phosphor-icons/react";
import { submitUserGuideFeedback } from "@/lib/user-guide-feedback-client";
import styles from "./UserGuideAssistant.module.css";

export type AssistantStatus =
  | "idle"
  | "submitting"
  | "retrieving"
  | "generating"
  | "streaming"
  | "complete"
  | "error";

interface AssistantActionCard {
  id: string;
  type: "copy_blueprint" | "link" | "support_escalate" | "stuck_recovery";
  label: string;
  category?: string;
  description?: string;
  targetUrl?: string;
  payload?: string;
}

interface SupportChannel {
  id: string;
  name: string;
  description: string;
  handleOrValue: string;
  actionUrl: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  epistemicStatus?:
  | "verified_knowledge"
  | "found_in_registry"
  | "attempted_action"
  | "unverified"
  | "needs_human_support";
  actions?: AssistantActionCard[];
  feedbackGiven?: boolean;
}

interface UserGuideAssistantProps {
  isOpen?: boolean;
  onClose?: () => void;
  hideFloatingButton?: boolean;
}

const INITIAL_SUGGESTIONS = [
  "How do I use a skill with my AI?",
  "Which specialist is best for contract review?",
  "How do I research with verified sources?",
  "Do I need to install anything to use SkillOS?",
];

const SUPPORT_CHANNELS: SupportChannel[] = [
  {
    id: "whatsapp",
    name: "WhatsApp Support",
    description: "Direct messaging with the SkillOS team",
    handleOrValue: "+254180952161",
    actionUrl: "https://wa.me/254180952161",
  },
  {
    id: "email",
    name: "Direct Email Desk",
    description: "Email our support desk for account & enterprise questions",
    handleOrValue: "support@founderskillos.xyz",
    actionUrl: "mailto:support@founderskillos.xyz",
  },
  {
    id: "instagram",
    name: "Official Instagram",
    description: "Direct message on Instagram",
    handleOrValue: "@skilloslabsinc",
    actionUrl: "https://instagram.com/skilloslabsinc",
  },
  {
    id: "reddit",
    name: "Reddit Community",
    description: "Ask questions and share feedback",
    handleOrValue: "u/skillOsv",
    actionUrl: "https://www.reddit.com/user/skillOsv/",
  },
];

export function UserGuideAssistant({
  isOpen: externalIsOpen,
  onClose: externalOnClose,
  hideFloatingButton = false
}: UserGuideAssistantProps = {}) {
  const pathname = usePathname();
  const [internalIsOpen, setInternalIsOpen] = useState(false);

  // Use external control if provided, otherwise use internal state
  const isOpen = externalIsOpen !== undefined ? externalIsOpen : internalIsOpen;
  const setIsOpen = externalOnClose !== undefined
    ? (value: boolean) => { if (!value) externalOnClose(); }
    : setInternalIsOpen;
  const [statusState, setStatusState] = useState<"ready" | "working" | "human">("ready");
  const [status, setStatus] = useState<AssistantStatus>("idle");
  const [statusMessage, setStatusMessage] = useState<string>("Ready");
  const [activeStreamingId, setActiveStreamingId] = useState<string | null>(null);
  const [showScrollPill, setShowScrollPill] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg_init",
      role: "assistant",
      content:
        "👋 Welcome! I'm your SkillOS Guide Assistant. I can help you choose the right specialist, copy expert blueprints into your AI tool, or guide you through any task.",
      epistemicStatus: "verified_knowledge",
    },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>(INITIAL_SUGGESTIONS);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Negative feedback follow-up state
  const [activeFeedbackMsgId, setActiveFeedbackMsgId] = useState<string | null>(null);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSubmittingMsgId, setFeedbackSubmittingMsgId] = useState<string | null>(null);
  const [feedbackErrorMsgId, setFeedbackErrorMsgId] = useState<string | null>(null);
  const feedbackSubmittingMsgIdRef = useRef<string | null>(null);
  const feedbackKeysByMessageRef = useRef(new Map<string, string>());

  // Human support escalation modal
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [handoffCopied, setHandoffCopied] = useState(false);
  const [srAnnouncement, setSrAnnouncement] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isUserNearBottomRef = useRef(true);

  // Listen for custom event to open guide from sidebar
  useEffect(() => {
    const handleOpenGuide = () => {
      setIsOpen(true);
    };

    window.addEventListener('openUserGuide', handleOpenGuide);
    return () => window.removeEventListener('openUserGuide', handleOpenGuide);
  }, []);

  // Auto-focus input when opened
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Escape key handler with hierarchical closing and focus restoration
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (showSupportModal) {
          setShowSupportModal(false);
        } else {
          setIsOpen(false);
          setTimeout(() => triggerButtonRef.current?.focus(), 50);
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, showSupportModal]);

  const handleScroll = () => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const isNearBottom = distanceFromBottom < 60;
    isUserNearBottomRef.current = isNearBottom;
    if (isNearBottom) {
      setShowScrollPill(false);
    }
  };

  const handleScrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: "smooth",
      });
      setShowScrollPill(false);
      isUserNearBottomRef.current = true;
    }
  };

  const handleClose = () => {
    setIsOpen(false);
    setTimeout(() => triggerButtonRef.current?.focus(), 50);
  };

  const handleSend = async (queryText?: string) => {
    const textToSend = (queryText || input).trim();
    if (!textToSend || isLoading) return;

    setInput("");
    const userMsgId = `usr_${Date.now()}`;
    const assistantMsgId = `asst_${Date.now()}`;
    const newMessages: ChatMessage[] = [
      ...messages,
      { id: userMsgId, role: "user", content: textToSend },
    ];
    setMessages(newMessages);
    setIsLoading(true);
    setStatus("submitting");
    setStatusMessage("Sending your question…");
    setStatusState("working");
    setActiveStreamingId(assistantMsgId);
    setSrAnnouncement("Sending question to SkillOS Assistant…");

    try {
      const res = await fetch("/api/user-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: textToSend,
          history: newMessages.map((m) => ({ role: m.role, content: m.content })),
          pageContext: { path: pathname },
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Assistant response error");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let hasCreatedBubble = false;
      let accumulatedText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const event = JSON.parse(jsonStr);
            if (event.type === "status") {
              setStatus(event.status);
              setStatusMessage(event.message);
              setSrAnnouncement(event.message);
            } else if (event.type === "chunk") {
              setStatus("streaming");
              setStatusMessage("Writing the response…");
              accumulatedText += event.text;

              if (!hasCreatedBubble) {
                hasCreatedBubble = true;
                setMessages((prev) => [
                  ...prev,
                  {
                    id: assistantMsgId,
                    role: "assistant",
                    content: accumulatedText,
                    epistemicStatus: "verified_knowledge",
                  },
                ]);
              } else {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: accumulatedText } : m
                  )
                );
              }

              if (isUserNearBottomRef.current && scrollRef.current) {
                scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
              } else {
                setShowScrollPill(true);
              }
            } else if (event.type === "complete") {
              setStatus("complete");
              setStatusState(event.epistemicStatus === "needs_human_support" ? "human" : "ready");

              if (!hasCreatedBubble) {
                hasCreatedBubble = true;
                setMessages((prev) => [
                  ...prev,
                  {
                    id: assistantMsgId,
                    role: "assistant",
                    content: event.answer || accumulatedText,
                    epistemicStatus: event.epistemicStatus,
                    actions: event.actions,
                  },
                ]);
              } else {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? {
                        ...m,
                        content: event.answer || accumulatedText,
                        epistemicStatus: event.epistemicStatus,
                        actions: event.actions,
                      }
                      : m
                  )
                );
              }

              if (Array.isArray(event.suggestions) && event.suggestions.length > 0) {
                setSuggestions(event.suggestions);
              }

              if (event.epistemicStatus === "needs_human_support") {
                setShowSupportModal(true);
              }

              setSrAnnouncement("Response ready.");
            } else if (event.type === "error") {
              setStatus("error");
              const safeMsg =
                "The assistant is taking longer than usual to respond. Please try again in a moment.";
              if (!hasCreatedBubble) {
                setMessages((prev) => [
                  ...prev,
                  {
                    id: assistantMsgId,
                    role: "assistant",
                    content: safeMsg,
                    epistemicStatus: "unverified",
                  },
                ]);
              } else {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, content: safeMsg, epistemicStatus: "unverified" }
                      : m
                  )
                );
              }
              setSrAnnouncement("Response delayed. Please try again.");
            }
          } catch {
            // ignore malformed SSE line
          }
        }
      }
    } catch {
      setStatus("error");
      const safeFallback =
        "The assistant is taking longer than usual to respond. Please try again in a moment.";
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: "assistant",
          content: safeFallback,
          epistemicStatus: "unverified",
          actions: [
            {
              id: "act_err_start",
              type: "link",
              category: "Getting Started",
              label: "Open Quick Start Guide",
              description: "Copy expert blueprints to any AI assistant immediately.",
              targetUrl: "/start",
            },
          ],
        },
      ]);
      setSrAnnouncement("Response delayed. Please try again.");
    } finally {
      setIsLoading(false);
      setActiveStreamingId(null);
    }
  };

  const handleImStuck = () => {
    handleSend("I'm stuck. Can you help me recover or reach human support?");
  };

  const handleNewChat = () => {
    setMessages([
      {
        id: "msg_init_reset",
        role: "assistant",
        content:
          "👋 Fresh start! How can I help you today? Tell me what task you want to get done.",
        epistemicStatus: "verified_knowledge",
      },
    ]);
    setSuggestions(INITIAL_SUGGESTIONS);
    setStatusState("ready");
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      // fallback
    }
  };

  const submitFeedback = async (
    msgId: string,
    rating: "helpful" | "unhelpful",
    reasonCategory?: "not_answered" | "confusing" | "not_useful" | "broken" | "needed_human" | "other"
  ) => {
    if (feedbackSubmittingMsgIdRef.current !== null) return;
    const targetMsg = messages.find((m) => m.id === msgId);
    let feedbackKey = feedbackKeysByMessageRef.current.get(msgId);
    if (!feedbackKey) {
      feedbackKey = globalThis.crypto?.randomUUID?.() ?? `feedback-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      feedbackKeysByMessageRef.current.set(msgId, feedbackKey);
    }

    feedbackSubmittingMsgIdRef.current = msgId;
    setFeedbackSubmittingMsgId(msgId);
    setFeedbackErrorMsgId(null);
    try {
      await submitUserGuideFeedback({
        feedbackKey,
        rating,
        reasonCategory,
        userComment: feedbackComment || undefined,
        messageQuery: targetMsg?.content,
        currentPath: pathname,
      });

      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, feedbackGiven: true } : m))
      );
      setActiveFeedbackMsgId(null);
      setFeedbackComment("");
      feedbackKeysByMessageRef.current.delete(msgId);
    } catch (error) {
      console.warn("[UserGuideAssistant] Feedback save was not confirmed", {
        check: "feedback-write",
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      setFeedbackErrorMsgId(msgId);
      setSrAnnouncement("Feedback was not saved. You can choose an option again to retry.");
    } finally {
      feedbackSubmittingMsgIdRef.current = null;
      setFeedbackSubmittingMsgId(null);
    }
  };

  const handleCopyHandoffDetails = async () => {
    const details = [
      "SkillOS Support Assistance Request",
      `Timestamp: ${new Date().toISOString()}`,
      `Current Page: ${pathname}`,
      `Conversation History (${messages.length} messages):`,
      ...messages.slice(-4).map((m) => `[${m.role.toUpperCase()}]: ${m.content}`),
    ].join("\n\n");

    try {
      await navigator.clipboard.writeText(details);
      setHandoffCopied(true);
      setTimeout(() => setHandoffCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  return (
    <>
      {/* Screen Reader Live Announcement Region */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={{
          position: "absolute",
          width: "1px",
          height: "1px",
          padding: "0",
          margin: "-1px",
          overflow: "hidden",
          clip: "rect(0, 0, 0, 0)",
          whiteSpace: "nowrap",
          border: "0",
        }}
      >
        {srAnnouncement}
      </div>

      {/* Floating Trigger Button */}
      {!hideFloatingButton && (
        <button
          ref={triggerButtonRef}
          id="user-guide-trigger-btn"
          type="button"
          className={styles.triggerButton}
          onClick={() => setIsOpen(true)}
          aria-label="Open SkillOS Guide Assistant"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-controls="user-guide-dialog"
          style={{ display: isOpen ? "none" : undefined }}
        >
          <Sparkle size={18} />
          <span>Ask Guide</span>
        </button>
      )}

      {/* Floating Assistant Drawer */}
      {isOpen && (
        <div
          id="user-guide-dialog"
          className={styles.drawer}
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-guide-header-title"
        >
          {/* Header */}
          <div className={styles.header}>
            <div className={styles.headerLeft}>
              <div className={styles.headerTitleRow}>
                <Sparkle size={17} style={{ color: "var(--accent)" }} />
                <span id="user-guide-header-title" className={styles.headerTitle}>SkillOS Assistant</span>
                <span
                  className={`${styles.statusBadge} ${statusState === "working"
                    ? styles.statusWorking
                    : statusState === "human"
                      ? styles.statusHuman
                      : styles.statusReady
                    }`}
                >
                  ● {statusState === "working" ? "Working" : statusState === "human" ? "Escalated" : "Ready"}
                </span>
              </div>
              <div className={styles.headerSubtitle}>
                Instant product guidance & task support. Ratings, optional details, and a short answer excerpt are stored for 90 days; avoid sharing secrets.
              </div>
            </div>

            <div className={styles.headerControls}>
              <button
                type="button"
                className={`${styles.controlButton} ${styles.stuckBadge}`}
                onClick={handleImStuck}
                title="Click if you are stuck and need recovery help"
              >
                <Lifebuoy size={14} />
                <span>I'm Stuck</span>
              </button>

              <button
                type="button"
                className={styles.controlButton}
                onClick={handleNewChat}
                title="Reset conversation"
              >
                <ArrowCounterClockwise size={14} />
              </button>

              <button
                type="button"
                className={styles.controlButton}
                onClick={handleClose}
                aria-label="Close Assistant"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Conversation Body */}
          <div className={styles.chatBody} ref={scrollRef} onScroll={handleScroll}>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`${styles.messageContainer} ${m.role === "user" ? styles.userContainer : styles.assistantContainer
                  }`}
              >
                {m.role === "assistant" && m.epistemicStatus && (
                  <div className={styles.provenanceChip}>
                    {m.epistemicStatus === "found_in_registry" && (
                      <>
                        <CheckCircle size={11} style={{ color: "var(--accent)" }} />
                        <span>Verified in SkillOS Registry</span>
                      </>
                    )}
                    {m.epistemicStatus === "verified_knowledge" && (
                      <>
                        <CheckCircle size={11} style={{ color: "var(--accent)" }} />
                        <span>Verified SkillOS guidance</span>
                      </>
                    )}
                    {m.epistemicStatus === "needs_human_support" && (
                      <>
                        <Lifebuoy size={11} style={{ color: "#ef4444" }} />
                        <span>Human support available</span>
                      </>
                    )}
                    {m.epistemicStatus === "unverified" && (
                      <>
                        <Warning size={11} style={{ color: "var(--text-tertiary)" }} />
                        <span>Offline guidance</span>
                      </>
                    )}
                  </div>
                )}

                <div
                  className={`${styles.messageBubble} ${m.role === "user" ? styles.userBubble : styles.assistantBubble
                    }`}
                >
                  {m.content}
                  {status === "streaming" && m.id === activeStreamingId && (
                    <span className={styles.streamingCursor} aria-hidden="true" />
                  )}
                </div>

                {/* Action Cards */}
                {m.actions && m.actions.length > 0 && (
                  <div className={styles.actionCardsRow}>
                    {m.actions.map((act) =>
                      act.type === "support_escalate" ? (
                        <button
                          key={act.id}
                          type="button"
                          className={styles.actionCardStructured}
                          onClick={() => setShowSupportModal(true)}
                        >
                          <span className={styles.actionCardCategory}>
                            {act.category || "Human Support"}
                          </span>
                          <div className={styles.actionCardHeader}>
                            <span>{act.label}</span>
                            <Lifebuoy size={15} style={{ color: "var(--accent)" }} />
                          </div>
                          {act.description && (
                            <p className={styles.actionCardDesc}>{act.description}</p>
                          )}
                        </button>
                      ) : (
                        <Link
                          key={act.id}
                          href={act.targetUrl || "/start"}
                          className={styles.actionCardStructured}
                          onClick={() => setIsOpen(false)}
                        >
                          <span className={styles.actionCardCategory}>
                            {act.category || "Recommended Step"}
                          </span>
                          <div className={styles.actionCardHeader}>
                            <span>{act.label}</span>
                            <ArrowRight size={14} style={{ color: "var(--accent)" }} />
                          </div>
                          {act.description && (
                            <p className={styles.actionCardDesc}>{act.description}</p>
                          )}
                        </Link>
                      )
                    )}
                  </div>
                )}

                {/* Assistant Controls & Feedback */}
                {m.role === "assistant" && (
                  <div className={styles.feedbackRow}>
                    <button
                      type="button"
                      className={styles.feedbackButton}
                      onClick={() => handleCopyMessage(m.id, m.content)}
                    >
                      {copiedId === m.id ? (
                        <>
                          <CheckCircle size={13} /> Copied
                        </>
                      ) : (
                        <>
                          <Copy size={13} /> Copy
                        </>
                      )}
                    </button>

                    {!m.feedbackGiven && (
                      <>
                        <span>•</span>
                        <span>Helpful?</span>
                        <button
                          type="button"
                          className={styles.feedbackButton}
                          disabled={feedbackSubmittingMsgId !== null}
                          onClick={() => submitFeedback(m.id, "helpful")}
                          title="This was helpful"
                        >
                          <ThumbsUp size={13} /> Yes
                        </button>
                        <button
                          type="button"
                          className={styles.feedbackButton}
                          disabled={feedbackSubmittingMsgId !== null}
                          onClick={() => {
                            setFeedbackErrorMsgId(null);
                            setActiveFeedbackMsgId(m.id);
                          }}
                          title="This wasn't helpful"
                        >
                          <ThumbsDown size={13} /> Not really
                        </button>
                      </>
                    )}
                    {m.feedbackGiven && <span>• ✓ Feedback received</span>}
                    {feedbackSubmittingMsgId === m.id && <span role="status">Saving feedback…</span>}
                    {feedbackErrorMsgId === m.id && (
                      <span className={styles.feedbackError} role="alert">
                        Not saved. Choose an option again to retry.
                      </span>
                    )}
                  </div>
                )}

                {/* Negative feedback follow-up card */}
                {activeFeedbackMsgId === m.id && (
                  <div className={styles.feedbackCard} aria-busy={feedbackSubmittingMsgId === m.id}>
                    <strong>What could we improve?</strong>
                    <label className={styles.feedbackCommentLabel} htmlFor={`feedback-comment-${m.id}`}>
                      Optional detail
                    </label>
                    <textarea
                      id={`feedback-comment-${m.id}`}
                      className={styles.feedbackComment}
                      value={feedbackComment}
                      onChange={(event) => setFeedbackComment(event.target.value.slice(0, 1000))}
                      maxLength={1000}
                      rows={3}
                      disabled={feedbackSubmittingMsgId !== null}
                      placeholder="Tell us what would have helped. Avoid passwords, API keys, or other secrets."
                    />
                    <p className={styles.feedbackPrivacyNote}>
                      Your rating, optional detail, and a short answer excerpt are retained for 90 days to improve guidance.
                    </p>
                    <div className={styles.feedbackChipRow}>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        disabled={feedbackSubmittingMsgId !== null}
                        onClick={() => submitFeedback(m.id, "unhelpful", "not_answered")}
                      >
                        Didn't answer question
                      </button>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        disabled={feedbackSubmittingMsgId !== null}
                        onClick={() => submitFeedback(m.id, "unhelpful", "confusing")}
                      >
                        Confusing instructions
                      </button>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        disabled={feedbackSubmittingMsgId !== null}
                        onClick={() => submitFeedback(m.id, "unhelpful", "needed_human")}
                      >
                        Need human help
                      </button>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        disabled={feedbackSubmittingMsgId !== null}
                        onClick={() => submitFeedback(m.id, "unhelpful", "broken")}
                      >
                        Something broken
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Polished Activity Indicator */}
            {isLoading &&
              (status === "submitting" ||
                status === "retrieving" ||
                status === "generating") && (
                <div
                  className={`${styles.messageContainer} ${styles.assistantContainer}`}
                >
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

            {/* Suggestions Chips */}
            {!isLoading && suggestions.length > 0 && (
              <div className={styles.suggestionsSection}>
                <div className={styles.suggestionsTitle}>Suggested questions:</div>
                <div className={styles.suggestionsRow}>
                  {suggestions.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={styles.suggestionChip}
                      onClick={() => handleSend(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Floating Scroll Down Pill */}
          {showScrollPill && (
            <button
              type="button"
              className={styles.scrollDownButton}
              onClick={handleScrollToBottom}
              aria-label="Scroll down to new response"
            >
              <span>↓ New response</span>
            </button>
          )}

          {/* Footer Input */}
          <div className={styles.inputFooter}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className={styles.inputRow}
            >
              <input
                ref={inputRef}
                type="text"
                className={styles.inputField}
                placeholder="Ask about tasks, skills, or get help…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isLoading}
              />
              <button
                type="submit"
                className={styles.sendButton}
                disabled={!input.trim() || isLoading}
                aria-label="Send message"
              >
                <PaperPlaneTilt size={18} />
              </button>
            </form>

            <div className={styles.footerLinks}>
              <Link
                href="/start"
                className={styles.footerLink}
                onClick={() => setIsOpen(false)}
              >
                Quick Start Guide →
              </Link>
              <button
                type="button"
                className={styles.footerLink}
                style={{ background: "none", border: "none", padding: 0 }}
                onClick={() => setShowSupportModal(true)}
              >
                Contact Human Support
              </button>
            </div>
          </div>

          {/* Support Escalation Modal */}
          {showSupportModal && (
            <div className={styles.supportModalOverlay} role="dialog" aria-modal="true">
              <div className={styles.supportModalContent}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 650 }}>
                    <Lifebuoy size={20} style={{ color: "var(--accent)" }} />
                    <span>SkillOS Team Support</span>
                  </div>
                  <button
                    type="button"
                    style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-tertiary)" }}
                    onClick={() => setShowSupportModal(false)}
                  >
                    <X size={18} />
                  </button>
                </div>

                <p style={{ margin: 0, fontSize: "0.825rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                  Choose your preferred channel to reach Joshua and the SkillOS team. We respond directly to resolve questions.
                </p>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  {SUPPORT_CHANNELS.map((ch) => (
                    <a
                      key={ch.id}
                      href={ch.actionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.channelCard}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{ch.name}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>
                          {ch.description} ({ch.handleOrValue})
                        </div>
                      </div>
                      <ArrowSquareOut size={16} />
                    </a>
                  ))}
                </div>

                <button
                  type="button"
                  className={styles.actionCardButton}
                  style={{ justifyContent: "center", marginTop: "0.25rem" }}
                  onClick={handleCopyHandoffDetails}
                >
                  <Copy size={16} />
                  <span>{handoffCopied ? "✓ Diagnostic Details Copied" : "Copy Diagnostic Details for Message"}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
