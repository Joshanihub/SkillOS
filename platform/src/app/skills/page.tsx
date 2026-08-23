import type { Metadata } from "next";
import Link from "next/link";
import { getAllSkills } from "@/lib/skill-reader";
import type { AccessLevel } from "@/lib/skill-reader";

export const metadata: Metadata = {
  title: "Browse Skills — SkillOS",
  description: "Browse all SkillOS skills across every tier and industry vertical.",
};

const TIER_LABELS: Record<number, string> = {
  0: "Core",
  1: "Domain",
  2: "Specialist",
  3: "Advanced",
  4: "Enterprise",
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

export default async function SkillsPage({
  searchParams,
}: {
  searchParams: Promise<{ tier?: string; access?: string; domain?: string; q?: string }>;
}) {
  const params = await searchParams;
  const skills = await getAllSkills();

  // Collect unique domains for filter
  const domains = [...new Set(skills.map((s) => s.domain))].sort();

  // Apply filters
  let filtered = skills;
  if (params.tier) {
    const t = parseInt(params.tier, 10);
    filtered = filtered.filter((s) => s.tier === t);
  }
  if (params.access && params.access !== "all") {
    filtered = filtered.filter((s) => s.accessLevel === (params.access as AccessLevel));
  }
  if (params.domain) {
    filtered = filtered.filter((s) => s.domain === params.domain);
  }
  if (params.q) {
    const q = params.q.toLowerCase();
    filtered = filtered.filter(
      (s) =>
        s.displayName.toLowerCase().includes(q) ||
        s.domain.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  const freeCount = skills.filter((s) => s.accessLevel === "ordinary").length;
  const tierCounts = [0, 1, 2, 3, 4].map((t) => ({
    tier: t,
    count: skills.filter((s) => s.tier === t).length,
  }));

  return (
    <div className="container section" style={{ paddingTop: "calc(var(--space-20) + 64px)" }}>
      {/* Header */}
      <div style={{ marginBottom: "var(--space-10)" }}>
        <h1 style={{ marginBottom: "var(--space-3)" }}>Skills Registry</h1>
        <p style={{ marginBottom: "var(--space-6)" }}>
          {skills.length} skills across {[...new Set(skills.map((s) => s.domain))].length} domains.{" "}
          <strong>{freeCount} free</strong> — no account required to browse.
        </p>

        {/* Search */}
        <form method="get" action="/skills" style={{ display: "flex", gap: "var(--space-3)", marginBottom: "var(--space-6)", flexWrap: "wrap" }}>
          <input
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search skills, domains, tags…"
            className="input"
            style={{ maxWidth: 340 }}
            aria-label="Search skills"
            id="skills-search"
          />
          {/* Preserve other filters */}
          {params.tier   && <input type="hidden" name="tier"   value={params.tier} />}
          {params.access && <input type="hidden" name="access" value={params.access} />}
          {params.domain && <input type="hidden" name="domain" value={params.domain} />}
          <button type="submit" className="btn btn--primary">Search</button>
          {(params.q || params.tier || params.access || params.domain) && (
            <Link href="/skills" className="btn btn--ghost">Clear filters</Link>
          )}
        </form>

        {/* Filters row */}
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", alignItems: "center" }}>
          {/* Tier pills */}
          <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
            <Link
              href={buildUrl(params, "tier", undefined)}
              className={`btn btn--sm ${!params.tier ? "btn--primary" : "btn--secondary"}`}
              id="filter-tier-all"
            >
              All tiers
            </Link>
            {tierCounts.filter(t => t.count > 0).map(({ tier, count }) => (
              <Link
                key={tier}
                href={buildUrl(params, "tier", String(tier))}
                className={`btn btn--sm ${params.tier === String(tier) ? "btn--primary" : "btn--secondary"}`}
                id={`filter-tier-${tier}`}
              >
                Tier {tier} · {count}
              </Link>
            ))}
          </div>

          <div style={{ width: 1, height: 24, background: "var(--surface-2)" }} />

          {/* Access pills */}
          {(["all","ordinary","premium","enterprise_only"] as const).map((a) => (
            <Link
              key={a}
              href={buildUrl(params, "access", a === "all" ? undefined : a)}
              className={`btn btn--sm ${(!params.access && a === "all") || params.access === a ? "btn--primary" : "btn--secondary"}`}
              id={`filter-access-${a}`}
            >
              {a === "all" ? "All access" : a === "ordinary" ? "Free" : a === "premium" ? "Pro" : "Enterprise"}
            </Link>
          ))}

          <div style={{ width: 1, height: 24, background: "var(--surface-2)" }} />

          {/* Domain select */}
          <form method="get" action="/skills">
            {params.tier   && <input type="hidden" name="tier"   value={params.tier} />}
            {params.access && <input type="hidden" name="access" value={params.access} />}
            {params.q      && <input type="hidden" name="q"      value={params.q} />}
            <select
              name="domain"
              defaultValue={params.domain ?? ""}
              className="input"
              style={{ width: "auto", paddingRight: "var(--space-6)" }}
              aria-label="Filter by domain"
              id="filter-domain"
              onChange={undefined}
            >
              <option value="">All domains</option>
              {domains.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </form>
        </div>
      </div>

      {/* Results count */}
      <div style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", marginBottom: "var(--space-6)", fontWeight: 500 }}>
        {filtered.length === skills.length
          ? `Showing all ${skills.length} skills`
          : `${filtered.length} of ${skills.length} skills`}
      </div>

      {/* Skills grid */}
      {filtered.length > 0 ? (
        <div className="grid--skills">
          {filtered.map((skill) => {
            const tierColor = `var(--tier-${skill.tier})`;
            const icon = DOMAIN_ICONS[skill.domain] ?? "🧠";
            return (
              <Link
                key={skill.skillName}
                href={`/skills/${skill.skillName}`}
                className={`skill-card skill-card--${skill.accessLevel === "ordinary" ? "ordinary" : "premium"}`}
                id={`skill-card-${skill.skillName}`}
                aria-label={`${skill.displayName} — Tier ${skill.tier} ${skill.domain} skill`}
              >
                {/* Icon */}
                <div
                  className="skill-card__icon"
                  style={{ background: `${tierColor}18`, border: `1px solid ${tierColor}30` }}
                >
                  {icon}
                </div>

                {/* Domain */}
                <div className="skill-card__domain">{skill.domain}</div>

                {/* Title */}
                <div className="skill-card__title">{skill.displayName}</div>

                {/* Description */}
                <p className="skill-card__desc">{skill.description}</p>

                {/* Footer */}
                <div className="skill-card__footer">
                  <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                    <span className={`badge badge--tier-${skill.tier}`}>
                      Tier {skill.tier} · {TIER_LABELS[skill.tier]}
                    </span>
                    <span className={`badge badge--${skill.accessLevel === "ordinary" ? "free" : skill.accessLevel === "premium" ? "pro" : "enterprise"}`}>
                      {skill.accessLevel === "ordinary" ? "Free" : skill.accessLevel === "premium" ? "PRO" : "Enterprise"}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600 }}>
                      v{skill.version}
                    </span>
                    {skill.platforms.length > 0 && (
                      <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 500 }}>
                        · {skill.platforms.length} model{skill.platforms.length !== 1 ? "s" : ""}
                      </span>
                    )}
                    {skill.activationCount > 0 && (
                      <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 500 }}>
                        · {skill.activationCount} uses
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="card" style={{ textAlign: "center", padding: "var(--space-16)" }}>
          <div style={{ fontSize: "2.5rem", marginBottom: "var(--space-4)" }}>🔍</div>
          <h2 style={{ fontSize: "var(--text-2xl)", marginBottom: "var(--space-3)" }}>No skills match</h2>
          <p style={{ marginBottom: "var(--space-6)" }}>Try adjusting your filters, or record your expertise in Skill Studio.</p>
          <div style={{ display: "flex", gap: "var(--space-3)", justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/skills" className="btn btn--primary">Clear filters</Link>
            <Link href="/studio" className="btn btn--secondary">Record a skill →</Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** Build a URL that modifies one filter param while preserving the rest */
function buildUrl(
  params: { tier?: string; access?: string; domain?: string; q?: string },
  key: string,
  value: string | undefined
): string {
  const p = new URLSearchParams();
  const merged = { ...params, [key]: value };
  Object.entries(merged).forEach(([k, v]) => {
    if (v !== undefined && v !== "") p.set(k, v);
  });
  const qs = p.toString();
  return qs ? `/skills?${qs}` : "/skills";
}
