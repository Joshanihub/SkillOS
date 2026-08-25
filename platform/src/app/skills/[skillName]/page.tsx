import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { ShieldCheck, ShieldWarning, ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { Metadata } from "next";
import styles from "@/styles/markdown.module.css";

export async function generateMetadata(props: { params: Promise<{ skillName: string }> }): Promise<Metadata> {
  const params = await props.params;
  const skillNameRaw = params.skillName;
  const normalizedSkillName = skillNameRaw.includes('-') ? skillNameRaw.replace(/-/g, '_') : skillNameRaw;

  let skill = await prisma.skill.findUnique({
    where: { skillName: skillNameRaw },
    select: { displayName: true, domain: true },
  });

  if (!skill && normalizedSkillName !== skillNameRaw) {
    skill = await prisma.skill.findUnique({
      where: { skillName: normalizedSkillName },
      select: { displayName: true, domain: true },
    });
  }

  if (!skill) return { title: "Skill Not Found" };

  return {
    title: `${skill.displayName} — SkillOS`,
    description: `SkillOS ${skill.domain} skill: ${skill.displayName}`,
  };
}

export default async function SkillDetailPage(props: { params: Promise<{ skillName: string }> }) {
  const params = await props.params;
  const skillNameRaw = params.skillName;
  const normalizedSkillName = skillNameRaw.includes('-') ? skillNameRaw.replace(/-/g, '_') : skillNameRaw;

  let skill = await prisma.skill.findUnique({
    where: { skillName: skillNameRaw },
  });

  if (!skill && normalizedSkillName !== skillNameRaw) {
    skill = await prisma.skill.findUnique({
      where: { skillName: normalizedSkillName },
    });
  }

  if (!skill || !skill.featureFlag) {
    notFound();
  }

  let tierColor = "var(--text-secondary)";
  let tierBg = "var(--bg-elevated)";
  if (skill.tier === 1) {
    tierColor = "#166534";
    tierBg = "#dcfce7";
  } else if (skill.tier === 2) {
    tierColor = "#854d0e";
    tierBg = "#fef08a";
  } else if (skill.tier === 3) {
    tierColor = "#9a3412";
    tierBg = "#ffedd5";
  } else if (skill.tier === 4) {
    tierColor = "#991b1b";
    tierBg = "#fee2e2";
  }

  return (
    <div style={{ maxWidth: "800px", margin: "0 auto", padding: "3rem 2rem 6rem 2rem" }}>
      <div style={{ marginBottom: "2rem" }}>
        <Link href="/skills" style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", color: "var(--text-tertiary)", textDecoration: "none", fontSize: "0.875rem", transition: "color 0.2s" }}>
          <ArrowLeft size={16} />
          Back to Registry
        </Link>
      </div>

      <header style={{ marginBottom: "3rem", paddingBottom: "2rem", borderBottom: "1px solid var(--border-default)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "2rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "3.5rem", fontWeight: 400, margin: 0, color: "var(--text-primary)", lineHeight: 1.1 }}>
            {skill.displayName}
          </h1>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            padding: "0.5rem 1rem",
            borderRadius: "9999px",
            backgroundColor: tierBg,
            color: tierColor,
            fontWeight: 600,
            fontSize: "0.875rem",
          }}>
            {skill.tier >= 3 ? <ShieldWarning size={18} weight="bold" /> : <ShieldCheck size={18} weight="bold" />}
            Tier {skill.tier} (Risk: {skill.tier === 1 ? "Low" : skill.tier === 2 ? "Moderate" : skill.tier === 3 ? "High" : "Critical"})
          </div>
        </div>

        <div style={{ display: "flex", gap: "2rem", flexWrap: "wrap", color: "var(--text-secondary)" }}>
          <div>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>ID</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.875rem" }}>{skill.skillName}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>Domain</div>
            <div>{skill.domain}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>Version</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.875rem" }}>{skill.version}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>License</div>
            <div>{skill.license}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>Status</div>
            <div style={{ textTransform: "capitalize" }}>{skill.status}</div>
          </div>
        </div>
      </header>

      <article className={styles.markdown}>
        {/* We use ReactMarkdown to render the raw skill documentation securely */}
        <ReactMarkdown>{skill.content}</ReactMarkdown>
      </article>

      <div style={{ marginTop: "4rem", paddingTop: "2rem", borderTop: "1px solid var(--border-default)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <p style={{ color: "var(--text-tertiary)", fontSize: "0.875rem", margin: 0 }}>
          Registry source: <code>{skill.filePath}</code>
        </p>
        <button style={{
          padding: "0.75rem 1.5rem",
          backgroundColor: "var(--accent)",
          color: "white",
          borderRadius: "var(--radius-full)",
          fontWeight: 600,
          cursor: "not-allowed",
          opacity: 0.7,
        }} disabled>
          Install Skill
        </button>
      </div>
    </div>
  );
}
