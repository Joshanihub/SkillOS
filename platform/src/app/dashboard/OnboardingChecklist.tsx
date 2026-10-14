"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { CheckCircle, CircleNotch, Circle, X, Confetti, Sparkle, BookOpen, Plug } from "@phosphor-icons/react";
import { AssistantBubble } from "@/components/AssistantBubble";
import { LiveAssistant } from "@/components/LiveAssistant";
import { useBuddy } from "@/components/buddy/BuddyContext";
import styles from "./Dashboard.module.css";

interface OnboardingChecklistProps {
  apiKeyCreated: boolean;
  registryOpened: boolean;
  skillActivated: boolean;
}

export function OnboardingChecklist({
  apiKeyCreated,
  registryOpened,
  skillActivated
}: OnboardingChecklistProps): React.JSX.Element | null {
  const [dismissed, setDismissed] = useState(false);
  const [recordingRegistry, setRecordingRegistry] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  // Buddy system integration
  const { setCurrentStep, completeStep, setHighlight, addStep } = useBuddy();

  const completedCount = [apiKeyCreated, registryOpened, skillActivated].filter(Boolean).length;
  const wasJustCompleted = completedCount === 3 && !dismissed;

  // Initialize buddy steps for onboarding
  useEffect(() => {
    const steps = [
      {
        id: "skill-activation",
        title: "Try your first skill with AI",
        description: "No setup or code needed. Pick a task and paste expert guidance into your AI assistant.",
        targetElement: '[data-step="skill-activation"]',
        completed: skillActivated
      },
      {
        id: "registry-browse",
        title: "Browse specialists & skills",
        description: "Explore 54 vetted domain specialists ready to assist your everyday work",
        targetElement: '[data-step="registry-browse"]',
        completed: registryOpened
      },
      {
        id: "connect-tools",
        title: "Connect tools & integrations",
        description: "Optional: Connect SkillOS to Claude, Cursor, or custom workflows",
        targetElement: '[data-step="connect-tools"]',
        completed: apiKeyCreated
      }
    ];

    steps.forEach(step => addStep(step));
  }, [addStep, skillActivated, registryOpened, apiKeyCreated]);

  // Update buddy system when steps complete
  useEffect(() => {
    if (skillActivated) completeStep("skill-activation");
    if (registryOpened) completeStep("registry-browse");
    if (apiKeyCreated) completeStep("connect-tools");
  }, [skillActivated, registryOpened, apiKeyCreated, completeStep]);

  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    if (wasJustCompleted) {
      setShowCelebration(true);
      void fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss" }),
      }).catch(() => null);
      const exitTimer = setTimeout(() => {
        setIsExiting(true);
      }, 2500);
      const timer = setTimeout(() => {
        setDismissed(true);
      }, 3000);
      return () => {
        clearTimeout(exitTimer);
        clearTimeout(timer);
      };
    }
  }, [wasJustCompleted]);

  if (dismissed && !showCelebration) return null;

  async function recordRegistryOpen(): Promise<void> {
    setRecordingRegistry(true);
    try {
      await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "registry_opened" }),
      });
    } catch {
      // ignore network errors on navigation
    }
    window.location.assign("/marketplace");
  }

  async function dismissChecklist(): Promise<void> {
    setIsExiting(true);
    setDismissing(true);
    setTimeout(() => {
      setDismissed(true);
    }, 400);
    try {
      await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss" }),
      });
    } finally {
      setDismissing(false);
    }
  }

  return (
    <>
      <section
        className={`${styles.onboarding} ${showCelebration ? styles.onboardingComplete : ""}`}
        aria-labelledby="onboarding-title"
        style={{
          animation: isExiting ? "none" : "slideDown 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
          opacity: isExiting ? 0 : 1,
          transform: isExiting ? "translateY(-16px)" : "none",
          transition: "opacity 0.4s ease, transform 0.4s ease",
        }}
      >
        {showCelebration && (
          <div className={styles.celebrationOverlay}>
            <Confetti size={32} weight="fill" style={{ color: "#4ade80" }} />
            <h3>🎉 Setup Complete!</h3>
            <p>You're ready to use SkillOS Labs Inc</p>
          </div>
        )}

        <div className={styles.onboardingHeader}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <Sparkle size={20} weight="fill" style={{ color: "var(--accent)" }} />
              <h2 id="onboarding-title">Get Started</h2>
            </div>
            <p>
              {completedCount} of 3 steps complete • Do them in any order
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            {/* Progress indicator */}
            <div style={{ display: "flex", gap: 4 }}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: i < completedCount ? "var(--accent)" : "var(--border-subtle)",
                    transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
                    transform: i < completedCount ? "scale(1.2)" : "scale(1)",
                  }}
                />
              ))}
            </div>

            <button
              type="button"
              className={styles.onboardingDismiss}
              onClick={dismissChecklist}
              disabled={dismissing}
              aria-busy={dismissing}
              aria-label="Dismiss onboarding checklist"
              style={{
                transition: "all 0.2s",
              }}
            >
              {dismissing ? (
                <CircleNotch size={18} className="animate-spin" />
              ) : (
                <X size={18} />
              )}
            </button>
          </div>
        </div>

        <ol className={styles.onboardingList}>
          <ChecklistItem
            complete={skillActivated}
            title="Try your first skill with AI"
            description="No setup or code needed. Pick a task and paste expert guidance into your AI assistant."
            href="/start"
            linkLabel="Open quick guide"
            icon={<Sparkle size={16} />}
            stepId="skill-activation"
          />

          <li className={styles.onboardingItem} data-step="registry-browse">
            <StepIcon complete={registryOpened} />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                <BookOpen size={20} />
                <strong>Browse specialists & skills</strong>
              </div>
              <p>Explore 54 vetted domain specialists ready to assist your everyday work</p>
              {registryOpened ? (
                <span className={styles.onboardingDone}>
                  <CheckCircle size={14} weight="fill" />
                  Completed
                </span>
              ) : (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={recordRegistryOpen}
                  disabled={recordingRegistry}
                  style={{
                    transition: "all 0.2s",
                  }}
                >
                  {recordingRegistry ? (
                    <>
                      <CircleNotch size={14} className="animate-spin" />
                      Opening…
                    </>
                  ) : (
                    "Browse specialists"
                  )}
                </button>
              )}
            </div>
          </li>

          <ChecklistItem
            complete={apiKeyCreated}
            title="Connect tools & integrations"
            description="Optional: Connect SkillOS to Claude, Cursor, or custom workflows"
            href="/connect-ide"
            linkLabel="View integrations"
            icon={<Plug size={16} />}
            stepId="connect-tools"
          />
        </ol>

        <style jsx>{`
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
      </section>

      <AssistantBubble
        hasProactiveTip={completedCount < 3}
        onClick={() => setAssistantOpen(v => !v)}
        isOpen={assistantOpen}
      />

      <LiveAssistant
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        onboardingState={{
          apiKeyCreated,
          registryOpened,
          skillActivated,
          isFirstVisit: completedCount === 0
        }}
        pageContext={{ path: "/dashboard" }}
      />
    </>
  );
}

function ChecklistItem({
  complete,
  title,
  description,
  href,
  linkLabel,
  icon,
  stepId
}: {
  complete: boolean;
  title: string;
  description: string;
  href: string;
  linkLabel: string;
  icon: string | React.ReactNode;
  stepId?: string;
}): React.JSX.Element {
  return (
    <li className={styles.onboardingItem} data-step={stepId}>
      <StepIcon complete={complete} />
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <span style={{ fontSize: "1.25rem" }}>{typeof icon === 'string' ? icon : <span style={{ display: 'flex', alignItems: 'center' }}>{icon}</span>}</span>
          <strong>{title}</strong>
        </div>
        <p>{description}</p>
        {complete ? (
          <span className={styles.onboardingDone}>
            <CheckCircle size={14} weight="fill" />
            Completed
          </span>
        ) : (
          <Link
            href={href}
            className="btn btn--secondary btn--sm"
            style={{
              transition: "all 0.2s",
            }}
          >
            {linkLabel}
          </Link>
        )}
      </div>
    </li>
  );
}

function StepIcon({ complete }: { complete: boolean }): React.JSX.Element {
  return complete ? (
    <CheckCircle
      size={24}
      weight="fill"
      className={styles.onboardingComplete}
      aria-label="Completed"
      style={{
        animation: complete ? "scaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)" : "none",
      }}
    />
  ) : (
    <Circle
      size={24}
      className={styles.onboardingPending}
      aria-label="Not completed"
    />
  );
}

