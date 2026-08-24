import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import { CreateKeyForm } from "./CreateKeyForm";

export const metadata: Metadata = { title: "API Keys — Dashboard — SkillOS" };

const MAX_KEYS: Record<string, number> = {
  free: 1, pro: 5, team: 25, enterprise: 999,
};

function formatAgo(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default async function ApiKeysPage() {
  const session = await auth();
  if (!session) redirect("/login?from=/dashboard/api-keys");

  const plan        = session.user.plan ?? "free";
  const maxForPlan  = MAX_KEYS[plan] ?? 1;

  // Real DB query — only active (non-revoked) keys
  const apiKeys = await prisma.apiKey.findMany({
    where:   { userId: session.user.id, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id:         true,
      name:       true,
      keyPrefix:  true,
      scope:      true,
      lastUsedAt: true,
      expiresAt:  true,
      createdAt:  true,
    },
  });

  const canCreate = apiKeys.length < maxForPlan;

  return (
    <div className="container section" style={{ paddingTop: "calc(var(--space-16) + 64px)", maxWidth: 860 }}>
      {/* Header */}
      <div style={{ marginBottom: "var(--space-8)" }}>
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", marginBottom: "var(--space-2)", fontSize: "var(--text-sm)" }}>
          <Link href="/dashboard" style={{ color: "var(--text-tertiary)" }}>Dashboard</Link>
          <span style={{ color: "var(--text-tertiary)" }}>›</span>
          <span style={{ color: "var(--text-secondary)" }}>API Keys</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "var(--space-4)" }}>
          <div>
            <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: "var(--space-2)" }}>API Keys</h1>
            <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>
              {apiKeys.length} of {maxForPlan === 999 ? "unlimited" : maxForPlan} keys used ·{" "}
              <strong style={{ color: "var(--accent)", textTransform: "capitalize" }}>{plan}</strong> plan
              {plan === "free" && (
                <> · <Link href="/pricing" style={{ color: "var(--accent)" }}>Upgrade for more →</Link></>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Create form */}
      {canCreate ? (
        <div className="card" style={{ marginBottom: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-5)" }}>Create New Key</h2>
          <CreateKeyForm />
        </div>
      ) : (
        <div className="card" style={{ marginBottom: "var(--space-6)", background: "var(--surface-0)", border: "1px solid var(--surface-3)" }}>
          <p style={{ fontSize: "var(--text-sm)", margin: 0 }}>
            You&apos;ve reached the key limit for the <strong>{plan}</strong> plan ({maxForPlan} keys).{" "}
            <Link href="/pricing">Upgrade to create more →</Link>
          </p>
        </div>
      )}

      {/* Keys table */}
      <div className="card" style={{ padding: 0, overflow: "hidden", marginBottom: "var(--space-6)" }}>
        <div style={{ padding: "var(--space-4) var(--space-6)", borderBottom: "1px solid var(--surface-2)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ fontSize: "var(--text-base)", margin: 0 }}>Active Keys</h2>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
            {apiKeys.length} key{apiKeys.length !== 1 ? "s" : ""}
          </span>
        </div>

        {apiKeys.length === 0 ? (
          <div style={{ padding: "var(--space-12)", textAlign: "center" }}>
            <div style={{ fontSize: "2rem", marginBottom: "var(--space-3)" }}>🔑</div>
            <h3 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)" }}>No API keys yet</h3>
            <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>Create your first key above to get programmatic access.</p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
              <thead>
                <tr style={{ background: "var(--surface-1)" }}>
                  {["Name", "Key", "Scope", "Last Used", "Expires", ""].map(h => (
                    <th key={h} style={{ padding: "var(--space-3) var(--space-4)", textAlign: "left", fontWeight: 700, fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-tertiary)", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {apiKeys.map(key => (
                  <tr key={key.id} style={{ borderTop: "1px solid var(--surface-2)" }} id={`api-key-row-${key.id}`}>
                    <td style={{ padding: "var(--space-4) var(--space-4)", fontWeight: 600 }}>{key.name}</td>
                    <td style={{ padding: "var(--space-4) var(--space-4)" }}>
                      <code style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", background: "var(--surface-2)", padding: "2px 8px", borderRadius: "var(--radius-sm)" }}>
                        {key.keyPrefix}•••
                      </code>
                    </td>
                    <td style={{ padding: "var(--space-4) var(--space-4)" }}>
                      <span className={`badge badge--${key.scope === "full" ? "pro" : "free"}`}>{key.scope}</span>
                    </td>
                    <td style={{ padding: "var(--space-4) var(--space-4)", color: "var(--text-tertiary)", fontSize: "var(--text-xs)" }}>
                      {key.lastUsedAt ? formatAgo(key.lastUsedAt) : "Never"}
                    </td>
                    <td style={{ padding: "var(--space-4) var(--space-4)", color: "var(--text-tertiary)", fontSize: "var(--text-xs)" }}>
                      {key.expiresAt ? new Date(key.expiresAt).toLocaleDateString() : "Never"}
                    </td>
                    <td style={{ padding: "var(--space-4) var(--space-4)" }}>
                      <form action="/api/keys/revoke" method="post">
                        <input type="hidden" name="keyId" value={key.id} />
                        <button
                          type="submit"
                          className="btn btn--ghost btn--sm"
                          id={`revoke-key-${key.id}`}
                          style={{ color: "var(--warning)", fontSize: "var(--text-xs)" }}
                        >
                          Revoke
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MCP Config */}
      <div className="card">
        <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)" }}>MCP Configuration</h2>
        <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-4)" }}>
          Add this to your <code>claude_desktop_config.json</code> to connect SkillOS:
        </p>
        <div className="code-block" style={{ marginBottom: "var(--space-4)", fontSize: "var(--text-xs)" }}>
          <pre style={{ margin: 0 }}>{`{
  "mcpServers": {
    "skillos": {
      "command": "node",
      "args": ["path/to/skillos/runtime/dist/index.js"],
      "env": {
        "PLATFORM_API_URL": "https://skillos.dev",
        "SKILLOS_API_KEY": "sk-os_your_key_here"
      }
    }
  }
}`}</pre>
        </div>
        <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", margin: 0 }}>
          Ordinary (free) skills work without a key. Premium and enterprise skills require key auth. · <Link href="/connectors">Full setup guide →</Link>
        </p>
      </div>
    </div>
  );
}
