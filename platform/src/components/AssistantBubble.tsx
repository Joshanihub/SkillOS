"use client";

import { Robot, X } from "@phosphor-icons/react";
import styles from "./AssistantBubble.module.css";

interface AssistantBubbleProps {
  hasProactiveTip: boolean;
  onClick: () => void;
  isOpen: boolean;
}

export function AssistantBubble({
  hasProactiveTip,
  onClick,
  isOpen,
}: AssistantBubbleProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={`${styles.bubble} ${isOpen ? styles.bubbleOpen : ""}`}
      onClick={onClick}
      aria-label={isOpen ? "Close assistant" : "Open SkillOS Assistant"}
      data-has-tip={hasProactiveTip && !isOpen}
    >
      <div className={styles.bubbleIcon}>
        {isOpen ? <X size={24} weight="bold" /> : <Robot size={24} weight="fill" />}
      </div>
      
      {hasProactiveTip && !isOpen && (
        <div className={styles.bubbleBadge} aria-label="New tip available">
          <div className={styles.bubblePulse} />
        </div>
      )}
    </button>
  );
}