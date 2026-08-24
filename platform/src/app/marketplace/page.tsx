import type { Metadata } from "next";
import Link from "next/link";
import { getAllSkills } from "@/lib/skill-reader";
import styles from "./Marketplace.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Marketplace — SkillOS",
  description:
    "Discover and activate specialist AI skills for your team. Free core skills plus premium verticals for healthcare, fintech, legal, and cybersecurity.",
  openGraph: {
    title: "SkillOS Marketplace",
    description: "The world's first open AI skill marketplace. Free core skills, premium domain specialists.",
  },
};

const DOMAIN_ICONS: Record<string, string> = {
  "Software Engineering": "⚙️",
  "Healthcare":           "🏥",
  "Fintech":              "💳",
  "Legal":                "⚖️",
  "Cybersecurity":        "🔐",
  "Education":            "🎓",
  "Government":           "🏛️",
  "Research":             "🔬",
  "Media":                "📣",
  "Manufacturing":        "🏭",
  "General":              "🧠",
};

const TIER_LABELS: Record<number, string> = {
  0: "Core", 1: "Domain", 2: "Specialist", 3: "Advanced", 4: "Enterprise",
};

const ACCESS_FILTER_OPTIONS = [
  { label: "All skills",   value: "all" },
  { label: "Free",         value: "ordinary" },
  { label: "Pro",          value: "premium" },
  { label: "Enterprise",   value: "enterprise_only" },
];

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ access?: string; domain?: string; tier?: string }>;
}) {
  const params = await searchParams;
  const allSkills = await getAllSkills();

  // Unique domains for filter
  const domains = [...new Set(allSkills.map((s) => s.domain))].sort();

  // Apply filters
  let filtered = allSkills;
  if (params.access && params.access !== "all") {
    filtered = filtered.filter((s) => s.accessLevel === params.access);
  }
  if (params.domain) {
    filtered = filtered.filter((s) => s.domain === params.domain);
  }
  if (params.tier) {
    filtered = filtered.filter((s) => s.tier === parseInt(params.tier!, 10));
  }

  const freeCount     = allSkills.filter((s) => s.accessLevel === "ordinary").length;
  const premiumCount  = allSkills.filter((s) => s.accessLevel === "premium").length;
  const domainsCount  = domains.length;

  function buildUrl(key: string, value: string | undefined): string {
    const p = new URLSearchParams();
    if (params.access && key !== "access")  p.set("access", params.access);
    if (params.domain && key !== "domain")  p.set("domain", params.domain);
    if (params.tier   && key !== "tier")    p.set("tier",   params.tier);
    if (value !== undefined)                p.set(key, value);
    const qs = p.toString();
    return `/marketplace${qs ? `?${qs}` : ""}`;
  }

  return (
    <div className="page-body">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.heroEyebrow}>
            <span>🌐</span> Open Skill Marketplace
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
              <span className={styles.heroStatValue}>{allSkills.length}</span>
              <span className={styles.heroStatLabel}>Total skills</span>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{freeCount}</span>
              <span className={styles.heroStatLabel}>Free forever</span>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{premiumCount}</span>
              <span className={styles.heroStatLabel}>Premium skills</span>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.heroStatValue}>{domainsCount}</span>
              <span className={styles.heroStatLabel}>Domains</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Filter bar ───────────────────────────────────────────────────── */}
      <section className={styles.filterSection}>
        <div className="container">
          <div className={styles.filterBar} role="group" aria-label="Filter skills">
            {/* Access tier */}
            {ACCESS_FILTER_OPTIONS.map((opt) => {
              const isActive = (params.access ?? "all") === opt.value;
              return (
                <Link
                  key={opt.value}
                  href={buildUrl("access", opt.value === "all" ? undefined : opt.value)}
                  className={`${styles.filterBtn} ${isActive ? styles.filterBtnActive : ""}`}
                >
                  {opt.label}
                </Link>
              );
            })}

            <div className={styles.filterDivider} aria-hidden="true" />

            {/* Domains */}
            {domains.slice(0, 6).map((domain) => {
              const isActive = params.domain === domain;
              return (
                <Link
                  key={domain}
                  href={buildUrl("domain", isActive ? undefined : domain)}
                  className={`${styles.filterBtn} ${isActive ? styles.filterBtnActive : ""}`}
                >
                  {DOMAIN_ICONS[domain] ?? "🧠"} {domain}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Grid ─────────────────────────────────────────────────────────── */}
      <section className={styles.gridSection}>
        <div className="container">
          <div className={styles.gridHeader}>
            <p className={styles.gridCount}>
              Showing <strong>{filtered.length}</strong> of {allSkills.length} skills
              {params.domain && <> in <strong>{params.domain}</strong></>}
            </p>
            <Link href="/marketplace/templates" className="btn btn--ghost btn--sm">
              Browse workflow templates →
            </Link>
          </div>

          <div className={styles.grid}>
            {filtered.length === 0 ? (
              <div className={styles.emptyState}>
                <p className={styles.emptyStateTitle}>No skills match your filters.</p>
                <Link href="/marketplace" className={`btn btn--secondary ${styles.emptyStateAction}`}>
                  Clear all filters
                </Link>
              </div>
            ) : (
              filtered.map((skill) => {
                const isPremium   = skill.accessLevel === "premium";
                const isEnterprise = skill.accessLevel === "enterprise_only";
                const icon        = DOMAIN_ICONS[skill.domain] ?? "🧠";

                return (
                  <Link
                    key={skill.skillName}
                    href={`/skills/${skill.skillName}`}
                    id={`marketplace-skill-${skill.skillName}`}
                    className={`${styles.card} ${isPremium ? styles.cardPremium : isEnterprise ? styles.cardEnterprise : styles.cardFree}`}
                    aria-label={`${skill.displayName} — ${isPremium ? "Pro" : isEnterprise ? "Enterprise" : "Free"}`}
                  >
                    <div className={styles.cardHeader}>
                      <div className={styles.cardIcon}>{icon}</div>
                      <div className={styles.cardBadges}>
                        {isPremium && <span className="badge badge--pro">Pro</span>}
                        {isEnterprise && <span className="badge badge--enterprise">Enterprise</span>}
                        {!isPremium && !isEnterprise && <span className="badge badge--free">Free</span>}
                        <span className="badge" style={{ fontSize: "10px" }}>Tier {skill.tier}</span>
                      </div>
                    </div>

                    <p className={styles.cardDomain}>{skill.domain}</p>
                    <h2 className={styles.cardTitle}>{skill.displayName}</h2>
                    <p className={styles.cardDesc}>
                      {skill.description.length > 120
                        ? `${skill.description.slice(0, 120)}…`
                        : skill.description}
                    </p>

                    <div className={styles.cardFooter}>
                      <span className={styles.cardTier}>
                        {TIER_LABELS[skill.tier]} · v{skill.version}
                      </span>
                      <span className={styles.cardCta}>
                        View skill →
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          {/* ── CTA Banner ──────────────────────────────────────────────── */}
          <div className={styles.ctaBanner}>
            <div>
              <h2 className={styles.ctaBannerTitle}>
                Ready to encode your domain expertise?
              </h2>
              <p className={styles.ctaBannerSub}>
                Use the Skill Creator to generate a fully SDS-compliant skill in minutes.
                Submit it to the registry. The world uses it — you own it.
              </p>
            </div>
            <div className={styles.ctaBannerActions}>
              <Link href="/studio" className="btn btn--primary" id="marketplace-create-skill-cta">
                Create a skill
              </Link>
              <Link href="/contribute" className="btn btn--outline" id="marketplace-contribute-cta">
                Contribute →
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
