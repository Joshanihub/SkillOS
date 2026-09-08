import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isConnectorEncryptionConfigured } from "@/lib/connector-crypto";
import { Warning } from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";
import { ConnectorCredentialForm } from "./ConnectorCredentialForm";

export const metadata: Metadata = { title: "Connector Settings — SkillOS" };

export default async function ConnectorSettingsPage({ searchParams }: { searchParams: Promise<{ connector?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/connectors");
  const { connector: slug } = await searchParams;
  if (!slug) redirect("/connectors");

  const connector = await prisma.connector.findUnique({ where: { slug } });
  if (!connector || connector.status !== "active") redirect("/connectors");
  const connection = await prisma.userConnector.findUnique({ where: { userId_connectorId: { userId: session.user.id, connectorId: connector.id } } });
  const connected = !!connection && !connection.revokedAt;
  const credentialStorageAvailable = isConnectorEncryptionConfigured();

  return (
    <div className="page-body"><div className="container section" style={{ maxWidth: 900 }}>
      <Link href="/connectors" className="footer-link">← Connector marketplace</Link>
      <header style={{ marginBlock: "var(--space-8)" }}><span className="overline">Secure connector settings</span><h1 style={{ marginTop: "var(--space-3)" }}>Connect your tool</h1></header>
      {credentialStorageAvailable ? (
        <ConnectorCredentialForm slug={connector.slug} name={connector.name} authType={connector.authType} connected={connected} />
      ) : (
        <div
          className="card"
          style={{
            background: "var(--warning-subtle, rgba(234, 179, 8, 0.08))",
            border: "1px solid var(--warning-border, rgba(234, 179, 8, 0.25))",
            borderRadius: "var(--radius-lg, 12px)",
            padding: "var(--space-6, 24px)",
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-3, 12px)",
          }}
          role="alert"
        >
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2, 8px)", color: "var(--warning, #eab308)" }}>
            <Warning size={24} weight="regular" />
            <h2 style={{ fontSize: "var(--text-lg, 18px)", fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
              Connector credentials unavailable
            </h2>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm, 14px)", margin: 0 }}>
            A valid CONNECTOR_ENCRYPTION_KEY is required. See setup guide.
          </p>
        </div>
      )}
    </div></div>
  );
}
