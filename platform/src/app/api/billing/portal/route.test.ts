import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

test("POST /api/billing/portal rejects an unauthenticated request", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/billing/portal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customer: "cus_someone_else", returnUrl: "https://attacker.example" }),
  }));

  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "UNAUTHORIZED");
});
