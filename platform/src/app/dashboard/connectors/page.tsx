import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isConnectorEncryptionConfigured } from "@/lib/connector-crypto";
import {
  CheckCircle,
  Gear,
  Lightning,
  Plus,
  PuzzlePiece,
  ShieldCheck,
  Warning,
} from "@phosphor-icons/react/dist/ssr";
import { ConnectorCredentialForm } from "./ConnectorCredentialForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connectors & Credentials — SkillOS Labs Inc Dashboard" };

export default async function ConnectorSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ connector?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/connectors");

  const { connector: slug } = await searchParams;
  const credentialStorageAvailable = isConnectorEncryptionConfigured();

  // If a specific connector slug is requested, render the credential configuration form
  if (slug) {
    const connector = await prisma.connector.findUnique({ where: { slug } });
    if (!connector || connector.status !== "active") redirect("/dashboard/connectors");

    const connection = await prisma.userConnector.findUnique({
      where: {
        userId_connectorId: {
          userId: session.user.id,
          connectorId: connector.id,
        },
      },
    });
    const connected = !!connection && !connection.revokedAt;

    return (
      <div className="page-body">
        <div className="container section" style={{ maxWidth: 900 }}>
          <Link href="/dashboard/connectors" className="footer-link">
            ← All Connected Tools
          </Link>
          <header style={{ marginBlock: "var(--space-8)" }}>
            <span className="overline">Secure connector settings</span>
            <h1 style={{ marginTop: "var(--space-3)" }}>{connector.name}</h1>
            <p style={{ color: "var(--text-secondary)", marginTop: "var(--space-2)" }}>
              {connector.description}
            </p>
          </header>

          {credentialStorageAvailable ? (
            <ConnectorCredentialForm
              slug={connector.slug}
              name={connector.name}
              authType={connector.authType}
              connected={connected}
            />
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
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2, 8px)",
                  color: "var(--warning, #eab308)",
                }}
              >
                <Warning size={24} weight="regular" />
                <h2
                  style={{
                    fontSize: "var(--text-lg, 18px)",
                    fontWeight: 700,
                    margin: 0,
                    color: "var(--text-primary)",
                  }}
                >
                  Connector credentials unavailable
                </h2>
              </div>
              <p
                style={{
                  color: "var(--text-secondary)",
                  fontSize: "var(--text-sm, 14px)",
                  margin: 0,
                }}
              >
                A valid CONNECTOR_ENCRYPTION_KEY is required in your environment.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Otherwise, render the integrated user connectors hub
  const [userConnections, activeCatalog] = await Promise.all([
    prisma.userConnector.findMany({
      where: { userId: session.user.id, revokedAt: null },
      include: {
        connector: {
          select: {
            id: true,
            name: true,
            slug: true,
            category: true,
            authType: true,
            description: true,
          },
        },
      },
      orderBy: { connectedAt: "desc" },
    }),
    prisma.connector.findMany({
      where: { status: "active" },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        category: true,
        authType: true,
        description: true,
      },
    }),
  ]);

  const connectedConnectorIds = new Set(userConnections.map((c) => c.connectorId));
  const availableToConnect = activeCatalog.filter((c) => !connectedConnectorIds.has(c.id));

  return (
    <div className="page-body">
      <div className="container section" style={{ maxWidth: 1040 }}>
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: "var(--space-4)",
            marginBottom: "var(--space-8)",
          }}
        >
          <div>
            <span className="overline">Integrations & Credentials</span>
            <h1 style={{ marginTop: "var(--space-2)" }}>Connector Credentials</h1>
            <p style={{ color: "var(--text-secondary)", marginTop: "var(--space-2)", maxWidth: 640 }}>
              Manage encrypted API credentials for your external tools and database connectors. All keys are encrypted at rest with AES-256-GCM.
            </p>
          </div>
          <Link href="/connectors" className="btn btn--secondary" style={{ fontSize: "var(--text-sm)" }}>
            <PuzzlePiece size={16} weight="duotone" />
            Explore Full Marketplace
          </Link>
        </div>

        {/* Status / Health Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "var(--space-4)",
            marginBottom: "var(--space-8)",
          }}
        >
          <div className="card" style={{ padding: "var(--space-4)" }}>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", textTransform: "uppercase" }}>
              Stored Credentials
            </span>
            <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700, marginTop: "var(--space-1)" }}>
              {userConnections.length}
            </div>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginTop: "var(--space-1)" }}>
              {userConnections.length > 0 ? "Storage does not establish provider health or workflow support." : "No connector credentials configured."}
            </p>
          </div>

          <div className="card" style={{ padding: "var(--space-4)" }}>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", textTransform: "uppercase" }}>
              Encryption Status
            </span>
            <div
              style={{
                fontSize: "var(--text-lg)",
                fontWeight: 700,
                marginTop: "var(--space-1)",
                display: "flex",
                alignItems: "center",
                gap: "var(--space-2)",
                color: credentialStorageAvailable ? "var(--success, #22c55e)" : "var(--warning, #eab308)",
              }}
            >
              <ShieldCheck size={20} weight="fill" />
              {credentialStorageAvailable ? "AES-256-GCM Active" : "Key Not Configured"}
            </div>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginTop: "var(--space-1)" }}>
              {credentialStorageAvailable ? "Zero plaintext credential storage" : "Configure CONNECTOR_ENCRYPTION_KEY"}
            </p>
          </div>

          <div className="card" style={{ padding: "var(--space-4)" }}>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", textTransform: "uppercase" }}>
              Catalog Coverage
            </span>
            <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700, marginTop: "var(--space-1)" }}>
              {activeCatalog.length}
            </div>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginTop: "var(--space-1)" }}>
              Supported tool integrations
            </p>
          </div>
        </div>

        {/* Active Connections Section */}
        <section style={{ marginBottom: "var(--space-10)" }}>
          <h2 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-4)" }}>
            My Stored Connector Credentials ({userConnections.length})
          </h2>

          {userConnections.length === 0 ? (
            <div
              className="card"
              style={{
                padding: "var(--space-8)",
                textAlign: "center",
                color: "var(--text-secondary)",
              }}
            >
              <PuzzlePiece size={36} weight="duotone" style={{ margin: "0 auto var(--space-3)", opacity: 0.6 }} />
              <p style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: "var(--space-1)" }}>
                No external tools connected yet
              </p>
              <p style={{ fontSize: "var(--text-sm)", maxWidth: 440, margin: "0 auto var(--space-4)" }}>
                Store credentials for supported connectors below. A stored credential alone does not prove provider access or workflow support.
              </p>
            </div>
          ) : (
            <div style={{ display: "grid", gap: "var(--space-3)" }}>
              {userConnections.map((conn) => (
                <div
                  key={conn.id}
                  className="card"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "var(--space-4) var(--space-6)",
                    flexWrap: "wrap",
                    gap: "var(--space-3)",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                      <span style={{ fontWeight: 600, fontSize: "var(--text-base)" }}>{conn.connector.name}</span>
                      <span className="badge badge--success" style={{ fontSize: "10px" }}>
                        <CheckCircle size={12} weight="fill" /> Credential stored
                      </span>
                    </div>
                    <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginTop: "var(--space-1)" }}>
                      {conn.connector.category} · Stored {new Date(conn.connectedAt).toLocaleDateString()}
                      {conn.testedAt && ` · ${conn.verificationLevel === "provider_verified" ? "Provider tested" : conn.verificationLevel === "format_validated" ? "Format checked only" : "Test level unavailable"} ${new Date(conn.testedAt).toLocaleDateString()}`}
                    </p>
                  </div>

                  <Link
                    href={`/dashboard/connectors?connector=${conn.connector.slug}`}
                    className="btn btn--secondary btn--sm"
                    style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)" }}
                  >
                    <Gear size={14} weight="bold" /> Configure
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Available to Connect Section */}
        <section>
          <h2 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-4)" }}>
            Available Integrations ({availableToConnect.length})
          </h2>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: "var(--space-4)",
            }}
          >
            {availableToConnect.map((connector) => (
              <div
                key={connector.id}
                className="card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  padding: "var(--space-5)",
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      marginBottom: "var(--space-2)",
                    }}
                  >
                    <h3 style={{ fontSize: "var(--text-base)", margin: 0 }}>{connector.name}</h3>
                    <span className="badge badge--secondary" style={{ fontSize: "10px" }}>
                      {connector.category}
                    </span>
                  </div>
                  <p
                    style={{
                      fontSize: "var(--text-xs)",
                      color: "var(--text-secondary)",
                      lineHeight: 1.5,
                      marginBottom: "var(--space-4)",
                    }}
                  >
                    {connector.description}
                  </p>
                </div>

                <Link
                  href={`/dashboard/connectors?connector=${connector.slug}`}
                  className="btn btn--secondary btn--sm"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "var(--space-1)",
                    width: "100%",
                  }}
                >
                  <Plus size={14} weight="bold" /> Connect Tool
                </Link>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
