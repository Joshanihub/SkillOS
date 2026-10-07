export const dynamic = "force-dynamic";

import { SkillCard } from "@/components/SkillCard";
import { SkillSearch } from "@/components/SkillSearch";
import { Metadata } from "next";
import Link from "next/link";
import { getAllSkills } from "@/lib/skill-reader";
import { auth } from "@/lib/auth";
import { getLastViewedAt } from "@/lib/new-badge";
import { prisma } from "@/lib/prisma";
import { SkillsClientWrapper } from "./SkillsClientWrapper";
import styles from "./Skills.module.css";
import { Sparkle, MagnifyingGlass, BookOpen } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Skill Registry — Official Model-Agnostic AI Skills",
  description:
    "Browse, discover, and inspect the official registry of model-agnostic, tier-graded AI skills for SkillOS Labs Inc.",
};

export default async function SkillsPage(props: {
  searchParams?: Promise<{ q?: string; tier?: string }>;
}) {
  const searchParams = await props.searchParams;
  const q = searchParams?.q?.trim().toLowerCase() || "";
  const tier = searchParams?.tier ? parseInt(searchParams.tier, 10) : undefined;

  const [allSkills, session] = await Promise.all([
    getAllSkills(),
    auth(),
  ]);

  // Get last viewed timestamp for NEW badge logic
  let lastViewedAt: Date | null = null;
  if (session?.user?.id) {
    lastViewedAt = await getLastViewedAt(session.user.id, "skills", prisma);
  }

  const domains = new Set(allSkills.map((s) => s.domain).filter(Boolean));
  const tierCounts: Record<number, number> = {};
  allSkills.forEach((s) => {
    tierCounts[s.tier] = (tierCounts[s.tier] || 0) + 1;
  });

  const filteredSkills = allSkills.filter((skill) => {
    if (tier !== undefined && skill.tier !== tier) return false;
    if (!q) return true;

    return [skill.skillName, skill.displayName, skill.domain, ...(skill.tags || [])]
      .filter(Boolean)
      .some((field) => field.toLowerCase().includes(q));
  });

  return (
    <div className={styles.page}>
      {/* Hero Section */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.eyebrow}>
            <Sparkle size={14} weight="fill" />
            Official Skill Registry
          </div>
          <h1 className={styles.title}>
            Engineered skills for <em>autonomous</em> workflows.
          </h1>
          <p className={styles.subtitle}>
            Explore our curated, model-agnostic capability directory. Built on the Skill Definition
            Standard (SDS), rigorously tested with deterministic validation.
          </p>

          <div className={styles.statsBar}>
            <div className={styles.statItem}>
              <span className={styles.statValue}>{allSkills.length}</span>
              <span className={styles.statLabel}>Total Skills</span>
            </div>
            <div className={styles.statItem}>
              <span className={styles.statValue}>{domains.size}</span>
              <span className={styles.statLabel}>Domains</span>
            </div>
            <div className={styles.statItem}>
              <span className={styles.statValue}>{tierCounts[1] || 0}</span>
              <span className={styles.statLabel}>Tier 1 Basic</span>
            </div>
            <div className={styles.statItem}>
              <span className={styles.statValue}>{tierCounts[2] || 0}</span>
              <span className={styles.statLabel}>Tier 2 Standard</span>
            </div>
            <div className={styles.statItem}>
              <span className={styles.statValue}>
                {(tierCounts[3] || 0) + (tierCounts[4] || 0)}
              </span>
              <span className={styles.statLabel}>Tier 3+ Advanced</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="container">
        <SkillsClientWrapper lastViewedAt={lastViewedAt?.toISOString() ?? null}>
          <div className={styles.content}>
            <SkillSearch />

            {filteredSkills.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>
                  <MagnifyingGlass size={48} weight="duotone" />
                </div>
                <h3 className={styles.emptyTitle}>No matching skills found</h3>
                <p className={styles.emptyText}>
                  We couldn&apos;t find any skills matching your search parameters. Try adjusting your query
                  or resetting filters.
                </p>
                <Link href="/skills" className="btn btn--secondary btn--sm">
                  Clear all filters
                </Link>
              </div>
            ) : (
              <div className={styles.grid}>
                {filteredSkills.map((skill) => (
                  <SkillCard
                    key={skill.skillName}
                    skill={skill}
                    lastViewedAt={lastViewedAt}
                  />
                ))}
              </div>
            )}
          </div>
        </SkillsClientWrapper>
      </main>
    </div>
  );
}
