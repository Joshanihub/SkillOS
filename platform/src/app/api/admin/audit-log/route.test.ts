import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET as getAuditLogs } from "./route";

test("GET /api/admin/audit-log rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/admin/audit-log");
  const res = await getAuditLogs(req);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHENTICATED");
});
