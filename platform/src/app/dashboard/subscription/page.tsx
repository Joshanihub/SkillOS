import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle, Clock, CreditCard, Wrench } from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Subscription — SkillOS",
  description: "View the current SkillOS plan and billing availability.",
};

const PLAN_COPY: Record<string, { label: string; description: string }> = {
  free: {
    label: "Free",
    description: "Your account has access to the publicly available parts of SkillOS.",
  },
  pro: {
    label: "Pro",
    description: "Your account is marked as Pro. Billing changes are not available from this page yet.",
  },
  team: {
    label: "Team",
    description: "Your account is marked as Team. Billing changes are not available from this page yet.",
  },
  enterprise: {
    label: "Enterprise",
    description: "Your account is marked as Enterprise. Billing changes are not available from this page yet.",
  },
};

export default async function SubscriptionPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/subscription");

  const plan = session.user.plan ?? "free";
  const planCopy = PLAN_COPY[plan] ?? PLAN_COPY.free;

  return (
    <div className="container section" style={{ maxWidth: 860 }}>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/dashboard" className="breadcrumb__link">Dashboard</Link>
        <span className="breadcrumb__sep" aria-hidden="true">›</span>
        <span className="breadcrumb__current">Subscription</span>
      </nav>

      <header style={{ marginBottom: "var(--space-8)" }}>
        <div style={{ color: "var(--accent)", marginBottom: "var(--space-4)" }}>
          <CreditCard size={34} weight="duotone" aria-hidden="true" />
        </div>
        <h1 style={{ marginBottom: "var(--space-2)" }}>Subscription</h1>
        <p style={{ color: "var(--text-secondary)", maxWidth: "58ch" }}>
          Your account plan is shown below. Self-service billing and paid-plan checkout are not open yet.
        </p>
      </header>

      <section className="card card--elevated" aria-labelledby="current-plan-heading" style={{ marginBottom: "var(--space-6)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-4)" }}>
          <CheckCircle size={24} weight="duotone" color="var(--green)" aria-hidden="true" />
          <div>
            <p className="overline" style={{ marginBottom: "var(--space-2)" }}>Current plan</p>
            <h2 id="current-plan-heading" style={{ fontSize: "var(--text-2xl)", marginBottom: "var(--space-2)" }}>{planCopy.label}</h2>
            <p style={{ color: "var(--text-secondary)" }}>{planCopy.description}</p>
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="billing-status-heading">
        <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-4)" }}>
          <Wrench size={24} weight="duotone" color="var(--amber)" aria-hidden="true" />
          <div>
            <h2 id="billing-status-heading" style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-2)" }}>Billing is not available yet</h2>
            <p style={{ color: "var(--text-secondary)", marginBottom: "var(--space-5)" }}>
              No checkout, plan change, payment update, or invoice action is enabled from this environment. We do not collect payment information until that path is configured and verified.
            </p>
            <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
              <Link href="/pricing" className="btn btn--secondary">View plan status</Link>
              <Link href="/dashboard" className="btn btn--ghost">Back to dashboard</Link>
            </div>
          </div>
        </div>
      </section>

      <p style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginTop: "var(--space-6)", color: "var(--text-tertiary)", fontSize: "var(--text-xs)" }}>
        <Clock size={15} aria-hidden="true" /> This page will surface billing controls only after the payment provider and webhook are configured.
      </p>
    </div>
  );
}
