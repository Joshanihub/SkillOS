import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import { defaultEvaluationStorage } from "@/lib/evaluation";
import { ADMIN_NAV } from "../nav";
import adminStyles from "../Admin.module.css";
import { EvaluationDashboard } from "./EvaluationDashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Skill Evaluations — SkillOS Labs Inc Admin",
  description: "Automated empirical governance: pass^k and pass@k multi-trial test harness.",
};

type ValidationHistoryRecord = {
  id: string;
  overallResult: string;
  modelUsed: string;
  modelTier: string;
  validatedAt: Date;
  skill: { skillName: string; displayName: string };
};

export default async function AdminEvaluationsPage() {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");

  let skills: Array<{ skillName: string; displayName: string; domain: string; version: string }> = [];
  try {
    const all = await getAllSkills();
    skills = all.map((s) => ({
      skillName: s.skillName,
      displayName: s.displayName,
      domain: s.domain,
      version: s.version,
    }));
  } catch (err) {
    console.error("[SkillOS Labs Inc Admin] Failed to fetch skills for evaluation:", err);
  }

  // Load initial evaluation runs
  let initialRuns: Awaited<ReturnType<typeof defaultEvaluationStorage.listRunsForSkill>> = [];
  let evaluationEvidenceUnavailable = false;
  try {
    initialRuns = await defaultEvaluationStorage.listRunsForSkill("all");
  } catch {
    evaluationEvidenceUnavailable = true;
  }

  // Load Prisma ValidationResult history
  let validationHistory: ValidationHistoryRecord[] = [];
  let validationHistoryUnavailable = false;
  try {
    validationHistory = await prisma.validationResult.findMany({
      take: 20,
      orderBy: { validatedAt: "desc" },
      include: { skill: { select: { skillName: true, displayName: true } } },
    });
  } catch {
    validationHistoryUnavailable = true;
  }

  return (
    <div className={adminStyles.adminLayout}>
      {/* Sidebar */}
      <aside className={adminStyles.adminSidebar}>
        <div className={adminStyles.sidebarHeader}>Admin</div>
        <nav className={adminStyles.navMenu}>
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className={`${adminStyles.navLink} ${href === "/admin/evaluations" ? adminStyles.navLinkActive : ""}`}
            >
              <span className={adminStyles.navIcon}>
                <Icon size={17} aria-hidden="true" />
              </span>
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <div className={adminStyles.adminMain}>
        <EvaluationDashboard
          skills={skills}
          initialRuns={initialRuns}
          evaluationEvidenceUnavailable={evaluationEvidenceUnavailable}
          validationHistoryUnavailable={validationHistoryUnavailable}
          validationHistory={validationHistory.map((v) => ({
            id: v.id,
            skillName: v.skill.skillName,
            displayName: v.skill.displayName,
            overallResult: v.overallResult,
            modelUsed: v.modelUsed,
            modelTier: v.modelTier,
            validatedAt: v.validatedAt.toISOString(),
          }))}
        />
      </div>
    </div>
  );
}
