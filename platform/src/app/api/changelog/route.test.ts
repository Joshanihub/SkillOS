import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

test("GET /api/changelog rejects an invalid pagination request before any database access", async () => {
  const response = await GET(new NextRequest("http://localhost:3000/api/changelog?limit=0"));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "INVALID_QUERY");
});

test("GET /api/changelog rejects an unsafe section filter", async () => {
  const response = await GET(new NextRequest("http://localhost:3000/api/changelog?section=skills%20or%201%3D1"));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "INVALID_QUERY");
});

test("POST /api/changelog requires an authenticated administrator before parsing or writing an entry", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/changelog", {
    method: "POST",
    body: JSON.stringify({ version: "1.4.0", type: "FEATURE", title: "Ignored", description: "Must not be written without admin authentication." }),
  }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "UNAUTHENTICATED");
});
