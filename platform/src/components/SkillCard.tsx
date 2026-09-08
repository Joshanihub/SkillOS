import Link from "next/link";
import { ShieldCheck, ShieldWarning } from "@phosphor-icons/react/dist/ssr";

type SkillCardProps = {
  skill: {
    skillName: string;
    displayName: string;
    domain: string;
    tier: number;
    status: string;
    accessLevel: string;
  };
};

export function SkillCard({ skill }: SkillCardProps) {
  // Determine tier color
  let tierColor = "var(--text-secondary)";
  let tierBg = "var(--bg-elevated)";
  if (skill.tier === 1) {
    tierColor = "#166534"; // Green
    tierBg = "#dcfce7";
  } else if (skill.tier === 2) {
    tierColor = "#854d0e"; // Yellow
    tierBg = "#fef08a";
  } else if (skill.tier === 3) {
    tierColor = "#9a3412"; // Orange
    tierBg = "#ffedd5";
  } else if (skill.tier === 4) {
    tierColor = "#991b1b"; // Red
    tierBg = "#fee2e2";
  }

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
        transition: "transform 0.2s, box-shadow 0.2s",
        boxShadow: "var(--shadow-sm)",
      }}
      className="skill-card hover-lift"
    >
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.75rem", marginBottom: "1rem" }}>
          <h3 style={{ flex: "1 1 auto", minWidth: 0, margin: 0, fontFamily: "var(--font-display)", fontSize: "1.5rem", color: "var(--text-primary)", overflowWrap: "anywhere" }}>
            {skill.displayName}
          </h3>
          <span 
            style={{
              padding: "0.25rem 0.75rem",
              borderRadius: "9999px",
              fontSize: "0.75rem",
              fontWeight: 600,
              backgroundColor: tierBg,
              color: tierColor,
              display: "flex",
              alignItems: "center",
              gap: "0.25rem",
              flexShrink: 0,
              whiteSpace: "nowrap",
            }}
          >
            {skill.tier >= 3 ? <ShieldWarning size={14} weight="bold" /> : <ShieldCheck size={14} weight="bold" />}
            Tier {skill.tier}
          </span>
        </div>
        
        <div style={{ fontSize: "0.875rem", color: "var(--text-secondary)", marginBottom: "0.5rem" }}>
          <strong>Domain:</strong> {skill.domain}
        </div>
        
        <div style={{ fontSize: "0.875rem", color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
          <strong>Status:</strong> <span style={{ textTransform: "capitalize" }}>{skill.status}</span>
        </div>
      </div>
      
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: "1rem", borderTop: "1px solid var(--border-subtle)" }}>
        <span style={{ fontSize: "0.875rem", color: "var(--text-tertiary)" }}>
          {skill.skillName}
        </span>
        {skill.accessLevel === "premium" && (
          <span style={{ fontSize: "0.75rem", fontWeight: "bold", color: "var(--accent)", letterSpacing: "0.05em", textTransform: "uppercase" }}>
            Premium
          </span>
        )}
      </div>
    </Link>
  );
}
