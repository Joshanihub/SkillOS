import type { Metadata } from "next";
import { getAllSkills } from "@/lib/skill-reader";
import { MarketplaceBrowser } from "./MarketplaceBrowser";
import { MarketplaceClientWrapper } from "./MarketplaceClientWrapper";
import styles from "./Marketplace.module.css";
import { Globe } from "@phosphor-icons/react/dist/ssr";
import { RegistryOnboardingMarker } from "@/components/RegistryOnboardingMarker";
import { auth } from "@/lib/auth";
import { getLastViewedAt } from "@/lib/new-badge";
import { isUpdatesV2Enabled } from "@/lib/updates-v2";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Marketplace — SkillOS Labs Inc",
  description:
    "Discover and activate specialist AI skills for your team. Ordinary-access skills plus premium verticals for healthcare, fintech, legal, and cybersecurity.",
  openGraph: {
    title: "SkillOS Labs Inc Marketplace",
    description: "An open AI skill marketplace with ordinary-access skills and premium domain specialists.",
  },
};

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ access?: string; domain?: string; tier?: string; q?: string; sort?: string }>;
}) {
  const [params, allSkills, session] = await Promise.all([
    searchParams,
    getAllSkills(),
    auth(),
  ]);

  // Get last viewed timestamp for NEW badge logic.
  // V2 fix: undefined = anonymous; null = authenticated with no cursor.
  let lastViewedAt: Date | null | undefined = undefined;
  let baselineAt: Date | undefined = undefined;
  if (session?.user?.id) {
    lastViewedAt = await getLastViewedAt(session.user.id, "marketplace", prisma);
    if (isUpdatesV2Enabled()) {
      const userRows = await prisma.$queryRaw<{ baselineAt: Date | null; createdAt: Date }[]>`
        SELECT "baselineAt", "createdAt" FROM "User" WHERE id = ${session.user.id} LIMIT 1
      `.catch(() => []);
      const userRow = userRows[0];
      baselineAt = userRow?.baselineAt ?? userRow?.createdAt ?? undefined;
    }
  }

  const domains = [...new Set(allSkills.map((skill) => skill.domain))].sort();
  const marketplaceSkills = allSkills.map((skill) => ({
    skillName: skill.skillName,
    displayName: skill.displayName,
    version: skill.version,
    tier: skill.tier,
    domain: skill.domain,
    accessLevel: skill.accessLevel,
    description: skill.description,
    activationCount: skill.activationCount ?? 0,
    // firstPublishedAt passed through so the marketplace badge can apply V2 rules
    firstPublishedAt: (skill as any).createdAt ? new Date((skill as any).createdAt).toISOString() : null,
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
            An open AI<br />
            <em>skill registry.</em>
          </h1>
          <p className={styles.heroSub}>
            Ordinary-access skills for developers. Premium domain specialists for healthcare,
            fintech, legal, and cybersecurity teams. Model-agnostic. MCP-native.
          </p>
          <div className={styles.heroStats}>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{marketplaceSkills.length}</span>
              <span className={styles.heroStatLabel}>Total skills</span>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{marketplaceSkills.filter((skill) => skill.accessLevel === "ordinary").length}</span>
              <span className={styles.heroStatLabel}>Ordinary access</span>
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

      <MarketplaceClientWrapper lastViewedAt={lastViewedAt?.toISOString() ?? null}>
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
          lastViewedAt={lastViewedAt}
          baselineAt={baselineAt?.toISOString() ?? null}
          v2Enabled={isUpdatesV2Enabled()}
        />
      </MarketplaceClientWrapper>
    </div>
  );
}
