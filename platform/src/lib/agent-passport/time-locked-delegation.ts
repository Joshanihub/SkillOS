/**
 * Autonomous Multi-Agent Capability Delegation Chains with Ephemeral Time-Locked Revocation — Phase 25
 *
 * Implements cryptographic multi-hop delegation chains for autonomous agent swarms.
 * Features strict monotonic capability attenuation (child capabilities <= parent capabilities),
 * ephemeral time-lock self-destruct mechanisms (automatic cryptographic expiry without network calls),
 * shared budget accumulators, and multi-hop verification.
 */

import { createHash, randomBytes } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import { putCasBlob } from "./cas-storage";

export interface TimeLockedDelegationHop {
  hopIndex: number;
  delegatorDid: string;
  delegateeDid: string;
  allowedSkills: string[];
  maxRiskTier: number;
  spendLimitUsd: number;
  issuedAt: number;
  expiresAt: number;
  timeLockNonceHex: string;
  timeLockCommitmentHex: string;
  parentHopHash: string;
  hopSignatureHex: string;
  delegatorPublicKeyHex: string;
}

export interface EphemeralDelegationChain {
  chainId: string;
  rootIssuerDid: string;
  finalDelegateeDid: string;
  hops: TimeLockedDelegationHop[];
  cumulativeSpendLimitUsd: number;
  earliestExpiryAt: number;
  chainDigestHex: string;
  pqcAttestation?: {
    signatureHex: string;
    publicKeyHex: string;
    algorithm: "ML-DSA-65";
  };
  casUri?: string;
}

/**
 * Computes time-lock commitment for a specific hop.
 * Uses SHA-256 hash iteration to bind the expiration timestamp with an ephemeral seed.
 */
export function computeTimeLockCommitment(nonceHex: string, expiresAt: number): string {
  return createHash("sha256")
    .update(`TIME_LOCK|${nonceHex}|${expiresAt}`)
    .digest("hex");
}

/**
 * Creates the initial root delegation hop.
 */
export async function createRootDelegationHop(params: {
  delegatorDid: string;
  delegateeDid: string;
  allowedSkills: string[];
  maxRiskTier: number;
  spendLimitUsd: number;
  validityMinutes: number;
  delegatorPrivateKey: Uint8Array | string;
  delegatorPublicKeyHex: string;
}): Promise<TimeLockedDelegationHop> {
  const {
    delegatorDid,
    delegateeDid,
    allowedSkills,
    maxRiskTier,
    spendLimitUsd,
    validityMinutes,
    delegatorPrivateKey,
    delegatorPublicKeyHex,
  } = params;

  const now = Date.now();
  const expiresAt = now + validityMinutes * 60 * 1000;
  const timeLockNonceHex = randomBytes(16).toString("hex");
  const timeLockCommitmentHex = computeTimeLockCommitment(timeLockNonceHex, expiresAt);
  const parentHopHash = "0".repeat(64); // Genesis parent

  const canonicalPayload = JSON.stringify({
    hopIndex: 0,
    delegatorDid,
    delegateeDid,
    allowedSkills: [...allowedSkills].sort(),
    maxRiskTier,
    spendLimitUsd,
    issuedAt: now,
    expiresAt,
    timeLockCommitmentHex,
    parentHopHash,
  });

  const hopSignatureHex = await signPayload(canonicalPayload, delegatorPrivateKey);

  return {
    hopIndex: 0,
    delegatorDid,
    delegateeDid,
    allowedSkills: [...allowedSkills].sort(),
    maxRiskTier,
    spendLimitUsd,
    issuedAt: now,
    expiresAt,
    timeLockNonceHex,
    timeLockCommitmentHex,
    parentHopHash,
    hopSignatureHex,
    delegatorPublicKeyHex,
  };
}

/**
 * Appends a sub-delegation hop to an existing delegation chain.
 * Strictly enforces monotonic capability attenuation.
 */
export async function appendSubDelegationHop(params: {
  parentHop: TimeLockedDelegationHop;
  delegateeDid: string;
  allowedSkills: string[];
  maxRiskTier: number;
  spendLimitUsd: number;
  validityMinutes: number;
  delegatorPrivateKey: Uint8Array | string;
  delegatorPublicKeyHex: string;
}): Promise<TimeLockedDelegationHop> {
  const {
    parentHop,
    delegateeDid,
    allowedSkills,
    maxRiskTier,
    spendLimitUsd,
    validityMinutes,
    delegatorPrivateKey,
    delegatorPublicKeyHex,
  } = params;

  // 1. Monotonic Attenuation Check: Skills must be strict subset of parent
  for (const skill of allowedSkills) {
    if (!parentHop.allowedSkills.includes(skill)) {
      throw new Error(
        `[Delegation] Capability escalation error: skill "${skill}" not authorized in parent hop.`
      );
    }
  }

  // 2. Monotonic Risk Tier Check: Cannot exceed parent risk tier
  if (maxRiskTier > parentHop.maxRiskTier) {
    throw new Error(
      `[Delegation] Risk escalation error: tier ${maxRiskTier} exceeds parent tier ${parentHop.maxRiskTier}.`
    );
  }

  // 3. Monotonic Spend Check: Cannot exceed parent spend limit
  if (spendLimitUsd > parentHop.spendLimitUsd) {
    throw new Error(
      `[Delegation] Spend escalation error: $${spendLimitUsd} exceeds parent limit $${parentHop.spendLimitUsd}.`
    );
  }

  const now = Date.now();
  const requestedExpiry = now + validityMinutes * 60 * 1000;
  // Expiration is monotonically bounded by parent expiry
  const expiresAt = Math.min(requestedExpiry, parentHop.expiresAt);

  const timeLockNonceHex = randomBytes(16).toString("hex");
  const timeLockCommitmentHex = computeTimeLockCommitment(timeLockNonceHex, expiresAt);

  const parentCanonical = JSON.stringify({
    hopIndex: parentHop.hopIndex,
    delegatorDid: parentHop.delegatorDid,
    delegateeDid: parentHop.delegateeDid,
    allowedSkills: parentHop.allowedSkills,
    maxRiskTier: parentHop.maxRiskTier,
    spendLimitUsd: parentHop.spendLimitUsd,
    issuedAt: parentHop.issuedAt,
    expiresAt: parentHop.expiresAt,
    timeLockCommitmentHex: parentHop.timeLockCommitmentHex,
    parentHopHash: parentHop.parentHopHash,
  });
  const parentHopHash = createHash("sha256").update(parentCanonical).digest("hex");

  const hopIndex = parentHop.hopIndex + 1;
  const canonicalPayload = JSON.stringify({
    hopIndex,
    delegatorDid: parentHop.delegateeDid,
    delegateeDid,
    allowedSkills: [...allowedSkills].sort(),
    maxRiskTier,
    spendLimitUsd,
    issuedAt: now,
    expiresAt,
    timeLockCommitmentHex,
    parentHopHash,
  });

  const hopSignatureHex = await signPayload(canonicalPayload, delegatorPrivateKey);

  return {
    hopIndex,
    delegatorDid: parentHop.delegateeDid,
    delegateeDid,
    allowedSkills: [...allowedSkills].sort(),
    maxRiskTier,
    spendLimitUsd,
    issuedAt: now,
    expiresAt,
    timeLockNonceHex,
    timeLockCommitmentHex,
    parentHopHash,
    hopSignatureHex,
    delegatorPublicKeyHex,
  };
}

/**
 * Constructs and attests a complete multi-hop delegation chain bundle.
 */
export async function buildEphemeralDelegationChain(params: {
  hops: TimeLockedDelegationHop[];
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
  anchorToCas?: boolean;
}): Promise<EphemeralDelegationChain> {
  const { hops, pqcSigner, anchorToCas = true } = params;

  if (hops.length === 0) {
    throw new Error("[Delegation] Cannot build empty delegation chain.");
  }

  const rootIssuerDid = hops[0]!.delegatorDid;
  const finalDelegateeDid = hops[hops.length - 1]!.delegateeDid;
  const chainId = `urn:chain:${randomBytes(16).toString("hex")}`;

  const cumulativeSpendLimitUsd = Math.min(...hops.map(h => h.spendLimitUsd));
  const earliestExpiryAt = Math.min(...hops.map(h => h.expiresAt));

  const chainDigestHex = createHash("sha256")
    .update(
      JSON.stringify(
        hops.map(h => ({
          hopIndex: h.hopIndex,
          delegatorDid: h.delegatorDid,
          delegateeDid: h.delegateeDid,
          skills: h.allowedSkills,
          expiresAt: h.expiresAt,
          signature: h.hopSignatureHex,
        }))
      )
    )
    .digest("hex");

  let pqcAttestation: EphemeralDelegationChain["pqcAttestation"] = undefined;
  if (pqcSigner) {
    const pqcSig = await signMLDSA(chainDigestHex, pqcSigner.privateKeyHex, "ML-DSA-65");
    pqcAttestation = {
      signatureHex: pqcSig,
      publicKeyHex: pqcSigner.publicKeyHex,
      algorithm: "ML-DSA-65",
    };
  }

  const chain: EphemeralDelegationChain = {
    chainId,
    rootIssuerDid,
    finalDelegateeDid,
    hops,
    cumulativeSpendLimitUsd,
    earliestExpiryAt,
    chainDigestHex,
    pqcAttestation,
  };

  if (anchorToCas) {
    try {
      const casRef = await putCasBlob(JSON.stringify(chain, null, 2), {
        contentType: "application/json",
        cloudPush: false,
      });
      chain.casUri = casRef.uri;
    } catch (err) {
      console.warn("[Delegation] Failed to anchor chain to CAS:", err);
    }
  }

  return chain;
}

/**
 * Validates a multi-hop ephemeral delegation chain.
 * Verifies cryptographic signatures, time-locks, link continuity, and monotonic bounds.
 */
export async function verifyEphemeralDelegationChain(
  chain: EphemeralDelegationChain,
  currentTimeMs: number = Date.now()
): Promise<{ valid: boolean; reason?: string }> {
  if (chain.hops.length === 0) {
    return { valid: false, reason: "Chain contains no hops" };
  }

  // Check overall chain expiration
  if (currentTimeMs >= chain.earliestExpiryAt) {
    return { valid: false, reason: "Ephemeral delegation chain has expired" };
  }

  let prevHop: TimeLockedDelegationHop | null = null;

  for (let i = 0; i < chain.hops.length; i++) {
    const hop = chain.hops[i]!;

    // Check individual hop expiration
    if (currentTimeMs >= hop.expiresAt) {
      return { valid: false, reason: `Hop ${i} has expired` };
    }

    // Verify time-lock commitment
    const expectedCommitment = computeTimeLockCommitment(hop.timeLockNonceHex, hop.expiresAt);
    if (expectedCommitment !== hop.timeLockCommitmentHex) {
      return { valid: false, reason: `Invalid time-lock commitment at hop ${i}` };
    }

    // Check parent continuity
    if (i > 0 && prevHop) {
      if (hop.delegatorDid !== prevHop.delegateeDid) {
        return { valid: false, reason: `Broken continuity at hop ${i}: delegator does not match parent delegatee` };
      }

      // Check parent hash linkage
      const prevCanonical = JSON.stringify({
        hopIndex: prevHop.hopIndex,
        delegatorDid: prevHop.delegatorDid,
        delegateeDid: prevHop.delegateeDid,
        allowedSkills: prevHop.allowedSkills,
        maxRiskTier: prevHop.maxRiskTier,
        spendLimitUsd: prevHop.spendLimitUsd,
        issuedAt: prevHop.issuedAt,
        expiresAt: prevHop.expiresAt,
        timeLockCommitmentHex: prevHop.timeLockCommitmentHex,
        parentHopHash: prevHop.parentHopHash,
      });
      const expectedParentHash = createHash("sha256").update(prevCanonical).digest("hex");
      if (hop.parentHopHash !== expectedParentHash) {
        return { valid: false, reason: `Corrupted parent hop hash at hop ${i}` };
      }

      // Monotonic checks
      for (const skill of hop.allowedSkills) {
        if (!prevHop.allowedSkills.includes(skill)) {
          return { valid: false, reason: `Unauthorized skill escalation at hop ${i}: ${skill}` };
        }
      }
      if (hop.maxRiskTier > prevHop.maxRiskTier) {
        return { valid: false, reason: `Risk tier escalation at hop ${i}` };
      }
      if (hop.spendLimitUsd > prevHop.spendLimitUsd) {
        return { valid: false, reason: `Spend limit escalation at hop ${i}` };
      }
    }

    // Verify cryptographic signature of hop
    const canonicalPayload = JSON.stringify({
      hopIndex: hop.hopIndex,
      delegatorDid: hop.delegatorDid,
      delegateeDid: hop.delegateeDid,
      allowedSkills: hop.allowedSkills,
      maxRiskTier: hop.maxRiskTier,
      spendLimitUsd: hop.spendLimitUsd,
      issuedAt: hop.issuedAt,
      expiresAt: hop.expiresAt,
      timeLockCommitmentHex: hop.timeLockCommitmentHex,
      parentHopHash: hop.parentHopHash,
    });

    const sigValid = await verifySignature(
      canonicalPayload,
      hop.hopSignatureHex,
      hop.delegatorPublicKeyHex
    );
    if (!sigValid) {
      return { valid: false, reason: `Invalid signature on delegation hop ${i}` };
    }

    prevHop = hop;
  }

  // Verify PQC attestation if present
  if (chain.pqcAttestation) {
    const pqcOk = await verifyMLDSA(
      chain.chainDigestHex,
      chain.pqcAttestation.signatureHex,
      chain.pqcAttestation.publicKeyHex,
      "ML-DSA-65"
    );
    if (!pqcOk) {
      return { valid: false, reason: "Invalid PQC attestation on delegation chain" };
    }
  }

  return { valid: true };
}
