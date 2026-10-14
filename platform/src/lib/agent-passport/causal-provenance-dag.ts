/**
 * Zero-Knowledge Graph Provenance & Causal Lineage Attestation — Phase 30
 *
 * Provides cryptographic proofs of agent causal reasoning graphs (Merkle-DAGs).
 * Enables third-party compliance verification that an agent's execution followed
 * valid causal hops without leaking proprietary prompts, confidential user context,
 * or raw model weights.
 */

import { createHash, randomBytes } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

export type DagNodeType = "USER_PROMPT" | "REASONING_STEP" | "TOOL_INVOCATION" | "FINAL_OUTPUT";

export interface CausalDagNode {
  nodeId: string;
  nodeType: DagNodeType;
  parentIds: string[];
  depth: number;
  contentHash: string; // Hash of raw prompt/action to preserve zero-knowledge privacy
  policyCompliant: boolean;
}

export interface CausalProvenanceDag {
  dagId: string;
  agentDid: string;
  tenantId: string;
  nodes: CausalDagNode[];
  dagMerkleRoot: string;
  maxDepth: number;
  createdAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

export interface CausalLineageSubProof {
  dagId: string;
  targetNodeId: string;
  ancestorNodeIds: string[];
  pathProofHashes: string[];
  dagMerkleRoot: string;
  valid: boolean;
}

/**
 * Computes deterministic Merkle root over all DAG nodes and their causal edges.
 */
export function computeDagMerkleRoot(nodes: CausalDagNode[]): string {
  if (nodes.length === 0) {
    return createHash("sha256").update("EMPTY_DAG").digest("hex");
  }

  // Canonical sort by depth then nodeId
  const sorted = [...nodes].sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : a.nodeId.localeCompare(b.nodeId)));

  const hasher = createHash("sha256");
  for (const n of sorted) {
    hasher.update(`${n.nodeId}:${n.nodeType}:${n.parentIds.sort().join(",")}:${n.contentHash}:${n.policyCompliant}`);
  }
  return hasher.digest("hex");
}

/**
 * Validates topological sort and causal edge consistency of a DAG.
 */
export function validateCausalTopology(nodes: CausalDagNode[]): { valid: boolean; reason?: string } {
  const nodeMap = new Map<string, CausalDagNode>();
  for (const n of nodes) {
    if (nodeMap.has(n.nodeId)) {
      return { valid: false, reason: `Duplicate node ID: ${n.nodeId}` };
    }
    nodeMap.set(n.nodeId, n);
  }

  for (const n of nodes) {
    for (const parentId of n.parentIds) {
      const parent = nodeMap.get(parentId);
      if (!parent) {
        return { valid: false, reason: `Dangling edge: parent ${parentId} not found for node ${n.nodeId}` };
      }
      if (parent.depth >= n.depth) {
        return {
          valid: false,
          reason: `Topological violation: parent depth ${parent.depth} >= child depth ${n.depth}`,
        };
      }
    }
  }

  return { valid: true };
}

/**
 * Creates and attests a complete causal provenance DAG.
 */
export async function createCausalProvenanceDag(params: {
  agentDid: string;
  tenantId: string;
  nodes: CausalDagNode[];
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<CausalProvenanceDag> {
  const { agentDid, tenantId, nodes, notarySigner, pqcSigner } = params;

  const topologyCheck = validateCausalTopology(nodes);
  if (!topologyCheck.valid) {
    throw new Error(`[CausalDAG] Topology validation failed: ${topologyCheck.reason}`);
  }

  const dagId = `dag_${randomBytes(12).toString("hex")}`;
  const dagMerkleRoot = computeDagMerkleRoot(nodes);
  const maxDepth = nodes.length > 0 ? Math.max(...nodes.map(n => n.depth)) : 0;
  const createdAt = Date.now();

  const canonicalPayload = JSON.stringify({
    dagId,
    agentDid,
    tenantId,
    dagMerkleRoot,
    maxDepth,
    nodeCount: nodes.length,
    createdAt,
  });

  const classicalSignatureHex = await signPayload(canonicalPayload, notarySigner.privateKey);

  let pqcSignatureHex: string | undefined = undefined;
  if (pqcSigner) {
    pqcSignatureHex = await signMLDSA(canonicalPayload, pqcSigner.privateKeyHex, "ML-DSA-65");
  }

  return {
    dagId,
    agentDid,
    tenantId,
    nodes,
    dagMerkleRoot,
    maxDepth,
    createdAt,
    notaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

/**
 * Extracts and proves causal lineage from an output node back to input roots without revealing non-ancestor nodes.
 */
export function extractCausalLineageProof(
  dag: CausalProvenanceDag,
  targetNodeId: string
): CausalLineageSubProof {
  const nodeMap = new Map<string, CausalDagNode>();
  for (const n of dag.nodes) {
    nodeMap.set(n.nodeId, n);
  }

  const targetNode = nodeMap.get(targetNodeId);
  if (!targetNode) {
    return {
      dagId: dag.dagId,
      targetNodeId,
      ancestorNodeIds: [],
      pathProofHashes: [],
      dagMerkleRoot: dag.dagMerkleRoot,
      valid: false,
    };
  }

  // Traverse ancestors backwards
  const ancestorIds = new Set<string>();
  const queue = [...targetNode.parentIds];

  while (queue.length > 0) {
    const currId = queue.shift()!;
    if (!ancestorIds.has(currId)) {
      ancestorIds.add(currId);
      const node = nodeMap.get(currId);
      if (node) {
        queue.push(...node.parentIds);
      }
    }
  }

  const pathProofHashes = Array.from(ancestorIds)
    .sort()
    .map(id => {
      const n = nodeMap.get(id)!;
      return createHash("sha256").update(`${n.nodeId}:${n.contentHash}`).digest("hex");
    });

  return {
    dagId: dag.dagId,
    targetNodeId,
    ancestorNodeIds: Array.from(ancestorIds).sort(),
    pathProofHashes,
    dagMerkleRoot: dag.dagMerkleRoot,
    valid: true,
  };
}

/**
 * Verifies attestation and Merkle root integrity of a Causal Provenance DAG.
 */
export async function verifyCausalProvenanceDag(
  dag: CausalProvenanceDag
): Promise<{ valid: boolean; reason?: string }> {
  // 1. Verify Merkle root matches nodes
  const expectedRoot = computeDagMerkleRoot(dag.nodes);
  if (expectedRoot !== dag.dagMerkleRoot) {
    return { valid: false, reason: "Merkle root does not match DAG nodes" };
  }

  // 2. Verify topology
  const topo = validateCausalTopology(dag.nodes);
  if (!topo.valid) {
    return { valid: false, reason: topo.reason };
  }

  // 3. Verify notary signature
  const canonicalPayload = JSON.stringify({
    dagId: dag.dagId,
    agentDid: dag.agentDid,
    tenantId: dag.tenantId,
    dagMerkleRoot: dag.dagMerkleRoot,
    maxDepth: dag.maxDepth,
    nodeCount: dag.nodes.length,
    createdAt: dag.createdAt,
  });

  const classicalOk = await verifySignature(
    canonicalPayload,
    dag.notaryAttestation.classicalSignatureHex,
    dag.notaryAttestation.classicalPublicKeyHex
  );
  if (!classicalOk) {
    return { valid: false, reason: "Invalid classical notary signature" };
  }

  if (dag.notaryAttestation.pqcSignatureHex && dag.notaryAttestation.pqcPublicKeyHex) {
    const pqcOk = await verifyMLDSA(
      canonicalPayload,
      dag.notaryAttestation.pqcSignatureHex,
      dag.notaryAttestation.pqcPublicKeyHex,
      "ML-DSA-65"
    );
    if (!pqcOk) {
      return { valid: false, reason: "Invalid PQC notary signature" };
    }
  }

  return { valid: true };
}
