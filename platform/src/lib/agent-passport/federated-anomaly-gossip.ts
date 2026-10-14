/**
 * Federated Gossip-Based Anomaly Telemetry & Byzantine Distributed Drift Consensus — Phase 17
 *
 * Implements:
 * 1. Multi-node edge gossip protocol for distributed behavioral telemetry
 * 2. Byzantine fault-tolerant aggregation mitigating adversarial report poisoning
 * 3. Network-wide detection of "distributed low-and-slow" exfiltration attacks
 * 4. Post-quantum (ML-DSA-65) and classical (Ed25519) signed node attestations
 * 5. Deterministic CAS anchoring of consensus epoch summaries
 */

import { createHash } from "node:crypto";
import { signPayload, verifySignature, generateKeyPair } from "./crypto";
import { signMLDSA, verifyMLDSA, generateMLDSAKeyPair } from "./pqc-signatures";
import { putCasBlob } from "./cas-storage";

export type GossipSignerType = "ED25519" | "PQC_MLDSA_65";

export interface GossipNodeAttestation {
  nodeId: string;
  region: string;
  signerType: GossipSignerType;
  publicKey: string; // hex
  signature: string; // hex
  signedAt: string;
}

export interface GossipAnomalyReport {
  reportId: string;
  agentId: string;
  tenantId: string;
  nodeId: string;
  epoch: number;
  timestamp: number;
  sampleCount: number;
  meanCallsPerMin: number;
  localAnomalyScore: number; // 0.0 to 1.0
  detectedFlags: string[];
  attestation: GossipNodeAttestation;
}

export interface GossipConsensusEpochSummary {
  agentId: string;
  tenantId: string;
  epoch: number;
  participatingNodes: string[];
  verifiedReportCount: number;
  rejectedReportCount: number;
  totalAggregatedSamples: number;
  pooledCallsPerMin: number;
  consensusAnomalyScore: number;
  consensusAction: "ALLOW" | "REQUIRE_APPROVAL" | "SUSPEND" | "TENANT_QUARANTINE";
  detectedAttacks: string[];
  allFlags: string[];
  evaluatedAt: string;
  casUri?: string;
}

/**
 * Computes deterministic canonical payload hash for signing gossip telemetry.
 */
function computeReportDigest(params: {
  reportId: string;
  agentId: string;
  tenantId: string;
  nodeId: string;
  epoch: number;
  timestamp: number;
  sampleCount: number;
  meanCallsPerMin: number;
  localAnomalyScore: number;
  detectedFlags: string[];
}): string {
  const sortedFlags = [...params.detectedFlags].sort().join(",");
  const canonical = [
    params.reportId,
    params.agentId,
    params.tenantId,
    params.nodeId,
    params.epoch.toString(),
    params.timestamp.toString(),
    params.sampleCount.toString(),
    params.meanCallsPerMin.toFixed(4),
    params.localAnomalyScore.toFixed(4),
    sortedFlags,
  ].join("|");

  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Creates and cryptographically signs a local node gossip anomaly report.
 */
export async function createGossipAnomalyReport(params: {
  reportId: string;
  agentId: string;
  tenantId: string;
  nodeId: string;
  region: string;
  epoch: number;
  timestamp?: number;
  sampleCount: number;
  meanCallsPerMin: number;
  localAnomalyScore: number;
  detectedFlags: string[];
  keyPair: {
    signerType: GossipSignerType;
    publicKey: string; // hex
    privateKey: Uint8Array | string; // Uint8Array for Ed25519, hex string for PQC ML-DSA
  };
}): Promise<GossipAnomalyReport> {
  const timestamp = params.timestamp ?? Date.now();
  const digest = computeReportDigest({
    reportId: params.reportId,
    agentId: params.agentId,
    tenantId: params.tenantId,
    nodeId: params.nodeId,
    epoch: params.epoch,
    timestamp,
    sampleCount: params.sampleCount,
    meanCallsPerMin: params.meanCallsPerMin,
    localAnomalyScore: params.localAnomalyScore,
    detectedFlags: params.detectedFlags,
  });

  let signature: string;
  if (params.keyPair.signerType === "PQC_MLDSA_65") {
    // signMLDSA expects a hex string payload and a hex-encoded private key
    const pkHex = typeof params.keyPair.privateKey === "string"
      ? params.keyPair.privateKey
      : Buffer.from(params.keyPair.privateKey).toString("hex");
    signature = await signMLDSA(digest, pkHex, "ML-DSA-65");
  } else {
    // Classical Ed25519
    signature = await signPayload(digest, params.keyPair.privateKey);
  }

  const attestation: GossipNodeAttestation = {
    nodeId: params.nodeId,
    region: params.region,
    signerType: params.keyPair.signerType,
    publicKey: params.keyPair.publicKey,
    signature,
    signedAt: new Date(timestamp).toISOString(),
  };

  return {
    reportId: params.reportId,
    agentId: params.agentId,
    tenantId: params.tenantId,
    nodeId: params.nodeId,
    epoch: params.epoch,
    timestamp,
    sampleCount: params.sampleCount,
    meanCallsPerMin: params.meanCallsPerMin,
    localAnomalyScore: params.localAnomalyScore,
    detectedFlags: params.detectedFlags,
    attestation,
  };
}

/**
 * Verifies the cryptographic attestation on an individual gossip report.
 */
export async function verifyGossipReportAttestation(
  report: GossipAnomalyReport,
  trustedNodes: Map<string, { publicKey: string; signerType: GossipSignerType }>
): Promise<boolean> {
  const registered = trustedNodes.get(report.nodeId);
  if (!registered) return false;
  if (registered.publicKey !== report.attestation.publicKey) return false;
  if (registered.signerType !== report.attestation.signerType) return false;

  const digest = computeReportDigest({
    reportId: report.reportId,
    agentId: report.agentId,
    tenantId: report.tenantId,
    nodeId: report.nodeId,
    epoch: report.epoch,
    timestamp: report.timestamp,
    sampleCount: report.sampleCount,
    meanCallsPerMin: report.meanCallsPerMin,
    localAnomalyScore: report.localAnomalyScore,
    detectedFlags: report.detectedFlags,
  });

  if (report.attestation.signerType === "PQC_MLDSA_65") {
    try {
      // verifyMLDSA accepts plain hex strings for signature and public key
      return await verifyMLDSA(digest, report.attestation.signature, report.attestation.publicKey, "ML-DSA-65");
    } catch {
      return false;
    }
  } else {
    try {
      return await verifySignature(digest, report.attestation.signature, report.attestation.publicKey);
    } catch {
      return false;
    }
  }
}

/**
 * Aggregates distributed gossip reports across sovereign edge clusters
 * with Byzantine fault tolerance and distributed "low-and-slow" drift detection.
 */
export async function aggregateDistributedAnomalyGossip(
  reports: GossipAnomalyReport[],
  trustedNodes: Map<string, { publicKey: string; signerType: GossipSignerType }>,
  options?: {
    requiredQuorum?: number;
    anchorToCas?: boolean;
    epoch?: number;
    nominalBaselineCallsPerMin?: number;
  }
): Promise<GossipConsensusEpochSummary> {
  if (reports.length === 0) {
    throw new Error("Cannot aggregate empty gossip report set.");
  }

  const agentId = reports[0].agentId;
  const tenantId = reports[0].tenantId;
  const targetEpoch = options?.epoch ?? reports[0].epoch;
  const nominalBaseline = options?.nominalBaselineCallsPerMin ?? 2.0;

  const verifiedReports: GossipAnomalyReport[] = [];
  const seenNodes = new Set<string>();
  let rejectedReportCount = 0;

  for (const r of reports) {
    if (r.agentId !== agentId || r.tenantId !== tenantId || r.epoch !== targetEpoch) {
      rejectedReportCount++;
      continue;
    }
    // Prevent replay from same node
    if (seenNodes.has(r.nodeId)) {
      rejectedReportCount++;
      continue;
    }

    const isValid = await verifyGossipReportAttestation(r, trustedNodes);
    if (!isValid) {
      rejectedReportCount++;
      continue;
    }

    seenNodes.add(r.nodeId);
    verifiedReports.push(r);
  }

  const requiredQuorum = options?.requiredQuorum ?? 2;
  if (verifiedReports.length < requiredQuorum) {
    throw new Error(
      `Insufficient verified gossip quorum: required ${requiredQuorum}, got ${verifiedReports.length} (rejected ${rejectedReportCount}).`
    );
  }

  // Byzantine Fault Tolerance: Filter out single extreme outlier if N >= 4
  let candidateReports = verifiedReports;
  if (candidateReports.length >= 4) {
    const scores = candidateReports.map((r) => r.localAnomalyScore).sort((a, b) => a - b);
    const median = scores[Math.floor(scores.length / 2)];
    // Exclude reports deviating > 0.6 from median (mitigating malicious false positives/negatives)
    candidateReports = candidateReports.filter((r) => Math.abs(r.localAnomalyScore - median) <= 0.6);
  }

  // Metrics aggregation
  let totalSamples = 0;
  let pooledRate = 0;
  const allFlagsSet = new Set<string>();
  const detectedAttacks: string[] = [];
  const participatingNodes: string[] = [];

  for (const r of candidateReports) {
    participatingNodes.push(r.nodeId);
    totalSamples += r.sampleCount;
    pooledRate += r.meanCallsPerMin;
    for (const f of r.detectedFlags) {
      allFlagsSet.add(f);
    }
  }

  const allFlags = Array.from(allFlagsSet);
  const avgLocalScore = candidateReports.reduce((sum, r) => sum + r.localAnomalyScore, 0) / candidateReports.length;

  // Distributed Low-and-Slow Attack Detection:
  // Each individual node sees sub-threshold rate (< 3.0), but sum across multiple nodes breaches network capacity
  let consensusAnomalyScore = avgLocalScore;
  const lowAndSlowCorrelatedNodes = candidateReports.filter(
    (r) => r.meanCallsPerMin >= nominalBaseline * 0.7 && r.localAnomalyScore >= 0.15 && r.localAnomalyScore < 0.70
  );

  if (lowAndSlowCorrelatedNodes.length >= 2 && pooledRate > nominalBaseline * 2.0) {
    detectedAttacks.push("DISTRIBUTED_LOW_AND_SLOW_EXFILTRATION");
    allFlags.push(`DISTRIBUTED_LOW_AND_SLOW: pooledRate=${pooledRate.toFixed(1)}/min across ${lowAndSlowCorrelatedNodes.length} nodes`);
    consensusAnomalyScore = Math.max(consensusAnomalyScore, 0.85); // Elevate to critical
  }

  // Cross-Region Namespace Drift Check
  const namespaceDriftCount = candidateReports.filter((r) =>
    r.detectedFlags.some((f) => f.includes("RESOURCE_NAMESPACE_DRIFT"))
  ).length;

  if (namespaceDriftCount >= 2) {
    detectedAttacks.push("CROSS_REGION_NAMESPACE_DRIFT");
    consensusAnomalyScore = Math.max(consensusAnomalyScore, 0.90);
  }

  consensusAnomalyScore = Math.min(1.0, consensusAnomalyScore);

  let consensusAction: "ALLOW" | "REQUIRE_APPROVAL" | "SUSPEND" | "TENANT_QUARANTINE" = "ALLOW";
  if (consensusAnomalyScore >= 0.75 || detectedAttacks.length > 0) {
    consensusAction = "TENANT_QUARANTINE";
  } else if (consensusAnomalyScore >= 0.45) {
    consensusAction = "SUSPEND";
  } else if (consensusAnomalyScore >= 0.25) {
    consensusAction = "REQUIRE_APPROVAL";
  }

  const summary: GossipConsensusEpochSummary = {
    agentId,
    tenantId,
    epoch: targetEpoch,
    participatingNodes,
    verifiedReportCount: verifiedReports.length,
    rejectedReportCount,
    totalAggregatedSamples: totalSamples,
    pooledCallsPerMin: pooledRate,
    consensusAnomalyScore,
    consensusAction,
    detectedAttacks,
    allFlags,
    evaluatedAt: new Date().toISOString(),
  };

  if (options?.anchorToCas !== false) {
    try {
      const casRef = await putCasBlob(JSON.stringify(summary, null, 2), {
        contentType: "application/json",
        cloudPush: false,
      });
      summary.casUri = casRef.uri;
    } catch (err) {
      console.warn("[GOSSIP-ANOMALY] CAS anchoring warning:", err);
    }
  }

  return summary;
}
