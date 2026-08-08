import Link from "next/link";
import type { SkillMeta } from "@/lib/skill-reader";

const TIER_LABELS: Record<number, string> = {
  0: "Core", 1: "Domain", 2: "Specialist", 3: "Advanced", 4: "Enterprise",
};

const DOMAIN_ICONS: Record<string, string> = {
  "Software Engineering": "⚙️",
  "Healthcare":           "🏥",
  "Fintech":              "💳",
  "Legal":                "⚖️",
  "Cybersecurity":        "🔐",
  "Education":            "🎓",
  "General":              "🧠",
};

export function SkillCardPreview({ skill }: { skill: SkillMeta }) {
  const icon = DOMAIN_ICONS[skill.domain] ?? "🧠";
  const isPremium = skill.accessLevel !== "ordinary";
  const tierColor = `var(--tier-${skill.tier})`;

  return (
    <Link
      href={`/skills/${skill.skillName}`}
      className={`skill-card ${isPremium ? "skill-card--premium" : "skill-card--ordinary"}`}
      id={`skill-preview-${skill.skillName}`}
      aria-label={`${skill.displayName} — Tier ${skill.tier} ${skill.domain}`}
    >
      {/* Domain icon */}
      <div
        className="skill-card__icon"
        style={{
          background: `${tierColor}18`,
          border: `1px solid ${tierColor}30`,
        }}
      >
        {icon}
      </div>

      {/* Domain label */}
      <div className="skill-card__domain">{skill.domain}</div>

      {/* Title */}
      <div className="skill-card__title">{skill.displayName}</div>

      {/* Description */}
      <p className="skill-card__desc">{skill.description}</p>

      {/* Footer */}
      <div className="skill-card__footer">
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <span className={`badge badge--tier-${skill.tier}`}>
            Tier {skill.tier} · {TIER_LABELS[skill.tier]}
          </span>
          <span className={`badge badge--${isPremium ? (skill.accessLevel === "enterprise_only" ? "enterprise" : "pro") : "free"}`}>
            {isPremium ? (skill.accessLevel === "enterprise_only" ? "Enterprise" : "PRO") : "Free"}
          </span>
        </div>
        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600 }}>
          {skill.status === "stable" ? "✓ Stable" : "β Experimental"}
        </span>
      </div>
    </Link>
  );
}
