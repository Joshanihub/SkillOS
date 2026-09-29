import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Produces an OAuth-capable remote MCP configuration without embedding a
 * bearer credential. Local MCP clients complete the authorization flow after
 * import; SkillOS Labs Inc never exports a shared server secret or connector credential.
 */
export function buildRemoteMcpConfig(baseUrl: string): { mcpServers: Record<string, unknown> } {
  return {
    mcpServers: {
      skillos: {
        url: `${baseUrl}/api/mcp`,
        description: "SkillOS Labs Inc cloud MCP gateway — sign in with OAuth or configure a user-scoped API key in your MCP client.",
      },
    },
  };
}

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const client = searchParams.get("client") || "claude"; // "claude" | "cursor" | "vscode"
  const isDownload = searchParams.get("download") === "true";

  let session: { user?: { id?: string } } | null = null;
  try {
    const authResult = await auth();
    if (authResult && typeof authResult === "object" && "user" in authResult) {
      session = authResult as { user?: { id?: string } };
    }
  } catch {
    session = null;
  }
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Authentication required to download MCP configuration", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  // A config file is a connection instruction, not a credential-delivery
  // mechanism. Do not export MCP_AUTH_TOKEN: it is a service secret, not a
  // caller-scoped capability. Do not emit connector processes either: SkillOS Labs Inc
  // stores connector credentials server-side and cannot furnish local clients
  // with verified third-party environment variables.
  const baseUrl = process.env.NEXT_PUBLIC_URL || "https://founderskillos.xyz";
  const payload = buildRemoteMcpConfig(baseUrl);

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
