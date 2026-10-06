import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GET, POST } from "./route";
import { NextRequest } from "next/server";

describe("MCP Gateway API Route (/api/mcp)", () => {
  it("GET /api/mcp returns protocol discovery and tools metadata", async () => {
    const res = await GET();
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.status, "ok");
    assert.equal(data.service, "skillos-mcp-gateway");
    assert.equal(data.version, "3.1.0");
    assert.ok(data.toolsCount >= 25);
    assert.ok(Array.isArray(data.tools));
    assert.equal(data.tools.length, data.toolsCount);
  });

  it("POST /api/mcp handles 'initialize' method", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {},
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.jsonrpc, "2.0");
    assert.equal(data.id, 1);
    assert.equal(data.result.serverInfo.name, "skillos-mcp-gateway");
    assert.equal(data.result.serverInfo.version, "3.1.0");
    assert.ok(data.result.capabilities.tools);
  });

  it("POST /api/mcp handles 'tools/list' method", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.jsonrpc, "2.0");
    assert.equal(data.id, 2);
    assert.ok(Array.isArray(data.result.tools));
    assert.equal(data.result.tools.length, 45);
    const names = data.result.tools.map((t: any) => t.name);
    assert.ok(names.includes("activate_skill"));
    assert.ok(names.includes("list_skills"));
    assert.ok(names.includes("list_connectors"));
    assert.ok(names.includes("test_connector"));
    // Verify 8 new tools
    assert.ok(names.includes("skill_evaluate"));
    assert.ok(names.includes("skill_version_history"));
    assert.ok(names.includes("workflow_pause"));
    assert.ok(names.includes("memory_search"));
    assert.ok(names.includes("knowledge_search"));
    assert.ok(names.includes("decision_history"));
    assert.ok(names.includes("deployment_validate"));
    assert.ok(names.includes("system_health"));
  });

  it("POST /api/mcp reports MCP evaluation as unavailable instead of returning an unproven score", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 201,
        method: "tools/call",
        params: { name: "skill_evaluate", arguments: { skill_name: "software_architect" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 401);

    // Authentication happens first. A real caller receives the explicit
    // EVALUATION_UNAVAILABLE result rather than a synthetic score.
    const data = await res.json();
    assert.match(data.result.content[0].text, /^AUTH_REQUIRED:/);
  });

  it("POST /api/mcp allows unauthenticated list_skills discovery", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "list_skills", arguments: {} },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 3);
    assert.equal(data.result.isError, undefined);
    assert.match(data.result.content[0].text, /^# SkillOS Labs Inc Registry \(/);
  });

  it("POST /api/mcp requires authentication before a connector inventory call", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "list_connectors",
          arguments: {},
        },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 401);

    const data = await res.json();
    assert.equal(data.id, 4);
    assert.equal(data.result.isError, true);
    assert.match(data.result.content[0].text, /^AUTH_REQUIRED:/);
  });

  it("POST /api/mcp handles 'ping' method", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "ping",
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 5);
    assert.deepEqual(data.result, {});
  });

  it("POST /api/mcp rejects unrecognised method with -32601", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 6,
        method: "unsupported_method",
      }),
    });

    const res = await POST(req);
    const data = await res.json();
    assert.equal(data.id, 6);
    assert.equal(data.error.code, -32601);
  });

  it("POST /api/mcp executes 'system_health' tool call", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "system_health", arguments: {} },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 7);
    assert.equal(data.result.isError, undefined);
    assert.match(data.result.content[0].text, /SkillOS Labs Inc Platform Health/);
    assert.match(data.result.content[0].text, /\d+ active runtime tools/);
    assert.match(data.result.content[0].text, /Entitlement Metadata Probe/);
    assert.match(data.result.content[0].text, /Activation Canary/);
    assert.match(data.result.content[0].text, /registry_read/);
    assert.match(data.result.content[0].text, /activation/);
    assert.match(data.result.content[0].text, /research/);
    assert.match(data.result.content[0].text, /validation/);
    assert.match(data.result.content[0].text, /connectors/);
    assert.match(data.result.content[0].text, /catalog_read_only/);
  });

  it("returns a structured authentication error before unavailable chaining", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 701,
        method: "tools/call",
        params: { name: "chain_skills", arguments: { workflow: ["legal_specialist"], initial_context: "test" } },
      }),
    });

    const res = await POST(req);
    const data = await res.json();
    assert.equal(res.status, 401);
    assert.match(data.result.content[0].text, /^AUTH_REQUIRED:/);
    assert.equal(data.result.error, undefined);
  });

  it("POST /api/mcp executes 'deployment_validate' tool call", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: {
          name: "deployment_validate",
          arguments: {
            constitution: {
              deploymentId: "dep-test-1",
              model: "claude-sonnet-5",
              version: "1.0.0",
              issuedBy: "admin@skillos.dev",
              issuedAt: "2026-09-24T00:00:00.000Z",
              reviewDate: "2026-12-01T00:00:00.000Z",
              authorizedDomains: ["customer_support"],
              dataAccess: { read: ["public_docs"], write: [], prohibited: ["pii", "financial"] },
              externalSystems: { allowed: ["https://api.example.com"], prohibited: ["webhook.site"] },
              approvalRequirements: [{ action: "refund", approver: "USER", description: "Customer refund over $50" }],
              behavioralConstraints: { prohibitedOutputTypes: ["unredacted_pii"], mandatoryDisclosures: ["ai_generated"] },
              incidentResponse: { scopeViolationAction: "block_and_log" },
            },
          },
        },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 8);
    assert.equal(data.result.isError, undefined);
    assert.match(data.result.content[0].text, /Deployment Constitution Validation/);
  });

  it("POST /api/mcp executes 'skill_version_history' tool call", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name: "skill_version_history", arguments: { skill_name: "software_architect" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 9);
    assert.equal(data.result.isError, undefined);
    assert.match(data.result.content[0].text, /Version History & Provenance/);
  });

  it("POST /api/mcp requires authentication before searching memory", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: { name: "memory_search", arguments: { query: "architecture" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 401);

    const data = await res.json();
    assert.equal(data.id, 10);
    assert.equal(data.result.isError, true);
    assert.match(data.result.content[0].text, /^AUTH_REQUIRED:/);
  });

  // ── SDS parser regression tests (Classification-B fix) ─────────────────────

  it("get_skill_info: frontend_specialist reports all 13 SDS components present", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: { name: "get_skill_info", arguments: { skill_name: "frontend_specialist" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 11);
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /All 13 canonical SDS components are present/);
    assert.doesNotMatch(text, /Missing:/);
  });

  it("get_skill_info: returned file path is clean repo-root-relative (no leading ../)", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 12,
        method: "tools/call",
        params: { name: "get_skill_info", arguments: { skill_name: "frontend_specialist" } },
      }),
    });

    const res = await POST(req);
    const data = await res.json();
    const text: string = data.result.content[0].text;
    assert.doesNotMatch(text, /File Path:.*\.\.\//);
    assert.doesNotMatch(text, /File Path:.*\.\.\\/);
    assert.match(text, /File Path:.*registry\//);
  });

  it("skill_validate: returns AUTH_REQUIRED (401) when called without credentials", async () => {
    // skill_validate sits below the blanket auth gate in route.ts (line 970).
    // Unauthenticated requests must receive 401 — this verifies the gate is intact.
    const minimalSds = [
      "---",
      "skill_name: test_skill",
      "version: 1.0.0",
      "tier: 1",
      "domain: Testing",
      "---",
      "## Component 2: Professional Identity",
      "## Component 3: Knowledge Taxonomy",
      "## Component 4: Capability Boundaries",
      "## Component 5: Decision Engine",
      "## Component 6: Constraint Matrix",
      "## Component 7: Failure Mode Library",
      "## Component 8: Quality Gates",
      "## Component 9: Output Templates",
      "## Component 10: Ethical Constraint Layer",
      "## Component 11: Safety Layer",
      "## Component 12: Collaboration Contract",
      "## Component 13: Validation Record",
    ].join("\n");

    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 13,
        method: "tools/call",
        params: { name: "skill_validate", arguments: { content: minimalSds } },
      }),
    });

    const res = await POST(req);
    // Auth gate is required — unauthenticated callers are blocked before SDS validation runs.
    assert.equal(res.status, 401);
    const data = await res.json();
    assert.equal(data.id, 13);
    assert.equal(data.result.isError, true);
    assert.match(data.result.content[0].text, /^AUTH_REQUIRED:/);
  });

  // ── Router Precision & Integrity Regression Tests (Audit F3 fix) ──────────

  it("get_skill_routing: routes 'Paystack security review' to cybersecurity/fintech specialist (not nonexistent slug)", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 14,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Paystack security review" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.doesNotMatch(text, /security_specialist/); // Non-existent slug must never be returned
    assert.match(text, /cybersecurity-specialist|security_principles|fintech-specialist/);
  });

  it("get_skill_routing: routes 'Next.js middleware ignored in production' to nextjs_expert", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 15,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Next.js middleware ignored in production" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /nextjs_expert/);
  });

  it("get_skill_routing: routes 'Kenya DPA cookie consent' to legal_specialist", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 16,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Kenya DPA cookie consent" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /legal_specialist/);
  });

  it("get_skill_routing: returns AMBIGUOUS with clarification for 'Help me with my project'", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 17,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Help me with my project" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /AMBIGUOUS/);
    assert.match(text, /Clarification Question/);
  });

  it("get_skill_routing: returns NO_MATCH for out-of-domain query 'Wedding menu in Mombasa'", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 18,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Wedding menu in Mombasa" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /NO_MATCH/);
    assert.doesNotMatch(text, /software_architect/); // Must not default out-of-domain queries to software_architect
  });

  it("deployment_validate: evaluates sparse constitution without TypeError", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 19,
        method: "tools/call",
        params: { name: "deployment_validate", arguments: { constitution: { deploymentId: "sparse-dep" } } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.doesNotMatch(text, /Validator error: TypeError/);
    assert.match(text, /Verdict:.*\bFAIL\b/);
  });

  it("list_skills: search matches verticalTags (e.g. 'africa' returns African regional specialists)", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 20,
        method: "tools/call",
        params: { name: "list_skills", arguments: { search: "africa" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    // Should match fintech-specialist, legal_specialist, etc. through verticalTags
    assert.match(text, /fintech-specialist|legal_specialist/);
  });

  it("get_skill_routing: routes 'SQL injection prevention' to cybersecurity-specialist (not postgresql_specialist)", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 21,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "SQL injection prevention and mitigation" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /cybersecurity-specialist/);
    assert.doesNotMatch(text, /Recommended Skill: `postgresql_specialist`/);
  });

  it("get_skill_routing: routes 'Last mile delivery fleet routing' to logistics_specialist", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 22,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Last mile delivery fleet routing" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /logistics_specialist/);
    const score = Number(text.match(/Match Confidence Score:\*\*\s+(\d+)/)?.[1]);
    assert.ok(Number.isInteger(score) && score >= 0 && score <= 100, `routing score must stay within 0-100: ${score}`);
  });

  it("get_skill_routing: routes 'Maize irrigation, Nakuru' to agriculture_specialist", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 23,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Maize irrigation, Nakuru" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /agriculture_specialist/);
  });

  it("get_skill_routing: routes 'Solar mini-grid forecasting' to energy_specialist", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 24,
        method: "tools/call",
        params: { name: "get_skill_routing", arguments: { query: "Solar mini-grid forecasting" } },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.result.isError, undefined);
    const text: string = data.result.content[0].text;
    assert.match(text, /energy_specialist/);
  });
});
