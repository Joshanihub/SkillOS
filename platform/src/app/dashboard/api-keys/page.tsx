import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Database, Key, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { API_KEY_LIMITS } from "@/lib/plan-registry";
import { activeApiKeyWhere } from "@/lib/api-key-state";

export const dynamic = "force-dynamic";
import { CreateKeyForm } from "./CreateKeyForm";
import { RevokeKeyButton } from "./RevokeKeyButton";

export const metadata: Metadata = { title: "API Keys — Dashboard — SkillOS Labs Inc" };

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

  const plan = session.user.plan ?? "free";
  const maxForPlan = session.user.founderAccess === true
    ? API_KEY_LIMITS.enterprise
    : API_KEY_LIMITS[plan as keyof typeof API_KEY_LIMITS] ?? API_KEY_LIMITS.free;

  const apiKeys = await loadApiKeys(session.user.id);
  const canCreate = apiKeys !== null && apiKeys.length < maxForPlan;

  return (
    <div className="page-body">
      <div className="container section" style={{ maxWidth: 860 }}>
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
              {apiKeys === null ? "Key inventory is temporarily unavailable." : `${apiKeys.length} of ${maxForPlan.toLocaleString()} active keys used · `}
              <strong style={{ color: "var(--accent)", textTransform: "capitalize" }}>{plan}</strong> plan
            </p>
          </div>
        </div>
      </div>

      {apiKeys === null ? (
        <div className="card" role="status" style={{ marginBottom: "var(--space-6)", display: "flex", alignItems: "flex-start", gap: "var(--space-3)" }}>
          <Database size={22} weight="duotone" color="var(--amber)" aria-hidden="true" />
          <div>
            <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)" }}>API key management is temporarily unavailable</h2>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", margin: 0 }}>
              Existing keys were not changed. Creation and revocation are disabled until the key inventory can be read safely.
            </p>
          </div>
        </div>
      ) : canCreate ? (
        <div className="card" style={{ marginBottom: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-5)" }}>Create New Key</h2>
          <CreateKeyForm />
        </div>
      ) : (
        <div className="card" style={{ marginBottom: "var(--space-6)", background: "var(--surface-0)", border: "1px solid var(--surface-3)" }}>
          <p style={{ fontSize: "var(--text-sm)", margin: 0 }}>
            You&apos;ve reached the key limit for the <strong>{plan}</strong> plan ({maxForPlan} keys). Revoke an unused key before creating another.
          </p>
        </div>
      )}

      {/* Keys table */}
      <div className="card" style={{ padding: 0, overflow: "hidden", marginBottom: "var(--space-6)" }}>
        <div style={{ padding: "var(--space-4) var(--space-6)", borderBottom: "1px solid var(--surface-2)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ fontSize: "var(--text-base)", margin: 0 }}>Active Keys</h2>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
            {apiKeys === null ? "Unavailable" : `${apiKeys.length} key${apiKeys.length !== 1 ? "s" : ""}`}
          </span>
        </div>

        {apiKeys === null ? (
          <div style={{ padding: "var(--space-12)", textAlign: "center" }}>
            <WarningCircle size={30} weight="duotone" color="var(--amber)" aria-hidden="true" style={{ marginBottom: "var(--space-3)" }} />
            <h3 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)" }}>Could not load keys</h3>
            <p style={{ margin: 0, fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>Refresh this page once the platform database is available.</p>
          </div>
        ) : apiKeys.length === 0 ? (
          <div style={{ padding: "var(--space-12)", textAlign: "center" }}>
            <Key size={32} weight="duotone" color="var(--accent)" aria-hidden="true" style={{ marginBottom: "var(--space-3)" }} />
            <h3 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-2)" }}>No API keys yet</h3>
            <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>Create your first key above to get programmatic access.</p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
              <thead>
                <tr style={{ background: "var(--surface-1)" }}>
                  {["Name", "Key", "Scope", "Last Used", "Expires", ""].map(h => (
                    <th key={h} scope="col" style={{ padding: "var(--space-3) var(--space-4)", textAlign: "left", fontWeight: 700, fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-tertiary)", whiteSpace: "nowrap" }}>{h}</th>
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
                      <RevokeKeyButton keyId={key.id} keyName={key.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MCP Configuration */}
      <div className="card">
        <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)" }}>MCP Configuration</h2>
        <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-4)" }}>
          Add this to your AI client's MCP configuration. Replace <code style={{ background: "var(--surface-2)", padding: "2px 6px", borderRadius: 4 }}>YOUR_API_KEY</code> with your actual key:
        </p>
        <div className="code-block" style={{ marginBottom: "var(--space-4)", fontSize: "var(--text-xs)" }}>
          <pre style={{ margin: 0 }}>{`{
  "mcpServers": {
    "skillos": {
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${env:SKILLOS_API_KEY}"
      }
    }
  }
}`}</pre>
        </div>
        <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-3)", padding: "var(--space-3)", background: "rgba(232,96,31,0.08)", borderRadius: "var(--radius-md)", border: "1px solid rgba(232,96,31,0.2)" }}>
          <strong>Important:</strong> Set the SKILLOS_API_KEY environment variable before starting your AI client:
          <br />
          <code style={{ display: "block", marginTop: "var(--space-2)", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
            export SKILLOS_API_KEY="sk-os_your_key_here"
          </code>
        </p>
        <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", margin: 0 }}>
          See <Link href="https://github.com/Joshanihub/SkillOS/blob/main/MCP-SETUP.md" target="_blank" style={{ color: "var(--accent)", textDecoration: "underline" }}>MCP-SETUP.md</Link> for client-specific setup instructions and troubleshooting. · <Link href="/connectors">View connector setup</Link>
        </p>
      </div>
      </div>
    </div>
  );
}

async function loadApiKeys(userId: string) {
  try {
    return await prisma.apiKey.findMany({
      where: activeApiKeyWhere(userId),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scope: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  } catch {
    console.error("[api-keys] Key inventory is unavailable.");
    return null;
  }
}
