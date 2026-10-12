/**
 * Skill-to-Skill Graph Engine Test Suite (Feature 21 — Phase 4.19)
 *
 * Verifies:
 * 1. buildSkillGraph extraction across all canonical skills
 * 2. Zero dangling edges (all sources and targets exist in the node set)
 * 3. Degree calculation and hub identification
 * 4. filterEgoGraph 1-hop network isolation
 * 5. RULE 7 API Error Contract on GET /api/skills/graph
 */

import path from "path";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

// Ensure tests locate the root registry regardless of invocation working directory
process.env.REGISTRY_PATH = process.env.REGISTRY_PATH || path.resolve(__dirname, "../../../registry");

import { buildSkillGraph, filterEgoGraph, normalizeSkillId } from "../lib/skill-graph";
import { GET as graphHandler } from "../app/api/skills/graph/route";

describe("Skill-to-Skill Graph Topology Engine", () => {
  test("builds graph with all canonical registry skills", async () => {
    const graph = await buildSkillGraph();

    assert.ok(graph.nodes.length >= 40, `Expected at least 40 skills, got ${graph.nodes.length}`);
    assert.ok(graph.edges.length > 0, "Expected directed relationship edges");

    // All nodes have valid properties
    for (const node of graph.nodes) {
      assert.ok(node.id, "Node must have an id");
      assert.ok(node.displayName, "Node must have a displayName");
      assert.ok(typeof node.tier === "number", "Node must have a numeric tier");
      assert.ok(node.tier >= 0 && node.tier <= 4, "Tier must be 0-4");
    }
  });

  test("contains zero dangling edges (every edge connects valid nodes)", async () => {
    const graph = await buildSkillGraph();
    const nodeIds = new Set(graph.nodes.map((n) => n.id));

    for (const edge of graph.edges) {
      assert.ok(
        nodeIds.has(edge.source),
        `Dangling source in edge ${edge.id}: '${edge.source}' not in nodes`,
      );
      assert.ok(
        nodeIds.has(edge.target),
        `Dangling target in edge ${edge.id}: '${edge.target}' not in nodes`,
      );
      assert.notEqual(edge.source, edge.target, "Self-loops are not allowed in cross-skill contracts");
    }
  });

  test("classifies edges into valid relationship types", async () => {
    const graph = await buildSkillGraph();
    const validTypes = new Set(["requires", "triggers", "compatible_with", "recommends", "incompatible"]);

    for (const edge of graph.edges) {
      assert.ok(validTypes.has(edge.type), `Invalid edge type '${edge.type}' in edge ${edge.id}`);
    }
  });

  test("calculates in-degree, out-degree, and top orchestration hubs", async () => {
    const graph = await buildSkillGraph();

    assert.ok(graph.metrics.topHubs.length > 0, "Top hubs must be computed");
    assert.ok(graph.metrics.density > 0, "Graph density must be greater than zero");

    // Check that degree matches edge count
    const totalOutDegrees = graph.nodes.reduce((sum, n) => sum + n.outDegree, 0);
    const totalInDegrees = graph.nodes.reduce((sum, n) => sum + n.inDegree, 0);

    assert.equal(totalOutDegrees, graph.edges.length, "Total out-degrees must equal edge count");
    assert.equal(totalInDegrees, graph.edges.length, "Total in-degrees must equal edge count");
  });

  test("isolates 1-hop ego network correctly around a central skill", async () => {
    const graph = await buildSkillGraph();
    const targetSkill = "software_architect";

    const ego = filterEgoGraph(graph, targetSkill, 1);
    assert.ok(ego.nodes.some((n) => n.id === targetSkill), "Target skill must be in ego graph");
    assert.ok(ego.nodes.length > 1, "Ego graph should include connected neighbors");

    // Every edge in ego network must touch at least one connected node
    for (const edge of ego.edges) {
      const touchesCenter = edge.source === targetSkill || edge.target === targetSkill;
      assert.ok(touchesCenter, "1-hop ego edge must connect to the center skill");
    }
  });

  test("normalizes skill identifiers predictably", () => {
    assert.equal(normalizeSkillId("Software-Architect"), "software_architect");
    assert.equal(normalizeSkillId("design_token_architecture"), "design_token_architecture");
    assert.equal(normalizeSkillId("  Frontend Specialist  "), "frontend_specialist");
  });
});

describe("Skill Graph API Route (GET /api/skills/graph)", () => {
  test("returns 200 with full graph on default request", async () => {
    const req = new NextRequest("http://localhost:3000/api/skills/graph");
    const res = await graphHandler(req);

    assert.equal(res.status, 200);
    const json = await res.json();
    assert.ok(Array.isArray(json.nodes));
    assert.ok(Array.isArray(json.edges));
    assert.ok(json.metrics);
  });

  test("returns 400 INVALID_TIER on out-of-range tier parameter", async () => {
    const req = new NextRequest("http://localhost:3000/api/skills/graph?tier=99");
    const res = await graphHandler(req);

    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.code, "INVALID_TIER");
    assert.ok(json.error);
  });

  test("returns 400 INVALID_RELATIONSHIP on unrecognised edge type", async () => {
    const req = new NextRequest("http://localhost:3000/api/skills/graph?relationship=bogus_type");
    const res = await graphHandler(req);

    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.code, "INVALID_RELATIONSHIP");
    assert.ok(json.error);
  });

  test("returns 404 SKILL_NOT_FOUND when center skill does not exist", async () => {
    const req = new NextRequest("http://localhost:3000/api/skills/graph?skill=non_existent_skill_xyz");
    const res = await graphHandler(req);

    assert.equal(res.status, 404);
    const json = await res.json();
    assert.equal(json.code, "SKILL_NOT_FOUND");
    assert.ok(json.error);
  });

  test("filters correctly by tier", async () => {
    const req = new NextRequest("http://localhost:3000/api/skills/graph?tier=1");
    const res = await graphHandler(req);

    assert.equal(res.status, 200);
    const json = await res.json();
    for (const node of json.nodes) {
      assert.equal(node.tier, 1, "All returned nodes must have tier 1");
    }
  });
});
