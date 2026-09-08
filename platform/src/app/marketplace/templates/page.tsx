import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CreditCard, Heartbeat, Robot, Scales, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import styles from "./Templates.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Workflow Templates — SkillOS",
  description:
    "Workflow draft templates. Compose triggers, specialist skills, and reviewable outcomes before execution is configured.",
};

// Map DB tier to badge display
const TIER_BADGE: Record<string, { label: string; cls: string }> = {
  starter:      { label: "Free",       cls: "badge--free" },
  professional: { label: "Pro",        cls: "badge--pro" },
  enterprise:   { label: "Enterprise", cls: "badge--enterprise" },
};

// Server action — installs a template as a workflow for the current user
async function installTemplate(templateId: string) {
  "use server";
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/marketplace/templates");

  let template;
  try {
    template = await prisma.workflowTemplate.findUnique({ where: { id: templateId } });
  } catch {
    redirect("/marketplace/templates?error=storage");
  }
  if (!template || template.archived) redirect("/marketplace/templates?error=storage");

  const skills = JSON.parse(template.skills) as string[];

  let workflow;
  try {
    workflow = await prisma.workflow.create({
      data: {
        userId: session.user.id,
        name: template.name,
        description: template.description,
        status: "draft",
        triggerType: template.triggerType,
        definition: JSON.stringify({
          trigger: template.triggerType,
          skills,
          outcome: template.outcome,
          templateId: template.id,
          delivery: "none",
        }),
        requiresApproval: true,
      },
    });
  } catch {
    redirect("/marketplace/templates?error=storage");
  }

  redirect(`/dashboard/workflows?installed=${workflow.id}`);
}

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  let templates: Awaited<ReturnType<typeof prisma.workflowTemplate.findMany>> | null = null;
  try {
    templates = await prisma.workflowTemplate.findMany({
      where: { archived: false },
      orderBy: [{ featured: "desc" }, { createdAt: "asc" }],
    });
  } catch {
    process.stderr.write("[SkillOS Templates] Template storage is unavailable.\n");
  }
  const { error } = await searchParams;

  return (
    <div className="page-body">
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.breadcrumb}>
            <Link href="/marketplace">Marketplace</Link>
            <span>›</span>
            <span>Workflow Templates</span>
          </div>
          <h1 className={styles.heroTitle}>
            Agents that do the <em>follow-through.</em>
          </h1>
          <p className={styles.heroSub}>
            Reviewable workflow drafts. Each template wires a trigger to specialist
            skills and an outcome; installed templates remain inactive until workflow
            execution is separately configured and activated.
          </p>
        </div>
      </section>

      <section className={styles.gridSection}>
        <div className="container">
          {(!templates || error === "storage") ? (
            <div className="card" role="status" style={{ maxWidth: 620 }}>
              <WarningCircle size={28} weight="duotone" color="var(--amber)" aria-hidden="true" />
              <h2 style={{ marginTop: "var(--space-3)" }}>Workflow templates are temporarily unavailable</h2>
              <p style={{ color: "var(--text-secondary)", marginTop: "var(--space-2)" }}>No template can be installed until template storage recovers.</p>
            </div>
          ) : <div className={styles.grid}>
            {templates.map((template) => {
              const skills = JSON.parse(template.skills) as string[];
              const badge = TIER_BADGE[template.tier] ?? { label: template.tier, cls: "badge--free" };
              const installWithId = installTemplate.bind(null, template.id);
              const Icon = template.vertical === "healthcare" ? Heartbeat : template.vertical === "fintech" ? CreditCard : template.vertical === "legal" ? Scales : Robot;
              return (
                <article
                  key={template.id}
                  className={styles.card}
                  id={`template-${template.id}`}
                >
                  <div className={styles.cardTop}>
                    <div className={styles.cardEmoji}><Icon size={28} weight="duotone" aria-hidden="true" /></div>
                    <span className={`badge ${badge.cls}`}>{badge.label}</span>
                  </div>

                  <h2 className={styles.cardTitle}>{template.name}</h2>
                  <p className={styles.cardDesc}>{template.description}</p>

                  <div className={styles.pipeline} aria-label={`${template.name} pipeline`}>
                    <div className={styles.pipelineNode}>
                      <span className={styles.pipelineNodeLabel}>Trigger</span>
                      <span className={styles.pipelineNodeValue}>{template.triggerType.replace(/_/g, " ")}</span>
                    </div>

                    {skills.map((skill) => (
                      <Fragment key={skill}>
                        <span className={styles.pipelineArrow} aria-hidden="true">→</span>
                        <div className={styles.pipelineNode}>
                          <span className={styles.pipelineNodeLabel}>Skill</span>
                          <Link
                            href={`/skills/${skill}`}
                            className={`${styles.pipelineNodeValue} ${styles["pipelineNodeValue--skill"]}`}
                            id={`template-${template.id}-skill-${skill}`}
                          >
                            {skill.replace(/_/g, " ")}
                          </Link>
                        </div>
                      </Fragment>
                    ))}

                    <span className={styles.pipelineArrow} aria-hidden="true">→</span>
                    <div className={styles.pipelineNode}>
                      <span className={styles.pipelineNodeLabel}>Outcome</span>
                      <span className={styles.pipelineNodeValue}>{template.outcome}</span>
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <div className={styles.cardMeta}>
                      {template.vertical && (
                        <span className={styles.cardDomain}>{template.vertical}</span>
                      )}
                      <span className={styles.cardSkillCount}>
                        {skills.length} skill{skills.length !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <form action={installWithId}>
                      <button
                        type="submit"
                        className="btn btn--primary btn--sm"
                        id={`template-${template.id}-use-btn`}
                      >
                        Use template →
                      </button>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>}
        </div>
      </section>
    </div>
  );
}
