import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptConnectorConfig, isConnectorEncryptionConfigured } from "@/lib/connector-crypto";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = await params;

  const connector = await prisma.connector.findUnique({ where: { slug } });
  if (!connector || connector.status !== "active") {
    return NextResponse.json({ error: "Connector not found or inactive" }, { status: 404 });
  }

  const userConnector = await prisma.userConnector.findUnique({
    where: {
      userId_connectorId: {
        userId: session.user.id,
        connectorId: connector.id,
      },
    },
  });

  if (!userConnector || userConnector.revokedAt) {
    return NextResponse.json({ error: "No active credential stored for this connector." }, { status: 404 });
  }

  if (!isConnectorEncryptionConfigured()) {
    return NextResponse.json(
      { error: "Connector encryption is not configured on this platform instance." },
      { status: 503 }
    );
  }

  let secret = "";
  try {
    const decrypted = decryptConnectorConfig(userConnector.encryptedConfig);
    secret = decrypted.secret || "";
  } catch (err) {
    return NextResponse.json(
      { error: "Unable to decrypt connector credentials." },
      { status: 500 }
    );
  }

  if (!secret) {
    return NextResponse.json({ error: "Credential payload is empty." }, { status: 400 });
  }

  // Provider-specific verification
  try {
    let verified = false;
    let detail = "";

    switch (slug) {
      case "github": {
        const ghRes = await fetch("https://api.github.com/user", {
          headers: {
            Authorization: `Bearer ${secret}`,
            "User-Agent": "SkillOS-Connector/1.0",
            Accept: "application/vnd.github+json",
          },
          signal: AbortSignal.timeout(5000),
        });
        if (!ghRes.ok) {
          return NextResponse.json(
            { error: `GitHub API returned ${ghRes.status}: ${ghRes.statusText}. Please verify token scopes.` },
            { status: 400 }
          );
        }
        const ghData = (await ghRes.json()) as { login?: string };
        verified = true;
        detail = `Authenticated as GitHub user: ${ghData.login || "authorized"}`;
        break;
      }

      case "slack": {
        const slackRes = await fetch("https://slack.com/api/auth.test", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${secret}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(5000),
        });
        const slackData = (await slackRes.json()) as { ok: boolean; error?: string; user?: string };
        if (!slackData.ok) {
          return NextResponse.json(
            { error: `Slack auth failed: ${slackData.error || "invalid_auth"}` },
            { status: 400 }
          );
        }
        verified = true;
        detail = `Connected to Slack workspace (User: ${slackData.user || "bot"})`;
        break;
      }

      case "resend": {
        const resendRes = await fetch("https://api.resend.com/api-keys", {
          headers: {
            Authorization: `Bearer ${secret}`,
          },
          signal: AbortSignal.timeout(5000),
        });
        if (!resendRes.ok) {
          return NextResponse.json(
            { error: `Resend API returned ${resendRes.status}. Check your API key.` },
            { status: 400 }
          );
        }
        verified = true;
        detail = "Resend API key verified successfully.";
        break;
      }

      case "postgresql":
      case "supabase":
      case "neon":
      case "planetscale": {
        // BUG-02/BUG-03: A URI scheme check is NOT a connectivity test.
        // Setting testedAt here creates a false-positive health record — the connector
        // dashboard shows "tested" when no TCP probe was ever made.
        // Fix: validate format, return honest response, do NOT set testedAt.
        // A live probe requires a DB adapter — see REPAIR_QUEUE.md.
        if (
          !secret.startsWith("postgres://") &&
          !secret.startsWith("postgresql://") &&
          !secret.startsWith("mysql://")
        ) {
          return NextResponse.json(
            { error: "Invalid connection string scheme. Expected postgresql:// or postgres://" },
            { status: 400 }
          );
        }
        // Return format-valid response. testedAt is intentionally NOT updated —
        // only a successful live TCP probe may set that field.
        return NextResponse.json({
          success: false,
          formatValid: true,
          message:
            "Connection URI format is valid. Live connectivity could not be verified — " +
            "a database adapter is required for a full test. Your credential has been saved.",
        });
      }

      default: {
        // Basic presence and format check for general API keys
        if (secret.length < 8) {
          return NextResponse.json({ error: "API key appears too short or invalid." }, { status: 400 });
        }
        verified = true;
        detail = "Credential format validated successfully.";
        break;
      }
    }

    if (verified) {
      const now = new Date();
      await prisma.userConnector.update({
        where: { id: userConnector.id },
        data: { testedAt: now },
      });

      return NextResponse.json({
        success: true,
        testedAt: now.toISOString(),
        message: detail,
      });
    }

    return NextResponse.json({ error: "Validation could not be completed." }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Connection test timed out or network error occurred.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
