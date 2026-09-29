import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET as getFeeds, POST as createFeed, DELETE as deleteFeed } from "./route";

test("GET /api/knowledge/feeds rejects unauthenticated access with 401", async () => {
  const res = await getFeeds();
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.ok(data.error.includes("Authentication required"));
});

test("POST /api/knowledge/feeds rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/knowledge/feeds", {
    method: "POST",
    body: JSON.stringify({ name: "Test", url: "https://example.com/rss" }),
  });
  const res = await createFeed(req);
  assert.equal(res.status, 401);
});

test("DELETE /api/knowledge/feeds rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/knowledge/feeds?url=https://example.com/rss", {
    method: "DELETE",
  });
  const res = await deleteFeed(req);
  assert.equal(res.status, 401);
});
