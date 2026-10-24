"use client";

import { useState, useRef, useEffect } from "react";
import { X, PaperPlaneTilt, ThumbsUp, ThumbsDown, CircleNotch, Copy, Link as LinkIcon } from "@phosphor-icons/react";
import Link from "next/link";
import type { AssistantMessage, AssistantActionCard } from "@/lib/skillos-assistant";
import styles from "./LiveAssistant.module.css";

interface LiveAssistantProps {
  isOpen: boolean;
  onClose: () => void;
  onboardingState: {
    apiKeyCreated: boolean;
    registryOpened: boolean;
    skillActivated: boolean;
    isFirstVisit: boolean;
  };
  pageContext?: {
    path?: string;
    skillName?: string;
  };
}

interface MessageWithFeedback extends AssistantMessage {
  suggestions?: string[];
  actions?: AssistantActionCard[];
  feedbackGiven?: "positive" | "negative";
}

export function LiveAssistant({
  isOpen,
  onClose,
  onboardingState,
  pageContext
}: LiveAssistantProps): React.JSX.Element | null {
  const [messages, setMessages] = useState<MessageWithFeedback[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [feedbackError, setFeedbackError] = useState<{ messageIndex: number; message: string } | null>(null);
  const [feedbackSavingIndex, setFeedbackSavingIndex] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionId = useRef<string>(`session_${Date.now()}_${Math.random().toString(36).slice(2)}`);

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

  const sendMessage = async () => {
    if (!input.trim() || streaming) return;

    const userMessage: MessageWithFeedback = {
      role: "user",
      content: input.trim()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput("");
    setStreaming(true);
    setStatus("Thinking...");

    let currentAssistantMessage = "";
    let finalSuggestions: string[] = [];
    let finalActions: AssistantActionCard[] = [];

    try {
      const response = await fetch("/api/skillos-assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "text/event-stream"
        },
        body: JSON.stringify({
          query: userMessage.content,
          history: messages.slice(-4), // Keep recent history only
          pageContext,
          onboardingState
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error("No response stream available");
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (!line.trim().startsWith("data:")) continue;
          
          const jsonStr = line.trim().slice(5).trim();
          if (!jsonStr || jsonStr === "[DONE]") continue;

          try {
            const event = JSON.parse(jsonStr);
            
            switch (event.type) {
              case "status":
                setStatus(event.message);
                break;
                
              case "chunk":
                currentAssistantMessage += event.text;
                setMessages(prev => {
                  const newMessages = [...prev];
                  const lastMessage = newMessages[newMessages.length - 1];
                  
                  if (lastMessage?.role === "assistant") {
                    lastMessage.content = currentAssistantMessage;
                  } else {
                    newMessages.push({
                      role: "assistant",
                      content: currentAssistantMessage
                    });
                  }
                  
                  return newMessages;
                });
                break;
                
              case "complete":
                finalSuggestions = event.suggestions || [];
                finalActions = event.actions || [];
                
                setMessages(prev => {
                  const newMessages = [...prev];
                  const lastMessage = newMessages[newMessages.length - 1];
                  
                  if (lastMessage?.role === "assistant") {
                    lastMessage.content = event.answer;
                    lastMessage.suggestions = finalSuggestions;
                    lastMessage.actions = finalActions;
                  } else {
                    newMessages.push({
                      role: "assistant",
                      content: event.answer,
                      suggestions: finalSuggestions,
                      actions: finalActions
                    });
                  }
                  
                  return newMessages;
                });
                
                setStatus("");
                break;
                
              case "error":
                throw new Error(event.message);
            }
          } catch (parseErr) {
            console.warn("Failed to parse SSE event:", parseErr);
          }
        }
      }
    } catch (err) {
      console.error("Assistant stream error:", err);
      
      const errorMessage: MessageWithFeedback = {
        role: "assistant",
        content: "I'm having trouble connecting and can't check current skill availability. Open /marketplace to review the registry and each skill's access and setup requirements."
      };
      
      setMessages(prev => {
        const newMessages = [...prev];
        const lastMessage = newMessages[newMessages.length - 1];
        
        if (lastMessage?.role === "assistant" && !lastMessage.content.trim()) {
          newMessages[newMessages.length - 1] = errorMessage;
        } else {
          newMessages.push(errorMessage);
        }
        
        return newMessages;
      });
      
      setStatus("");
    } finally {
      setStreaming(false);
    }
  };

  const giveFeedback = async (messageIndex: number, rating: "positive" | "negative") => {
    if (feedbackSavingIndex !== null) return;
    try {
      setFeedbackError(null);
      setFeedbackSavingIndex(messageIndex);
      const response = await fetch("/api/skillos-assistant/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sessionId.current,
          messageIndex,
          rating
        })
      });
      if (!response.ok) {
        throw new Error(`Feedback request failed with status ${response.status}`);
      }
      const payload: unknown = await response.json();
      if (typeof payload !== "object" || payload === null || !("success" in payload) || payload.success !== true) {
        throw new Error("Feedback API did not confirm persistence");
      }

      // Update message to show feedback was given
      setMessages(prev => prev.map((msg, idx) => 
        idx === messageIndex && msg.role === "assistant" 
          ? { ...msg, feedbackGiven: rating }
          : msg
      ));
    } catch (err) {
      console.warn("Failed to record feedback:", err);
      setFeedbackError({
        messageIndex,
        message: "Feedback could not be saved. Please try again later.",
      });
    } finally {
      setFeedbackSavingIndex(null);
    }
  };

  const handleSuggestionClick = (suggestion: string) => {
    setInput(suggestion);
    inputRef.current?.focus();
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className={styles.assistant}
      role="dialog"
      aria-label="SkillOS Assistant"
      aria-modal="true"
    >
      <div className={styles.assistantHeader}>
        <div>
          <h3>SkillOS Assistant</h3>
          <p>Your proactive onboarding guide</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={styles.assistantClose}
          aria-label="Close assistant"
        >
          <X size={20} />
        </button>
      </div>

      <div className={styles.assistantMessages}>
        {messages.length === 0 && (
          <div className={styles.assistantWelcome}>
            <p>👋 Hi! I'm here to help you discover SkillOS naturally.</p>
            <div className={styles.welcomeSuggestions}>
              <button 
                onClick={() => handleSuggestionClick("What can I do right now?")}
                className={styles.suggestionChip}
              >
                What can I do right now?
              </button>
              <button 
                onClick={() => handleSuggestionClick("Show me specialists for my work")}
                className={styles.suggestionChip}
              >
                Show me specialists
              </button>
            </div>
          </div>
        )}

        {messages.map((message, idx) => (
          <div key={idx} className={styles.message} data-role={message.role}>
            <div className={styles.messageContent}>
              <p>{message.content}</p>
              
              {message.role === "assistant" && message.actions && message.actions.length > 0 && (
                <div className={styles.messageActions}>
                  {message.actions.map((action) => (
                    <ActionCard key={action.id} action={action} />
                  ))}
                </div>
              )}
              
              {message.role === "assistant" && message.suggestions && message.suggestions.length > 0 && (
                <div className={styles.messageSuggestions}>
                  {message.suggestions.map((suggestion, i) => (
                    <button
                      key={i}
                      onClick={() => handleSuggestionClick(suggestion)}
                      className={styles.suggestionChip}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
              
              {message.role === "assistant" && (
                <div className={styles.messageFeedback}>
                  <span className={styles.feedbackPrivacyNote}>
                    Your rating is stored for 90 days to improve SkillOS.
                  </span>
                  {message.feedbackGiven ? (
                    <span className={styles.feedbackGiven}>
                      Thanks for the feedback!
                    </span>
                  ) : (
                    <>
                      <button
                        onClick={() => giveFeedback(idx, "positive")}
                        className={styles.feedbackBtn}
                        disabled={feedbackSavingIndex !== null}
                        aria-label="This was helpful"
                        title="This was helpful"
                      >
                        <ThumbsUp size={14} />
                      </button>
                      <button
                        onClick={() => giveFeedback(idx, "negative")}
                        className={styles.feedbackBtn}
                        disabled={feedbackSavingIndex !== null}
                        aria-label="This wasn't helpful"
                        title="This wasn't helpful"
                      >
                        <ThumbsDown size={14} />
                      </button>
                    </>
                  )}
                  {feedbackSavingIndex === idx && <span role="status">Saving…</span>}
                  {feedbackError?.messageIndex === idx && <span role="alert">{feedbackError.message}</span>}
                </div>
              )}
            </div>
          </div>
        ))}

        {streaming && (
          <div className={styles.message} data-role="assistant">
            <div className={styles.messageContent}>
              {status && (
                <div className={styles.streamingStatus}>
                  <CircleNotch size={14} className="animate-spin" />
                  {status}
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className={styles.assistantInput}>
        <div className={styles.inputWrapper}>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Ask about SkillOS..."
            disabled={streaming}
            className={styles.textInput}
            maxLength={500}
          />
          <button
            type="button"
            onClick={sendMessage}
            disabled={!input.trim() || streaming}
            className={styles.sendBtn}
            aria-label="Send message"
          >
            {streaming ? (
              <CircleNotch size={18} className="animate-spin" />
            ) : (
              <PaperPlaneTilt size={18} weight="fill" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function ActionCard({ action }: { action: AssistantActionCard }): React.JSX.Element {
  const handleCopyBlueprint = () => {
    if (action.payload) {
      navigator.clipboard.writeText(action.payload);
    }
  };

  if (action.type === "copy_blueprint") {
    return (
      <button
        onClick={handleCopyBlueprint}
        className={styles.actionCard}
      >
        <Copy size={16} />
        <div>
          <strong>{action.label}</strong>
          {action.description && <p>{action.description}</p>}
        </div>
      </button>
    );
  }

  return (
    <Link
      href={action.targetUrl || "/"}
      className={styles.actionCard}
    >
      <LinkIcon size={16} />
      <div>
        <strong>{action.label}</strong>
        {action.description && <p>{action.description}</p>}
      </div>
    </Link>
  );
}
