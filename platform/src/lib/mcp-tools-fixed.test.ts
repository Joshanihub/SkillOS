import { test } from "node:test";
import assert from "node:assert/strict";
import { handleSkillEvaluate } from "./mcp-tools-fixed";

const adminCaller = {
  userId: "admin_1",
  role: "admin",
  plan: "enterprise",
  orgId: null,
  scope: "full",
};

test("handleSkillEvaluate rejects unauthenticated callers", async () => {
  const res = await handleSkillEvaluate({ skill_name: "code_review", k: 3 }, null, 1, "req-1");
  const body = await res.json();
  assert.equal(body.result?.isError, true);
  assert.equal(body.result?.error?.code, "UNAUTHORIZED");
});

test("handleSkillEvaluate rejects non-admin callers or callers without admin scope", async () => {
  const userRes = await handleSkillEvaluate(
    { skill_name: "code_review", k: 3 },
    { ...adminCaller, role: "user" },
    2,
    "req-2",
  );
  assert.equal(userRes.status, 403);
  const userBody = await userRes.json();
  assert.equal(userBody.result?.error?.code, "FORBIDDEN");

  const readOnlyAdminRes = await handleSkillEvaluate(
    { skill_name: "code_review", k: 3 },
    { ...adminCaller, scope: "read" },
    3,
    "req-3",
  );
  assert.equal(readOnlyAdminRes.status, 403);
  const readOnlyBody = await readOnlyAdminRes.json();
  assert.equal(readOnlyBody.result?.error?.code, "FORBIDDEN");
});

test("handleSkillEvaluate validates skill_name and k bounds (3..5)", async () => {
  const emptySkillRes = await handleSkillEvaluate({ skill_name: "   ", k: 3 }, adminCaller, 4, "req-4");
  assert.equal(emptySkillRes.status, 400);
  const emptyBody = await emptySkillRes.json();
  assert.equal(emptyBody.result?.error?.code, "INVALID_INPUT");

  const lowKRes = await handleSkillEvaluate({ skill_name: "code_review", k: 2 }, adminCaller, 5, "req-5");
  assert.equal(lowKRes.status, 400);
  const lowKBody = await lowKRes.json();
  assert.equal(lowKBody.result?.error?.code, "INVALID_INPUT");

  const highKRes = await handleSkillEvaluate({ skill_name: "code_review", k: 6 }, adminCaller, 6, "req-6");
  assert.equal(highKRes.status, 400);
  const highKBody = await highKRes.json();
  assert.equal(highKBody.result?.error?.code, "INVALID_INPUT");
});
