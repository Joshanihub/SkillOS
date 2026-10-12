import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "./route";

test("GET /api/changelog/feed.xml returns valid RSS 2.0 XML with headers", async () => {
  const response = await GET();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "application/xml; charset=utf-8");

  const xmlText = await response.text();
  assert.ok(xmlText.includes('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xmlText.includes('<rss version="2.0"'));
  assert.ok(xmlText.includes("<title>SkillOS Platform Changelog</title>"));
  assert.ok(xmlText.includes("<item>"));
  assert.ok(xmlText.includes("<pubDate>"));
  assert.ok(xmlText.includes("https://founderskillos.xyz/changelog"));
});
