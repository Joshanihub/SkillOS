import test from "node:test";
import assert from "node:assert/strict";
import { buildChangelogFeedXml } from "@/lib/changelog-feed";
import { GET } from "./route";

test("GET /api/changelog/feed.xml returns valid RSS 2.0 XML with headers", async () => {
  const response = await GET();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "application/xml; charset=utf-8");

  const xmlText = await response.text();
  assert.ok(xmlText.includes('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xmlText.includes('<rss version="2.0"'));
  assert.ok(xmlText.includes("<title>SkillOS Platform Changelog</title>"));
  assert.ok(xmlText.includes("<channel>"));
  assert.ok(xmlText.includes("<lastBuildDate>"));
});

test("RSS rendering escapes XML content and safely splits CDATA terminators", () => {
  const xmlText = buildChangelogFeedXml([{
    id: "release-1",
    version: "1.2.3",
    title: "A <release> & update",
    description: "Fixes <script>alert(1)</script> & improves safety.",
    type: "FEATURE",
    releaseDate: new Date("2026-10-22T00:00:00.000Z"),
    technicalDetails: "before ]]> after",
  }], "https://example.test/base");

  assert.ok(xmlText.includes("<item>"));
  assert.ok(xmlText.includes("<pubDate>"));
  assert.ok(xmlText.includes("https://example.test/changelog#1.2.3"));
  assert.ok(xmlText.includes("A &lt;release&gt; &amp; update"));
  assert.ok(xmlText.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(xmlText.includes("<![CDATA[before ]]]]><![CDATA[> after]]>"));
  assert.ok(!xmlText.includes("https://example.test/base/changelog"));
});
