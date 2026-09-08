import Link from "next/link";
import { Brain, CheckCircle, Code, CreditCard, GraduationCap, Heartbeat, Scales, ShieldCheck } from "@phosphor-icons/react";
import type { SkillMeta } from "@/lib/skill-reader";

const TIER_LABELS: Record<number, string> = {
  0: "Core", 1: "Domain", 2: "Specialist", 3: "Advanced", 4: "Enterprise",
};

const DOMAIN_ICONS = {
  "Software Engineering": Code,
  "Healthcare": Heartbeat,
  "Fintech": CreditCard,
  "Legal": Scales,
  "Cybersecurity": ShieldCheck,
  "Education": GraduationCap,
  "General": Brain,
};

export function SkillCardPreview({ skill }: { skill: SkillMeta }) {
  const Icon = DOMAIN_ICONS[skill.domain as keyof typeof DOMAIN_ICONS] ?? Brain;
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
        <Icon size={24} weight="duotone" aria-hidden="true" />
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
        <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600 }}>
          {skill.status === "stable" ? <><CheckCircle size={14} weight="fill" aria-hidden="true" /> Stable</> : "Experimental"}
        </span>
      </div>
    </Link>
  );
}
