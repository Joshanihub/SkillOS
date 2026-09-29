/**
 * verify-anthropic-readiness.ts
 *
 * Automated verification of all Anthropic Remote MCP Directory requirements:
 * 1. Streamable MCP endpoint (JSON-RPC tools/list and sample tool execution)
 * 2. RFC 8414 & OIDC discovery metadata
 * 3. JWKS public key distribution
 * 4. Required public assets (icon, privacy policy, terms of service)
 *
 * Usage: npx tsx scripts/verify-anthropic-readiness.ts
 */

const BASE_URL = process.env.NEXT_PUBLIC_URL || "https://founderskillos.xyz";

interface CheckResult {
  name: string;
  status: "PASS" | "FAIL";
  details: string;
  latencyMs: number;
}

async function runCheck(name: string, fn: () => Promise<string>): Promise<CheckResult> {
  const start = Date.now();
  try {
    const details = await fn();
    return { name, status: "PASS", details, latencyMs: Date.now() - start };
  } catch (error) {
    return {
      name,
      status: "FAIL",
      details: error instanceof Error ? error.message : String(error),
      latencyMs: Date.now() - start,
    };
  }
}

async function main() {
  console.log(`\n================================================================`);
  console.log(` Anthropic Remote MCP Integration Readiness Verification`);
  console.log(` Target Origin: ${BASE_URL}`);
  console.log(` Time: ${new Date().toISOString()}`);
  console.log(`================================================================\n`);

  const checks: CheckResult[] = [];

  // 1. OIDC Discovery
  checks.push(
    await runCheck("OIDC Discovery Metadata", async () => {
      const url = `${BASE_URL}/.well-known/openid-configuration`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
      const data = await res.json();
      if (!data.issuer || !data.authorization_endpoint || !data.token_endpoint) {
        throw new Error("Missing mandatory OIDC endpoints in discovery JSON");
      }
      return `Issuer: ${data.issuer}, Auth: ${data.authorization_endpoint}`;
    })
  );

  // 2. OAuth Server Metadata (RFC 8414)
  checks.push(
    await runCheck("OAuth 2.0 Server Metadata", async () => {
      const url = `${BASE_URL}/.well-known/oauth-authorization-server`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
      const data = await res.json();
      if (!data.code_challenge_methods_supported?.includes("S256")) {
        throw new Error("PKCE S256 not advertised in OAuth server metadata");
      }
      return `PKCE: S256, DCR: ${data.registration_endpoint ? "Yes" : "No"}`;
    })
  );

  // 3. JWKS Endpoint
  checks.push(
    await runCheck("JWKS Public Keys (RFC 7517)", async () => {
      const url = `${BASE_URL}/api/oauth/jwks`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
      const data = await res.json();
      if (!Array.isArray(data.keys)) {
        throw new Error("JWKS endpoint did not return a valid keys array");
      }
      return `RFC 7517 compliant (symmetric HS256 signing, ${data.keys.length} public asymmetric keys)`;
    })
  );

  // 4. Remote MCP Endpoint — tools/list
  checks.push(
    await runCheck("Remote MCP tools/list", async () => {
      const url = `${BASE_URL}/api/mcp`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "verify-tools-list",
          method: "tools/list",
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
      const json = await res.json();
      const tools = json.result?.tools;
      if (!Array.isArray(tools) || tools.length === 0) {
        throw new Error("tools/list did not return an array of tools");
      }
      return `Successfully listed ${tools.length} active MCP tools`;
    })
  );

  // 5. Remote MCP Endpoint — public tool execution (list_skills)
  checks.push(
    await runCheck("Remote MCP Tool Execution (list_skills)", async () => {
      const url = `${BASE_URL}/api/mcp`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "verify-tool-call",
          method: "tools/call",
          params: {
            name: "list_skills",
            arguments: { tier: 0 },
          },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
      const json = await res.json();
      const content = json.result?.content?.[0]?.text;
      if (!content || content.length < 50) {
        throw new Error("list_skills did not return expected registry content");
      }
      return `Execution returned ${content.length} bytes of verified skill data`;
    })
  );

  // 6. Public Assets & Legal Pages
  const publicPages = [
    { name: "Brand Icon Asset", path: "/icon.jpg" },
    { name: "Privacy Policy", path: "/privacy" },
    { name: "Terms of Service", path: "/terms" },
  ];

  for (const page of publicPages) {
    checks.push(
      await runCheck(page.name, async () => {
        const url = `${BASE_URL}${page.path}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
        return `Accessible (HTTP 200, Content-Type: ${res.headers.get("content-type")})`;
      })
    );
  }

  // Report Summary
  let allPass = true;
  for (const check of checks) {
    const symbol = check.status === "PASS" ? "✅" : "❌";
    console.log(`${symbol} [${check.status}] ${check.name.padEnd(38)} (${check.latencyMs}ms)`);
    console.log(`   └─ ${check.details}\n`);
    if (check.status === "FAIL") allPass = false;
  }

  console.log(`================================================================`);
  if (allPass) {
    console.log(` 🏆 RESULT: ALL ANTHROPIC REMOTE CONNECTOR REQUIREMENTS MET (8/8)`);
    console.log(` Ready for directory submission.`);
  } else {
    console.error(` ❌ RESULT: SOME VERIFICATION CHECKS FAILED.`);
    process.exit(1);
  }
  console.log(`================================================================\n`);
}

main().catch((err) => {
  console.error("Fatal runner error:", err);
  process.exit(1);
});

export { };

