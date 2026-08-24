import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import styles from "./Templates.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Workflow Templates — SkillOS",
  description:
    "Pre-built multi-agent workflow templates. Compose triggers, specialist skills, and verified outcomes into production-ready pipelines.",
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

  const template = await prisma.workflowTemplate.findUnique({
    where: { id: templateId },
  });
  if (!template || template.archived) return;

  const skills = JSON.parse(template.skills) as string[];

  const workflow = await prisma.workflow.create({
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
      }),
      requiresApproval: true,
    },
  });

  redirect(`/dashboard/workflows?installed=${workflow.id}`);
}

export default async function TemplatesPage() {
  const templates = await prisma.workflowTemplate.findMany({
    where: { archived: false },
    orderBy: [{ featured: "desc" }, { createdAt: "asc" }],
  });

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
            Pre-built multi-agent pipelines. Each template wires a trigger to specialist
            skills and a verified, auditable outcome — with human approval before
            any external action runs.
          </p>
        </div>
      </section>

      <section className={styles.gridSection}>
        <div className="container">
          <div className={styles.grid}>
            {templates.map((template) => {
              const skills = JSON.parse(template.skills) as string[];
              const badge = TIER_BADGE[template.tier] ?? { label: template.tier, cls: "badge--free" };
              const installWithId = installTemplate.bind(null, template.id);
              return (
                <article
                  key={template.id}
                  className={styles.card}
                  id={`template-${template.id}`}
                >
                  <div className={styles.cardTop}>
                    <div className={styles.cardEmoji}>{template.emoji}</div>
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
          </div>
        </div>
      </section>
    </div>
  );
}
