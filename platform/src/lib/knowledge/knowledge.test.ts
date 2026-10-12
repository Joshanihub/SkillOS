import assert from "node:assert/strict";
import test from "node:test";
import {
  KnowledgeSourceRegistry,
  KnowledgeRetriever,
  KnowledgeVerifier,
  EvidenceStateTagger,
  KnowledgeLayer,
} from "./index";
import type { KnowledgeItem, KnowledgeSource } from "./types";

const mockSourceA: KnowledgeSource = {
  id: "test-src-a",
  name: "Source Alpha",
  type: "api",
  description: "Primary documentation service",
  authorityScore: 92,
  isEnabled: () => true,
  retrieve: async () => [
    {
      id: "item-a1",
      sourceId: "test-src-a",
      sourceType: "api",
      title: "PCI DSS Requirement 3.4",
      content: "Render Primary Account Numbers unreadable anywhere they are stored using strong cryptography.",
      authorityScore: 92,
      retrievedAt: "2026-09-08T00:00:00.000Z",
    },
  ],
};

const mockSourceB: KnowledgeSource = {
  id: "test-src-b",
  name: "Source Beta",
  type: "internal_doc",
  description: "Secondary security reference",
  authorityScore: 88,
  isEnabled: () => true,
  retrieve: async () => [
    {
      id: "item-b1",
      sourceId: "test-src-b",
      sourceType: "internal_doc",
      title: "Cardholder Data Security Standard",
      content: "PCI DSS Requirement 3.4 mandates strong cryptography to render PAN unreadable in persistent storage.",
      authorityScore: 88,
      retrievedAt: "2026-09-08T00:00:00.000Z",
    },
  ],
};

test("KnowledgeSourceRegistry manages and filters active sources", () => {
  const registry = new KnowledgeSourceRegistry();
  const initialCount = registry.listSources().length;
  assert.ok(initialCount >= 4);

  registry.registerSource(mockSourceA);
  assert.equal(registry.getSource("test-src-a")?.name, "Source Alpha");

  const active = registry.getActiveSources();
  assert.ok(active.some((s) => s.id === "test-src-a"));
});

test("KnowledgeVerifier corroborates claims across distinct sources and rejects same-source match", () => {
  const verifier = new KnowledgeVerifier();
  const primaryItem: KnowledgeItem = {
    id: "item-a1",
    sourceId: "test-src-a",
    sourceType: "api",
    title: "PCI DSS Requirement 3.4",
    content: "Render Primary Account Numbers unreadable anywhere they are stored using strong cryptography.",
    authorityScore: 92,
    retrievedAt: "2026-09-08T00:00:00.000Z",
  };

  const independentItem: KnowledgeItem = {
    id: "item-b1",
    sourceId: "test-src-b",
    sourceType: "internal_doc",
    title: "Cardholder Data Standard",
    content: "PCI DSS Requirement 3.4 mandates strong cryptography for Account Numbers storage.",
    authorityScore: 88,
    retrievedAt: "2026-09-08T00:00:00.000Z",
  };

  const sameSourceItem: KnowledgeItem = {
    ...independentItem,
    sourceId: "test-src-a", // same source
  };

  const corroborated = verifier.verify(primaryItem, [independentItem]);
  assert.equal(corroborated.verified, true);
  assert.equal(corroborated.corroboratingSource?.id, "item-b1");

  const uncorroborated = verifier.verify(primaryItem, [sameSourceItem]);
  assert.equal(uncorroborated.verified, false);
});

test("EvidenceStateTagger accurately classifies claims into VERIFIED, RETRIEVED, INFERRED, KNOWN, UNKNOWN", () => {
  const tagger = new EvidenceStateTagger();
  const items: KnowledgeItem[] = [
    {
      id: "item-a1",
      sourceId: "test-src-a",
      sourceType: "api",
      title: "PCI DSS Requirement 3.4",
      content: "Render PAN unreadable in all storage with strong cryptography.",
      authorityScore: 90,
      retrievedAt: "2026-09-08T00:00:00.000Z",
    },
    {
      id: "item-b1",
      sourceId: "test-src-b",
      sourceType: "internal_doc",
      title: "Payment Security Guidelines",
      content: "PCI DSS Requirement 3.4 requires PAN unreadable in all storage.",
      authorityScore: 85,
      retrievedAt: "2026-09-08T00:00:00.000Z",
    },
    {
      id: "item-c1",
      sourceId: "test-src-c",
      sourceType: "tavily",
      title: "Solana Transaction Fees",
      content: "Average transaction fees on Solana remain under one cent.",
      authorityScore: 80,
      retrievedAt: "2026-09-08T00:00:00.000Z",
    },
  ];

  const claims = [
    "PCI DSS Requirement 3.4 mandates PAN unreadable in all storage.", // Should be VERIFIED (in src A & B)
    "Solana transaction fees average under one cent.", // Should be RETRIEVED (only in C)
    "This likely indicates an ongoing increase in operational overhead.", // Should be INFERRED
    "A binary search tree is defined as a hierarchical node structure.", // Should be KNOWN
    "The secret treasure is buried under the old lighthouse.", // Should be UNKNOWN
  ];

  const tagged = tagger.tagClaims(claims, items);
  assert.equal(tagged[0].state, "VERIFIED");
  assert.equal(tagged[1].state, "RETRIEVED");
  assert.equal(tagged[2].state, "INFERRED");
  assert.equal(tagged[3].state, "KNOWN");
  assert.equal(tagged[4].state, "UNKNOWN");
});

test("KnowledgeLayer integrates retrieval, corroboration, and evidence state tagging", async () => {
  const customRegistry = new KnowledgeSourceRegistry();
  // Clear default sources for pure deterministic test
  for (const s of customRegistry.listSources()) {
    customRegistry.unregisterSource(s.id);
  }
  customRegistry.registerSource(mockSourceA);
  customRegistry.registerSource(mockSourceB);

  const customRetriever = new KnowledgeRetriever(customRegistry);
  const layer = new KnowledgeLayer(customRegistry, customRetriever);

  const result = await layer.retrieveAndTag("PCI DSS Requirement 3.4", [
    "PCI DSS Requirement 3.4 mandates strong cryptography.",
  ]);

  assert.equal(result.items.length, 2);
  assert.equal(result.primaryState, "VERIFIED");
  assert.equal(result.taggedClaims[0].state, "VERIFIED");
  assert.ok(result.overallAuthorityScore >= 90);
});
