export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { ShieldCheck, ShieldWarning, ArrowLeft, Lock, LockKey } from "@phosphor-icons/react/dist/ssr";
import { Metadata } from "next";
import styles from "@/styles/markdown.module.css";
import { getSkill } from "@/lib/skill-reader";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ShareSkillButton } from "@/components/ShareSkillButton";
import { SkillActions } from "@/components/SkillActions";
import { SkillOperatingGuidelines } from "@/components/SkillOperatingGuidelines";

export async function generateMetadata(props: { params: Promise<{ skillName: string }> }): Promise<Metadata> {
  const params = await props.params;
  const skill = await getSkill(params.skillName);

  if (!skill) return { title: "Skill Not Found" };

  const title = `${skill.displayName} — SkillOS Labs`;
  const description = skill.description?.trim() || `SkillOS Labs ${skill.domain} skill: ${skill.displayName}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function SkillDetailPage(props: { params: Promise<{ skillName: string }> }) {
  const params = await props.params;
  const skill = await getSkill(params.skillName);

  if (!skill) {
    notFound();
  }

  // Determine gating logic
  const session = await auth();

  let userPlan = "free";
  let founderAccess = false;
  if (session?.user?.id) {
    founderAccess = session.user.founderAccess === true;
    try {
      const sub = await prisma.subscription.findUnique({
        where: { userId: session.user.id },
        select: { plan: true },
      });
      userPlan = sub?.plan ?? "free";
    } catch {
      userPlan = "free";
    }
  }

  const normalized = params.skillName.replace(/-/g, "_");
  const hyphenated = params.skillName.replace(/_/g, "-");
  let dbSkill: { accessLevel: string; featureFlag: boolean; status: string } | null = null;
  try {
    dbSkill = await prisma.skill.findFirst({
      where: {
        OR: [
          { skillName: params.skillName },
          { skillName: normalized },
          { skillName: hyphenated },
        ],
      },
      select: { accessLevel: true, featureFlag: true, status: true },
    });
  } catch {
    dbSkill = null;
  }
  const accessLevel = dbSkill?.accessLevel ?? skill.accessLevel ?? "ordinary";

  const isPremiumSkill = accessLevel === "premium" || accessLevel === "enterprise_only";
  let canViewBody = true;
  let gatingType: "unauthenticated" | "insufficient_plan" | null = null;

  if (isPremiumSkill) {
    if (!session?.user) {
      canViewBody = false;
      gatingType = "unauthenticated";
    } else {
      if (!founderAccess && accessLevel === "enterprise_only" && userPlan !== "enterprise") {
        canViewBody = false;
        gatingType = "insufficient_plan";
      } else if (!founderAccess && accessLevel === "premium" && userPlan === "free") {
        canViewBody = false;
        gatingType = "insufficient_plan";
      }
    }
  }
  const isFeatureFlagEnabled = dbSkill ? dbSkill.featureFlag : true;
  const skillStatus = dbSkill ? dbSkill.status : skill.status;
  const isActivatable = Boolean(isFeatureFlagEnabled && skillStatus !== "deprecated" && canViewBody);

  const tierColor = skill.tier === 0 || skill.tier === 4 ? "var(--accent)" : "var(--text-primary)";
  const tierBg = skill.tier === 0 || skill.tier === 4 ? "var(--accent-muted)" : "var(--bg-elevated)";

  return (
    <div style={{ maxWidth: "880px", margin: "0 auto", padding: "clamp(1.5rem, 5vw, 2.5rem) clamp(1rem, 3vw, 1.25rem) 6rem" }}>
      <div style={{ marginBottom: "1.5rem", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
        <Link href="/skills" style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", color: "var(--text-tertiary)", textDecoration: "none", fontSize: "0.875rem", transition: "color 0.2s" }}>
          <ArrowLeft size={16} />
          Back to Registry
        </Link>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: "11px", letterSpacing: "0.08em", color: "var(--text-tertiary)" }}>
          REGISTRY_SPEC // TIER_0{skill.tier} // V{skill.version}
        </span>
      </div>

      <header style={{ marginBottom: "2.5rem", paddingBottom: "2rem", borderBottom: "1px solid var(--border-default)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "1.25rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.85rem, 6vw, 3.25rem)", fontWeight: 400, margin: 0, color: "var(--text-primary)", lineHeight: 1.1, wordBreak: "break-word" }}>
            {skill.displayName}
          </h1>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              padding: "0.45rem 0.85rem",
              borderRadius: "9999px",
              backgroundColor: tierBg,
              color: tierColor,
              fontWeight: 600,
              fontSize: "0.825rem",
            }}>
              {skill.tier >= 3 ? <ShieldWarning size={18} weight="bold" /> : <ShieldCheck size={18} weight="bold" />}
              Tier {skill.tier} (Risk: {skill.tier === 1 ? "Low" : skill.tier === 2 ? "Moderate" : skill.tier === 3 ? "High" : "Critical"})
            </div>
            <ShareSkillButton skillName={skill.skillName} displayName={skill.displayName} />
          </div>
          <SkillActions
            skillName={skill.skillName}
            displayName={skill.displayName}
            canActivate={isActivatable}
            loginRequired={!session?.user}
            skillContent={canViewBody ? skill.content : undefined}
          />
        </div>

        <div style={{ display: "flex", gap: "clamp(1rem, 3.5vw, 2rem)", flexWrap: "wrap", color: "var(--text-secondary)" }}>
          <div>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>ID</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.875rem", wordBreak: "break-all" }}>{skill.skillName}</div>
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

      <SkillOperatingGuidelines skillContent={skill.content} />

      {canViewBody ? (
        <article id="skill-specification" className={styles.markdown}>
          {/* We use ReactMarkdown to render the raw skill documentation securely */}
          <ReactMarkdown>{skill.content}</ReactMarkdown>
        </article>
      ) : gatingType === "unauthenticated" ? (
        <div style={{ textAlign: "center", padding: "4rem 2rem", border: "1px dashed var(--border-default)", borderRadius: "1rem", marginTop: "2rem" }}>
          <Lock size={48} color="var(--text-tertiary)" style={{ marginBottom: "1rem" }} />
          <h2 style={{ fontSize: "1.5rem", marginBottom: "0.5rem", color: "var(--text-primary)", fontWeight: 500 }}>Sign in to access</h2>
          <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>This is a premium skill. Please sign in to view the full specification.</p>
          <Link href="/login" style={{ display: "inline-block", padding: "0.75rem 1.5rem", backgroundColor: "var(--text-primary)", color: "var(--bg-primary)", borderRadius: "var(--radius-full)", textDecoration: "none", fontWeight: 600 }}>
            Sign In
          </Link>
        </div>
      ) : (
        <div style={{ textAlign: "center", padding: "4rem 2rem", border: "1px dashed var(--border-default)", borderRadius: "1rem", marginTop: "2rem" }}>
          <LockKey size={48} color="var(--text-tertiary)" style={{ marginBottom: "1rem" }} />
          <h2 style={{ fontSize: "1.5rem", marginBottom: "0.5rem", color: "var(--text-primary)", fontWeight: 500 }}>Premium Skill</h2>
          <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
            This skill requires the <strong>{accessLevel === "enterprise_only" ? "Enterprise" : "Pro"}</strong> plan.
          </p>
          <Link href="/pricing" style={{ display: "inline-block", padding: "0.75rem 1.5rem", backgroundColor: "var(--text-primary)", color: "var(--bg-primary)", borderRadius: "var(--radius-full)", textDecoration: "none", fontWeight: 600 }}>
            Upgrade Plan
          </Link>
        </div>
      )}

      <div style={{ marginTop: "4rem", paddingTop: "2rem", borderTop: "1px solid var(--border-default)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
        <p style={{ color: "var(--text-tertiary)", fontSize: "0.875rem", margin: 0, wordBreak: "break-all" }}>
          Registry source: <code>{skill.filePath}</code>
        </p>
        <p style={{ color: "var(--text-tertiary)", fontSize: "0.875rem", margin: 0 }}>
          SkillOS Labs Inc skills run through the web API or MCP connection; they are not local downloads.
        </p>
      </div>
    </div>
  );
}
