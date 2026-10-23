import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { encryptConnectorConfig, decryptConnectorConfig } from "@/lib/connector-crypto";
import { prisma } from "@/lib/prisma";
import { MODEL_PROVIDER_CATALOG, type ModelProviderId } from "@/lib/model-provider-catalog";
import { mayReplaceModelCredential } from "@/lib/model-credential-policy";

export const dynamic = "force-dynamic";

function maskKey(key: string): string {
  if (!key || key.length < 8) return "••••••••";
  const start = key.slice(0, 4);
  const end = key.slice(-4);
  return `${start}••••••••${end}`;
}

async function ensureModelConnector(slug: string, name: string) {
  return await prisma.connector.upsert({
    where: { slug },
    create: {
      slug,
      name,
      description: `BYOK API Key connector for ${name} model execution.`,
      category: "AI Models",
      authType: "api_key",
      status: "active",
      configSchema: JSON.stringify({
        type: "object",
        properties: { secret: { type: "string", title: "API Key" } },
        required: ["secret"],
      }),
    },
    update: {
      name,
      category: "AI Models",
      status: "active",
    },
  });
}

/**
 * Lists configured model credential status for the authenticated user.
 * It does not test connectivity or establish that a provider credential is valid.
 */
export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userConnectors = await prisma.userConnector.findMany({
      where: {
        userId: session.user.id,
        connector: { category: "AI Models" },
        revokedAt: null,
      },
      include: { connector: true },
    });

    const userKeysMap = new Map<string, { maskedKey: string; connectedAt: Date }>();

    for (const uc of userConnectors) {
      try {
        const decrypted = decryptConnectorConfig(uc.encryptedConfig);
        if (typeof decrypted.secret !== "string" || decrypted.secret.length === 0) {
          throw new Error("Credential payload has no secret.");
        }
        userKeysMap.set(uc.connector.slug, {
          maskedKey: maskKey(decrypted.secret),
          connectedAt: uc.connectedAt,
        });
      } catch (err) {
        console.error(`[model-engine] Credential status could not be read provider=${uc.connector.slug} reason=${err instanceof Error ? err.name : "unknown"}`);
        return NextResponse.json(
          { error: "Saved credential status is unavailable. Restore credential storage before changing model preferences." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
    }

    const providers = MODEL_PROVIDER_CATALOG.map((p) => {
      const platformConfigured = Boolean(process.env[p.envKey]);
      const userKey = userKeysMap.get(p.slug);

      return {
        slug: p.slug,
        name: p.name,
        platformConfigured,
        byokConfigured: Boolean(userKey),
        maskedKey: userKey?.maskedKey ?? null,
        connectedAt: userKey?.connectedAt ?? null,
        status: userKey ? "byok" : platformConfigured ? "platform" : "unconfigured",
      };
    });

    return NextResponse.json({ providers }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(`[model-engine] Credential status read failed reason=${error instanceof Error ? error.name : "unknown"}`);
    return NextResponse.json({ error: "Saved credential status is unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

const saveKeySchema = z.object({
  provider: z.enum(MODEL_PROVIDER_CATALOG.map((provider) => provider.slug) as [ModelProviderId, ...ModelProviderId[]]),
  apiKey: z.string().trim().min(8, "API key must be at least 8 characters").max(256),
});

/**
 * Stores or updates an encrypted BYOK API key for a model provider.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = saveKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid key configuration." },
      { status: 422 }
    );
  }

  const { provider, apiKey } = parsed.data;
  const providerMeta = MODEL_PROVIDER_CATALOG.find((p) => p.slug === provider);
  if (!providerMeta) {
    return NextResponse.json({ error: "Unsupported provider." }, { status: 400 });
  }

  try {
    const existingConnector = await prisma.connector.findUnique({
      where: { slug: providerMeta.slug },
    });

    if (existingConnector) {
      const existingCredential = await prisma.userConnector.findUnique({
        where: {
          userId_connectorId: {
            userId: session.user.id,
            connectorId: existingConnector.id,
          },
        },
        select: { encryptedConfig: true, revokedAt: true },
      });

      let existingCredentialReadable = false;
      if (existingCredential && existingCredential.revokedAt === null) {
        try {
          const existingConfig = decryptConnectorConfig(existingCredential.encryptedConfig);
          existingCredentialReadable = typeof existingConfig.secret === "string" && existingConfig.secret.length > 0;
        } catch {
          existingCredentialReadable = false;
        }
      }

      const replaceable = mayReplaceModelCredential(
        !existingCredential
          ? { state: "missing" }
          : existingCredential.revokedAt
            ? { state: "revoked" }
            : { state: "active", readable: existingCredentialReadable },
      );

      if (!replaceable) {
        return NextResponse.json(
          { error: "The saved provider key could not be verified, so it was not replaced. Restore credential access or contact support." },
          { status: 409, headers: { "Cache-Control": "no-store" } },
        );
      }
    }

    const connector = existingConnector ?? await ensureModelConnector(providerMeta.slug, providerMeta.name);
    const encrypted = encryptConnectorConfig({ secret: apiKey });

    const userConnector = await prisma.userConnector.upsert({
      where: {
        userId_connectorId: {
          userId: session.user.id,
          connectorId: connector.id,
        },
      },
      create: {
        userId: session.user.id,
        connectorId: connector.id,
        encryptedConfig: encrypted,
        testedAt: null,
      },
      update: {
        encryptedConfig: encrypted,
        testedAt: null,
        revokedAt: null,
      },
    });

    return NextResponse.json({
      success: true,
      provider,
      maskedKey: maskKey(apiKey),
      connectedAt: userConnector.connectedAt,
    });
  } catch (error) {
    console.error("[model-engine] POST failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to persist model credential." }, { status: 500 });
  }
}

const deleteKeySchema = z.object({
  provider: z.enum(MODEL_PROVIDER_CATALOG.map((provider) => provider.slug) as [ModelProviderId, ...ModelProviderId[]]),
});

/**
 * Revokes a user's BYOK API key for a model provider, reverting to platform default if available.
 */
export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = deleteKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid provider specified." }, { status: 400 });
  }

  try {
    const connector = await prisma.connector.findUnique({
      where: { slug: parsed.data.provider },
    });

    if (connector) {
      await prisma.userConnector.updateMany({
        where: {
          userId: session.user.id,
          connectorId: connector.id,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }

    return NextResponse.json({ success: true, provider: parsed.data.provider });
  } catch (error) {
    console.error("[model-engine] DELETE failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to revoke model credential." }, { status: 500 });
  }
}
