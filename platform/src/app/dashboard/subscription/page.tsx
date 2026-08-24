import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Subscription — SkillOS",
  description: "Manage your SkillOS plan and skill activation quota.",
};

const PLAN_DETAILS: Record<
  string,
  {
    icon: string;
    label: string;
    tagline: string;
    color: string;
    features: string[];
  }
> = {
  free: {
    icon: "🌱",
    label: "Free",
    tagline: "Everything you need to get started with SkillOS.",
    color: "#a8a29e",
    features: [
      "1 API key",
      "50 skill activations / day",
      "Access to all Tier 0–1 skills",
      "Community support",
    ],
  },
  pro: {
    icon: "⚡",
    label: "Pro",
    tagline: "For serious developers and power users.",
    color: "#e8601f",
    features: [
      "5 API keys",
      "500 skill activations / day",
      "Access to all Tier 0–3 skills",
      "chain_skills & create_workflow",
      "Priority support",
    ],
  },
  team: {
    icon: "🚀",
    label: "Team",
    tagline: "For teams building with SkillOS together.",
    color: "#a78bfa",
    features: [
      "25 API keys",
      "5 000 skill activations / day",
      "All skills including Tier 4",
      "Shared team skill registry",
      "Audit log access",
      "Dedicated Slack support",
    ],
  },
  enterprise: {
    icon: "🏢",
    label: "Enterprise",
    tagline: "Custom limits, SLA, and private skill registry.",
    color: "#60a5fa",
    features: [
      "Unlimited API keys",
      "Unlimited skill activations",
      "Private skill registry",
      "Custom SDS validator rules",
      "SSO & SAML",
      "Enterprise SLA",
      "Dedicated engineering support",
    ],
  },
};

const UPGRADE_PLANS = [
  {
    key: "pro",
    price: "$19",
    period: "/month",
    highlighted: true,
    cta: "Upgrade to Pro",
  },
  {
    key: "team",
    price: "$79",
    period: "/month",
    highlighted: false,
    cta: "Upgrade to Team",
  },
  {
    key: "enterprise",
    price: "Custom",
    period: "",
    highlighted: false,
    cta: "Contact Sales",
  },
];

interface UsageStat {
  label: string;
  used: number;
  limit: number;
  unit: string;
}

async function getSubscriptionData(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email:        true,
      createdAt:    true,
      subscription: { select: { plan: true } },
    },
  });

  const plan = (user?.subscription?.plan ?? "free") as string;
  const planInfo = PLAN_DETAILS[plan] ?? PLAN_DETAILS.free;

  // Pull today's usage
  const today = new Date().toISOString().split("T")[0]; // "YYYY-MM-DD"

  const dailyUsage = await prisma.rateLimitUsage.findFirst({
    where:   { userId, date: today },
    orderBy: { updatedAt: "desc" },
  });

  const apiKeyCount = await prisma.apiKey.count({
    where: { userId, revokedAt: null },
  });

  // Sum activations for today from skillBreakdown JSON string
  const activationCount = dailyUsage
    ? Object.values(JSON.parse(dailyUsage.skillBreakdown ?? "{}") as Record<string, number>).reduce((a, b) => a + b, 0)
    : 0;

  const limits: Record<string, { keys: number; daily: number }> = {
    free:       { keys: 1,   daily: 50 },
    pro:        { keys: 5,   daily: 500 },
    team:       { keys: 25,  daily: 5000 },
    enterprise: { keys: 999, daily: 999999 },
  };
  const planLimits = limits[plan] ?? limits.free;

  const usage: UsageStat[] = [
    { label: "API Keys",                used: apiKeyCount,      limit: planLimits.keys,  unit: "keys" },
    { label: "Skill Activations Today", used: activationCount,  limit: planLimits.daily, unit: "activations" },
  ];

  return { plan, planInfo, planLimits, usage, user };
}

export default async function SubscriptionPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { plan, planInfo, usage, user } = await getSubscriptionData(session.user.id);
  const upgradeOptions = UPGRADE_PLANS.filter((p) => p.key !== plan && plan !== "enterprise");

  return (
    <main className="container section">
      {/* Breadcrumb */}
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/dashboard" className="breadcrumb__link">Dashboard</Link>
        <span className="breadcrumb__sep">›</span>
        <span className="breadcrumb__current">Subscription</span>
      </nav>

      <h1 style={{ marginBottom: "var(--space-2)" }}>Your Plan</h1>
      <p style={{ marginBottom: "var(--space-8)", color: "var(--text-secondary)" }}>
        Manage your SkillOS subscription and usage.
      </p>

      {/* Current plan card */}
      <div className="plan-current" id="current-plan">
        <div className="plan-current__icon" role="img" aria-label={planInfo.label}>
          {planInfo.icon}
        </div>
        <div className="plan-current__body">
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-1)" }}>
            <span className="plan-current__name">{planInfo.label} Plan</span>
            <span
              className="badge"
              style={{ background: `${planInfo.color}20`, color: planInfo.color, borderColor: `${planInfo.color}40` }}
            >
              Active
            </span>
          </div>
          <p className="plan-current__meta">{planInfo.tagline}</p>
          <p className="plan-current__meta" style={{ marginTop: "var(--space-1)" }}>
            Member since {user?.createdAt ? new Date(user.createdAt).toLocaleDateString("en-GB", { year: "numeric", month: "long" }) : "—"}
          </p>
        </div>
        <div className="plan-current__features" style={{ marginLeft: "auto" }}>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
            {planInfo.features.map((f) => (
              <li key={f} style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", display: "flex", gap: "var(--space-2)" }}>
                <span style={{ color: "var(--accent)", fontWeight: 700 }}>✓</span>
                {f}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Usage stats */}
      <h2 style={{ marginBottom: "var(--space-5)" }}>Usage</h2>
      <div className="grid grid--3" style={{ marginBottom: "var(--space-12)" }}>
        {usage.map((stat) => {
          const pct = stat.limit >= 999999 ? 0 : Math.min(100, Math.round((stat.used / stat.limit) * 100));
          const isNearLimit = pct > 80;
          return (
            <div className="card card--elevated" key={stat.label} id={`usage-${stat.label.replace(/\s+/g, "-").toLowerCase()}`}>
              <div style={{ marginBottom: "var(--space-2)" }}>
                <span style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", fontWeight: 500 }}>
                  {stat.label}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "var(--space-2)", marginBottom: "var(--space-3)" }}>
                <span style={{ fontSize: "var(--text-2xl)", fontWeight: 900, color: isNearLimit ? "#ef4444" : "var(--text-primary)" }}>
                  {stat.used.toLocaleString()}
                </span>
                <span style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>
                  {stat.limit >= 999999 ? "/ unlimited" : `/ ${stat.limit.toLocaleString()}`}
                </span>
              </div>
              {stat.limit < 999999 && (
                <>
                  <div className="plan-usage-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className="plan-usage-bar__fill"
                      style={{
                        width: `${pct}%`,
                        background: isNearLimit ? "#ef4444" : "var(--accent)",
                      }}
                    />
                  </div>
                  <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "var(--space-2)" }}>
                    {pct}% used
                    {isNearLimit && " — approaching limit"}
                  </p>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Upgrade options */}
      {upgradeOptions.length > 0 && (
        <>
          <h2 style={{ marginBottom: "var(--space-3)" }}>Upgrade Your Plan</h2>
          <p style={{ color: "var(--text-secondary)", marginBottom: "var(--space-6)" }}>
            Get more skill activations, API keys, and access to advanced skills.
          </p>
          <div className="plan-upgrade-grid">
            {upgradeOptions.map((opt) => {
              const info = PLAN_DETAILS[opt.key];
              return (
                <div
                  className={`plan-upgrade-card${opt.highlighted ? " plan-upgrade-card--highlighted" : ""}`}
                  key={opt.key}
                  id={`upgrade-${opt.key}`}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-2)" }}>
                    <span style={{ fontSize: "1.5rem" }}>{info.icon}</span>
                    {opt.highlighted && (
                      <span className="badge badge--tier-1" style={{ fontSize: "var(--text-xs)" }}>Most Popular</span>
                    )}
                  </div>
                  <div className="plan-upgrade-card__name">{info.label}</div>
                  <div className="plan-upgrade-card__price">
                    {opt.price}
                    {opt.period && <span>{opt.period}</span>}
                  </div>
                  <ul className="plan-upgrade-card__features">
                    {info.features.map((f) => (
                      <li key={f} className="plan-upgrade-card__feature">{f}</li>
                    ))}
                  </ul>
                  {opt.key === "enterprise" ? (
                    <a
                      href="mailto:hello@skillos.dev?subject=Enterprise%20Inquiry"
                      className={`btn ${opt.highlighted ? "btn--primary" : "btn--secondary"}`}
                      id={`cta-${opt.key}`}
                    >
                      {opt.cta}
                    </a>
                  ) : (
                    <button
                      className={`btn ${opt.highlighted ? "btn--primary" : "btn--secondary"}`}
                      id={`cta-${opt.key}`}
                      aria-label={`Upgrade to ${info.label} plan`}
                      onClick={() => {
                        // Stripe/Lemon Squeezy checkout — wire up when payment provider is configured
                        alert(`Stripe checkout for ${info.label} plan — configure STRIPE_SECRET_KEY in .env.local`);
                      }}
                    >
                      {opt.cta}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {plan === "enterprise" && (
        <div className="card card--elevated" style={{ textAlign: "center", padding: "var(--space-12)" }}>
          <div style={{ fontSize: "3rem", marginBottom: "var(--space-4)" }}>🏢</div>
          <h2 style={{ marginBottom: "var(--space-3)" }}>You're on Enterprise</h2>
          <p style={{ color: "var(--text-secondary)", marginBottom: "var(--space-6)" }}>
            You have unlimited access. For plan changes, seat adjustments, or SLA reviews,
            contact your account manager.
          </p>
          <a href="mailto:enterprise@skillos.dev" className="btn btn--primary" id="enterprise-contact">
            Contact Account Manager
          </a>
        </div>
      )}
    </main>
  );
}
