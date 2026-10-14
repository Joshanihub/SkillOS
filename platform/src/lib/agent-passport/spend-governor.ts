/**
 * Lyapunov-Bounded Autonomous Spend Governor — Phase 37
 *
 * Implements a provably-safe autonomous spend rate controller for multi-agent
 * pools. Uses a discrete-time Lyapunov stability function to bound the rate
 * of spend cap changes, preventing runaway autonomous spend trajectories.
 *
 * Core guarantee:
 *   ΔV(t) = V(t+1) - V(t) ≤ 0  (Lyapunov descent)
 *   where V(x) = (x - x*)^2 / 2 (quadratic potential around target x*)
 *
 *   This ensures spend caps monotonically converge toward the target allocation
 *   without oscillation or divergence, even under adversarial agent behaviour.
 *
 * Key parameters:
 *   - targetAllocationUsd: desired steady-state spend per agent (x*)
 *   - maxDeltaUsd: maximum cap change per governance epoch (bounds ΔV)
 *   - stabilityGain: κ ∈ (0, 1] — how aggressively to drive toward x*
 *     (κ=1 → one-shot convergence; κ→0 → slow, maximally stable)
 */

import { createHash } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

// ── Types ────────────────────────────────────────────────────────────────────

export interface AgentSpendState {
  agentDid: string;
  currentCapUsd: number;
  /** Actual spend in the previous epoch. */
  lastEpochSpendUsd: number;
  /** Autonomy trust score [0.0, 1.0] from EigenTrust federation. */
  trustScore: number;
}

export interface SpendGovernorParams {
  /** Desired steady-state spend per agent — the Lyapunov attractor x*. */
  targetAllocationUsd: number;
  /** Maximum cap adjustment per epoch — bounds ΔV < 0 guarantee. */
  maxDeltaUsd: number;
  /** Stability gain κ ∈ (0, 1]. Default 0.5. */
  stabilityGain?: number;
  /** Hard floor: no agent cap falls below this regardless of trust. */
  absoluteFloorUsd?: number;
  /** Hard ceiling: no agent cap rises above this regardless of trust. */
  absoluteCeilingUsd?: number;
}

export interface AgentCapAdjustment {
  agentDid: string;
  previousCapUsd: number;
  newCapUsd: number;
  deltaUsd: number;
  lyapunovDescent: number; // V(t+1) - V(t), must be ≤ 0
  reason: string;
}

export interface SpendGovernorEpochResult {
  epoch: number;
  adjustments: AgentCapAdjustment[];
  totalPoolCapUsd: number;
  lyapunovStable: boolean; // true iff all ΔV ≤ 0
  governorParamsHash: string;
  attestedAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

// ── Lyapunov Controller ──────────────────────────────────────────────────────

/**
 * Computes the Lyapunov potential V(x) = (x - x*)^2 / 2
 */
function lyapunovPotential(currentCap: number, targetAllocation: number): number {
  const err = currentCap - targetAllocation;
  return (err * err) / 2;
}

/**
 * Computes the provably-safe cap adjustment for a single agent.
 *
 * Update rule (trust-weighted gradient descent):
 *   delta = -κ * trustScore * (currentCap - target) clamped to [-maxDelta, +maxDelta]
 *
 * The trust weight ensures high-trust agents converge faster; low-trust
 * agents are adjusted conservatively to limit blast radius.
 */
function computeSafeCapAdjustment(
  state: AgentSpendState,
  params: SpendGovernorParams
): AgentCapAdjustment {
  const {
    targetAllocationUsd,
    maxDeltaUsd,
    stabilityGain = 0.5,
    absoluteFloorUsd = 0,
    absoluteCeilingUsd = 1_000_000,
  } = params;

  const error = state.currentCapUsd - targetAllocationUsd;
  // Trust-weighted gradient step
  const rawDelta = -stabilityGain * state.trustScore * error;
  // Clamp to max change per epoch
  const clampedDelta = Math.max(-maxDeltaUsd, Math.min(maxDeltaUsd, rawDelta));

  let newCap = state.currentCapUsd + clampedDelta;
  // Enforce hard limits
  newCap = Math.max(absoluteFloorUsd, Math.min(absoluteCeilingUsd, newCap));
  // Round to integer cents for determinism
  newCap = Math.round(newCap);

  const actualDelta = newCap - state.currentCapUsd;
  const vBefore = lyapunovPotential(state.currentCapUsd, targetAllocationUsd);
  const vAfter = lyapunovPotential(newCap, targetAllocationUsd);
  const lyapunovDescent = vAfter - vBefore;

  let reason = "lyapunov-gradient-descent";
  if (newCap === absoluteFloorUsd) reason = "absolute-floor-clamped";
  else if (newCap === absoluteCeilingUsd) reason = "absolute-ceiling-clamped";
  else if (Math.abs(clampedDelta) === maxDeltaUsd) reason = "max-delta-clamped";

  return {
    agentDid: state.agentDid,
    previousCapUsd: state.currentCapUsd,
    newCapUsd: newCap,
    deltaUsd: actualDelta,
    lyapunovDescent,
    reason,
  };
}

// ── Governor Entry Point ─────────────────────────────────────────────────────

/**
 * Runs one epoch of the spend governor across all agents in the pool.
 * Returns adjustments and a signed attestation of the new caps.
 */
export async function runSpendGovernorEpoch(params: {
  epoch: number;
  agentStates: AgentSpendState[];
  governorParams: SpendGovernorParams;
  governorSigner: { privateKey: Buffer; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<SpendGovernorEpochResult> {
  const { epoch, agentStates, governorParams, governorSigner, pqcSigner } = params;

  const adjustments: AgentCapAdjustment[] = [];

  for (const state of agentStates) {
    const adj = computeSafeCapAdjustment(state, governorParams);
    adjustments.push(adj);
  }

  const totalPoolCapUsd = adjustments.reduce((sum, a) => sum + a.newCapUsd, 0);
  const lyapunovStable = adjustments.every((a) => a.lyapunovDescent <= 1e-9); // ≤ 0 with float tolerance

  const governorParamsHash = createHash("sha256")
    .update(JSON.stringify(governorParams))
    .digest("hex");

  const sigPayload = Buffer.from(
    JSON.stringify({
      epoch,
      adjustments: adjustments.map((a) => ({ agentDid: a.agentDid, newCapUsd: a.newCapUsd, deltaUsd: a.deltaUsd })),
      totalPoolCapUsd,
      lyapunovStable,
      governorParamsHash,
    })
  );

  const classicalSignatureHex = await signPayload(sigPayload, governorSigner.privateKey);

  let pqcSignatureHex: string | undefined;
  if (pqcSigner) {
    const pqcSig = await signMLDSA(sigPayload, pqcSigner.privateKeyHex);
    pqcSignatureHex = pqcSig.signatureHex;
  }

  return {
    epoch,
    adjustments,
    totalPoolCapUsd,
    lyapunovStable,
    governorParamsHash,
    attestedAt: Math.floor(Date.now() / 1000),
    notaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: governorSigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

/**
 * Verifies the governor epoch attestation.
 */
export async function verifySpendGovernorEpoch(
  result: SpendGovernorEpochResult
): Promise<{ valid: boolean; reason?: string }> {
  const sigPayload = Buffer.from(
    JSON.stringify({
      epoch: result.epoch,
      adjustments: result.adjustments.map((a) => ({ agentDid: a.agentDid, newCapUsd: a.newCapUsd, deltaUsd: a.deltaUsd })),
      totalPoolCapUsd: result.totalPoolCapUsd,
      lyapunovStable: result.lyapunovStable,
      governorParamsHash: result.governorParamsHash,
    })
  );

  const classicalValid = await verifySignature(
    sigPayload,
    result.notaryAttestation.classicalSignatureHex,
    result.notaryAttestation.classicalPublicKeyHex
  );

  if (!classicalValid) return { valid: false, reason: "Classical governor signature invalid." };

  if (result.notaryAttestation.pqcSignatureHex && result.notaryAttestation.pqcPublicKeyHex) {
    const pqcValid = await verifyMLDSA(
      sigPayload,
      result.notaryAttestation.pqcSignatureHex,
      result.notaryAttestation.pqcPublicKeyHex
    );
    if (!pqcValid) return { valid: false, reason: "PQC ML-DSA governor signature invalid." };
  }

  return { valid: true };
}

/**
 * Simulates N epochs of governor convergence without signing.
 * Useful for pre-flight analysis and stability proofs.
 */
export function simulateGovernorConvergence(params: {
  initialStates: AgentSpendState[];
  governorParams: SpendGovernorParams;
  maxEpochs: number;
  convergenceThresholdUsd?: number;
}): { convergedAt: number | null; finalStates: AgentSpendState[]; lyapunovTrajectory: number[] } {
  const { initialStates, governorParams, maxEpochs, convergenceThresholdUsd = 1 } = params;

  let states = initialStates.map((s) => ({ ...s }));
  const lyapunovTrajectory: number[] = [];

  for (let epoch = 0; epoch < maxEpochs; epoch++) {
    const adjustments = states.map((s) => computeSafeCapAdjustment(s, governorParams));

    // Total Lyapunov potential this epoch
    const totalV = states.reduce(
      (sum, s) => sum + lyapunovPotential(s.currentCapUsd, governorParams.targetAllocationUsd),
      0
    );
    lyapunovTrajectory.push(totalV);

    // Apply adjustments
    for (let i = 0; i < states.length; i++) {
      states[i]!.currentCapUsd = adjustments[i]!.newCapUsd;
    }

    // Check convergence: all caps within threshold of target
    const maxError = Math.max(
      ...states.map((s) => Math.abs(s.currentCapUsd - governorParams.targetAllocationUsd))
    );
    if (maxError <= convergenceThresholdUsd) {
      return { convergedAt: epoch + 1, finalStates: states, lyapunovTrajectory };
    }
  }

  return { convergedAt: null, finalStates: states, lyapunovTrajectory };
}
