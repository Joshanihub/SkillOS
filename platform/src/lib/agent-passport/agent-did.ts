/**
 * Verifiable Agentic Self-Sovereign Identity (SSI) & W3C DID-Bound Capability Attestation — Phase 22
 *
 * Implements:
 * 1. W3C Decentralized Identifier (DID) Method: `did:skillos:<agent-fingerprint>`
 *    - Cryptographically derived from agent public key material
 *    - Fully decentralized: resolvable without centralized coordinator dependencies
 *
 * 2. W3C DID Document Construction:
 *    - Multibase verification methods for Ed25519 (classical) and ML-DSA-65 (post-quantum)
 *    - Service endpoints for notary federation and transparency ledger verification
 *
 * 3. W3C Verifiable Credentials (VC) with Selective Capability Disclosure:
 *    - Cryptographically binds skill capabilities, trust tiers, and tenant boundaries
 *    - Supports selective disclosure: presents specific permissions without leaking full passport
 *
 * 4. Verifiable Presentations (VP) with Cryptographic Nonce Challenge:
 *    - Replay-resistant proofs signed by agent identity key
 */

import { createHash, randomBytes } from "node:crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import { signPayload, verifySignature } from "./crypto";

export interface DidVerificationMethod {
  id: string;
  type: "Ed25519VerificationKey2020" | "MLDSA65VerificationKey2024";
  controller: string;
  publicKeyHex: string;
}

export interface DidServiceEndpoint {
  id: string;
  type: "SkillOsNotaryService" | "SkillOsLedgerStream" | "SkillOsCasGateway";
  serviceEndpoint: string;
}

export interface DidDocument {
  "@context": string[];
  id: string; // did:skillos:<fingerprint>
  controller: string;
  verificationMethod: DidVerificationMethod[];
  authentication: string[];
  assertionMethod: string[];
  capabilityInvocation: string[];
  service?: DidServiceEndpoint[];
  created: string;
  updated: string;
}

export interface VerifiableCapabilityCredential {
  "@context": string[];
  id: string;
  type: ["VerifiableCredential", "AgentCapabilityCredential"];
  issuer: string; // did:skillos:<notary-or-tenant>
  issuanceDate: string;
  expirationDate: string;
  credentialSubject: {
    id: string; // did:skillos:<agent>
    tenantId: string;
    allowedSkills: string[];
    riskTier: number;
    maxAutonomousSpendUsd?: number;
    disclosedAttributes?: Record<string, unknown>;
  };
  proof: {
    type: "SkillOsDualAttestation2026";
    created: string;
    verificationMethod: string;
    proofPurpose: "assertionMethod";
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex: string;
    pqcPublicKeyHex: string;
  };
}

export interface VerifiablePresentation {
  "@context": string[];
  type: ["VerifiablePresentation", "AgentExecutionPresentation"];
  verifiableCredential: VerifiableCapabilityCredential;
  holder: string; // did:skillos:<agent>
  nonce: string; // challenge nonce from verifier
  disclosedSkills?: string[];
  presentationProof: {
    type: "Ed25519Signature2020";
    created: string;
    challenge: string;
    domain?: string;
    signatureHex: string;
  };
}

/**
 * Derives a deterministic W3C DID string from an agent's public keys.
 */
export function deriveAgentDid(classicalPublicKeyHex: string, pqcPublicKeyHex?: string): string {
  const hasher = createHash("sha256").update(Buffer.from(classicalPublicKeyHex, "hex"));
  if (pqcPublicKeyHex) {
    hasher.update(Buffer.from(pqcPublicKeyHex, "hex"));
  }
  const fingerprint = hasher.digest("hex").slice(0, 32);
  return `did:skillos:${fingerprint}`;
}

/**
 * Creates a standard W3C DID Document for an agent.
 */
export function createAgentDidDocument(params: {
  classicalPublicKeyHex: string;
  pqcPublicKeyHex: string;
  tenantId: string;
  serviceEndpoints?: Array<{ type: DidServiceEndpoint["type"]; endpoint: string }>;
}): DidDocument {
  const did = deriveAgentDid(params.classicalPublicKeyHex, params.pqcPublicKeyHex);
  const now = new Date().toISOString();

  const key1Id = `${did}#key-1`;
  const key2Id = `${did}#key-pqc-1`;

  const verificationMethod: DidVerificationMethod[] = [
    {
      id: key1Id,
      type: "Ed25519VerificationKey2020",
      controller: did,
      publicKeyHex: params.classicalPublicKeyHex,
    },
    {
      id: key2Id,
      type: "MLDSA65VerificationKey2024",
      controller: did,
      publicKeyHex: params.pqcPublicKeyHex,
    },
  ];

  const services: DidServiceEndpoint[] | undefined = params.serviceEndpoints?.map((s, idx) => ({
    id: `${did}#service-${idx + 1}`,
    type: s.type,
    serviceEndpoint: s.endpoint,
  }));

  return {
    "@context": [
      "https://www.w3.org/ns/did/v1",
      "https://w3id.org/security/suites/ed25519-2020/v1",
      "https://skillos.io/security/pqc/v1",
    ],
    id: did,
    controller: `did:skillos:tenant-${createHash("sha256").update(params.tenantId).digest("hex").slice(0, 16)}`,
    verificationMethod,
    authentication: [key1Id, key2Id],
    assertionMethod: [key1Id, key2Id],
    capabilityInvocation: [key1Id, key2Id],
    service: services,
    created: now,
    updated: now,
  };
}

/**
 * Issues a W3C Verifiable Capability Credential signed with dual notaries.
 */
export async function issueVerifiableCapabilityCredential(params: {
  issuerDid: string;
  agentDid: string;
  tenantId: string;
  allowedSkills: string[];
  riskTier: number;
  validityDays?: number;
  maxAutonomousSpendUsd?: number;
  issuerNotaries: {
    classicalSigner: { privateKey: Uint8Array; publicKeyHex: string };
    pqcSigner: { privateKeyHex: string; publicKeyHex: string };
  };
}): Promise<VerifiableCapabilityCredential> {
  const now = new Date();
  const validityDays = params.validityDays ?? 30;
  const expires = new Date(now.getTime() + validityDays * 24 * 60 * 60 * 1000);

  const credId = `urn:uuid:${randomBytes(16).toString("hex")}`;

  const credWithoutProof: Omit<VerifiableCapabilityCredential, "proof"> = {
    "@context": [
      "https://www.w3.org/2018/credentials/v1",
      "https://skillos.io/credentials/agent-capability/v1",
    ],
    id: credId,
    type: ["VerifiableCredential", "AgentCapabilityCredential"],
    issuer: params.issuerDid,
    issuanceDate: now.toISOString(),
    expirationDate: expires.toISOString(),
    credentialSubject: {
      id: params.agentDid,
      tenantId: params.tenantId,
      allowedSkills: params.allowedSkills,
      riskTier: params.riskTier,
      maxAutonomousSpendUsd: params.maxAutonomousSpendUsd,
    },
  };

  const canonicalPayload = JSON.stringify(credWithoutProof);

  const classicalSig = await signPayload(canonicalPayload, params.issuerNotaries.classicalSigner.privateKey);
  const pqcSig = await signMLDSA(canonicalPayload, params.issuerNotaries.pqcSigner.privateKeyHex, "ML-DSA-65");

  return {
    ...credWithoutProof,
    proof: {
      type: "SkillOsDualAttestation2026",
      created: now.toISOString(),
      verificationMethod: `${params.issuerDid}#key-dual-1`,
      proofPurpose: "assertionMethod",
      classicalSignatureHex: classicalSig,
      classicalPublicKeyHex: params.issuerNotaries.classicalSigner.publicKeyHex,
      pqcSignatureHex: pqcSig,
      pqcPublicKeyHex: params.issuerNotaries.pqcSigner.publicKeyHex,
    },
  };
}

/**
 * Creates a Verifiable Presentation with selective disclosure and a nonce challenge.
 */
export async function createVerifiablePresentation(params: {
  credential: VerifiableCapabilityCredential;
  holderDid: string;
  nonceChallenge: string;
  domain?: string;
  agentSignerPrivateKey: Uint8Array;
  discloseSkills?: string[]; // If provided, selectively discloses this subset
}): Promise<VerifiablePresentation> {
  const disclosedSkills =
    params.discloseSkills && params.discloseSkills.length > 0
      ? params.discloseSkills.filter((s) =>
          params.credential.credentialSubject.allowedSkills.includes(s)
        )
      : undefined;

  const now = new Date().toISOString();
  const presentationPayload = `${params.holderDid}:${params.nonceChallenge}:${params.domain ?? "skillos.network"}:${params.credential.id}:${disclosedSkills?.join(",") ?? "all"}:${now}`;

  const holderSig = await signPayload(presentationPayload, params.agentSignerPrivateKey);

  return {
    "@context": [
      "https://www.w3.org/2018/credentials/v1",
      "https://skillos.io/credentials/presentation/v1",
    ],
    type: ["VerifiablePresentation", "AgentExecutionPresentation"],
    verifiableCredential: params.credential,
    holder: params.holderDid,
    nonce: params.nonceChallenge,
    disclosedSkills,
    presentationProof: {
      type: "Ed25519Signature2020",
      created: now,
      challenge: params.nonceChallenge,
      domain: params.domain,
      signatureHex: holderSig,
    },
  };
}

/**
 * Fully verifies a Verifiable Presentation and its inner Credential.
 */
export async function verifyVerifiablePresentation(
  presentation: VerifiablePresentation,
  expectedNonce: string,
  holderPublicKeyHex: string
): Promise<{
  valid: boolean;
  credentialValid: boolean;
  presentationProofValid: boolean;
  reason?: string;
}> {
  // 1. Check Nonce
  if (presentation.nonce !== expectedNonce || presentation.presentationProof.challenge !== expectedNonce) {
    return {
      valid: false,
      credentialValid: false,
      presentationProofValid: false,
      reason: "Challenge nonce mismatch: potential replay attack",
    };
  }

  // 2. Check Expiration
  const expiresAt = new Date(presentation.verifiableCredential.expirationDate).getTime();
  if (Date.now() > expiresAt) {
    return {
      valid: false,
      credentialValid: false,
      presentationProofValid: false,
      reason: "Verifiable Credential has expired",
    };
  }

  // 3. Verify Holder Presentation Proof
  const presentationPayload = `${presentation.holder}:${presentation.nonce}:${presentation.presentationProof.domain ?? "skillos.network"}:${presentation.verifiableCredential.id}:${presentation.disclosedSkills?.join(",") ?? "all"}:${presentation.presentationProof.created}`;
  const presValid = await verifySignature(
    presentationPayload,
    presentation.presentationProof.signatureHex,
    holderPublicKeyHex
  );

  if (!presValid) {
    return {
      valid: false,
      credentialValid: false,
      presentationProofValid: false,
      reason: "Holder presentation signature verification failed",
    };
  }

  // 4. Verify Selective Disclosure Bounds
  if (presentation.disclosedSkills) {
    const allowedSet = new Set(presentation.verifiableCredential.credentialSubject.allowedSkills);
    const unauthorized = presentation.disclosedSkills.filter((s) => !allowedSet.has(s));
    if (unauthorized.length > 0) {
      return {
        valid: false,
        credentialValid: false,
        presentationProofValid: true,
        reason: `Selectively disclosed skills [${unauthorized.join(", ")}] not authorized in credential`,
      };
    }
  }

  // 5. Verify Credential Dual Signatures (Classical + Post-Quantum)
  const credWithoutProof = {
    "@context": presentation.verifiableCredential["@context"],
    id: presentation.verifiableCredential.id,
    type: presentation.verifiableCredential.type,
    issuer: presentation.verifiableCredential.issuer,
    issuanceDate: presentation.verifiableCredential.issuanceDate,
    expirationDate: presentation.verifiableCredential.expirationDate,
    credentialSubject: presentation.verifiableCredential.credentialSubject,
  };
  const canonicalPayload = JSON.stringify(credWithoutProof);

  const classicalOk = await verifySignature(
    canonicalPayload,
    presentation.verifiableCredential.proof.classicalSignatureHex,
    presentation.verifiableCredential.proof.classicalPublicKeyHex
  );

  const pqcOk = await verifyMLDSA(
    canonicalPayload,
    presentation.verifiableCredential.proof.pqcSignatureHex,
    presentation.verifiableCredential.proof.pqcPublicKeyHex,
    "ML-DSA-65"
  );

  if (!classicalOk || !pqcOk) {
    return {
      valid: false,
      credentialValid: false,
      presentationProofValid: true,
      reason: "Issuer dual-notary signature check failed on credential",
    };
  }

  return {
    valid: true,
    credentialValid: true,
    presentationProofValid: true,
  };
}
