/**
 * GET /api/skills/graph
 *
 * Queryable Skill-to-Skill Graph API (Feature 21 — Phase 4.19)
 *
 * Returns nodes, directed edges, and topology metrics for all registered skills.
 *
 * Query Parameters:
 *   - tier:         Filter nodes and edges by tier (0, 1, 2, 3, 4)
 *   - skill:        Center graph on a specific skill's ego-network (1-hop radius)
 *   - relationship: Filter edges by relationship type (requires, triggers, compatible_with, recommends, incompatible)
 *   - domain:       Filter nodes by domain vertical
 *
 * Conforms to RULE 7 API Error Contract: { error: string, code: string }
 */

import { NextRequest, NextResponse } from "next/server";
import { buildSkillGraph, filterEgoGraph, normalizeSkillId, EdgeType } from "@/lib/skill-graph";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const tierParam = searchParams.get("tier");
    const skillParam = searchParams.get("skill");
    const relParam = searchParams.get("relationship") as EdgeType | null;
    const domainParam = searchParams.get("domain")?.trim().toLowerCase();

    let graph = await buildSkillGraph();

    // 1. Skill ego-network filter
    if (skillParam) {
      const centerId = normalizeSkillId(skillParam);
      const exists = graph.nodes.some((n) => n.id === centerId);
      if (!exists) {
        return NextResponse.json(
          { error: `Skill '${skillParam}' not found in registry graph`, code: "SKILL_NOT_FOUND" },
          { status: 404 },
        );
      }
      graph = filterEgoGraph(graph, centerId, 1);
    }

    // 2. Tier filter
    if (tierParam !== null && tierParam !== undefined) {
      const tierNum = parseInt(tierParam, 10);
      if (isNaN(tierNum) || tierNum < 0 || tierNum > 4) {
        return NextResponse.json(
          { error: "tier parameter must be an integer between 0 and 4", code: "INVALID_TIER" },
          { status: 400 },
        );
      }
      const matchingNodeIds = new Set(graph.nodes.filter((n) => n.tier === tierNum).map((n) => n.id));
      graph.nodes = graph.nodes.filter((n) => matchingNodeIds.has(n.id));
      graph.edges = graph.edges.filter((e) => matchingNodeIds.has(e.source) && matchingNodeIds.has(e.target));
      graph.metrics.totalNodes = graph.nodes.length;
      graph.metrics.totalEdges = graph.edges.length;
    }

    // 3. Domain filter
    if (domainParam) {
      const matchingNodeIds = new Set(
        graph.nodes.filter((n) => n.domain.toLowerCase().includes(domainParam) || (n.vertical && n.vertical.toLowerCase().includes(domainParam))).map((n) => n.id)
      );
      graph.nodes = graph.nodes.filter((n) => matchingNodeIds.has(n.id));
      graph.edges = graph.edges.filter((e) => matchingNodeIds.has(e.source) && matchingNodeIds.has(e.target));
      graph.metrics.totalNodes = graph.nodes.length;
      graph.metrics.totalEdges = graph.edges.length;
    }

    // 4. Relationship edge type filter
    if (relParam) {
      const validRels: EdgeType[] = ["requires", "triggers", "compatible_with", "recommends", "incompatible"];
      if (!validRels.includes(relParam)) {
        return NextResponse.json(
          { error: `Invalid relationship '${relParam}'. Valid: ${validRels.join(", ")}`, code: "INVALID_RELATIONSHIP" },
          { status: 400 },
        );
      }
      graph.edges = graph.edges.filter((e) => e.type === relParam);
      graph.metrics.totalEdges = graph.edges.length;
    }

    return NextResponse.json(graph, { status: 200 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to compute skill graph";
    process.stderr.write(`[SkillGraphAPI] Internal Error: ${msg}\n`);
    return NextResponse.json(
      { error: "Failed to construct skill-to-skill graph topology", code: "GRAPH_COMPUTATION_ERROR" },
      { status: 500 },
    );
  }
}
