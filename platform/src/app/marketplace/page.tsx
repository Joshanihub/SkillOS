import type { Metadata } from "next";
import { getAllSkills } from "@/lib/skill-reader";
import { MarketplaceBrowser } from "./MarketplaceBrowser";
import styles from "./Marketplace.module.css";
import { Globe } from "@phosphor-icons/react/dist/ssr";
import { RegistryOnboardingMarker } from "@/components/RegistryOnboardingMarker";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Marketplace — SkillOS Labs Inc",
  description:
    "Discover and activate specialist AI skills for your team. Free core skills plus premium verticals for healthcare, fintech, legal, and cybersecurity.",
  openGraph: {
    title: "SkillOS Labs Inc Marketplace",
    description: "The world's first open AI skill marketplace. Free core skills, premium domain specialists.",
  },
};

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ access?: string; domain?: string; tier?: string; q?: string; sort?: string }>;
}) {
  const [params, allSkills] = await Promise.all([searchParams, getAllSkills()]);
  const domains = [...new Set(allSkills.map((skill) => skill.domain))].sort();
  const marketplaceSkills = allSkills.map((skill) => ({
    skillName: skill.skillName,
    displayName: skill.displayName,
    version: skill.version,
    tier: skill.tier,
    domain: skill.domain,
    accessLevel: skill.accessLevel,
    description: skill.description,
  }));

  return (
    <div className="page-body">
      <RegistryOnboardingMarker />
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.heroEyebrow}>
            <Globe size={16} weight="duotone" aria-hidden="true" /> Open Skill Marketplace
          </div>
          <h1 className={styles.heroTitle}>
            The world's first<br />
            <em>open AI skill registry.</em>
          </h1>
          <p className={styles.heroSub}>
            Free core skills for every developer. Premium domain specialists for healthcare,
            fintech, legal, and cybersecurity teams. Model-agnostic. MCP-native.
          </p>
          <div className={styles.heroStats}>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{marketplaceSkills.length}</span>
              <span className={styles.heroStatLabel}>Total skills</span>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{marketplaceSkills.filter((skill) => skill.accessLevel === "ordinary").length}</span>
              <span className={styles.heroStatLabel}>Free forever</span>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{marketplaceSkills.filter((skill) => skill.accessLevel === "premium").length}</span>
              <span className={styles.heroStatLabel}>Premium skills</span>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{domains.length}</span>
              <span className={styles.heroStatLabel}>Domains</span>
            </div>
          </div>
        </div>
      </section>

      <MarketplaceBrowser
        skills={marketplaceSkills}
        domains={domains}
        initialFilters={{
          access: params.access,
          domain: params.domain,
          tier: params.tier,
          q: params.q,
          sort: params.sort,
        }}
      />
    </div>
  );
}
