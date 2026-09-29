import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET as getInvoices } from "./route";

test("GET /api/billing/invoices rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/billing/invoices", {
    method: "GET",
  });
  const res = await getInvoices(req);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHORIZED");
});
