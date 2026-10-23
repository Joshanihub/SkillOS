/**
 * lib/skill-graph.ts
 *
 * Skill-to-Skill Graph Engine (Feature 21 — Phase 4.19)
 *
 * Constructs a formal, queryable directed graph representing the compositional
 * topology of all canonical skills in the SkillOS Labs Inc registry.
 *
 * Supported edge relationship types:
 * - requires:        Direct prerequisite or upstream dependency
 * - triggers:        Handoff where output directly activates downstream skill
 * - compatible_with: Synergistic pairing declared in Component 12 or frontmatter
 * - recommends:      Recommended pairing based on cross-tier routing maps
 * - incompatible:    Mutually conflicting skills
 *
 * Constitutional Rule:
 * Graph is derived from genuine registry artifacts and Component 12 contracts.
 * No fabricated nodes or synthetic edges.
 */

import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import { parseMarkdownFrontmatter } from "./markdown-frontmatter";

export type EdgeType =
  | "requires"
  | "triggers"
  | "compatible_with"
  | "recommends"
  | "incompatible";

export interface SkillNode {
  id: string;              // Normalized snake_case skillName
  name: string;            // Original skill_name
  displayName: string;
  version: string;
  tier: number;
  domain: string;
  subdomain: string | null;
  status: string;
  accessLevel: string;
  vertical: string | null;
  tags: string[];
  inDegree: number;
  outDegree: number;
}

export interface SkillEdge {
  id: string;              // source->target:type
  source: string;          // Source skill id
  target: string;          // Target skill id
  type: EdgeType;
  label?: string;
  dataContract?: {
    type?: string;
    format?: string;
  };
}

export interface GraphMetrics {
  totalNodes: number;
  totalEdges: number;
  density: number;
  tierDistribution: Record<number, number>;
  topHubs: Array<{ id: string; displayName: string; degree: number; tier: number }>;
}

export interface SkillGraphData {
  nodes: SkillNode[];
  edges: SkillEdge[];
  metrics: GraphMetrics;
}

// Registry root resolution with fallback to parent directory when running from platform/
function getRegistryRoot(): string {
  if (process.env.REGISTRY_PATH) return process.env.REGISTRY_PATH;
  const local = path.join(process.cwd(), "registry");
  if (fsSync.existsSync(local)) return local;
  const parent = path.resolve(process.cwd(), "..", "registry");
  if (fsSync.existsSync(parent)) return parent;
  return local;
}

const REGISTRY_ROOT = getRegistryRoot();

const TIER_DIRS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

// Curated canonical cross-tier routing map transitions (from docs/CROSS-TIER-ROUTING-MAP.md)
const CANONICAL_ROUTING_PATHS: Array<{ source: string; target: string; type: EdgeType; label: string }> = [
  { source: "software_architect", target: "backend_specialist", type: "triggers", label: "API and service boundaries" },
  { source: "software_architect", target: "frontend_specialist", type: "triggers", label: "Client architecture and performance budgets" },
  { source: "software_architect", target: "database_specialist", type: "triggers", label: "Storage schema and partitioning" },
  { source: "software_architect", target: "devops_specialist", type: "triggers", label: "Infrastructure topology and SLA targets" },
  { source: "security_principles", target: "software_architect", type: "requires", label: "Foundational threat modeling" },
  { source: "security_principles", target: "backend_specialist", type: "requires", label: "OWASP input validation invariant" },
  { source: "security_principles", target: "cybersecurity_specialist", type: "triggers", label: "Incident triage and zero-trust policy" },
  { source: "hallucination_guard", target: "judgment_engine", type: "triggers", label: "Grounding and evidence verification" },
  { source: "hallucination_guard", target: "fact_checker", type: "triggers", label: "Uncited claim extraction" },
  { source: "alignment_guardian", target: "software_architect", type: "recommends", label: "Intent divergence audit" },
  { source: "alignment_guardian", target: "agentic_orchestrator", type: "triggers", label: "Multi-agent loop verification" },
  { source: "agentic_orchestrator", target: "judgment_engine", type: "triggers", label: "Boardroom escalation" },
  { source: "design_token_architecture", target: "accessible_interaction_patterns", type: "triggers", label: "State token contract" },
  { source: "design_token_architecture", target: "responsive_composition_patterns", type: "triggers", label: "Spacing & density scale" },
  { source: "design_token_architecture", target: "motion_and_reduced_motion", type: "triggers", label: "Easing & transition tokens" },
  { source: "accessible_interaction_patterns", target: "visual_system_governance", type: "triggers", label: "WCAG audit verification" },
  { source: "responsive_composition_patterns", target: "visual_system_governance", type: "triggers", label: "Viewport regression review" },
  { source: "motion_and_reduced_motion", target: "visual_system_governance", type: "triggers", label: "Vestibular safety audit" },
  { source: "visual_system_governance", target: "frontend_specialist", type: "triggers", label: "Approved change package" },
  { source: "industry_intelligence", target: "legal_specialist", type: "triggers", label: "Regulatory radar synthesis" },
  { source: "industry_intelligence", target: "financial_due_diligence", type: "triggers", label: "Market landscape due diligence" },
  { source: "prompt_quality_evaluator", target: "agentic_orchestrator", type: "recommends", label: "System prompt quality audit" },
  { source: "legal_specialist", target: "fintech_specialist", type: "recommends", label: "AML/CFT regulatory compliance" },
  { source: "legal_specialist", target: "healthcare_specialist", type: "recommends", label: "Patient privacy & HIPAA rules" },
];

/** Parse Component 12 YAML block from markdown */
function parseCollaborationContract(content: string): {
  receives_from?: Record<string, { type?: string; format?: string }>;
  outputs_to?: Record<string, { type?: string; format?: string }>;
  downstream_skills?: string[];
  upstream_skills?: string[];
} {
  const match = content.match(/##\s+Component\s+12[^\n]*\n+```(?:yaml)?\s*([\s\S]*?)```/i);
  if (!match || !match[1]) return {};

  try {
    const rawYaml = match[1].trim();
    // Use matter to parse the snippet or basic regex parsing
    const parsed = parseMarkdownFrontmatter(`---\n${rawYaml}\n---`).data;
    return parsed as ReturnType<typeof parseCollaborationContract>;
  } catch {
    return {};
  }
}

/** Normalize skill identifier to lowercase alphanumeric snake_case */
export function normalizeSkillId(rawName: string): string {
  // Trim whitespace BEFORE replacing so leading/trailing spaces do not
  // become leading/trailing underscores (e.g. "  Frontend  " → "frontend",
  // not "_frontend_").
  return rawName.trim().toLowerCase().replace(/[-\s]+/g, "_");
}

/**
 * Builds the complete Skill-to-Skill directed graph from the live registry.
 */
export async function buildSkillGraph(): Promise<SkillGraphData> {
  const rawNodes: SkillNode[] = [];
  const edgeMap = new Map<string, SkillEdge>();
  const idAliases = new Map<string, string>(); // Maps variations to normalized IDs

  // 1. Scan and register all skill nodes
  for (const tierDir of TIER_DIRS) {
    // turbopackIgnore: path is statically scoped to REGISTRY_ROOT subfolder
    const dirPath = path.join(/*turbopackIgnore: true*/ REGISTRY_ROOT, tierDir);
    let files: string[];
    try {
      files = await fs.readdir(/*turbopackIgnore: true*/ dirPath);
    } catch {
      continue;
    }

    for (const file of files) {
      if (!file.endsWith(".md")) continue;
      const fullPath = path.join(/*turbopackIgnore: true*/ dirPath, file);
      try {
        const raw = await fs.readFile(/*turbopackIgnore: true*/ fullPath, "utf-8");
        const { data, content } = parseMarkdownFrontmatter(raw);
        if (!data.skill_name) continue;

        const rawName = String(data.skill_name);
        const normId = normalizeSkillId(rawName);
        idAliases.set(normId, normId);
        idAliases.set(rawName.toLowerCase(), normId);
        idAliases.set(file.replace(/\.md$/, "").toLowerCase(), normId);

        const tier = parseInt(String(data.tier ?? "0"), 10);
        const node: SkillNode = {
          id: normId,
          name: rawName,
          displayName: String(data.display_name ?? rawName),
          version: String(data.version ?? "1.0.0"),
          tier: isNaN(tier) ? 0 : tier,
          domain: String(data.domain ?? "General"),
          subdomain: data.subdomain ? String(data.subdomain) : null,
          status: String(data.status ?? "stable"),
          accessLevel: String(data.access_level ?? "ordinary"),
          vertical: data.vertical ? String(data.vertical) : null,
          tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
          inDegree: 0,
          outDegree: 0,
        };

        rawNodes.push(node);

        // 2. Extract relationships from YAML frontmatter
        if (Array.isArray(data.requires)) {
          for (const req of data.requires) {
            const targetId = normalizeSkillId(String(req));
            const edgeId = `${normId}->${targetId}:requires`;
            edgeMap.set(edgeId, {
              id: edgeId,
              source: normId,
              target: targetId,
              type: "requires",
              label: "Prerequisite dependency",
            });
          }
        }

        if (Array.isArray(data.downstream_skills)) {
          for (const ds of data.downstream_skills) {
            const targetId = normalizeSkillId(String(ds));
            const edgeId = `${normId}->${targetId}:triggers`;
            edgeMap.set(edgeId, {
              id: edgeId,
              source: normId,
              target: targetId,
              type: "triggers",
              label: "Downstream execution",
            });
          }
        }

        if (Array.isArray(data.compatible_with)) {
          for (const comp of data.compatible_with) {
            const targetId = normalizeSkillId(String(comp));
            const edgeId = `${normId}->${targetId}:compatible_with`;
            edgeMap.set(edgeId, {
              id: edgeId,
              source: normId,
              target: targetId,
              type: "compatible_with",
              label: "Synergistic collaboration",
            });
          }
        }

        // 3. Extract relationships from Component 12 (Collaboration Contract)
        const contract = parseCollaborationContract(content);
        if (contract.outputs_to && typeof contract.outputs_to === "object") {
          for (const [targetName, spec] of Object.entries(contract.outputs_to)) {
            const targetId = normalizeSkillId(targetName);
            const edgeId = `${normId}->${targetId}:triggers`;
            edgeMap.set(edgeId, {
              id: edgeId,
              source: normId,
              target: targetId,
              type: "triggers",
              label: spec?.type ?? "Handoff contract",
              dataContract: {
                type: spec?.type,
                format: spec?.format,
              },
            });
          }
        }

        if (contract.receives_from && typeof contract.receives_from === "object") {
          for (const [sourceName, spec] of Object.entries(contract.receives_from)) {
            const sourceId = normalizeSkillId(sourceName);
            const edgeId = `${sourceId}->${normId}:requires`;
            if (!edgeMap.has(edgeId)) {
              edgeMap.set(edgeId, {
                id: edgeId,
                source: sourceId,
                target: normId,
                type: "requires",
                label: spec?.type ?? "Input dependency",
                dataContract: {
                  type: spec?.type,
                  format: spec?.format,
                },
              });
            }
          }
        }
      } catch {
        continue;
      }
    }
  }

  // 4. Inject canonical routing map paths
  for (const pathSpec of CANONICAL_ROUTING_PATHS) {
    const edgeId = `${pathSpec.source}->${pathSpec.target}:${pathSpec.type}`;
    if (!edgeMap.has(edgeId)) {
      edgeMap.set(edgeId, {
        id: edgeId,
        source: pathSpec.source,
        target: pathSpec.target,
        type: pathSpec.type,
        label: pathSpec.label,
      });
    }
  }

  // 5. Filter edges to only include nodes that exist in the registry
  const nodeMap = new Map<string, SkillNode>();
  for (const n of rawNodes) {
    nodeMap.set(n.id, n);
  }

  const validEdges: SkillEdge[] = [];
  for (const edge of edgeMap.values()) {
    const resolvedSource = idAliases.get(edge.source) ?? edge.source;
    const resolvedTarget = idAliases.get(edge.target) ?? edge.target;

    if (nodeMap.has(resolvedSource) && nodeMap.has(resolvedTarget) && resolvedSource !== resolvedTarget) {
      const canonicalEdge: SkillEdge = {
        ...edge,
        source: resolvedSource,
        target: resolvedTarget,
        id: `${resolvedSource}->${resolvedTarget}:${edge.type}`,
      };
      validEdges.push(canonicalEdge);

      // Accumulate degrees
      const sourceNode = nodeMap.get(resolvedSource)!;
      const targetNode = nodeMap.get(resolvedTarget)!;
      sourceNode.outDegree++;
      targetNode.inDegree++;
    }
  }

  // 6. Compute metrics
  const nodes = Array.from(nodeMap.values()).sort((a, b) => (b.inDegree + b.outDegree) - (a.inDegree + a.outDegree));
  const totalNodes = nodes.length;
  const totalEdges = validEdges.length;
  const possibleEdges = totalNodes > 1 ? totalNodes * (totalNodes - 1) : 1;
  const density = parseFloat((totalEdges / possibleEdges).toFixed(4));

  const tierDistribution: Record<number, number> = {};
  for (const n of nodes) {
    tierDistribution[n.tier] = (tierDistribution[n.tier] ?? 0) + 1;
  }

  const topHubs = nodes.slice(0, 8).map((n) => ({
    id: n.id,
    displayName: n.displayName,
    degree: n.inDegree + n.outDegree,
    tier: n.tier,
  }));

  return {
    nodes,
    edges: validEdges,
    metrics: {
      totalNodes,
      totalEdges,
      density,
      tierDistribution,
      topHubs,
    },
  };
}

/**
 * Filter graph to an ego-network centered around a specific skill.
 */
export function filterEgoGraph(graph: SkillGraphData, centerSkillId: string, depth = 1): SkillGraphData {
  const normCenter = normalizeSkillId(centerSkillId);
  const includedNodeIds = new Set<string>([normCenter]);

  for (let d = 0; d < depth; d++) {
    for (const edge of graph.edges) {
      if (includedNodeIds.has(edge.source)) {
        includedNodeIds.add(edge.target);
      }
      if (includedNodeIds.has(edge.target)) {
        includedNodeIds.add(edge.source);
      }
    }
  }

  const filteredNodes = graph.nodes.filter((n) => includedNodeIds.has(n.id));
  // For a 1-hop ego network the contract requires every edge to touch the
  // center node directly. A pure node-membership filter would include edges
  // between two neighbors (neither of which is the center), which violates
  // the ego-graph definition. Restrict to edges where at least one endpoint
  // IS the center skill.
  const filteredEdges = graph.edges.filter(
    (e) =>
      includedNodeIds.has(e.source) &&
      includedNodeIds.has(e.target) &&
      (depth > 1 || e.source === normCenter || e.target === normCenter),
  );

  return {
    nodes: filteredNodes,
    edges: filteredEdges,
    metrics: {
      totalNodes: filteredNodes.length,
      totalEdges: filteredEdges.length,
      density: filteredNodes.length > 1 ? parseFloat((filteredEdges.length / (filteredNodes.length * (filteredNodes.length - 1))).toFixed(4)) : 0,
      tierDistribution: graph.metrics.tierDistribution,
      topHubs: graph.metrics.topHubs,
    },
  };
}
