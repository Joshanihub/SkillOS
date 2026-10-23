/**
 * Local receipt Merkle utilities plus explicit unavailable responses for
 * external RFC 3161 TSA and ledger anchoring. The former implementation
 * emitted JSON self-signatures and invented chain heights / transaction IDs;
 * these are not valid timestamp tokens or external ledger proofs.
 */

import { createHash } from 'node:crypto';

export interface Rfc3161TimestampToken {
  /** DER-encoded RFC 3161 TimeStampToken, base64 encoded by a real TSA. */
  tokenDerBase64: string;
  tsaCertificateChainPem: string[];
}

export interface MultiLedgerAnchorHeader {
  evmAnchor?: { chainId: number; blockNumber: number; blockHashHex: string; receiptsRootHex: string; txHashHex: string };
  solanaAnchor?: { cluster: 'mainnet-beta' | 'devnet'; slot: number; blockhash: string; txSignature: string };
  transparencyLogAnchor?: { logId: string; treeSize: number; timestamp: number; rootHashHex: string; signatureHex: string };
}

export interface CrossLedgerAttestationBatch {
  batchId: string;
  epoch: number;
  receiptIds: string[];
  merkleRoot: string;
  timestampToken?: Rfc3161TimestampToken;
  ledgerAnchors?: MultiLedgerAnchorHeader;
  createdAt?: string;
}

export interface CrossLedgerInclusionProof {
  receiptId: string;
  batchId: string;
  merklePath: string[];
  merkleRoot: string;
  merkleInclusionValid: boolean;
  externalAnchorsVerified: false;
  verified: false;
  reason: string;
}

export class CrossLedgerNotaryUnavailableError extends Error {
  readonly code = 'CROSS_LEDGER_NOTARY_UNAVAILABLE';

  constructor() {
    super('External timestamp and ledger anchoring are unavailable until real TSA and ledger providers are configured.');
    this.name = 'CrossLedgerNotaryUnavailableError';
  }
}

function hashHex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Builds a local SHA-256 Merkle tree. This proves local membership only. */
export function buildReceiptMerkleTree(hashes: string[]): { leaves: string[]; root: string } {
  const leaves = hashes.length === 0
    ? [hashHex('EMPTY_BATCH')]
    : hashes.map(hashHex);
  let layer = [...leaves];

  while (layer.length > 1) {
    const nextLayer: string[] = [];
    for (let index = 0; index < layer.length; index += 2) {
      const left = layer[index]!;
      const right = layer[index + 1] ?? left;
      nextLayer.push(hashHex(left + right));
    }
    layer = nextLayer;
  }

  return { leaves, root: layer[0]! };
}

export async function generateRfc3161TimestampToken(_params: {
  payloadHex: string;
  hashAlgorithm?: 'sha256' | 'sha3-256';
  tsaName?: string;
  tsaPrivateKey: Uint8Array | string;
  tsaPublicKeyHex: string;
}): Promise<Rfc3161TimestampToken> {
  throw new CrossLedgerNotaryUnavailableError();
}

export async function verifyRfc3161TimestampToken(
  _token: Rfc3161TimestampToken,
  _payloadHex: string,
): Promise<{ valid: false; reason: string }> {
  return { valid: false, reason: 'No RFC 3161 DER token or trusted TSA certificate-chain verifier is configured.' };
}

export async function createCrossLedgerBatch(_params: {
  epoch: number;
  receiptIds: string[];
  tsaSigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner: { privateKeyHex: string; publicKeyHex: string };
  ledgerAnchors?: MultiLedgerAnchorHeader;
  anchorToCas?: boolean;
}): Promise<CrossLedgerAttestationBatch> {
  throw new CrossLedgerNotaryUnavailableError();
}

export async function verifyReceiptInclusionInBatch(
  receiptId: string,
  batch: CrossLedgerAttestationBatch,
): Promise<CrossLedgerInclusionProof> {
  const { leaves, root } = buildReceiptMerkleTree(batch.receiptIds);
  const targetHash = hashHex(receiptId);
  let currentLayer = [...leaves];
  let currentIndex = leaves.indexOf(targetHash);
  const merklePath: string[] = [];

  if (currentIndex >= 0) {
    while (currentLayer.length > 1) {
      const siblingIndex = currentIndex % 2 === 1 ? currentIndex - 1 : currentIndex + 1;
      merklePath.push(currentLayer[siblingIndex] ?? currentLayer[currentIndex]!);
      const nextLayer: string[] = [];
      for (let index = 0; index < currentLayer.length; index += 2) {
        const left = currentLayer[index]!;
        const right = currentLayer[index + 1] ?? left;
        nextLayer.push(hashHex(left + right));
      }
      currentLayer = nextLayer;
      currentIndex = Math.floor(currentIndex / 2);
    }
  }

  const merkleInclusionValid = currentIndex >= 0 && root === batch.merkleRoot;
  return {
    receiptId,
    batchId: batch.batchId,
    merklePath,
    merkleRoot: batch.merkleRoot,
    merkleInclusionValid,
    externalAnchorsVerified: false,
    verified: false,
    reason: merkleInclusionValid
      ? 'Local Merkle membership is consistent, but no TSA, ledger, or transparency-log anchor was verified.'
      : 'Receipt is absent from the supplied local Merkle tree or the root does not match.',
  };
}
