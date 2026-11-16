import Link from "next/link";
import { ShieldCheck, ShieldWarning } from "@phosphor-icons/react/dist/ssr";
import { NewBadge } from "./NewBadge";
import { isItemNew, isItemNewV2 } from "@/lib/new-badge-pure";
import { isUpdatesV2Enabled } from "@/lib/updates-v2";

type SkillCardProps = {
  skill: {
    skillName: string;
    displayName: string;
    domain: string;
    tier: number;
    status: string;
    accessLevel: string;
    description?: string;
    createdAt?: Date | string;
    firstPublishedAt?: Date | string | null;
  };
  /** null = authenticated user with no cursor; undefined = anonymous visitor */
  lastViewedAt?: Date | null;
  /** User's account creation date (floor). undefined for anonymous visitors. */
  baselineAt?: Date;
};

// Tier colours are defined as CSS variables in globals.css (--tier-0 … --tier-4).
// We reference them here so the badge is theme-aware (light + dark mode).
function tierVar(tier: number): string {
  if (tier >= 0 && tier <= 4) return `var(--tier-${tier})`;
  return "var(--text-secondary)";
}

export function SkillCard({ skill, lastViewedAt, baselineAt }: SkillCardProps) {
  const color = tierVar(skill.tier);

  // Determine if this skill is "new" for the user.
  // V2 fix: anonymous visitors pass lastViewedAt=undefined (not null), so the
  // age-gate-only path is used. The old V1 code passed null, which made
  // isItemNew(null, x) return true for every card.
  const skillPublishedAt = skill.firstPublishedAt
    ? new Date(skill.firstPublishedAt)
    : skill.createdAt
    ? new Date(skill.createdAt)
    : new Date(0);

  const showNewBadge = isUpdatesV2Enabled()
    ? isItemNewV2({ firstPublishedAt: skillPublishedAt, lastViewedAt, baselineAt })
    // Legacy path: undefined becomes undefined (anon) → badge off, null stays null → old bug preserved on V1
    : lastViewedAt !== undefined && isItemNew(lastViewedAt, skillPublishedAt);

  return (
    <Link
      href={`/skills/${skill.skillName}`}
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "1.5rem",
        border: "1px solid var(--border-default)",
        borderRadius: "var(--radius-lg)",
        background: "var(--bg-surface)",
        textDecoration: "none",
        color: "inherit",
        transition: "transform 0.2s, box-shadow 0.2s, border-color 0.2s",
        boxShadow: "var(--shadow-sm)",
      }}
      className="skill-card hover-lift"
    >
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.75rem", marginBottom: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flex: "1 1 auto", minWidth: 0 }}>
            <h3 style={{
              flex: "1 1 auto",
              minWidth: 0,
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: "1.25rem",
              lineHeight: 1.3,
              color: "var(--text-primary)",
              overflowWrap: "anywhere",
            }}>
              {skill.displayName}
            </h3>
            <NewBadge isNew={showNewBadge} />
          </div>
          {/* Tier badge — uses --tier-N CSS variable; works in both light and dark mode */}
          <span
            aria-label={`Tier ${skill.tier}`}
            style={{
              padding: "0.25rem 0.6rem",
              borderRadius: "var(--radius-full)",
              fontSize: "0.75rem",
              fontWeight: 700,
              letterSpacing: "0.02em",
              // Chromatic background at low opacity derived from the same variable
              backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
              color,
              border: `1px solid color-mix(in srgb, ${color} 28%, transparent)`,
              display: "flex",
              alignItems: "center",
              gap: "0.25rem",
              flexShrink: 0,
              whiteSpace: "nowrap",
            }}
          >
            {skill.tier >= 3 ? <ShieldWarning size={13} weight="bold" /> : <ShieldCheck size={13} weight="bold" />}
            Tier {skill.tier}
          </span>
        </div>

        {skill.description && (
          <p style={{
            fontSize: "0.875rem",
            color: "var(--text-secondary)",
            lineHeight: 1.5,
            marginBottom: "1rem",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}>
            {skill.description}
          </p>
        )}

        <div style={{ fontSize: "0.8rem", color: "var(--text-tertiary)", marginBottom: "0.35rem" }}>
          <strong style={{ color: "var(--text-secondary)" }}>Domain:</strong> {skill.domain}
        </div>

        <div style={{ fontSize: "0.8rem", color: "var(--text-tertiary)" }}>
          <strong style={{ color: "var(--text-secondary)" }}>Status:</strong>{" "}
          <span style={{ textTransform: "capitalize" }}>{skill.status}</span>
        </div>
      </div>

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginTop: "1.25rem",
        paddingTop: "0.875rem",
        borderTop: "1px solid var(--border-subtle)",
      }}>
        <span style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", fontFamily: "var(--font-mono)" }}>
          {skill.skillName}
        </span>
        {skill.accessLevel === "premium" && (
          <span style={{
            fontSize: "0.7rem",
            fontWeight: 700,
            color: "var(--accent)",
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}>
            Pro
          </span>
        )}
        {skill.accessLevel === "enterprise_only" && (
          <span style={{
            fontSize: "0.7rem",
            fontWeight: 700,
            color: "#a855f7",
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}>
            Enterprise
          </span>
        )}
      </div>
    </Link>
  );
}
