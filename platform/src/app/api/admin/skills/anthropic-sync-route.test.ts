import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./[skillId]/anthropic-sync/route";

test("Anthropic skill sync rejects unauthenticated callers before external work", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/admin/skills/skill/anthropic-sync", { method: "POST" }), { params: Promise.resolve({ skillId: "skill" }) });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "ADMIN_REQUIRED");
});
