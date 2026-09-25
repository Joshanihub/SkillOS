import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const client = searchParams.get("client") || "claude"; // "claude" | "cursor" | "vscode"
  const isDownload = searchParams.get("download") === "true";

  // Build standard SkillOS MCP Server entry
  const baseUrl = process.env.NEXT_PUBLIC_URL || "https://founderskillos.xyz";
  const mcpToken = process.env.MCP_AUTH_TOKEN?.trim();
  if (!mcpToken) {
    return NextResponse.json(
      { error: "MCP authentication is not configured", code: "MCP_AUTH_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const session = await auth();

  const mcpServers: Record<string, unknown> = {
    skillos: {
      url: `${baseUrl}/api/mcp`,
      headers: {
        Authorization: `Bearer ${mcpToken}`,
      },
      description: "SkillOS AI Skill Registry — authenticated cloud MCP gateway",
    },
    filesystem: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "${workspaceFolder}"],
    },
    memory: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-memory"],
    },
  };

  // If user is authenticated, check which connectors they have active
  if (session?.user?.id) {
    try {
      const userConnectors = await prisma.userConnector.findMany({
        where: {
          userId: session.user.id,
          revokedAt: null,
        },
        include: {
          connector: true,
        },
      });

      for (const uc of userConnectors) {
        const slug = uc.connector.slug;
        if (slug === "github") {
          mcpServers["github"] = {
            command: "npx",
            args: ["-y", "@modelcontextprotocol/server-github"],
            env: {
              GITHUB_PERSONAL_ACCESS_TOKEN: "${GITHUB_TOKEN}",
            },
          };
        } else if (slug === "postgresql" || slug === "supabase" || slug === "neon") {
          mcpServers[slug] = {
            command: "npx",
            args: ["-y", "@modelcontextprotocol/server-postgres", "${DATABASE_URL}"],
          };
        } else if (slug === "slack") {
          mcpServers["slack"] = {
            command: "npx",
            args: ["-y", "@modelcontextprotocol/server-slack"],
            env: {
              SLACK_BOT_TOKEN: "${SLACK_BOT_TOKEN}",
            },
          };
        }
      }
    } catch (err) {
      console.error("[api/mcp/config] Error retrieving user connectors:", err);
    }
  }

  const payload = { mcpServers };

  if (isDownload) {
    const filename = client === "antigravity"
      ? "mcp_config.json"
      : client === "cursor"
        ? "mcp.json"
        : "claude_desktop_config.json";
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
