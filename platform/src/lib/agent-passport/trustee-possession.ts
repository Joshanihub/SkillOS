import {
  createHash,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify as verifyNodeSignature,
} from "node:crypto";

export const TRUSTEE_POSSESSION_CHALLENGE_TTL_SECONDS = 5 * 60;
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export interface TrusteePossessionChallengeInput {
  id: string;
  consortiumId: string;
  did: string;
  expiresAt: number;
  nonce: string;
}

export interface TrusteePossessionChallengeMaterial {
  nonce: string;
  nonceHash: string;
  keyFingerprint: string;
  message: string;
  expiresAt: number;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function buildTrusteePossessionMessage(input: TrusteePossessionChallengeInput): string {
  return JSON.stringify({
    purpose: "skillos-trustee-possession-v1",
    challengeId: input.id,
    consortiumId: input.consortiumId,
    trusteeDid: input.did,
    nonce: input.nonce,
    expiresAt: input.expiresAt,
  });
}

export function createTrusteePossessionChallengeMaterial(params: {
  id: string;
  consortiumId: string;
  did: string;
  publicKeyHex: string;
  nowSeconds?: number;
}): TrusteePossessionChallengeMaterial {
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const nonce = randomBytes(32).toString("hex");
  const expiresAt = nowSeconds + TRUSTEE_POSSESSION_CHALLENGE_TTL_SECONDS;
  return {
    nonce,
    nonceHash: sha256Hex(nonce),
    keyFingerprint: sha256Hex(params.publicKeyHex.toLowerCase()),
    message: buildTrusteePossessionMessage({
      id: params.id,
      consortiumId: params.consortiumId,
      did: params.did,
      expiresAt,
      nonce,
    }),
    expiresAt,
  };
}

export function verifyTrusteePossessionSignature(params: {
  publicKeyHex: string;
  signatureHex: string;
  message: string;
}): boolean {
  if (!/^(?!0{64}$)[0-9a-f]{64}$/i.test(params.publicKeyHex)) return false;
  if (!/^[0-9a-f]{128}$/i.test(params.signatureHex)) return false;

  try {
    const publicKeyBytes = Buffer.from(params.publicKeyHex, "hex");
    const publicKey = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, publicKeyBytes]),
      format: "der",
      type: "spki",
    });
    return verifyNodeSignature(
      null,
      Buffer.from(params.message, "utf8"),
      publicKey,
      Buffer.from(params.signatureHex, "hex")
    );
  } catch {
    return false;
  }
}

export function matchesTrusteeChallengeNonce(nonce: string, expectedHash: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(nonce) || !/^[0-9a-f]{64}$/i.test(expectedHash)) return false;
  const actual = Buffer.from(sha256Hex(nonce), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return timingSafeEqual(actual, expected);
}
