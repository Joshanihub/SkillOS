import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

test("GET /api/admin/evaluations rejects unauthenticated callers with 401", async () => {
  const res = await GET();
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHENTICATED");
});

test("POST /api/admin/evaluations rejects unauthenticated callers with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/admin/evaluations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ skillName: "software_architect" }),
  });
  const res = await POST(req);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHENTICATED");
});
