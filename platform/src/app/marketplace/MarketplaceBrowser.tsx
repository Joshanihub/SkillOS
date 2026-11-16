"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./Marketplace.module.css";
import { NewBadge } from "@/components/NewBadge";
import { isItemNewV2 } from "@/lib/new-badge-pure";
import {
  Gear,
  FirstAid,
  CreditCard,
  Scales,
  LockKey,
  GraduationCap,
  Bank,
  Flask,
  Megaphone,
  Factory,
  Brain,
  MagnifyingGlass,
  X,
  Funnel,
  ArrowsDownUp,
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
  activationCount?: number;
  /** ISO string; present after V2 migration. Used for NEW badge age gate. */
  firstPublishedAt?: string | null;
}

export interface MarketplaceFilters {
  q?: string;
  access?: string;
  domain?: string;
  tier?: string;
  sort?: string;
}

interface MarketplaceBrowserProps {
  skills: MarketplaceSkill[];
  domains: string[];
  initialFilters: MarketplaceFilters;
  lastViewedAt?: Date | null;
  /** User's baselineAt floor for V2 newness logic. undefined for anonymous. */
  baselineAt?: string | null;
  v2Enabled?: boolean;
}

const DOMAIN_ICONS = {
  "Software Engineering": Gear,
  Healthcare: FirstAid,
  Fintech: CreditCard,
  Legal: Scales,
  Cybersecurity: LockKey,
  Education: GraduationCap,
  Government: Bank,
  Research: Flask,
  Media: Megaphone,
  Manufacturing: Factory,
  General: Brain,
};

const TIER_LABELS: Record<number, string> = {
  0: "Core",
  1: "Domain",
  2: "Specialist",
  3: "Advanced",
  4: "Enterprise",
};

const ACCESS_FILTER_OPTIONS = [
  { label: "All access", value: "all" },
  { label: "Free", value: "ordinary" },
  { label: "Pro", value: "premium" },
  { label: "Enterprise", value: "enterprise_only" },
] as const;

const TIER_FILTER_OPTIONS = [
  { label: "All Tiers", value: "all" },
  { label: "Tier 0 · Core", value: "0" },
  { label: "Tier 1 · Domain", value: "1" },
  { label: "Tier 2 · Specialist", value: "2" },
  { label: "Tier 3 · Advanced", value: "3" },
  { label: "Tier 4 · Enterprise", value: "4" },
] as const;

const SORT_OPTIONS = [
  { label: "Featured", value: "default" },
  { label: "Name (A–Z)", value: "name_asc" },
  { label: "Name (Z–A)", value: "name_desc" },
  { label: "Tier (Highest)", value: "tier_desc" },
  { label: "Tier (Foundational)", value: "tier_asc" },
] as const;

function DomainIcon({ domain, size }: { domain: string; size: number }) {
  const Icon = DOMAIN_ICONS[domain as keyof typeof DOMAIN_ICONS] ?? Brain;
  return <Icon size={size} weight="duotone" aria-hidden="true" />;
}

function filtersFromLocation(): MarketplaceFilters {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  return {
    q: params.get("q") ?? undefined,
    access: params.get("access") ?? undefined,
    domain: params.get("domain") ?? undefined,
    tier: params.get("tier") ?? undefined,
    sort: params.get("sort") ?? undefined,
  };
}

function marketplaceUrl(filters: MarketplaceFilters): string {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.access && filters.access !== "all") params.set("access", filters.access);
  if (filters.domain && filters.domain !== "all") params.set("domain", filters.domain);
  if (filters.tier && filters.tier !== "all") params.set("tier", filters.tier);
  if (filters.sort && filters.sort !== "default") params.set("sort", filters.sort);
  const query = params.toString();
  return `/marketplace${query ? `?${query}` : ""}`;
}

export function MarketplaceBrowser({ skills, domains, initialFilters, lastViewedAt, baselineAt, v2Enabled }: MarketplaceBrowserProps) {
  const [filters, setFilters] = useState<MarketplaceFilters>(initialFilters);

  // Client-side helper to check if item is new
  const isItemNew = (lastViewedAt: Date | null, itemCreatedAt: Date): boolean => {
    if (!lastViewedAt) return true;
    return itemCreatedAt > lastViewedAt;
  };

  const [isStickyUp, setIsStickyUp] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY;
      const threshold = 360;

      if (currentY > threshold) {
        if (currentY < lastScrollY.current - 6) {
          // Scrolling UP past hero: engage sticky filter bar
          setIsStickyUp(true);
        } else if (currentY > lastScrollY.current + 6) {
          // Scrolling DOWN: disengage sticky filter bar so it flows naturally with the page
          setIsStickyUp(false);
        }
      } else {
        // At or above the hero area: always in fluid flow
        setIsStickyUp(false);
      }
      lastScrollY.current = currentY;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const syncFromBrowserHistory = () => setFilters(filtersFromLocation());
    window.addEventListener("popstate", syncFromBrowserHistory);
    return () => window.removeEventListener("popstate", syncFromBrowserHistory);
  }, []);

  const updateFilters = useCallback((nextFilters: MarketplaceFilters) => {
    setFilters(nextFilters);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", marketplaceUrl(nextFilters));
    }
  }, []);

  const filteredSkills = useMemo(() => {
    const query = filters.q?.trim().toLowerCase();
    const result = skills.filter((skill) => {
      // 1. Text Search Filter
      if (query) {
        const matchesQuery =
          skill.displayName.toLowerCase().includes(query) ||
          skill.skillName.toLowerCase().includes(query) ||
          skill.description.toLowerCase().includes(query) ||
          skill.domain.toLowerCase().includes(query);
        if (!matchesQuery) return false;
      }

      // 2. Access Level Filter
      if (filters.access && filters.access !== "all" && skill.accessLevel !== filters.access) {
        return false;
      }

      // 3. Domain Filter
      if (filters.domain && filters.domain !== "all" && skill.domain !== filters.domain) {
        return false;
      }

      // 4. Tier Filter
      if (filters.tier && filters.tier !== "all" && skill.tier !== Number.parseInt(filters.tier, 10)) {
        return false;
      }

      return true;
    });

    // 5. Sorting
    switch (filters.sort) {
      case "name_asc":
        return [...result].sort((a, b) => a.displayName.localeCompare(b.displayName));
      case "name_desc":
        return [...result].sort((a, b) => b.displayName.localeCompare(a.displayName));
      case "tier_desc":
        return [...result].sort((a, b) => b.tier - a.tier || a.displayName.localeCompare(b.displayName));
      case "tier_asc":
        return [...result].sort((a, b) => a.tier - b.tier || a.displayName.localeCompare(b.displayName));
      default:
        return result;
    }
  }, [filters, skills]);

  const hasActiveFilters = Boolean(
    (filters.q && filters.q.trim().length > 0) ||
    (filters.access && filters.access !== "all") ||
    (filters.domain && filters.domain !== "all") ||
    (filters.tier && filters.tier !== "all") ||
    (filters.sort && filters.sort !== "default")
  );

  return (
    <>
      <section className={`${styles.filterSection} ${isStickyUp ? styles.filterSectionSticky : ""}`}>
        <div className="container">
          <div className={styles.filterContainer}>
            {/* Row 1: Search bar + Tier dropdown + Sort dropdown */}
            <div className={styles.searchAndSortRow}>
              <div className={styles.searchWrapper}>
                <MagnifyingGlass size={18} weight="bold" className={styles.searchIcon} aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Search skills by name, domain, or capability..."
                  value={filters.q ?? ""}
                  onChange={(e) => updateFilters({ ...filters, q: e.target.value })}
                  className={styles.searchInput}
                  aria-label="Search skills"
                />
                {filters.q && (
                  <button
                    type="button"
                    onClick={() => updateFilters({ ...filters, q: "" })}
                    className={styles.searchClearBtn}
                    aria-label="Clear search query"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <div className={styles.selectGroup}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <Funnel size={16} color="var(--text-tertiary)" aria-hidden="true" />
                  <select
                    className={styles.selectControl}
                    value={filters.tier ?? "all"}
                    onChange={(e) => updateFilters({ ...filters, tier: e.target.value })}
                    aria-label="Filter by Tier"
                  >
                    {TIER_FILTER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <ArrowsDownUp size={16} color="var(--text-tertiary)" aria-hidden="true" />
                  <select
                    className={styles.selectControl}
                    value={filters.sort ?? "default"}
                    onChange={(e) => updateFilters({ ...filters, sort: e.target.value })}
                    aria-label="Sort skills"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Row 2: Access level buttons & Domain chips */}
            <div className={styles.filterBar} role="group" aria-label="Filter skills by access and domain">
              {ACCESS_FILTER_OPTIONS.map((option) => {
                const isActive = (filters.access ?? "all") === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={`${styles.filterBtn} ${isActive ? styles.filterBtnActive : ""}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      updateFilters({
                        ...filters,
                        access: option.value === "all" ? undefined : option.value,
                      })
                    }
                  >
                    {option.label}
                  </button>
                );
              })}

              <div className={styles.filterDivider} aria-hidden="true" />

              {domains.slice(0, 6).map((domain) => {
                const isActive = filters.domain === domain;
                return (
                  <button
                    key={domain}
                    type="button"
                    className={`${styles.filterBtn} ${isActive ? styles.filterBtnActive : ""}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      updateFilters({
                        ...filters,
                        domain: isActive ? undefined : domain,
                      })
                    }
                  >
                    <DomainIcon domain={domain} size={16} /> {domain}
                  </button>
                );
              })}

              {domains.length > 6 && (
                <select
                  className={styles.selectControl}
                  value={domains.slice(0, 6).includes(filters.domain ?? "") ? "" : (filters.domain ?? "")}
                  onChange={(e) =>
                    updateFilters({
                      ...filters,
                      domain: e.target.value ? e.target.value : undefined,
                    })
                  }
                  aria-label="More domains"
                >
                  <option value="">More domains...</option>
                  {domains.slice(6).map((domain) => (
                    <option key={domain} value={domain}>
                      {domain}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Row 3: Active filter pills & clear */}
            {hasActiveFilters && (
              <div className={styles.activeFiltersBar}>
                <span className={styles.activeFiltersLabel}>Active Filters:</span>
                {filters.q && (
                  <span className={styles.activeFilterPill}>
                    Search: &ldquo;{filters.q}&rdquo;
                    <button
                      type="button"
                      className={styles.activeFilterPillRemove}
                      onClick={() => updateFilters({ ...filters, q: "" })}
                      aria-label="Remove search filter"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
                {filters.access && filters.access !== "all" && (
                  <span className={styles.activeFilterPill}>
                    Access: {filters.access === "ordinary" ? "Free" : filters.access === "premium" ? "Pro" : "Enterprise"}
                    <button
                      type="button"
                      className={styles.activeFilterPillRemove}
                      onClick={() => updateFilters({ ...filters, access: undefined })}
                      aria-label="Remove access filter"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
                {filters.domain && filters.domain !== "all" && (
                  <span className={styles.activeFilterPill}>
                    Domain: {filters.domain}
                    <button
                      type="button"
                      className={styles.activeFilterPillRemove}
                      onClick={() => updateFilters({ ...filters, domain: undefined })}
                      aria-label="Remove domain filter"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
                {filters.tier && filters.tier !== "all" && (
                  <span className={styles.activeFilterPill}>
                    Tier: {TIER_LABELS[Number.parseInt(filters.tier, 10)] ?? filters.tier}
                    <button
                      type="button"
                      className={styles.activeFilterPillRemove}
                      onClick={() => updateFilters({ ...filters, tier: undefined })}
                      aria-label="Remove tier filter"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
                {filters.sort && filters.sort !== "default" && (
                  <span className={styles.activeFilterPill}>
                    Sort: {SORT_OPTIONS.find((s) => s.value === filters.sort)?.label ?? filters.sort}
                    <button
                      type="button"
                      className={styles.activeFilterPillRemove}
                      onClick={() => updateFilters({ ...filters, sort: undefined })}
                      aria-label="Reset sort order"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  className={styles.clearAllBtn}
                  onClick={() => updateFilters({})}
                >
                  Clear all filters
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={styles.gridSection}>
        <div className="container">
          <div className={styles.gridHeader}>
            <p className={styles.gridCount} aria-live="polite">
              Showing <strong>{filteredSkills.length}</strong> of {skills.length} skills
              {filters.domain && <> in <strong>{filters.domain}</strong></>}
              {filters.q && <> matching &ldquo;<strong>{filters.q}</strong>&rdquo;</>}
            </p>
            <Link href="/marketplace/templates" className="btn btn--ghost btn--sm">
              Browse workflow templates →
            </Link>
          </div>

          <div className={styles.grid}>
            {filteredSkills.length === 0 ? (
              <div className={styles.emptyState}>
                <p className={styles.emptyStateTitle}>No skills match your filters.</p>
                <p style={{ color: "var(--text-tertiary)", fontSize: "var(--text-sm)", marginBottom: "var(--space-4)" }}>
                  Try broadening your search term or clearing one of your active filters.
                </p>
                <button
                  type="button"
                  className={`btn btn--secondary ${styles.emptyStateAction}`}
                  onClick={() => updateFilters({})}
                >
                  Clear all filters
                </button>
              </div>
            ) : (
              filteredSkills.map((skill) => {
                const isPremium = skill.accessLevel === "premium";
                const isEnterprise = skill.accessLevel === "enterprise_only";
                // V2: NEW badge active for catalog items within 14 days and after user's baseline/cursor
                const skillPublishedAt = skill.firstPublishedAt ? new Date(skill.firstPublishedAt) : null;
                const showNewBadge = v2Enabled
                  ? (skillPublishedAt ? isItemNewV2({
                      firstPublishedAt: skillPublishedAt,
                      lastViewedAt,
                      baselineAt: baselineAt ? new Date(baselineAt) : undefined,
                    }) : false)
                  : false;

                return (
                  <Link
                    key={skill.skillName}
                    href={`/skills/${skill.skillName}`}
                    id={`marketplace-skill-${skill.skillName}`}
                    className={`${styles.card} ${isPremium ? styles.cardPremium : isEnterprise ? styles.cardEnterprise : styles.cardFree}`}
                    aria-label={`${skill.displayName} — ${isPremium ? "Pro" : isEnterprise ? "Enterprise" : "Free"}`}
                  >
                    <div className={styles.cardHeader}>
                      <div className={styles.cardIcon}>
                        <DomainIcon domain={skill.domain} size={24} />
                      </div>
                      <div className={styles.cardBadges}>
                        <NewBadge isNew={showNewBadge} />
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
                        {typeof skill.activationCount === "number" && skill.activationCount > 0 && (
                          <> · {skill.activationCount.toLocaleString()} uses</>
                        )}
                      </span>
                      <span className={styles.cardCta}>View skill →</span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          <div className={styles.ctaBanner}>
            <div>
              <h2 className={styles.ctaBannerTitle}>Ready to encode your domain expertise?</h2>
              <p className={styles.ctaBannerSub}>
                Use Skill Studio to generate a draft across all 13 SDS components. The submission gate checks required metadata, component presence, duplicates, and placeholder text; human SDS and security review are still required before publication.
                Submit the draft to the registry review queue.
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
    </>
  );
}
