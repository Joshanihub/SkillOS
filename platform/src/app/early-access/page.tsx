import type { Metadata } from "next";
import { WaitlistForm } from "@/components/WaitlistForm";
import { Sparkle, ShieldCheck, Terminal, Lightning } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Early Access — SkillOS Labs Inc",
  description: "Request early access to SkillOS Labs Inc enterprise agent features, private registry, and automated workflows.",
};

export default function EarlyAccessPage() {
  return (
    <div className="page-body" style={{ minHeight: "85vh", display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div className="container" style={{ maxWidth: 860, margin: "0 auto", padding: "var(--space-12) var(--space-4)" }}>
        <div style={{ textAlign: "center", marginBottom: "var(--space-8)" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "var(--space-2)",
              padding: "4px 12px",
              borderRadius: "var(--radius-full)",
              background: "var(--accent-muted, rgba(232, 96, 31, 0.1))",
              color: "var(--accent)",
              fontSize: "var(--text-xs)",
              fontWeight: 650,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              marginBottom: "var(--space-4)",
            }}
          >
            <Sparkle size={14} weight="fill" /> VIP Access Gate
          </div>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(2.2rem, 5vw, 3.5rem)",
              fontWeight: 700,
              letterSpacing: "-0.03em",
              color: "var(--text-primary)",
              lineHeight: 1.15,
              margin: "0 0 var(--space-4)",
            }}
          >
            Join the SkillOS Early Access
          </h1>
          <p
            style={{
              fontSize: "clamp(1rem, 2vw, 1.2rem)",
              color: "var(--text-secondary)",
              maxWidth: "58ch",
              margin: "0 auto",
              lineHeight: 1.6,
            }}
          >
            Get priority access to enterprise agent sandboxes, private skill registries, and automated multi-skill workflows before general availability.
          </p>
        </div>

        {/* Feature Highlights Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "var(--space-4)",
            marginBottom: "var(--space-8)",
          }}
        >
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-xl)",
              padding: "var(--space-5)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-2)",
            }}
          >
            <div style={{ color: "var(--accent)" }}>
              <Terminal size={24} weight="duotone" />
            </div>
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
              MCP-Native Agents
            </h3>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", margin: 0, lineHeight: 1.5 }}>
              Use the MCP endpoint with compatible clients. The available tool set depends on the current deployment and authorization.
            </p>
          </div>

          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-xl)",
              padding: "var(--space-5)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-2)",
            }}
          >
            <div style={{ color: "#22c55e" }}>
              <ShieldCheck size={24} weight="duotone" />
            </div>
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
              Egress Monotonicity
            </h3>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", margin: 0, lineHeight: 1.5 }}>
              Authorization and policy checks apply to supported requests. They do not guarantee that no data can ever leave a system.
            </p>
          </div>

          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-xl)",
              padding: "var(--space-5)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-2)",
            }}
          >
            <div style={{ color: "#3b82f6" }}>
              <Lightning size={24} weight="duotone" />
            </div>
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
              Multi-Skill Orchestration
            </h3>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", margin: 0, lineHeight: 1.5 }}>
              Chain configured skills into developer and operations workflows. Recovery depends on the workflow steps and runtime configuration.
            </p>
          </div>
        </div>

        {/* Form Container */}
        <div
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-2xl)",
            padding: "clamp(var(--space-6), 5vw, var(--space-10))",
            boxShadow: "var(--shadow-md, 0 12px 36px rgba(0,0,0,0.08))",
          }}
        >
          <WaitlistForm
            source="homepage"
            heading="Reserve your spot in the queue"
            subheading="Enter your developer or team email. We will notify you as soon as your access batch activates."
          />
        </div>

        <div style={{ textAlign: "center", marginTop: "var(--space-6)" }}>
          <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
            Already have an active account?{" "}
            <Link href="/login" style={{ color: "var(--accent)", textDecoration: "underline" }}>
              Sign in to Dashboard
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
