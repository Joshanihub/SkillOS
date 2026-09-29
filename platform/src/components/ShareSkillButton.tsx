"use client";

import React, { useState } from "react";
import { ShareNetwork, Check } from "@phosphor-icons/react";

interface Props {
  skillName: string;
  displayName: string;
}

export function ShareSkillButton({ skillName, displayName }: Props): React.JSX.Element {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : `https://founderskillos.xyz/skills/${skillName}`;
    const shareText = `Check out ${displayName} on SkillOS Labs Inc — canonical AI agent skill standard:`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${displayName} — SkillOS Labs Inc`,
          text: shareText,
          url,
        });
        return;
      } catch {
        // Fall back to clipboard if share modal is dismissed
      }
    }

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      className="btn btn--secondary btn--sm"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.375rem",
        fontSize: "0.8125rem",
        padding: "0.375rem 0.75rem",
        cursor: "pointer",
        borderRadius: "var(--radius-md)",
      }}
      title="Share this skill"
    >
      {copied ? (
        <>
          <Check size={15} weight="bold" color="#22c55e" />
          <span style={{ color: "#22c55e" }}>Copied Link!</span>
        </>
      ) : (
        <>
          <ShareNetwork size={15} weight="duotone" />
          <span>Share</span>
        </>
      )}
    </button>
  );
}
