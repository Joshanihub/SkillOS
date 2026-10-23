import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  createWorkflowMcpToken,
  isWorkflowMcpSkillAllowed,
  isWorkflowMcpToolAllowed,
  matchesActiveWorkflowMcpRun,
  verifyWorkflowMcpToken,
} from "./workflow-mcp-auth";

const originalAuthSecret = process.env.AUTH_SECRET;
const originalNextAuthSecret = process.env.NEXTAUTH_SECRET;
const originalPublicUrl = process.env.NEXT_PUBLIC_URL;

after(() => {
  if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = originalAuthSecret;
  if (originalNextAuthSecret === undefined) delete process.env.NEXTAUTH_SECRET;
  else process.env.NEXTAUTH_SECRET = originalNextAuthSecret;
  if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
  else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
});

describe("workflow-scoped MCP authorization", () => {
  test("mints a short-lived token bound to one owner, run, workflow, and skill set", async () => {
    process.env.AUTH_SECRET = "workflow-mcp-test-secret-with-at-least-32-bytes";
    process.env.NEXT_PUBLIC_URL = "https://skillos.example";

    const token = await createWorkflowMcpToken({
      userId: "owner-a",
      orgId: "org-a",
      workflowId: "workflow-a",
      runId: "run-a",
      allowedSkillNames: ["software_architect", "security-specialist"],
    });
    const claims = await verifyWorkflowMcpToken(token);

    assert.ok(claims);
    assert.equal(claims.userId, "owner-a");
    assert.equal(claims.workflowId, "workflow-a");
    assert.equal(claims.runId, "run-a");
    assert.equal(claims.orgId, "org-a");
    assert.equal(claims.expiresAt - claims.issuedAt, 120);
    assert.deepEqual(claims.allowedSkillNames, ["software_architect", "security_specialist"]);
    assert.equal(isWorkflowMcpToolAllowed("activate_skill"), true);
    assert.equal(isWorkflowMcpToolAllowed("workflow_run"), false);
    assert.equal(isWorkflowMcpSkillAllowed(claims, "security_specialist"), true);
    assert.equal(isWorkflowMcpSkillAllowed(claims, "admin_publish"), false);
  });

  test("rejects tampered tokens, wrong signing keys, and non-owner or inactive runs", async () => {
    const signingSecret = "workflow-mcp-test-secret-with-at-least-32-bytes";
    process.env.AUTH_SECRET = signingSecret;
    process.env.NEXT_PUBLIC_URL = "https://skillos.example";

    const token = await createWorkflowMcpToken({
      userId: "owner-a",
      orgId: "org-a",
      workflowId: "workflow-a",
      runId: "run-a",
      allowedSkillNames: ["software_architect"],
    });
    const claims = await verifyWorkflowMcpToken(token);
    assert.ok(claims);

    assert.equal(await verifyWorkflowMcpToken(`${token}x`), null);
    process.env.AUTH_SECRET = "a-different-secret-with-at-least-32-bytes";
    assert.equal(await verifyWorkflowMcpToken(token), null);

    process.env.AUTH_SECRET = signingSecret;
    const activeOwnedRun = { status: "running", workflow: { id: "workflow-a", userId: "owner-a", orgId: "org-a", status: "ready" } };
    assert.equal(matchesActiveWorkflowMcpRun(claims, activeOwnedRun), true);
    assert.equal(matchesActiveWorkflowMcpRun(claims, { ...activeOwnedRun, workflow: { ...activeOwnedRun.workflow, userId: "owner-b" } }), false);
    assert.equal(matchesActiveWorkflowMcpRun(claims, { ...activeOwnedRun, workflow: { ...activeOwnedRun.workflow, id: "workflow-b" } }), false);
    assert.equal(matchesActiveWorkflowMcpRun(claims, { ...activeOwnedRun, workflow: { ...activeOwnedRun.workflow, orgId: "org-b" } }), false);
    assert.equal(matchesActiveWorkflowMcpRun(claims, { ...activeOwnedRun, workflow: { ...activeOwnedRun.workflow, status: "archived" } }), false);
    assert.equal(matchesActiveWorkflowMcpRun(claims, { ...activeOwnedRun, status: "succeeded" }), false);
    assert.equal(matchesActiveWorkflowMcpRun(claims, null), false);
  });
});
