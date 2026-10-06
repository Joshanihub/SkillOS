"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Sparkle,
  PaperPlaneRight,
  X,
  CircleNotch,
  ArrowSquareOut,
  Question,
} from "@phosphor-icons/react";
import styles from "./UserGuideAssistant.module.css";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const INITIAL_SUGGESTIONS = [
  "How do I use a skill with ChatGPT?",
  "Which specialist is best for writing or review?",
  "How do I research with verified sources?",
  "Do I need to install anything to use SkillOS?",
];

export function UserGuideAssistant() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "👋 Hi! I'm your SkillOS Guide Assistant. Ask me anything about how to use skills, how to paste expert prompts into ChatGPT, or how to choose the right specialist for your work.",
    },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>(INITIAL_SUGGESTIONS);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [diagnosticCopied, setDiagnosticCopied] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const handleSend = async (queryText?: string) => {
    const textToSend = (queryText || input).trim();
    if (!textToSend || isLoading) return;

    setInput("");
    const newMessages: ChatMessage[] = [...messages, { role: "user", content: textToSend }];
    setMessages(newMessages);
    setIsLoading(true);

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
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.answer },
        ]);
        if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setSuggestions(data.suggestions);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              "I had trouble connecting to the assistant network, but here is a quick tip: go to /start or /marketplace to pick a specialist and click 'Use with ChatGPT'.",
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "Network connection was interrupted. Please check your internet connection or visit the Quick Start guide directly at /start.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyDiagnostic = async () => {
    const diag = {
      app: "SkillOS",
      scope: "UserGuideAssistant",
      timestamp: new Date().toISOString(),
      path: pathname,
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
      messageCount: messages.length,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(diag, null, 2));
      setDiagnosticCopied(true);
      setTimeout(() => setDiagnosticCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  return (
    <>
      {/* Floating Trigger Button */}
      {!isOpen && (
        <button
          type="button"
          className={styles.triggerButton}
          onClick={() => setIsOpen(true)}
          aria-label="Open SkillOS Guide Assistant"
        >
          <Sparkle size={18} weight="fill" />
          <span>Ask Guide</span>
        </button>
      )}

      {/* Floating Assistant Drawer */}
      {isOpen && (
        <div className={styles.drawer} role="dialog" aria-modal="true" aria-label="SkillOS Guide Assistant">
          <div className={styles.header}>
            <div>
              <div className={styles.headerTitle}>
                <Sparkle size={18} weight="fill" style={{ color: "var(--accent)" }} />
                <span>SkillOS Assistant</span>
              </div>
              <div className={styles.headerSubtitle}>
                Instant help for your daily work and tasks
              </div>
            </div>
            <button
              type="button"
              className={styles.closeButton}
              onClick={() => setIsOpen(false)}
              aria-label="Close Assistant"
            >
              <X size={20} />
            </button>
          </div>

          <div className={styles.chatBody} ref={scrollRef}>
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`${styles.messageBubble} ${
                  m.role === "user" ? styles.userBubble : styles.assistantBubble
                }`}
              >
                {m.content}
              </div>
            ))}

            {isLoading && (
              <div className={`${styles.messageBubble} ${styles.assistantBubble}`} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CircleNotch size={16} className="animate-spin" />
                <span>Thinking…</span>
              </div>
            )}

            {/* Suggestions Chips */}
            {!isLoading && suggestions.length > 0 && (
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginBottom: 4 }}>
                  Suggested questions:
                </div>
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

          <div className={styles.inputFooter}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className={styles.inputRow}
            >
              <input
                type="text"
                className={styles.inputField}
                placeholder="Ask about skills, ChatGPT, or tasks…"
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
                <PaperPlaneRight size={18} weight="bold" />
              </button>
            </form>

            <div className={styles.footerLinks}>
              <Link
                href="/start"
                className={styles.footerLink}
                onClick={() => setIsOpen(false)}
              >
                Open Quick Start Guide →
              </Link>
              <button
                type="button"
                className={styles.footerLink}
                style={{ background: "none", border: "none", padding: 0 }}
                onClick={handleCopyDiagnostic}
              >
                {diagnosticCopied ? "✓ Diagnostic Copied" : "Copy Diagnostic"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
