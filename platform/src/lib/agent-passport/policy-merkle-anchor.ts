/**
 * SkillOS Labs Inc — Policy Merkle Anchor Registry (FS-43)
 *
 * Implements the decentralized cryptographic anchoring for PolicyBundle and
 * SkillManifest contracts. External auditors and cross-organization agent swarms
 * can verify policy state and immutability using logarithmic Merkle proofs ($O(\log N)$)
 * and Ed25519 anchor certificates without requiring platform database access.
 */

import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";

export interface PolicyLeafSummary {
  policyHash: string;
  name: string;
  version: string;
  category: string;
  allowedCapabilities: string[];
  deniedCapabilities: string[];
  requiresApproval: string[];
}

export interface MerkleProofStep {
  sibling: string;
  position: "left" | "right";
}

export interface PolicyAnchorProof {
  policyHash: string;
  leafHash: string;
  proof: MerkleProofStep[];
}

export interface PolicyAnchorCertificate {
  certificateId: string;
  epoch: number;
  merkleRoot: string;
  leafCount: number;
  timestamp: string;
  expiresAt: string;
  policies: Array<{
    policyHash: string;
    name: string;
    version: string;
    category: string;
    leafHash: string;
    proof: MerkleProofStep[];
  }>;
  authorityPublicKeyHex: string;
  signatureHex: string;
}

export class PolicyMerkleAnchorRegistry {
  /**
   * Computes a canonical, deterministic SHA-256 digest for a policy bundle leaf.
   */
  public static computeLeafHash(policy: PolicyLeafSummary): string {
    const canonical = JSON.stringify({
      name: policy.name,
      version: policy.version,
      category: policy.category,
      allowedCapabilities: [...policy.allowedCapabilities].sort(),
      deniedCapabilities: [...policy.deniedCapabilities].sort(),
      requiresApproval: [...policy.requiresApproval].sort(),
      policyHash: policy.policyHash,
    });
    return createHash("sha256").update(`POLICY_LEAF:${canonical}`).digest("hex");
  }

  /**
   * Computes a binary SHA-256 Merkle tree over an array of policy leaves.
   * Returns root, leaf hashes, and inclusion proofs for each leaf.
   */
  public static buildMerkleTree(policies: PolicyLeafSummary[]): {
    root: string;
    leaves: Array<{ policy: PolicyLeafSummary; leafHash: string }>;
    proofs: Map<string, MerkleProofStep[]>;
  } {
    if (policies.length === 0) {
      const emptyRoot = createHash("sha256").update("POLICY_MERKLE_EMPTY").digest("hex");
      return { root: emptyRoot, leaves: [], proofs: new Map() };
    }

    // Sort leaves deterministically by policyHash
    const sorted = [...policies].sort((a, b) => a.policyHash.localeCompare(b.policyHash));
    const leafNodes = sorted.map((p) => ({
      policy: p,
      leafHash: this.computeLeafHash(p),
    }));

    // Record all levels of the tree
    const levels: string[][] = [leafNodes.map((l) => l.leafHash)];

    while (levels[levels.length - 1].length > 1) {
      const currentLevel = levels[levels.length - 1];
      const nextLevel: string[] = [];
      const numPairs = Math.floor(currentLevel.length / 2);

      for (let i = 0; i < numPairs; i++) {
        const left = currentLevel[i * 2];
        const right = currentLevel[i * 2 + 1];
        nextLevel.push(
          createHash("sha256").update(`POLICY_NODE:${left}:${right}`).digest("hex")
        );
      }

      if (currentLevel.length % 2 === 1) {
        nextLevel.push(currentLevel[currentLevel.length - 1]);
      }

      levels.push(nextLevel);
    }

    // Build Merkle proof for each leaf using tree levels
    const proofs = new Map<string, MerkleProofStep[]>();

    leafNodes.forEach((leaf, leafIndex) => {
      const proof: MerkleProofStep[] = [];
      let idx = leafIndex;

      for (let lvl = 0; lvl < levels.length - 1; lvl++) {
        const currentLevel = levels[lvl];
        const isOdd = idx % 2 === 1;

        if (isOdd) {
          proof.push({ sibling: currentLevel[idx - 1], position: "left" });
        } else if (idx + 1 < currentLevel.length) {
          proof.push({ sibling: currentLevel[idx + 1], position: "right" });
        }
        // If idx is even and idx === currentLevel.length - 1, promoted without sibling

        idx = Math.floor(idx / 2);
      }

      proofs.set(leaf.policy.policyHash, proof);
    });

    return {
      root: levels[levels.length - 1][0],
      leaves: leafNodes,
      proofs,
    };
  }

  /**
   * Cryptographically verifies a Merkle inclusion proof against a known root.
   * Runs in O(log N) operations with zero network or database dependencies.
   */
  public static verifyProof(leafHash: string, proof: MerkleProofStep[], root: string): boolean {
    let currentHash = leafHash;

    for (const step of proof) {
      if (step.position === "right") {
        currentHash = createHash("sha256")
          .update(`POLICY_NODE:${currentHash}:${step.sibling}`)
          .digest("hex");
      } else {
        currentHash = createHash("sha256")
          .update(`POLICY_NODE:${step.sibling}:${currentHash}`)
          .digest("hex");
      }
    }

    return currentHash === root;
  }

  /**
   * Generates a new Ed25519 signing key pair for the Policy Authority node.
   */
  public static generateAuthorityKeyPair(): {
    publicKeyHex: string;
    privateKeyHex: string;
  } {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pubDer = publicKey.export({ type: "spki", format: "der" });
    const privDer = privateKey.export({ type: "pkcs8", format: "der" });

    // Raw 32-byte Ed25519 keys
    const rawPublicKey = pubDer.subarray(pubDer.length - 32);
    const rawPrivateKey = privDer.subarray(privDer.length - 32);

    return {
      publicKeyHex: rawPublicKey.toString("hex"),
      privateKeyHex: rawPrivateKey.toString("hex"),
    };
  }

  /**
   * Issues a signed Policy Anchor Certificate with embedded Merkle proofs.
   */
  public static issueAnchorCertificate(params: {
    epoch: number;
    policies: PolicyLeafSummary[];
    authorityPrivateKeyHex: string;
    authorityPublicKeyHex: string;
    validityDays?: number;
  }): PolicyAnchorCertificate {
    const tree = this.buildMerkleTree(params.policies);
    const timestamp = new Date().toISOString();
    const validityDays = params.validityDays ?? 365;
    const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000).toISOString();
    const certificateId = `pol-anchor-${params.epoch}-${Date.now()}`;

    // Payload to sign
    const signPayload = [
      certificateId,
      params.epoch.toString(),
      tree.root,
      params.policies.length.toString(),
      timestamp,
      expiresAt,
    ].join("|");

    // Wrap raw 32-byte Ed25519 private key in PKCS#8 DER header
    const privKeyBytes = Buffer.from(params.authorityPrivateKeyHex, "hex");
    const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
    const pkcs8Der = Buffer.concat([pkcs8Prefix, privKeyBytes]);

    const signature = sign(null, Buffer.from(signPayload, "utf8"), {
      key: pkcs8Der,
      format: "der",
      type: "pkcs8",
    });

    return {
      certificateId,
      epoch: params.epoch,
      merkleRoot: tree.root,
      leafCount: params.policies.length,
      timestamp,
      expiresAt,
      policies: tree.leaves.map((l) => ({
        policyHash: l.policy.policyHash,
        name: l.policy.name,
        version: l.policy.version,
        category: l.policy.category,
        leafHash: l.leafHash,
        proof: tree.proofs.get(l.policy.policyHash) ?? [],
      })),
      authorityPublicKeyHex: params.authorityPublicKeyHex,
      signatureHex: signature.toString("hex"),
    };
  }

  /**
   * Verifies an Anchor Certificate's Ed25519 signature and validity.
   * Completely independent of database state.
   */
  public static verifyAnchorCertificate(
    certificate: PolicyAnchorCertificate,
    expectedPublicKeyHex?: string
  ): { valid: boolean; reason?: string } {
    // Check expiry
    if (new Date() > new Date(certificate.expiresAt)) {
      return { valid: false, reason: "Policy Anchor Certificate has expired" };
    }

    const pubKeyHex = expectedPublicKeyHex || certificate.authorityPublicKeyHex;
    const pubKeyBytes = Buffer.from(pubKeyHex, "hex");
    const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
    const spkiDer = Buffer.concat([spkiPrefix, pubKeyBytes]);

    const signPayload = [
      certificate.certificateId,
      certificate.epoch.toString(),
      certificate.merkleRoot,
      certificate.leafCount.toString(),
      certificate.timestamp,
      certificate.expiresAt,
    ].join("|");

    try {
      const isValid = verify(
        null,
        Buffer.from(signPayload, "utf8"),
        { key: spkiDer, format: "der", type: "spki" },
        Buffer.from(certificate.signatureHex, "hex")
      );

      if (!isValid) {
        return { valid: false, reason: "Cryptographic signature validation failed" };
      }

      return { valid: true };
    } catch (err) {
      return {
        valid: false,
        reason: `Cryptographic verification error: ${err instanceof Error ? err.message : "unknown"}`,
      };
    }
  }
}
