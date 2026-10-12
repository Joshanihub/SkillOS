import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getAllFeeds,
  registerFeed,
  removeFeed,
  toggleFeedStatus,
  BASE_DEFAULT_FEEDS,
} from "./rss-feed-store";

test("getAllFeeds contains baseline default feeds", async () => {
  const feeds = await getAllFeeds();
  assert.ok(feeds.length >= BASE_DEFAULT_FEEDS.length);
  const arxiv = feeds.find((f) => f.name.includes("arXiv"));
  assert.ok(arxiv);
  assert.equal(arxiv?.isDefault, true);
  assert.equal(arxiv?.enabled, true);
});

test("registerFeed rejects private IP / loopback URLs via SSRF guard", async () => {
  const localRes = await registerFeed({
    name: "Internal Exploit Feed",
    url: "http://127.0.0.1:8080/rss.xml",
  });
  assert.equal(localRes.success, false);
  assert.ok(localRes.error?.includes("security policy"));

  const awsMetadataRes = await registerFeed({
    name: "Cloud Metadata Exploit",
    url: "http://169.254.169.254/latest/meta-data",
  });
  assert.equal(awsMetadataRes.success, false);
  assert.ok(awsMetadataRes.error?.includes("security policy"));
});

test("registerFeed and removeFeed lifecycle for custom public feeds", async () => {
  const customUrl = "https://blog.google/technology/ai/rss/";
  const regResult = await registerFeed({
    name: "Google AI Blog",
    url: customUrl,
    category: "research",
    authorityScore: 90,
    ttlDays: 60,
  });

  assert.equal(regResult.success, true);
  assert.ok(regResult.feed);
  assert.equal(regResult.feed?.isDefault, false);
  assert.equal(regResult.feed?.category, "research");

  // Duplicate registration rejected
  const dupResult = await registerFeed({
    name: "Google AI Blog Duplicate",
    url: customUrl,
  });
  assert.equal(dupResult.success, false);
  assert.ok(dupResult.error?.includes("already registered"));

  // Toggle status
  const toggleResult = await toggleFeedStatus(customUrl, false);
  assert.equal(toggleResult.success, true);

  const feedsAfterToggle = await getAllFeeds();
  const toggled = feedsAfterToggle.find((f) => f.url === customUrl);
  assert.equal(toggled?.enabled, false);

  // Remove custom feed
  const removeResult = await removeFeed(customUrl);
  assert.equal(removeResult.success, true);

  const feedsAfterRemove = await getAllFeeds();
  assert.ok(!feedsAfterRemove.some((f) => f.url === customUrl));
});
