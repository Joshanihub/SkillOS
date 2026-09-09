import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseRssOrAtomXml } from "./rss-ingest";

describe("parseRssOrAtomXml", () => {
  it("parses RSS 2.0 items with CDATA and standard fields", () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>AI Safety Updates</title>
    <link>https://example.com</link>
    <description>Daily updates</description>
    <item>
      <title><![CDATA[New Breakthrough in Alignment &amp; Verification]]></title>
      <link>https://example.com/posts/alignment-breakthrough</link>
      <description><![CDATA[<p>Researchers today published a <b>formal framework</b> for autonomous agents.</p>]]></description>
      <pubDate>Mon, 08 Sep 2026 14:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

    const items = parseRssOrAtomXml(rssXml);
    assert.equal(items.length, 1);
    assert.equal(items[0].title, "New Breakthrough in Alignment & Verification");
    assert.equal(items[0].url, "https://example.com/posts/alignment-breakthrough");
    assert.ok(items[0].summary.includes("Researchers today published a formal framework for autonomous agents."));
    assert.ok(!items[0].summary.includes("<p>"));
    assert.ok(items[0].publishedAt);
  });

  it("parses Atom 1.0 entries with alternate links and content", () => {
    const atomXml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>arXiv cs.AI</title>
  <link href="http://arxiv.org/rss/cs.AI" rel="self"/>
  <entry>
    <title>Scaling Laws for Multi-Agent Task Decomposition</title>
    <link href="https://arxiv.org/abs/2609.12345" rel="alternate" type="text/html"/>
    <summary>We present empirical scaling laws for cooperative LLM reasoning systems.</summary>
    <updated>2026-09-09T10:00:00Z</updated>
  </entry>
</feed>`;

    const items = parseRssOrAtomXml(atomXml);
    assert.equal(items.length, 1);
    assert.equal(items[0].title, "Scaling Laws for Multi-Agent Task Decomposition");
    assert.equal(items[0].url, "https://arxiv.org/abs/2609.12345");
    assert.ok(items[0].summary.includes("We present empirical scaling laws"));
    assert.equal(items[0].publishedAt, "2026-09-09T10:00:00.000Z");
  });

  it("handles malformed or empty XML gracefully without throwing", () => {
    const items1 = parseRssOrAtomXml("");
    assert.deepEqual(items1, []);

    const items2 = parseRssOrAtomXml("<html><body>Error 404</body></html>");
    assert.deepEqual(items2, []);
  });
});
