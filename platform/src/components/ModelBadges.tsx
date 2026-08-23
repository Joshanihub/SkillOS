/**
 * ModelBadges.tsx
 * Renders compact platform/model compatibility badges for a skill.
 * Data sourced from the `platforms` field in the skill's YAML frontmatter.
 */

import styles from "./ModelBadges.module.css";

// Map canonical platform names to display labels and colours
const PLATFORM_META: Record<string, { label: string; color: string }> = {
  claude:    { label: "Claude",    color: "#D97706" },
  openai:    { label: "OpenAI",    color: "#10B981" },
  gemini:    { label: "Gemini",    color: "#3B82F6" },
  mistral:   { label: "Mistral",   color: "#8B5CF6" },
  grok:      { label: "Grok",      color: "#EF4444" },
  universal: { label: "Universal", color: "var(--accent)" },
};

interface ModelBadgesProps {
  platforms: string[];
  className?: string;
}

export function ModelBadges({ platforms, className }: ModelBadgesProps) {
  if (!platforms || platforms.length === 0) return null;

  return (
    <div className={`${styles.wrap} ${className ?? ""}`.trim()} aria-label="Validated model platforms">
      {platforms.map((p) => {
        const meta = PLATFORM_META[p.toLowerCase()] ?? { label: p, color: "var(--text-tertiary)" };
        return (
          <span
            key={p}
            className={styles.badge}
            style={{ "--badge-color": meta.color } as React.CSSProperties}
            title={`Validated on ${meta.label}`}
          >
            {meta.label}
          </span>
        );
      })}
    </div>
  );
}