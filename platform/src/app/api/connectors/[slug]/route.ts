import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { encryptConnectorConfig } from "@/lib/connector-crypto";
import { prisma } from "@/lib/prisma";
import { resolveUserApiCaller } from "@/lib/user-api-auth";

const ConfigSchema = z.object({ secret: z.string().trim().min(1).max(8_192) });

async function ownedConnector(slug: string, userId: string) {
  const connector = await prisma.connector.findUnique({ where: { slug } });
  if (!connector || connector.status !== "active") return null;
  const connection = await prisma.userConnector.findUnique({
    where: { userId_connectorId: { userId, connectorId: connector.id } },
    select: { id: true, connectedAt: true, testedAt: true, verificationLevel: true, revokedAt: true },
  });
  return { connector, connection };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const authorization = await resolveUserApiCaller(_req);
  if (!authorization.ok) return NextResponse.json({ error: authorization.error, code: authorization.code }, { status: authorization.status });
  if (!authorization.caller) return NextResponse.json({ error: "Authentication is required.", code: "UNAUTHORIZED" }, { status: 401 });
  const { slug } = await params;
  const result = await ownedConnector(slug, authorization.caller.userId);
  if (!result) return NextResponse.json({ error: "Connector not found" }, { status: 404 });

  return NextResponse.json({
    connector: { slug: result.connector.slug, name: result.connector.name, authType: result.connector.authType },
    connection: result.connection && !result.connection.revokedAt
      ? { connectedAt: result.connection.connectedAt, testedAt: result.connection.testedAt, verificationLevel: result.connection.verificationLevel }
      : null,
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const authorization = await resolveUserApiCaller(req, { requiredScope: "write" });
  if (!authorization.ok) return NextResponse.json({ error: authorization.error, code: authorization.code }, { status: authorization.status });
  if (!authorization.caller) return NextResponse.json({ error: "Authentication is required.", code: "UNAUTHORIZED" }, { status: 401 });
  const userId = authorization.caller.userId;
  const { slug } = await params;
  const result = await ownedConnector(slug, userId);
  if (!result) return NextResponse.json({ error: "Connector not found or unavailable" }, { status: 404 });
  if (result.connector.authType === "oauth2") {
    return NextResponse.json({ error: "This connector requires its provider-specific OAuth flow, which is not configured yet." }, { status: 409 });
  }

  const parsed = ConfigSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A credential value is required." }, { status: 400 });

  try {
    await prisma.userConnector.upsert({
      where: { userId_connectorId: { userId, connectorId: result.connector.id } },
      create: { userId, connectorId: result.connector.id, encryptedConfig: encryptConnectorConfig({ secret: parsed.data.secret }), testedAt: null, verificationLevel: null },
      update: { encryptedConfig: encryptConnectorConfig({ secret: parsed.data.secret }), testedAt: null, verificationLevel: null, revokedAt: null },
    });
  } catch (error) {
    console.error("[connectors] unable to save encrypted connector configuration", error);
    // SCAN-B: 503 implies retry-able temporary unavailability. A Prisma write failure
    // is an internal error — return 500 so clients don't retry indefinitely.
    return NextResponse.json({ error: "Connector credential storage failed. Contact support if this persists." }, { status: 500 });
  }

  return NextResponse.json({ credentialStored: true, tested: false });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const authorization = await resolveUserApiCaller(_req, { requiredScope: "write" });
  if (!authorization.ok) return NextResponse.json({ error: authorization.error, code: authorization.code }, { status: authorization.status });
  if (!authorization.caller) return NextResponse.json({ error: "Authentication is required.", code: "UNAUTHORIZED" }, { status: 401 });
  const { slug } = await params;
  const result = await ownedConnector(slug, authorization.caller.userId);
  if (!result?.connection) return NextResponse.json({ error: "Connector connection not found" }, { status: 404 });
  await prisma.userConnector.update({ where: { id: result.connection.id }, data: { revokedAt: new Date() } });
  return NextResponse.json({ disconnected: true });
}
