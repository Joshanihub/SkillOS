/**
 * Autonomous Byzantine Disruption Containment & Inter-Consortium Circuit Breakers — Phase 21
 *
 * Implements:
 * 1. Autonomous Cross-Consortium Circuit Breaker State Machine:
 *    - CLOSED: Normal operation; capability tokens bridged across consortiums
 *    - OPEN: Tripped due to Byzantine drift, ZK telemetry quorum breach, or notary equivocation
 *    - HALF_OPEN: Probing state; limited re-admission testing under strict rate envelope
 *
 * 2. Cryptographic Slash Receipts:
 *    - Generates tamper-proof slash certificates with dual notary attestations (Ed25519 + ML-DSA-65)
 *    - Anchors fraud evidence to Content-Addressable Storage (CAS)
 *
 * 3. Dynamic Multi-Path Failover:
 *    - Reroutes cross-consortium bridge traffic to redundant secondary notary endpoints
 *
 * 4. Verifiable Re-admission Protocol:
 *    - Requires verifiable ZK health proofs from Phase 19 to exit quarantine
 */

import { createHash, randomBytes } from "node:crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import { signPayload, verifySignature } from "./crypto";
import { putCasBlob } from "./cas-storage";
import {
  getDistributedStateAdapter,
  type CircuitTransitionUnsubscribe,
  type DistributedStateAdapter,
} from "./distributed-state-adapter";

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export type CircuitTransitionPublication =
  | "not_attempted"
  | "local_only"
  | "adapter_accepted"
  | "failed";

export type DisruptionReason =
  | "BYZANTINE_DRIFT_DETECTED"
  | "ZK_TELEMETRY_QUORUM_BREACH"
  | "NOTARY_EQUIVOCATION"
  | "LATENCY_SPIKE_EXCEEDED"
  | "MANUAL_OPERATOR_TRIP";

export interface CircuitBreakerConfig {
  bridgeId: string;
  sourceConsortium: string;
  targetConsortium: string;
  failureThreshold: number; // e.g., 3 consecutive breaches
  recoverySuccessThreshold: number; // e.g., 2 consecutive healthy probes
  cooldownPeriodMs: number; // e.g., 30,000ms
  probeTrafficRatio: number; // e.g., 0.1 (10% traffic in HALF_OPEN)
  fallbackBridgeIds?: string[];
}

export interface SlashReceipt {
  receiptId: string;
  bridgeId: string;
  violatingEntityId: string;
  reason: DisruptionReason;
  evidenceHash: string;
  epoch: number;
  casUri?: string;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex: string;
    pqcPublicKeyHex: string;
  };
  timestamp: number;
}

export interface CircuitBreakerStatus {
  bridgeId: string;
  state: CircuitState;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  lastStateChangeAt: number;
  lastTripReason?: DisruptionReason;
  activeSlashReceipt?: SlashReceipt;
  selectedActiveRoute: string;
  trafficPassed: number;
  trafficBlocked: number;
}

export class ConsortiumCircuitBreaker {
  private config: CircuitBreakerConfig;
  private status: CircuitBreakerStatus;

  constructor(config: CircuitBreakerConfig) {
    this.config = config;
    this.status = {
      bridgeId: config.bridgeId,
      state: "CLOSED",
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      lastStateChangeAt: Date.now(),
      selectedActiveRoute: config.bridgeId,
      trafficPassed: 0,
      trafficBlocked: 0,
    };
  }

  public getStatus(): CircuitBreakerStatus {
    return { ...this.status };
  }

  /**
   * Evaluates incoming request through the circuit breaker.
   * Returns whether traffic is allowed, and the active route (primary or fallback).
   */
  public evaluateRequest(): {
    allowed: boolean;
    route: string;
    reason?: string;
  } {
    const now = Date.now();

    // Check if cooldown has elapsed in OPEN state -> auto-transition to HALF_OPEN
    if (this.status.state === "OPEN") {
      if (now - this.status.lastStateChangeAt >= this.config.cooldownPeriodMs) {
        this.status.state = "HALF_OPEN";
        this.status.consecutiveSuccesses = 0;
        this.status.lastStateChangeAt = now;
      } else {
        this.status.trafficBlocked++;
        // If fallbacks are available, allow route failover
        if (this.config.fallbackBridgeIds && this.config.fallbackBridgeIds.length > 0) {
          return {
            allowed: true,
            route: this.config.fallbackBridgeIds[0],
            reason: "PRIMARY_CIRCUIT_OPEN_FAILOVER_ENGAGED",
          };
        }
        return {
          allowed: false,
          route: this.config.bridgeId,
          reason: `Circuit OPEN due to ${this.status.lastTripReason ?? "breach"}. Quarantined until cooldown expires.`,
        };
      }
    }

    if (this.status.state === "HALF_OPEN") {
      // Allow only sample probe traffic
      const isProbe = Math.random() < this.config.probeTrafficRatio;
      if (!isProbe) {
        this.status.trafficBlocked++;
        return {
          allowed: false,
          route: this.config.bridgeId,
          reason: "Circuit HALF_OPEN: rate-limited to probe sampling",
        };
      }
      this.status.trafficPassed++;
      return { allowed: true, route: this.config.bridgeId };
    }

    // CLOSED state: pass all traffic
    this.status.trafficPassed++;
    return { allowed: true, route: this.status.selectedActiveRoute };
  }

  /**
   * Records a breach event (e.g. from Phase 19 ZK telemetry quorum or Byzantine drift)
   * and optionally trips the circuit and produces a signed slash receipt.
   */
  public async recordFailure(params: {
    reason: DisruptionReason;
    violatingEntityId: string;
    rawEvidence: string;
    epoch: number;
    notaries: {
      classicalSigner: { privateKey: Uint8Array; publicKeyHex: string };
      pqcSigner: { privateKeyHex: string; publicKeyHex: string };
    };
  }): Promise<{
    stateChanged: boolean;
    currentState: CircuitState;
    slashReceipt?: SlashReceipt;
    /** Describes adapter publication only; it never claims cross-process delivery. */
    transitionPublication: CircuitTransitionPublication;
    stateAdapterName?: string;
  }> {
    this.status.consecutiveFailures++;
    this.status.consecutiveSuccesses = 0;

    const shouldTrip =
      this.status.consecutiveFailures >= this.config.failureThreshold ||
      params.reason === "NOTARY_EQUIVOCATION" ||
      params.reason === "ZK_TELEMETRY_QUORUM_BREACH";

    let receipt: SlashReceipt | undefined = undefined;

    if (shouldTrip && this.status.state !== "OPEN") {
      this.status.state = "OPEN";
      this.status.lastStateChangeAt = Date.now();
      this.status.lastTripReason = params.reason;

      // Select fallback route if available
      if (this.config.fallbackBridgeIds && this.config.fallbackBridgeIds.length > 0) {
        this.status.selectedActiveRoute = this.config.fallbackBridgeIds[0];
      }

      // Generate Cryptographic Slash Receipt
      const receiptId = `slash_${randomBytes(12).toString("hex")}`;
      const evidenceHash = createHash("sha256").update(params.rawEvidence).digest("hex");
      const bundleToSign = `${receiptId}:${this.config.bridgeId}:${params.violatingEntityId}:${params.reason}:${evidenceHash}:${params.epoch}`;

      const classicalSig = await signPayload(bundleToSign, params.notaries.classicalSigner.privateKey);
      const pqcSig = await signMLDSA(bundleToSign, params.notaries.pqcSigner.privateKeyHex, "ML-DSA-65");

      receipt = {
        receiptId,
        bridgeId: this.config.bridgeId,
        violatingEntityId: params.violatingEntityId,
        reason: params.reason,
        evidenceHash,
        epoch: params.epoch,
        notaryAttestation: {
          classicalSignatureHex: classicalSig,
          classicalPublicKeyHex: params.notaries.classicalSigner.publicKeyHex,
          pqcSignatureHex: pqcSig,
          pqcPublicKeyHex: params.notaries.pqcSigner.publicKeyHex,
        },
        timestamp: Date.now(),
      };

      // Anchor to CAS
      try {
        const casRef = await putCasBlob(JSON.stringify(receipt, null, 2), {
          contentType: "application/json",
          cloudPush: false,
        });
        receipt.casUri = casRef.uri;
      } catch {
        // Local in-memory fallback
      }

      this.status.activeSlashReceipt = receipt;

      // Publish through the configured state adapter. A successful call only
      // confirms adapter acceptance, not subscriber delivery. The in-memory
      // adapter is process-local; Redis Pub/Sub is best-effort and not replayed.
      const stateAdapter = getDistributedStateAdapter();
      let transitionPublication: CircuitTransitionPublication = "failed";
      try {
        await stateAdapter.publishCircuitTransition({
          consortiumId: this.config.bridgeId,
          fromState: "CLOSED",
          toState: "OPEN",
          reason: params.reason,
          slashReceiptUri: receipt.casUri,
          transitionedAt: Date.now(),
          nodeId: `node_${process.pid || 1}`,
        });
        transitionPublication = stateAdapter.name === "in-memory" ? "local_only" : "adapter_accepted";
      } catch (error) {
        console.warn("[CircuitBreaker] State transition publication failed", {
          component: "consortium-circuit-breaker",
          check: "state-adapter-publish",
          adapter: stateAdapter.name,
          errorType: error instanceof Error ? error.name : "UnknownError",
        });
      }

      return {
        stateChanged: true,
        currentState: "OPEN",
        slashReceipt: receipt,
        transitionPublication,
        stateAdapterName: stateAdapter.name,
      };
    }

    return {
      stateChanged: false,
      currentState: this.status.state,
      transitionPublication: "not_attempted",
    };
  }

  /**
   * Applies transitions delivered by the selected adapter. Adapter scope and
   * delivery guarantees vary; the in-memory adapter is process-local.
   */
  public syncFromDistributedState(
    adapter: DistributedStateAdapter = getDistributedStateAdapter()
  ): Promise<CircuitTransitionUnsubscribe> {
    return adapter.onCircuitTransition(event => {
      if (event.consortiumId === this.config.bridgeId || event.consortiumId === this.config.targetConsortium) {
        if (event.toState !== this.status.state) {
          this.status.state = event.toState;
          this.status.lastStateChangeAt = event.transitionedAt;
          if (event.toState === "OPEN" && this.config.fallbackBridgeIds && this.config.fallbackBridgeIds.length > 0) {
            this.status.selectedActiveRoute = this.config.fallbackBridgeIds[0]!;
          }
        }
      }
    });
  }

  /**
   * Records successful, healthy interaction (e.g. valid Phase 19 ZK proof with no threshold breach).
   * In HALF_OPEN state, enough consecutive successes restore the circuit to CLOSED.
   */
  public recordSuccess(): { stateChanged: boolean; currentState: CircuitState } {
    this.status.consecutiveSuccesses++;
    this.status.consecutiveFailures = 0;

    if (
      this.status.state === "HALF_OPEN" &&
      this.status.consecutiveSuccesses >= this.config.recoverySuccessThreshold
    ) {
      this.status.state = "CLOSED";
      this.status.lastStateChangeAt = Date.now();
      this.status.selectedActiveRoute = this.config.bridgeId;
      this.status.activeSlashReceipt = undefined;
      return { stateChanged: true, currentState: "CLOSED" };
    }

    return { stateChanged: false, currentState: this.status.state };
  }
}

/**
 * Validates the authenticity and signatures of an inter-consortium Slash Receipt.
 */
export async function verifySlashReceipt(receipt: SlashReceipt): Promise<{
  valid: boolean;
  reason?: string;
}> {
  const bundleToVerify = `${receipt.receiptId}:${receipt.bridgeId}:${receipt.violatingEntityId}:${receipt.reason}:${receipt.evidenceHash}:${receipt.epoch}`;

  const classicalOk = await verifySignature(
    bundleToVerify,
    receipt.notaryAttestation.classicalSignatureHex,
    receipt.notaryAttestation.classicalPublicKeyHex
  );

  const pqcOk = await verifyMLDSA(
    bundleToVerify,
    receipt.notaryAttestation.pqcSignatureHex,
    receipt.notaryAttestation.pqcPublicKeyHex,
    "ML-DSA-65"
  );

  if (!classicalOk) return { valid: false, reason: "Classical Ed25519 signature verification failed" };
  if (!pqcOk) return { valid: false, reason: "Quantum-resistant ML-DSA-65 signature verification failed" };

  return { valid: true };
}
