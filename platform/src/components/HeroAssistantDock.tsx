"use client";

import { Desktop, BookOpen, ArrowDown } from "@phosphor-icons/react";
import styles from "@/app/page.module.css";

export function HeroAssistantDock() {
  const triggerAssistant = (target: "assistant" | "guide") => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("skillos:open-assistant", { detail: { target } })
      );
      // Fallback DOM trigger
      const triggerId = target === "assistant" ? "skillos-assistant-trigger" : "guide-assistant-trigger";
      const triggerEl = document.getElementById(triggerId);
      if (triggerEl) {
        triggerEl.click();
      }
    }
  };

  const handleScroll = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const target = document.getElementById("stats-overview");
    if (target) {
      target.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className={styles.bottomDock} role="toolbar" aria-label="SkillOS Interactive Assistant and Documentation Dock">
      {/* SkillOS Assistant Trigger Card */}
      <button
        type="button"
        className={styles.dockCard}
        id="hero-assistant-dock"
        onClick={() => triggerAssistant("assistant")}
        aria-label="SkillOS Assistant — open interactive onboarding and runtime inspector on the right"
      >
        <div className={styles.dockCardIconRust} aria-hidden="true">
          <Desktop size={14} weight="duotone" />
        </div>
        <div className={styles.dockCardText}>
          <span className={styles.dockCardTitle}>SkillOS Assistant</span>
          <span className={styles.dockCardSub}>Runtime Inspector</span>
        </div>
        <div style={{ marginLeft: "auto", color: "var(--accent)", fontSize: "11px" }} aria-hidden="true">〰</div>
      </button>

      {/* Center Coordinates Scroll Anchor */}
      <a
        href="#stats-overview"
        onClick={handleScroll}
        className={styles.dockScroll}
        aria-label="Scroll down to platform statistics and overview"
      >
        <span>COORDINATES · SCROLL</span>
        <ArrowDown size={12} className={styles.scrollArrow} aria-hidden="true" />
      </a>

      {/* User Guide Assistant Trigger Card */}
      <button
        type="button"
        className={styles.dockCard}
        id="hero-docs-dock"
        onClick={() => triggerAssistant("guide")}
        aria-label="System Docs — open interactive MCP architecture guide and assistant on the right"
      >
        <div className={styles.dockCardIconNeutral} aria-hidden="true">
          <BookOpen size={14} weight="duotone" />
        </div>
        <div className={styles.dockCardText}>
          <span className={styles.dockCardTitle}>System Docs</span>
          <span className={styles.dockCardSub}>MCP Architecture Guide</span>
        </div>
        <span className={styles.dockCardKeycap} aria-hidden="true">?</span>
      </button>
    </div>
  );
}

