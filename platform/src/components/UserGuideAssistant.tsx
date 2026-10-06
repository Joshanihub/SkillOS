"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Sparkles,
  Send,
  X,
  Loader2,
  ExternalLink,
  Copy,
  CheckCircle2,
  ThumbsUp,
  ThumbsDown,
  LifeBuoy,
  AlertCircle,
  RotateCcw,
  Mail,
  MessageCircle,
  Camera,
  Share2,
} from "lucide-react";
import styles from "./UserGuideAssistant.module.css";

interface AssistantActionCard {
  id: string;
  type: "copy_blueprint" | "link" | "support_escalate" | "stuck_recovery";
  label: string;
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

export function UserGuideAssistant() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [statusState, setStatusState] = useState<"ready" | "working" | "human">("ready");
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

  // Human support escalation modal
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [handoffCopied, setHandoffCopied] = useState(false);
  const [srAnnouncement, setSrAnnouncement] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading, activeFeedbackMsgId]);

  const handleClose = () => {
    setIsOpen(false);
    setTimeout(() => triggerButtonRef.current?.focus(), 50);
  };

  const handleSend = async (queryText?: string) => {
    const textToSend = (queryText || input).trim();
    if (!textToSend || isLoading) return;

    setInput("");
    const userMsgId = `usr_${Date.now()}`;
    const newMessages: ChatMessage[] = [
      ...messages,
      { id: userMsgId, role: "user", content: textToSend },
    ];
    setMessages(newMessages);
    setIsLoading(true);
    setStatusState("working");
    setSrAnnouncement("Sending query to SkillOS Assistant...");

    try {
      const res = await fetch("/api/user-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: textToSend,
          history: newMessages.map((m) => ({ role: m.role, content: m.content })),
          pageContext: { path: pathname },
        }),
      });

      const data = await res.json();
      if (data.ok && data.answer) {
        const assistantMsgId = `asst_${Date.now()}`;
        const newStatus = data.epistemicStatus === "needs_human_support" ? "human" : "ready";
        setStatusState(newStatus);

        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: "assistant",
            content: data.answer,
            epistemicStatus: data.epistemicStatus,
            actions: data.actions,
          },
        ]);

        const actionCount = Array.isArray(data.actions) ? data.actions.length : 0;
        const epistemicSummary =
          data.epistemicStatus === "found_in_registry"
            ? "Verified in SkillOS Registry"
            : "Grounded guidance";
        setSrAnnouncement(
          `SkillOS Assistant replied (${epistemicSummary}): ${data.answer.slice(0, 160)}... ${actionCount} actionable suggestions available.`
        );

        if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setSuggestions(data.suggestions);
        }

        if (data.epistemicStatus === "needs_human_support") {
          setShowSupportModal(true);
        }
      } else {
        setStatusState("ready");
        setSrAnnouncement("SkillOS Assistant connection failed. Offline quick start guidance displayed.");
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: "assistant",
            content:
              "I had trouble connecting to the assistant network. You can use any skill immediately by opening the Quick Start guide (/start) or clicking 'Use with your AI' on any skill detail page.",
            epistemicStatus: "unverified",
            actions: [
              {
                id: "act_err_start",
                type: "link",
                label: "Open Quick Start Guide",
                targetUrl: "/start",
              },
            ],
          },
        ]);
      }
    } catch {
      setStatusState("ready");
      setSrAnnouncement("Network connection interrupted. Offline status displayed.");
      setMessages((prev) => [
        ...prev,
        {
          id: `net_err_${Date.now()}`,
          role: "assistant",
          content:
            "Your network connection was interrupted. Please check your connection or contact our team if this persists.",
          epistemicStatus: "unverified",
        },
      ]);
    } finally {
      setIsLoading(false);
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
    const targetMsg = messages.find((m) => m.id === msgId);
    try {
      await fetch("/api/user-guide/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          reasonCategory,
          userComment: feedbackComment || undefined,
          messageQuery: targetMsg?.content,
          currentPath: pathname,
        }),
      });

      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, feedbackGiven: true } : m))
      );
      setActiveFeedbackMsgId(null);
      setFeedbackComment("");
    } catch {
      // silent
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
        <Sparkles size={18} />
        <span>Ask Guide</span>
      </button>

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
                <Sparkles size={17} style={{ color: "var(--accent)" }} />
                <span id="user-guide-header-title" className={styles.headerTitle}>SkillOS Assistant</span>
                <span
                  className={`${styles.statusBadge} ${
                    statusState === "working"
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
                Instant product guidance & task support
              </div>
            </div>

            <div className={styles.headerControls}>
              <button
                type="button"
                className={`${styles.controlButton} ${styles.stuckBadge}`}
                onClick={handleImStuck}
                title="Click if you are stuck and need recovery help"
              >
                <LifeBuoy size={14} />
                <span>I'm Stuck</span>
              </button>

              <button
                type="button"
                className={styles.controlButton}
                onClick={handleNewChat}
                title="Reset conversation"
              >
                <RotateCcw size={14} />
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
          <div className={styles.chatBody} ref={scrollRef}>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`${styles.messageContainer} ${
                  m.role === "user" ? styles.userContainer : styles.assistantContainer
                }`}
              >
                {m.role === "assistant" && m.epistemicStatus && (
                  <div className={styles.epistemicTag}>
                    {m.epistemicStatus === "found_in_registry" && "✓ Found in Registry"}
                    {m.epistemicStatus === "verified_knowledge" && "✓ Verified SkillOS Knowledge"}
                    {m.epistemicStatus === "needs_human_support" && "⚠ Human Support Recommended"}
                    {m.epistemicStatus === "unverified" && "ℹ Offline Guidance"}
                  </div>
                )}

                <div
                  className={`${styles.messageBubble} ${
                    m.role === "user" ? styles.userBubble : styles.assistantBubble
                  }`}
                >
                  {m.content}
                </div>

                {/* Action Cards */}
                {m.actions && m.actions.length > 0 && (
                  <div className={styles.actionCardsRow}>
                    {m.actions.map((act) =>
                      act.type === "support_escalate" ? (
                        <button
                          key={act.id}
                          type="button"
                          className={styles.actionCardButton}
                          onClick={() => setShowSupportModal(true)}
                        >
                          <span>{act.label}</span>
                          <LifeBuoy size={16} style={{ color: "var(--accent)" }} />
                        </button>
                      ) : (
                        <Link
                          key={act.id}
                          href={act.targetUrl || "/start"}
                          className={styles.actionCardButton}
                          onClick={() => setIsOpen(false)}
                        >
                          <span>{act.label}</span>
                          <ExternalLink size={16} />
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
                          <CheckCircle2 size={13} /> Copied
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
                          onClick={() => submitFeedback(m.id, "helpful")}
                          title="This was helpful"
                        >
                          <ThumbsUp size={13} /> Yes
                        </button>
                        <button
                          type="button"
                          className={styles.feedbackButton}
                          onClick={() => setActiveFeedbackMsgId(m.id)}
                          title="This wasn't helpful"
                        >
                          <ThumbsDown size={13} /> Not really
                        </button>
                      </>
                    )}
                    {m.feedbackGiven && <span>• ✓ Feedback received</span>}
                  </div>
                )}

                {/* Negative feedback follow-up card */}
                {activeFeedbackMsgId === m.id && (
                  <div className={styles.feedbackCard}>
                    <strong>What could we improve?</strong>
                    <div className={styles.feedbackChipRow}>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        onClick={() => submitFeedback(m.id, "unhelpful", "not_answered")}
                      >
                        Didn't answer question
                      </button>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        onClick={() => submitFeedback(m.id, "unhelpful", "confusing")}
                      >
                        Confusing instructions
                      </button>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        onClick={() => submitFeedback(m.id, "unhelpful", "needed_human")}
                      >
                        Need human help
                      </button>
                      <button
                        type="button"
                        className={styles.feedbackChip}
                        onClick={() => submitFeedback(m.id, "unhelpful", "broken")}
                      >
                        Something broken
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div
                className={`${styles.messageContainer} ${styles.assistantContainer}`}
              >
                <div
                  className={`${styles.messageBubble} ${styles.assistantBubble}`}
                  style={{ display: "flex", alignItems: "center", gap: 8 }}
                >
                  <Loader2 size={16} className="animate-spin" />
                  <span>Checking SkillOS knowledge…</span>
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
                <Send size={18} />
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
                    <LifeBuoy size={20} style={{ color: "var(--accent)" }} />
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
                      <ExternalLink size={16} />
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
