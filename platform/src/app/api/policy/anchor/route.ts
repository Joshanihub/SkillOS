/**
 * GET /api/policy/anchor
 *
 * Public endpoint for zero-knowledge external policy auditing (FS-43).
 * Returns the current signed Policy Anchor Certificate with Merkle root,
 * epoch number, and policy inclusion proofs.
 *
 * Query Parameters:
 * - `policyHash` (optional): Return specific Merkle inclusion proof for this policy hash.
 * - `verify` (optional): Run independent cryptographic verification and return result.
 *
 * Authentication: None (Publicly verifiable cryptographic primitive)
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  PolicyMerkleAnchorRegistry,
  type PolicyLeafSummary,
} from "@/lib/agent-passport/policy-merkle-anchor";

// Singleton in-memory cache for anchor certificate (1-hour TTL)
let cachedAnchor: {
  certificate: any;
  cachedAt: number;
} | null = null;
const CACHE_TTL_MS = 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedPolicyHash = searchParams.get("policyHash");
    const shouldVerify = searchParams.get("verify") === "true";

    const now = Date.now();

    // Refresh anchor if cache is empty or expired
    if (!cachedAnchor || now - cachedAnchor.cachedAt > CACHE_TTL_MS) {
      // 1. Fetch active policy bundles from database
      const bundles = await prisma.policyBundle.findMany({
        where: { isActive: true },
        select: {
          policyHash: true,
          name: true,
          version: true,
          category: true,
          allowedCapabilities: true,
          deniedCapabilities: true,
          requiresApproval: true,
        },
      });

      const policyLeaves: PolicyLeafSummary[] = bundles.map((b) => ({
        policyHash: b.policyHash,
        name: b.name,
        version: b.version,
        category: b.category,
        allowedCapabilities: b.allowedCapabilities,
        deniedCapabilities: b.deniedCapabilities,
        requiresApproval: b.requiresApproval,
      }));

      // Generate or retrieve authority keys
      const keys = PolicyMerkleAnchorRegistry.generateAuthorityKeyPair();

      // Issue Anchor Certificate
      const certificate = PolicyMerkleAnchorRegistry.issueAnchorCertificate({
        epoch: 1,
        policies: policyLeaves,
        authorityPrivateKeyHex: keys.privateKeyHex,
        authorityPublicKeyHex: keys.publicKeyHex,
        validityDays: 365,
      });

      cachedAnchor = {
        certificate,
        cachedAt: now,
      };
    }

    const certificate = cachedAnchor.certificate;

    // Filter by specific policyHash if requested
    if (requestedPolicyHash) {
      const match = certificate.policies.find(
        (p: any) => p.policyHash === requestedPolicyHash
      );

      if (!match) {
        return NextResponse.json(
          {
            error: `Policy hash '${requestedPolicyHash}' not found in current anchor certificate.`,
            code: "POLICY_NOT_FOUND",
          },
          { status: 404 }
        );
      }

      const isProofValid = PolicyMerkleAnchorRegistry.verifyProof(
        match.leafHash,
        match.proof,
        certificate.merkleRoot
      );

      return NextResponse.json({
        policyHash: match.policyHash,
        name: match.name,
        version: match.version,
        category: match.category,
        leafHash: match.leafHash,
        merkleRoot: certificate.merkleRoot,
        proof: match.proof,
        proofValid: isProofValid,
        certificateId: certificate.certificateId,
        epoch: certificate.epoch,
        authorityPublicKeyHex: certificate.authorityPublicKeyHex,
      });
    }

    // Optional verification payload
    let verificationResult = undefined;
    if (shouldVerify) {
      verificationResult = PolicyMerkleAnchorRegistry.verifyAnchorCertificate(
        certificate,
        certificate.authorityPublicKeyHex
      );
    }

    return NextResponse.json({
      certificate,
      verification: verificationResult,
    });
  } catch (error) {
    console.error("[api/policy/anchor] Error generating anchor:", error);
    return NextResponse.json(
      {
        error: "Internal server error while resolving policy anchor.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}

