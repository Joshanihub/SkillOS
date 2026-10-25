/**
 * Multi-party key ceremony contracts.
 *
 * A cryptographic distributed key-generation backend and trusted notary
 * registry are not configured. Ceremony creation and transcript verification
 * therefore fail closed instead of returning simulated key shares or proofs.
 */

export interface ShareTransport {
  broadcastCommitments(fromId: string, commitments: string[]): void;
  sendShare(fromId: string, toId: string, shareHex: string): void;
  getCommitments(fromId: string): string[] | undefined;
  getShare(fromId: string, toId: string): string | undefined;
}

/** Test-only process-local transport; it does not provide secure share delivery. */
export class InMemoryShareTransport implements ShareTransport {
  private commitments = new Map<string, string[]>();
  private shares = new Map<string, string>();

  broadcastCommitments(fromId: string, commitments: string[]): void {
    this.commitments.set(fromId, commitments);
  }

  sendShare(fromId: string, toId: string, shareHex: string): void {
    this.shares.set(`${fromId}→${toId}`, shareHex);
  }

  getCommitments(fromId: string): string[] | undefined {
    return this.commitments.get(fromId);
  }

  getShare(fromId: string, toId: string): string | undefined {
    return this.shares.get(`${fromId}→${toId}`);
  }
}

export interface CeremonyParticipant {
  participantId: string;
  index: number;
  publicKeyHex: string;
}

export interface CeremonyTranscript {
  ceremonyId: string;
  threshold: number;
  totalParticipants: number;
  participantIds: string[];
  commitmentVectors: Record<string, string[]>;
  aggregatedPublicKeyHex: string;
  completedAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

export interface ParticipantKeyShare {
  participantId: string;
  participantIndex: number;
  ceremonyId: string;
  keyShareHex: string;
  feldmanVerified: boolean;
}

export class MpcKeyCeremonyUnavailableError extends Error {
  readonly code = "MPC_KEY_CEREMONY_UNAVAILABLE";

  constructor() {
    super("Cryptographic distributed key generation and trusted notary verification are not configured.");
    this.name = "MpcKeyCeremonyUnavailableError";
  }
}

/**
 * Retained for API compatibility. It performs no key generation, transport,
 * signing, or persistence while a reviewed DKG backend is unavailable.
 */
export async function runKeyGenerationCeremony(_params: {
  ceremonyId: string;
  threshold: number;
  participants: CeremonyParticipant[];
  transport?: ShareTransport;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<{ transcript: CeremonyTranscript; keyShares: ParticipantKeyShare[] }> {
  throw new MpcKeyCeremonyUnavailableError();
}

/**
 * A self-signed transcript cannot establish trusted notary identity or prove
 * that participant shares satisfy a real DKG. Verification remains unavailable.
 */
export async function verifyCeremonyTranscript(
  _transcript: CeremonyTranscript,
): Promise<{ valid: boolean; reason?: string }> {
  return {
    valid: false,
    reason: "Cryptographic distributed key generation and trusted notary verification are not configured.",
  };
}
