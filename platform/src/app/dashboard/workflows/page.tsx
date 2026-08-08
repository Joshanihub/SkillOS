import { Metadata } from "next";
import Link from "next/link";
import { Plus, GitMerge, SlackLogo, ArrowsLeftRight, Lightning } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Agentic Workflows — SkillOS",
  description: "Automate reality by linking AI Skills to your Connectors.",
};

export default function WorkflowsPage() {
  return (
    <div style={{ maxWidth: 1000, margin: "0 auto" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-8)" }}>
        <div>
          <h1 style={{ fontSize: "var(--text-2xl)", fontWeight: 700, marginBottom: "var(--space-2)" }}>Agentic Workflows</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>
            Link the Agentic Orchestrator to your connectors to build automated AI pipelines.
          </p>
        </div>
        <button className="btn btn--primary">
          <Plus size={16} weight="bold" /> Create Workflow
        </button>
      </header>

      {/* Empty State / Examples */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "var(--space-4)" }}>
        
        {/* Placeholder Workflow 1 */}
        <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-4)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
              <div style={{ display: "flex", alignItems: "center" }}>
                <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}>
                  <GitMerge size={20} weight="duotone" />
                </div>
                <div style={{ width: 32, height: 2, background: "var(--border-strong)", margin: "0 -4px", zIndex: 1 }} />
                <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--accent)20", color: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}>
                  <Lightning size={20} weight="duotone" />
                </div>
                <div style={{ width: 32, height: 2, background: "var(--border-strong)", margin: "0 -4px", zIndex: 1 }} />
                <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}>
                  <SlackLogo size={20} weight="duotone" />
                </div>
              </div>
              <div>
                <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600 }}>Triage GitHub Issues</h3>
                <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Trigger: New Issue • Orchestrator • Slack</p>
              </div>
            </div>
            <span className="badge badge--stable">Active</span>
          </div>
          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
            Automatically reads new GitHub issues, delegates classification to the Software Engineer skill, and posts a summary to the #engineering channel in Slack.
          </p>
          <div style={{ marginTop: "var(--space-4)", display: "flex", gap: "var(--space-3)", borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Last run: 2 mins ago</span>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Total runs: 1,240</span>
          </div>
        </div>

        {/* Builder CTA */}
        <div style={{ 
          marginTop: "var(--space-8)",
          padding: "var(--space-12)", 
          textAlign: "center", 
          border: "1px dashed var(--border-strong)", 
          borderRadius: "var(--radius-xl)",
          background: "var(--surface-1)"
        }}>
          <div style={{ 
            width: 48, height: 48, borderRadius: "50%", background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)",
            display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto var(--space-4)", color: "var(--text-tertiary)"
          }}>
            <ArrowsLeftRight size={24} weight="duotone" />
          </div>
          <h3 style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: "var(--space-2)" }}>Design your first Agentic Workflow</h3>
          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", maxWidth: 400, marginInline: "auto", marginBottom: "var(--space-6)" }}>
            Link triggers from external tools to SkillOS agents. Let the Agentic Orchestrator handle routing, retries, and data transformations.
          </p>
          <button className="btn btn--outline">
            Open Workflow Builder
          </button>
        </div>

      </div>
    </div>
  );
}
