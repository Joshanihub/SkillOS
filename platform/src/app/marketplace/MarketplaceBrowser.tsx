"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./Marketplace.module.css";
import {
  Gear, FirstAid, CreditCard, Scales, LockKey, GraduationCap, Bank, Flask, Megaphone, Factory, Brain
} from "@phosphor-icons/react";

type AccessLevel = "ordinary" | "premium" | "enterprise_only";

export interface MarketplaceSkill {
  skillName: string;
  displayName: string;
  version: string;
  tier: number;
  domain: string;
  accessLevel: AccessLevel;
  description: string;
}

interface MarketplaceFilters {
  access?: string;
  domain?: string;
  tier?: string;
}

interface MarketplaceBrowserProps {
  skills: MarketplaceSkill[];
  domains: string[];
  initialFilters: MarketplaceFilters;
}

const DOMAIN_ICONS: Record<string, React.ReactNode> = {
  "Software Engineering": <Gear weight="duotone" />,
  Healthcare: <FirstAid weight="duotone" />,
  Fintech: <CreditCard weight="duotone" />,
  Legal: <Scales weight="duotone" />,
  Cybersecurity: <LockKey weight="duotone" />,
  Education: <GraduationCap weight="duotone" />,
  Government: <Bank weight="duotone" />,
  Research: <Flask weight="duotone" />,
  Media: <Megaphone weight="duotone" />,
  Manufacturing: <Factory weight="duotone" />,
  General: <Brain weight="duotone" />,
};

const TIER_LABELS: Record<number, string> = { 0: "Core", 1: "Domain", 2: "Specialist", 3: "Advanced", 4: "Enterprise" };
const ACCESS_FILTER_OPTIONS = [
  { label: "All skills", value: "all" }, { label: "Free", value: "ordinary" },
  { label: "Pro", value: "premium" }, { label: "Enterprise", value: "enterprise_only" },
] as const;

function filtersFromLocation(): MarketplaceFilters {
  const params = new URLSearchParams(window.location.search);
  return { access: params.get("access") ?? undefined, domain: params.get("domain") ?? undefined, tier: params.get("tier") ?? undefined };
}

function marketplaceUrl(filters: MarketplaceFilters): string {
  const params = new URLSearchParams();
  if (filters.access && filters.access !== "all") params.set("access", filters.access);
  if (filters.domain) params.set("domain", filters.domain);
  if (filters.tier) params.set("tier", filters.tier);
  const query = params.toString();
  return `/marketplace${query ? `?${query}` : ""}`;
}

export function MarketplaceBrowser({ skills, domains, initialFilters }: MarketplaceBrowserProps) {
  const [filters, setFilters] = useState<MarketplaceFilters>(initialFilters);

  useEffect(() => {
    const syncFromBrowserHistory = () => setFilters(filtersFromLocation());
    window.addEventListener("popstate", syncFromBrowserHistory);
    return () => window.removeEventListener("popstate", syncFromBrowserHistory);
  }, []);

  const updateFilters = useCallback((nextFilters: MarketplaceFilters) => {
    setFilters(nextFilters);
    window.history.pushState(null, "", marketplaceUrl(nextFilters));
  }, []);

  const filteredSkills = useMemo(() => skills.filter((skill) => {
    if (filters.access && filters.access !== "all" && skill.accessLevel !== filters.access) return false;
    if (filters.domain && skill.domain !== filters.domain) return false;
    if (filters.tier && skill.tier !== Number.parseInt(filters.tier, 10)) return false;
    return true;
  }), [filters, skills]);

  return (
    <>
      <section className={styles.filterSection}>
        <div className="container">
          <div className={styles.filterBar} role="group" aria-label="Filter skills">
            {ACCESS_FILTER_OPTIONS.map((option) => {
              const isActive = (filters.access ?? "all") === option.value;
              return <button key={option.value} type="button" className={`${styles.filterBtn} ${isActive ? styles.filterBtnActive : ""}`} aria-pressed={isActive} onClick={() => updateFilters({ ...filters, access: option.value === "all" ? undefined : option.value })}>{option.label}</button>;
            })}
            <div className={styles.filterDivider} aria-hidden="true" />
            {domains.slice(0, 6).map((domain) => {
              const isActive = filters.domain === domain;
              return <button key={domain} type="button" className={`${styles.filterBtn} ${isActive ? styles.filterBtnActive : ""}`} aria-pressed={isActive} onClick={() => updateFilters({ ...filters, domain: isActive ? undefined : domain })}>{DOMAIN_ICONS[domain] ?? "🧠"} {domain}</button>;
            })}
          </div>
        </div>
      </section>

      <section className={styles.gridSection}>
        <div className="container">
          <div className={styles.gridHeader}>
            <p className={styles.gridCount} aria-live="polite">Showing <strong>{filteredSkills.length}</strong> of {skills.length} skills{filters.domain && <> in <strong>{filters.domain}</strong></>}</p>
            <Link href="/marketplace/templates" className="btn btn--ghost btn--sm">Browse workflow templates →</Link>
          </div>

          <div className={styles.grid}>
            {filteredSkills.length === 0 ? (
              <div className={styles.emptyState}>
                <p className={styles.emptyStateTitle}>No skills match your filters.</p>
                <button type="button" className={`btn btn--secondary ${styles.emptyStateAction}`} onClick={() => updateFilters({})}>Clear all filters</button>
              </div>
            ) : filteredSkills.map((skill) => {
              const isPremium = skill.accessLevel === "premium";
              const isEnterprise = skill.accessLevel === "enterprise_only";
              return (
                <Link key={skill.skillName} href={`/skills/${skill.skillName}`} id={`marketplace-skill-${skill.skillName}`} className={`${styles.card} ${isPremium ? styles.cardPremium : isEnterprise ? styles.cardEnterprise : styles.cardFree}`} aria-label={`${skill.displayName} — ${isPremium ? "Pro" : isEnterprise ? "Enterprise" : "Free"}`}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardIcon}>{DOMAIN_ICONS[skill.domain] ?? "🧠"}</div>
                    <div className={styles.cardBadges}>
                      {isPremium && <span className="badge badge--pro">Pro</span>}
                      {isEnterprise && <span className="badge badge--enterprise">Enterprise</span>}
                      {!isPremium && !isEnterprise && <span className="badge badge--free">Free</span>}
                      <span className="badge" style={{ fontSize: "10px" }}>Tier {skill.tier}</span>
                    </div>
                  </div>
                  <p className={styles.cardDomain}>{skill.domain}</p>
                  <h2 className={styles.cardTitle}>{skill.displayName}</h2>
                  <p className={styles.cardDesc}>{skill.description.length > 120 ? `${skill.description.slice(0, 120)}…` : skill.description}</p>
                  <div className={styles.cardFooter}><span className={styles.cardTier}>{TIER_LABELS[skill.tier]} · v{skill.version}</span><span className={styles.cardCta}>View skill →</span></div>
                </Link>
              );
            })}
          </div>

          <div className={styles.ctaBanner}>
            <div><h2 className={styles.ctaBannerTitle}>Ready to encode your domain expertise?</h2><p className={styles.ctaBannerSub}>Use the Skill Creator to generate a fully SDS-compliant skill in minutes. Submit it to the registry. The world uses it — you own it.</p></div>
            <div className={styles.ctaBannerActions}><Link href="/studio" className="btn btn--primary" id="marketplace-create-skill-cta">Create a skill</Link><Link href="/contribute" className="btn btn--outline" id="marketplace-contribute-cta">Contribute →</Link></div>
          </div>
        </div>
      </section>
    </>
  );
}
