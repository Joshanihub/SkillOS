"use client";

/**
 * HeroAssistantDock.tsx
 *
 * The three-element footer row of the hero section:
 *   [SkillOS Assistant]    COORDINATES · SCROLL ↓    [System Docs]
 *
 * Design: flat blueprint-annotation style — no card borders, no backgrounds.
 * Matches the hero's architectural drafting aesthetic (monospace, accent ink,
 * coordinate annotations). The buttons are aria-accessible with 44px min targets.
 *
 * Interaction:
 *   - Opens assistant panels via AssistantSignalContext (no DOM click fallback,
 *     no CustomEvent required for internal navigation).
 *   - Registers itself via registerHeroDock() so DualAssistantInterface hides
 *     its own duplicate trigger buttons for the duration of this component's life.
 */

import { useEffect } from "react";
import { Robot, Sparkle, ArrowDown } from "@phosphor-icons/react";
import { useHeroDock } from "./AssistantSignalContext";
import styles from "@/app/page.module.css";

export function HeroAssistantDock() {
  const { openAssistant, registerHeroDock } = useHeroDock();

  // Signal to DualAssistantInterface that this dock is active on the page.
  // On unmount (navigating away from homepage), heroDockMounted → false and
  // the global assistant buttons become visible again on other pages.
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
      {/* Left: SkillOS Assistant — blueprint flat trigger */}
      <button
        type="button"
        className={styles.heroDockTrigger}
        id="hero-assistant-dock"
        onClick={() => openAssistant("assistant")}
        aria-label="Open SkillOS Assistant — interactive onboarding and runtime inspector"
      >
        <span className={styles.heroDockTriggerIcon} aria-hidden="true">
          <Robot size={13} weight="duotone" />
        </span>
        <span className={styles.heroDockTriggerLabel}>
          <span className={styles.heroDockTriggerName}>SkillOS Assistant</span>
          <span className={styles.heroDockTriggerSub}>Runtime Inspector</span>
        </span>
        <span className={styles.heroDockTriggerHint} aria-hidden="true">〰</span>
      </button>

      {/* Center: coordinate scroll anchor */}
      <a
        href="#stats-overview"
        onClick={handleScroll}
        className={styles.dockScroll}
        aria-label="Scroll down to platform statistics and overview"
      >
        <span>COORDINATES · SCROLL</span>
        <ArrowDown size={12} className={styles.scrollArrow} aria-hidden="true" />
      </a>

      {/* Right: System Docs — blueprint flat trigger */}
      <button
        type="button"
        className={`${styles.heroDockTrigger} ${styles.heroDockTriggerRight}`}
        id="hero-docs-dock"
        onClick={() => openAssistant("guide")}
        aria-label="Open System Docs — MCP architecture guide and assistant"
      >
        <span className={styles.heroDockTriggerLabel}>
          <span className={styles.heroDockTriggerName}>System Docs</span>
          <span className={styles.heroDockTriggerSub}>MCP Architecture Guide</span>
        </span>
        <span className={styles.heroDockTriggerIcon} aria-hidden="true">
          <Sparkle size={13} weight="duotone" />
        </span>
        <span className={`${styles.heroDockTriggerHint} ${styles.heroDockTriggerHintKey}`} aria-hidden="true">?</span>
      </button>
    </div>
  );
}
