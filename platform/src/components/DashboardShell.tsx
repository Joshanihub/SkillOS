"use client";

import { useState, useEffect } from "react";
import { List, X, SquaresFour } from "@phosphor-icons/react";
import { DashboardSidebar } from "./DashboardSidebar";
import { InteractiveBuddy } from "./buddy/InteractiveBuddy";
import { useBuddy } from "./buddy/BuddyContext";
import styles from "./DashboardSidebar.module.css";

interface DashboardShellProps {
  user: {
    id?: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    role?: string;
    plan?: string;
  };
  children: React.ReactNode;
  isFirstTimeUser?: boolean;
}

export function DashboardShell({ user, children, isFirstTimeUser = false }: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [buddyActive, setBuddyActive] = useState(false);
  const { state, setMessage, setMood, setVisibility, setCurrentStep } = useBuddy();

  // Lock body scrolling when mobile drawer is open, and handle Escape key
  useEffect(() => {
    if (mobileOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") setMobileOpen(false);
      };
      window.addEventListener("keydown", handleKeyDown);

      return () => {
        document.body.style.overflow = originalOverflow;
        window.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [mobileOpen]);

  // Automatic buddy activation for first-time users
  useEffect(() => {
    if (isFirstTimeUser && !state.isGraduated) {
      const timer = setTimeout(() => {
        setBuddyActive(true);
        setMessage(`Welcome to SkillOS${user.name ? `, ${user.name.split(" ")[0]}` : ""}! I'm your interactive buddy and I'll help you get started step by step. Let's explore the platform together! Click me to begin the tour.`);
        setMood("excited");
        // Start the first tutorial step
        const firstStep = state.steps.find(step => !step.completed);
        if (firstStep) {
          setTimeout(() => {
            setCurrentStep(firstStep.id);
            setMessage(`Let's start with: ${firstStep.title}. ${firstStep.description} Click on me when you're ready!`);
          }, 3000);
        }
      }, 1000); // Small delay to let the page load

      return () => clearTimeout(timer);
    }
  }, [isFirstTimeUser, state.isGraduated, state.steps, setMessage, setMood, setCurrentStep, user.name]);

  // Handle graduation transition to minimized state
  useEffect(() => {
    if (state.isGraduated && buddyActive) {
      const timer = setTimeout(() => {
        setMessage("🎉 Congratulations! You've mastered the SkillOS platform. I'll be here in the corner if you need me again.");
        setMood("celebrating");

        // After celebration, minimize buddy
        setTimeout(() => {
          setBuddyActive(false);
          setVisibility(false);
        }, 3000);
      }, 500);

      return () => clearTimeout(timer);
    }
  }, [state.isGraduated, buddyActive, setMessage, setMood, setVisibility]);

  return (
    <div
      className={`${styles.dashboardShell} ${mobileOpen ? styles.mobileSidebarOpen : ""
        }`}
      data-lenis-prevent="true"
    >
      {/* Mobile Backdrop */}
      <div
        className={styles.mobileOverlay}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* Dashboard Sidebar */}
      <DashboardSidebar
        user={user}
        onNavigate={() => setMobileOpen(false)}
        onClose={() => setMobileOpen(false)}
        onMeetBuddy={() => setBuddyActive(true)}
      />

      {/* Main Content Area */}
      <div className={styles.mainContent} data-lenis-prevent="true">
        {/* Mobile Header Bar */}
        <div className={styles.mobileHeader}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <div style={{
              width: 24,
              height: 24,
              borderRadius: "var(--radius-sm)",
              background: "linear-gradient(135deg, var(--accent) 0%, #c04a10 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#fff",
            }}>
              <SquaresFour size={14} weight="bold" />
            </div>
            <span style={{ fontSize: "var(--text-sm)", fontWeight: 700, color: "var(--text-primary)" }}>
              Workspace
            </span>
          </div>
          <button
            type="button"
            className={styles.mobileToggleBtn}
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
          >
            {mobileOpen ? <X size={20} weight="bold" /> : <List size={20} weight="bold" />}
          </button>
        </div>

        {/* Page Content */}
        <div style={{ flex: 1, minWidth: 0 }}>{children}</div>

        {/* Interactive Buddy */}
        {buddyActive && <InteractiveBuddy />}

        {/* Minimized Buddy Button (post-graduation) */}
        {state.isGraduated && !buddyActive && (
          <button
            type="button"
            className={styles.minimizedBuddy}
            onClick={() => {
              setBuddyActive(true);
              setMessage("Hi again! Need any help navigating SkillOS?");
              setMood("supportive");
            }}
            aria-label="Re-activate your SkillOS buddy"
            title="Click to bring back your buddy"
          >
            ?
          </button>
        )}
      </div>
    </div>
  );
}
