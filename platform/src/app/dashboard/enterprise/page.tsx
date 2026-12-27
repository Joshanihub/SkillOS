import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Buildings,
  Certificate,
  Database,
  EnvelopeSimple,
  GitBranch,
  Lock,
  ShieldCheck,
  UsersThree,
} from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Enterprise — SkillOS Labs Inc",
  description: "Current enterprise feature availability and implementation status.",
};

const ENTERPRISE_FEATURES = [
  {
    icon: Lock,
    title: "Enterprise SSO",
    description:
      "SAML/OIDC federation, MFA enforcement, and just-in-time provisioning are not available in this deployment.",
    status: "not-available" as const,
  },
  {
    icon: Database,
    title: "VPC Data Residency",
    description:
      "Private VPC deployment and verified zero-egress isolation are not available in this deployment.",
    status: "not-available" as const,
  },
  {
    icon: Certificate,
    title: "Audit Streams",
    description:
      "A durable customer-configured SIEM stream with delivery acknowledgements and replay is not available in this deployment. The platform stores selected audit and execution records internally.",
    status: "not-available" as const,
  },
  {
    icon: ShieldCheck,
    title: "Deployment Constitution Governance",
    description:
      "Constitution documents can be created and validated, but this does not establish that every runtime path enforces their rules. This is a limited configuration surface, not a complete deployment control.",
    status: "limited" as const,
  },
  {
    icon: GitBranch,
    title: "Private Skill Registry",
    description:
      "Private registry hosting and organization-scoped publishing are not available in this deployment.",
    status: "not-available" as const,
  },
  {
    icon: UsersThree,
    title: "Multi-Team Workforce Orchestration",
    description:
      "Basic organization membership, registry-skill seats, and recorded one-call runs are supported. Nested team hierarchies and cross-business-unit policy enforcement are not implemented.",
    status: "limited" as const,
  },
];

export default async function EnterprisePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/enterprise");

  const plan = session.user.plan ?? "free";
  const isEnterprise = session.user.founderAccess === true || plan === "enterprise";

  return (
    <div className="page-body">
      <div
        className="container section"
        style={{ maxWidth: 900 }}
      >
      {/* Header */}
      <div style={{ marginBottom: "var(--space-8)" }}>
        <div
          style={{
            display: "flex",
            gap: "var(--space-2)",
            alignItems: "center",
            marginBottom: "var(--space-2)",
            fontSize: "var(--text-sm)",
          }}
        >
          <Link href="/dashboard" style={{ color: "var(--text-tertiary)" }}>
            Dashboard
          </Link>
          <span style={{ color: "var(--text-tertiary)" }}>›</span>
          <span style={{ color: "var(--text-secondary)" }}>Enterprise</span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-3)",
            marginBottom: "var(--space-3)",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              background: "var(--surface-1)",
              padding: "var(--space-3)",
              borderRadius: "var(--radius-full)",
            }}
          >
            <Buildings size={28} weight="duotone" color="var(--accent)" />
          </div>
          <div>
            <h1 style={{ fontSize: "var(--text-2xl)", margin: 0 }}>
              Enterprise SDK
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: "var(--text-sm)",
                color: "var(--text-secondary)",
              }}
            >
              Current availability for enterprise controls. A plan label does not prove that a feature or compliance control is active.
            </p>
          </div>
        </div>
      </div>

      {/* Plan notice */}
      {!isEnterprise && (
        <div
          className="card"
          style={{
            marginBottom: "var(--space-8)",
            background:
              "linear-gradient(135deg, var(--surface-1) 0%, var(--surface-2) 100%)",
            border: "1px solid var(--accent)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "var(--space-4)",
          }}
        >
          <div>
            <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-1)" }}>
              Enterprise plan required
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: "var(--text-sm)",
                color: "var(--text-secondary)",
              }}
            >
              You&apos;re on the{" "}
              <strong style={{ textTransform: "capitalize" }}>{plan}</strong>{" "}
              plan. Plan access alone does not activate SSO, VPC residency, or private registries; those capabilities are not available in this deployment.
            </p>
          </div>
          <div style={{ display: "flex", gap: "var(--space-3)", flexShrink: 0 }}>
            <Link
              href="/pricing"
              className="btn btn--secondary"
              style={{ fontSize: "var(--text-sm)" }}
            >
              View Pricing
            </Link>
            <Link
              href="/contact"
              className="btn btn--primary"
              style={{ fontSize: "var(--text-sm)" }}
            >
              Talk to Sales <ArrowRight size={14} weight="bold" />
            </Link>
          </div>
        </div>
      )}

      {/* Feature grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: "var(--space-4)",
          marginBottom: "var(--space-10)",
        }}
      >
        {ENTERPRISE_FEATURES.map(({ icon: Icon, title, description, status }) => (
          <div
            key={title}
            className="card"
            style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
              }}
            >
              <div
                style={{
                  background: "var(--surface-2)",
                  padding: "var(--space-2)",
                  borderRadius: "var(--radius-md)",
                  display: "inline-flex",
                }}
              >
                <Icon size={20} weight="duotone" color="var(--accent)" />
              </div>
              <span
                className={`badge badge--${status === "limited" ? "pro" : "free"}`}
                style={{ fontSize: "var(--text-xs)" }}
              >
                {status === "limited" ? "Limited implementation" : "Not available"}
              </span>
            </div>
            <div>
              <h3 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-1)" }}>
                {title}
              </h3>
              <p
                style={{
                  fontSize: "var(--text-sm)",
                  color: "var(--text-secondary)",
                  margin: 0,
                  lineHeight: 1.6,
                }}
              >
                {description}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Contact CTA */}
      <div
        className="card"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          padding: "var(--space-10)",
          background: "var(--bg-surface)",
          border: "1px solid var(--border-default)",
        }}
      >
        <EnvelopeSimple
          size={36}
          weight="duotone"
          color="var(--accent)"
          style={{ marginBottom: "var(--space-4)", marginInline: "auto", display: "block" }}
        />
        <h2 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-3)" }}>
          Ready to deploy AI at enterprise scale?
        </h2>
        <p
          style={{
            fontSize: "var(--text-sm)",
            color: "var(--text-secondary)",
            marginBottom: "var(--space-6)",
            maxWidth: 480,
            margin: "0 auto var(--space-6)",
          }}
        >
          We work with regulated industries — healthcare, fintech, legal, and
          government — to design compliant AI deployment architectures on top of
          SkillOS Labs Inc governance infrastructure.
        </p>
        <div
          style={{ display: "flex", gap: "var(--space-3)", justifyContent: "center", flexWrap: "wrap" }}
        >
          <Link href="/contact" className="btn btn--primary">
            Schedule a call <ArrowRight size={14} weight="bold" />
          </Link>
          <Link href="/docs/getting-started" className="btn btn--secondary">
            Read the docs
          </Link>
        </div>
      </div>
    </div>
  </div>
  );
}
