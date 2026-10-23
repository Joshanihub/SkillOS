import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeMarketplaceUpdates,
  selectPublicMarketplaceSkillUpdates,
  toMarketplaceUpdateSnapshot,
  type MarketplaceUpdateRow,
  type SectionUpdate,
} from "./section-updates";

const update = (id: string, minutesAgo: number): SectionUpdate => ({
  id,
  title: id,
  description: id,
  createdAt: new Date(Date.UTC(2026, 9, 20, 12, -minutesAgo)),
});

test("marketplace feed merges skills, connectors, and workflows newest first", () => {
  const merged = mergeMarketplaceUpdates([
    [update("skill", 20)],
    [update("connector", 5)],
    [update("workflow", 10)],
  ], 3);

  assert.deepEqual(merged.map(({ id }) => id), ["connector", "workflow", "skill"]);
});

test("marketplace feed applies one global limit across all sources", () => {
  const merged = mergeMarketplaceUpdates([
    [update("skill", 1), update("skill-2", 4)],
    [update("connector", 2), update("connector-2", 5)],
    [update("workflow", 3)],
  ], 3);

  assert.deepEqual(merged.map(({ id }) => id), ["skill", "connector", "workflow"]);
});

test("marketplace feed rejects unsafe limits", () => {
  assert.throws(() => mergeMarketplaceUpdates([], 0), RangeError);
  assert.throws(() => mergeMarketplaceUpdates([], 11), RangeError);
});

test("marketplace snapshot keeps badge totals and modal entries from the same result", () => {
  const row = (id: string, source: MarketplaceUpdateRow["source"]): MarketplaceUpdateRow => ({
    id,
    source,
    routeRef: id,
    title: id,
    description: id,
    createdAt: new Date("2026-10-20T12:00:00Z"),
    totalCount: 5,
    skillCount: 0,
    connectorCount: 0,
    workflowCount: 5,
  });

  const snapshot = toMarketplaceUpdateSnapshot([
    row("workflow:one", "workflow"),
    row("workflow:two", "workflow"),
    row("workflow:three", "workflow"),
  ]);

  assert.equal(snapshot.count, 5);
  assert.equal(snapshot.entries.length, 3);
  assert.deepEqual(snapshot.counts, { skills: 0, connectors: 0, workflows: 5 });
  assert.equal("source" in snapshot.entries[0], false);
  assert.equal(snapshot.entries[0]?.link, "/marketplace/templates#template-workflow%3Aone");
});

test("empty marketplace snapshot reports zero for both badge and modal", () => {
  assert.deepEqual(toMarketplaceUpdateSnapshot([]), {
    count: 0,
    counts: { skills: 0, connectors: 0, workflows: 0 },
    entries: [],
  });
});

test("marketplace skill updates only announce skills that resolve through the public catalog", () => {
  const candidates = [
    {
      id: "published-row",
      skillName: "agentic-orchestrator",
      displayName: "Untrusted database title",
      domain: "Untrusted domain",
      createdAt: new Date("2026-10-20T12:00:00Z"),
    },
    {
      id: "unreviewed-row",
      skillName: "unreviewed_submission",
      displayName: "Unreviewed submission",
      domain: "Testing",
      createdAt: new Date("2026-10-20T12:00:00Z"),
    },
  ];
  const publicCatalog = [{
    skillName: "agentic_orchestrator",
    slug: "agentic-orchestrator",
    displayName: "Agentic Orchestrator",
    domain: "Workflow Automation",
    status: "stable" as const,
  }];

  assert.deepEqual(selectPublicMarketplaceSkillUpdates(candidates, publicCatalog), [{
    id: "published-row",
    skillName: "agentic_orchestrator",
    displayName: "Agentic Orchestrator",
    domain: "Workflow Automation",
    createdAt: new Date("2026-10-20T12:00:00Z"),
  }]);
});

test("ambiguous hyphen and underscore aliases are excluded instead of linking to the wrong skill", () => {
  const publicCatalog = [
    {
      skillName: "agentic_orchestrator",
      slug: "agentic-orchestrator",
      displayName: "Agentic Orchestrator",
      domain: "Workflow Automation",
      status: "stable" as const,
    },
    {
      skillName: "agentic-orchestrator",
      slug: "agentic-orchestrator",
      displayName: "Second Skill",
      domain: "Testing",
      status: "stable" as const,
    },
  ];
  const candidates = [{
    id: "ambiguous-row",
    skillName: "agentic-orchestrator",
    displayName: "Database title",
    domain: "Database domain",
    createdAt: new Date("2026-10-20T12:00:00Z"),
  }];

  assert.deepEqual(selectPublicMarketplaceSkillUpdates(candidates, publicCatalog), []);
});
