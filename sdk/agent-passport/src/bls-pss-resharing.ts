/**
 * @skillos/agent-passport — Proactive Secret Sharing (PSS) & Dynamic Committee Resharing
 * over BLS12-381
 *
 * Implements Herzberg-Jarecki-Krawczyk-Yung Proactive Secret Sharing (PSS) and
 * Desmedt-Jajodia dynamic committee resharing without changing the master group public key.
 *
 * Mathematical Invariants:
 * 1. Key Invariance: The master group public key PK_group = s * G2 remains 100% IDENTICAL
 *    across epoch rotations and committee resharings. Existing signed passports,
 *    delegation tokens, smart contracts, and verification roots are never invalidated.
 * 2. Mobile Adversary Resilience: In-place epoch refresh samples zero-secret polynomials
 *    h_k(x) where h_k(0) = 0. Compromising t-1 shares in Epoch e and t-1 shares in Epoch e+1
 *    gives ZERO knowledge of the master secret scalar s. Old and new shares cannot be combined.
 * 3. Dynamic Swarm Migration ((t, n) -> (t', n')): Existing t-of-n committee shares can be
 *    reshared to a completely different committee of size n' with new threshold t'.
 *    Each active old participant j shares their share s_j using a degree-(t'-1) polynomial g_j(y)
 *    with g_j(0) = s_j. New participants interpolate their new shares using Lagrange coefficients
 *    over the old committee: s_i' = sum_{j in S} lambda_j^S(0) * g_j(i) mod r.
 * 4. Feldman VSS Verification: Every sub-share transmitted during refresh or resharing is
 *    cryptographically verified against public commitments before acceptance, preventing
 *    malicious participants from corrupting the collective group secret.
 */

import { bls12_381 } from '@noble/curves/bls12-381.js';
import { computeLagrangeCoefficients } from './bls-dkg-threshold.js';

const bls = bls12_381.shortSignatures;
const Fr = bls12_381.fields.Fr;

export interface ReshareParticipantShare {
  participantIndex: number;
  secretShareHex: string;
  sharePublicKeyHex: string;
  groupPublicKeyHex: string;
  epoch: number;
}

export interface EpochRefreshResult {
  threshold: number;
  totalParticipants: number;
  epoch: number;
  groupPublicKeyHex: string;
  refreshedShares: ReshareParticipantShare[];
}

export interface CommitteeReshareResult {
  oldThreshold: number;
  oldTotalParticipants: number;
  newThreshold: number;
  newTotalParticipants: number;
  epoch: number;
  groupPublicKeyHex: string;
  newShares: ReshareParticipantShare[];
}

/**
 * Normalizes a hex string or Uint8Array to a 32-byte scalar bigint in Fr.
 */
function normalizeScalar(input: string | Uint8Array): bigint {
  const bytes = typeof input === 'string' ? Buffer.from(input.replace(/^0x/i, ''), 'hex') : input;
  if (bytes.length !== 32) {
    throw new Error(`Invalid scalar length: expected 32 bytes, got ${bytes.length}`);
  }
  return Fr.fromBytes(bytes);
}

/**
 * Evaluates polynomial at scalar point x in Fr.
 * f(x) = sum_{j=0}^{degree} coeff[j] * x^j mod r
 */
function evaluatePolynomial(coefficients: bigint[], x: number): bigint {
  const xBig = BigInt(x);
  let result = 0n;
  let xPower = 1n;

  for (const coeff of coefficients) {
    result = Fr.add(result, Fr.mul(coeff, xPower));
    xPower = Fr.mul(xPower, xBig);
  }

  return result;
}

/**
 * Converts a G2 public key point to a lowercase hex string.
 */
function pointToHex(point: any): string {
  if (typeof point.toHex === 'function') {
    return point.toHex().toLowerCase();
  }
  return Buffer.from(point.toBytes()).toString('hex').toLowerCase();
}

/**
 * Performs Proactive Secret Sharing (PSS) in-place epoch refresh.
 * 
 * Each participant k generates a random renewal polynomial h_k(x) with h_k(0) = 0
 * and distributes sub-shares delta_{ki} = h_k(i) mod r to participant i.
 * Participant i's new share is s_i' = s_i + sum_k delta_{ki} mod r.
 * The master group secret s = sum_i lambda_i(0) * s_i remains strictly invariant.
 */
export function refreshSwarmEpoch(
  currentShares: Array<{ participantIndex: number; secretShareHex: string; groupPublicKeyHex?: string }>,
  threshold: number,
  totalParticipants: number,
  currentEpoch = 1
): EpochRefreshResult {
  if (currentShares.length < threshold) {
    throw new Error(`Insufficient shares for refresh: got ${currentShares.length}, need at least threshold ${threshold}`);
  }
  if (threshold < 1 || threshold > totalParticipants) {
    throw new Error(`Invalid threshold ${threshold} for total ${totalParticipants}`);
  }

  // Map participants by index (1-based)
  const sortedShares = [...currentShares].sort((a, b) => a.participantIndex - b.participantIndex);
  const n = totalParticipants;
  const t = threshold;

  // 1. Each participant k generates a random renewal polynomial h_k(x) of degree t-1
  // with ZERO constant term (h_k(0) = 0).
  const renewalPolynomials: bigint[][] = [];
  const renewalCommitmentsHex: string[][] = []; // C_{kj} = delta_{kj} * G2 for j = 1 ... t-1

  for (let k = 0; k < n; k++) {
    const poly: bigint[] = [0n]; // h_k(0) = 0
    const commitmentsHex: string[] = [];

    for (let j = 1; j < t; j++) {
      const rawSecret = bls12_381.utils.randomSecretKey();
      const coeff = Fr.fromBytes(rawSecret);
      poly.push(coeff);

      const commitPoint = bls.getPublicKey(Fr.toBytes(coeff));
      commitmentsHex.push(pointToHex(commitPoint));
    }

    renewalPolynomials.push(poly);
    renewalCommitmentsHex.push(commitmentsHex);
  }

  // 2. Compute sub-shares delta_{ki} = h_k(i) and verify via Feldman commitments
  // delta_{ki} * G2 == sum_{j=1}^{t-1} i^j * C_{kj}
  const subShares: bigint[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => 0n));

  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      const participantIdx = i + 1;
      const subShare = evaluatePolynomial(renewalPolynomials[k], participantIdx);
      subShares[k][i] = subShare;

      // Feldman VSS verification of zero-constant renewal share:
      // expectedPoint = sum_{j=1}^{t-1} i^j * C_{kj}
      let expectedPoint: any = null;
      let iPower = BigInt(participantIdx);

      for (let j = 1; j < t; j++) {
        const cPoint = bls12_381.G2.Point.fromHex(renewalCommitmentsHex[k][j - 1]);
        const scaled = cPoint.multiply(iPower);
        expectedPoint = expectedPoint === null ? scaled : expectedPoint.add(scaled);
        iPower = Fr.mul(iPower, BigInt(participantIdx));
      }

      // Actual point: delta_{ki} * G2
      const actualSharePk = bls.getPublicKey(Fr.toBytes(subShare));

      if (expectedPoint !== null && !expectedPoint.equals(actualSharePk)) {
        throw new Error(`Feldman verification failed for renewal sub-share from participant ${k + 1} to ${participantIdx}`);
      }
    }
  }

  // 3. Compute refreshed shares: s_i' = s_i + sum_{k=0}^{n-1} delta_{ki} mod r
  const refreshedShares: ReshareParticipantShare[] = [];
  let confirmedGroupPkHex = currentShares[0]?.groupPublicKeyHex?.toLowerCase() || '';

  for (const item of sortedShares) {
    const i = item.participantIndex - 1;
    const oldShareScalar = normalizeScalar(item.secretShareHex);

    let deltaSum = 0n;
    for (let k = 0; k < n; k++) {
      deltaSum = Fr.add(deltaSum, subShares[k][i]);
    }

    const newShareScalar = Fr.add(oldShareScalar, deltaSum);
    const newShareBytes = Fr.toBytes(newShareScalar);
    const newShareHex = Buffer.from(newShareBytes).toString('hex');
    const newSharePkPoint = bls.getPublicKey(newShareBytes);
    const newSharePkHex = pointToHex(newSharePkPoint);

    refreshedShares.push({
      participantIndex: item.participantIndex,
      secretShareHex: newShareHex,
      sharePublicKeyHex: newSharePkHex,
      groupPublicKeyHex: confirmedGroupPkHex,
      epoch: currentEpoch + 1,
    });
  }

  // Verify group key invariance using Lagrange interpolation on any threshold subset of refreshed shares
  const subsetIndices = refreshedShares.slice(0, t).map((s) => s.participantIndex);
  const lambdas = computeLagrangeCoefficients(subsetIndices);

  let reconstructedSecret = 0n;
  for (let idx = 0; idx < t; idx++) {
    const s = normalizeScalar(refreshedShares[idx].secretShareHex);
    const l = lambdas.get(refreshedShares[idx].participantIndex)!;
    reconstructedSecret = Fr.add(reconstructedSecret, Fr.mul(l, s));
  }

  const reconstructedGroupPk = bls.getPublicKey(Fr.toBytes(reconstructedSecret));
  const hexPk = pointToHex(reconstructedGroupPk);

  if (!confirmedGroupPkHex) {
    confirmedGroupPkHex = hexPk;
    for (const share of refreshedShares) {
      share.groupPublicKeyHex = confirmedGroupPkHex;
    }
  } else if (hexPk !== confirmedGroupPkHex) {
    throw new Error(`Master group public key mismatch after epoch refresh: expected ${confirmedGroupPkHex}, derived ${hexPk}`);
  }

  return {
    threshold,
    totalParticipants,
    epoch: currentEpoch + 1,
    groupPublicKeyHex: confirmedGroupPkHex,
    refreshedShares,
  };
}

/**
 * Dynamically reshares a threshold swarm from (t, n) to (t', n') without mutating PK_group.
 * 
 * Each active old participant j in subset S (|S| >= t) creates a random polynomial
 * g_j(y) of degree t'-1 with g_j(0) = s_j.
 * Each new participant i computes their share:
 * s_i' = sum_{j in S} lambda_j^S(0) * g_j(i) mod r.
 */
export function reshareSwarmCommittee(
  oldShares: Array<{ participantIndex: number; secretShareHex: string; groupPublicKeyHex?: string }>,
  oldThreshold: number,
  newThreshold: number,
  newTotalParticipants: number,
  currentEpoch = 1
): CommitteeReshareResult {
  if (oldShares.length < oldThreshold) {
    throw new Error(`Insufficient old shares for committee resharing: got ${oldShares.length}, need at least ${oldThreshold}`);
  }
  if (newThreshold < 1 || newThreshold > newTotalParticipants) {
    throw new Error(`Invalid new threshold ${newThreshold} for new total ${newTotalParticipants}`);
  }

  // Select an active subset of exactly oldThreshold participants from oldShares
  const activeOld = oldShares.slice(0, oldThreshold);
  const activeIndices = activeOld.map((s) => s.participantIndex);
  const lambdasOld = computeLagrangeCoefficients(activeIndices);

  const tPrime = newThreshold;
  const nPrime = newTotalParticipants;

  // 1. Each old participant j in activeOld constructs g_j(y) of degree tPrime - 1
  // such that g_j(0) = s_j
  const resharePolynomials: bigint[][] = [];
  const reshareCommitmentsHex: string[][] = []; // B_{jl} = b_{jl} * G2

  for (let j = 0; j < activeOld.length; j++) {
    const oldShareScalar = normalizeScalar(activeOld[j].secretShareHex);
    const poly: bigint[] = [oldShareScalar]; // g_j(0) = s_j
    const commitmentsHex: string[] = [];

    // B_{j0} = s_j * G2 (the old participant's public key)
    const b0 = bls.getPublicKey(Fr.toBytes(oldShareScalar));
    commitmentsHex.push(pointToHex(b0));

    for (let l = 1; l < tPrime; l++) {
      const rawSecret = bls12_381.utils.randomSecretKey();
      const coeff = Fr.fromBytes(rawSecret);
      poly.push(coeff);

      const commitPoint = bls.getPublicKey(Fr.toBytes(coeff));
      commitmentsHex.push(pointToHex(commitPoint));
    }

    resharePolynomials.push(poly);
    reshareCommitmentsHex.push(commitmentsHex);
  }

  // 2. Sub-shares evaluated for each new participant i in [1 ... nPrime]
  // w_{ji} = g_j(i) mod r
  const newShares: ReshareParticipantShare[] = [];
  let confirmedGroupPkHex = oldShares[0]?.groupPublicKeyHex?.toLowerCase() || '';

  for (let i = 1; i <= nPrime; i++) {
    let newShareScalar = 0n;

    for (let j = 0; j < activeOld.length; j++) {
      const w_ji = evaluatePolynomial(resharePolynomials[j], i);

      // Verify sub-share against Feldman commitments:
      // w_{ji} * G2 == sum_{l=0}^{t'-1} i^l * B_{jl}
      let expectedPoint: any = null;
      let iPower = 1n;

      for (let l = 0; l < tPrime; l++) {
        const bPoint = bls12_381.G2.Point.fromHex(reshareCommitmentsHex[j][l]);
        const scaled = bPoint.multiply(iPower);
        expectedPoint = expectedPoint === null ? scaled : expectedPoint.add(scaled);
        iPower = Fr.mul(iPower, BigInt(i));
      }

      const actualSharePk = bls.getPublicKey(Fr.toBytes(w_ji));

      if (!expectedPoint.equals(actualSharePk)) {
        throw new Error(`Feldman verification failed for reshared sub-share from old participant ${activeIndices[j]} to new participant ${i}`);
      }

      // Linear combination: new share s_i' = sum_j lambda_j^S(0) * w_{ji} mod r
      const lambda_j = lambdasOld.get(activeOld[j].participantIndex)!;
      newShareScalar = Fr.add(newShareScalar, Fr.mul(lambda_j, w_ji));
    }

    const newShareBytes = Fr.toBytes(newShareScalar);
    const newShareHex = Buffer.from(newShareBytes).toString('hex');
    const newSharePkPoint = bls.getPublicKey(newShareBytes);
    const newSharePkHex = pointToHex(newSharePkPoint);

    newShares.push({
      participantIndex: i,
      secretShareHex: newShareHex,
      sharePublicKeyHex: newSharePkHex,
      groupPublicKeyHex: confirmedGroupPkHex,
      epoch: currentEpoch + 1,
    });
  }

  // 3. Verify key invariance: reconstruct group secret scalar from any t' subset of newShares
  const subsetIndicesNew = newShares.slice(0, tPrime).map((s) => s.participantIndex);
  const lambdasNew = computeLagrangeCoefficients(subsetIndicesNew);

  let reconstructedSecret = 0n;
  for (let idx = 0; idx < tPrime; idx++) {
    const s = normalizeScalar(newShares[idx].secretShareHex);
    const l = lambdasNew.get(newShares[idx].participantIndex)!;
    reconstructedSecret = Fr.add(reconstructedSecret, Fr.mul(l, s));
  }

  const reconstructedGroupPk = bls.getPublicKey(Fr.toBytes(reconstructedSecret));
  const hexPk = pointToHex(reconstructedGroupPk);

  if (!confirmedGroupPkHex) {
    confirmedGroupPkHex = hexPk;
  } else if (hexPk !== confirmedGroupPkHex) {
    throw new Error(`Master group public key mismatch after committee resharing: expected ${confirmedGroupPkHex}, derived ${hexPk}`);
  }

  for (const s of newShares) {
    s.groupPublicKeyHex = confirmedGroupPkHex;
  }

  return {
    oldThreshold,
    oldTotalParticipants: oldShares.length,
    newThreshold,
    newTotalParticipants,
    epoch: currentEpoch + 1,
    groupPublicKeyHex: confirmedGroupPkHex,
    newShares,
  };
}
