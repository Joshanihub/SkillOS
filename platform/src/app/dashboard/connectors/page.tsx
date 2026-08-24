import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

  return (
    <main className="page-body"><div className="container section" style={{ maxWidth: 900 }}>
      <Link href="/connectors" className="footer-link">← Connector marketplace</Link>
      <header style={{ marginBlock: "var(--space-8)" }}><span className="overline">Secure connector settings</span><h1 style={{ marginTop: "var(--space-3)" }}>Connect your tool</h1></header>
      <ConnectorCredentialForm slug={connector.slug} name={connector.name} authType={connector.authType} connected={connected} />
    </div></main>
  );
}
