"use client";

/**
 * HeroAssistantDock.tsx
 *
 * The bottom dock triggers for the hero section:
 *   Left:  SkillOS Assistant (Interactive onboarding guide)
 *   Center: COORDINATES · SCROLL ↓
 *   Right: Ask Guide (Product docs & how-to help)
 *
 * Calls registerHeroDock() on mount so DualAssistantInterface knows it is
 * on the home page hero section and suppresses the duplicate bottom-right
 * floating buttons until the user scrolls past the hero.
 */

import { useEffect } from "react";
import { Robot, Sparkle, ArrowDown } from "@phosphor-icons/react";
import { useHeroDock } from "./AssistantSignalContext";
import styles from "@/app/page.module.css";

export function HeroAssistantDock() {
  const { openAssistant, registerHeroDock } = useHeroDock();

  // Register on mount so the layout knows HeroAssistantDock is active on this page.
  // On unmount (e.g. navigating to another route), cleanup runs and enables floating buttons.
  useEffect(() => {
    const cleanup = registerHeroDock();
    return cleanup;
  }, [registerHeroDock]);

  const handleScroll = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    document.getElementById("stats-overview")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div
      className={styles.heroDock}
      role="toolbar"
      aria-label="SkillOS assistant and documentation quick access"
    >
      {/* Left: SkillOS Assistant */}
      <button
        type="button"
        className={styles.dockCardButton}
        id="hero-assistant-dock"
        onClick={() => openAssistant("assistant")}
        aria-label="Open SkillOS Assistant — Interactive onboarding guide"
      >
        <div className={styles.dockCardIconRust} aria-hidden="true">
          <Robot size={18} weight="fill" />
        </div>
        <div className={styles.dockCardText}>
          <span className={styles.dockCardTitle}>SkillOS Assistant</span>
          <span className={styles.dockCardSub}>Interactive onboarding guide</span>
        </div>
        <div className={styles.dockCardCue} aria-hidden="true">
          〰
        </div>
      </button>

      {/* Center: Scroll down cue */}
      <a
        href="#stats-overview"
        onClick={handleScroll}
        className={styles.dockScroll}
        aria-label="Scroll down to platform statistics and overview"
      >
        <span>COORDINATES · SCROLL</span>
        <ArrowDown size={14} className={styles.scrollArrow} aria-hidden="true" />
      </a>

      {/* Right: Ask Guide */}
      <button
        type="button"
        className={`${styles.dockCardButton} ${styles.dockCardButtonRight}`}
        id="hero-docs-dock"
        onClick={() => openAssistant("guide")}
        aria-label="Open Ask Guide — Product docs and how-to help"
      >
        <div className={styles.dockCardIconNeutral} aria-hidden="true">
          <Sparkle size={18} weight="fill" />
        </div>
        <div className={styles.dockCardText}>
          <span className={styles.dockCardTitle}>Ask Guide</span>
          <span className={styles.dockCardSub}>Product docs &amp; how-to help</span>
        </div>
        <span className={styles.dockCardKeycap} aria-hidden="true">
          ?
        </span>
      </button>
    </div>
  );
}
