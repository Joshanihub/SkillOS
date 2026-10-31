/**
 * SkillOS Labs Inc MCP Runtime — Agent Passport Tools
 *
 * Implements MCP tools for inspecting, verifying, and assessing threshold approvals
 * for Agent Passports (Ed25519 signatures, BLS12-381 aggregate signatures, and
 * Feldman VSS BLS12-381 DKG group signatures).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createPublicKey, verify } from "node:crypto";
import { bls12_381 } from "@noble/curves/bls12-381.js";

const bls = bls12_381.shortSignatures;

export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: Buffer;
  signingInput: string;
}

export function decodeJwt(token: string): DecodedJwt {
  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid passport JWT format: expected exactly 3 segments separated by dots.");
  }

  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  const signature = Buffer.from(parts[2], "base64url");
  const signingInput = `${parts[0]}.${parts[1]}`;

  return { header, payload, signature, signingInput };
}

export function registerPassportTools(server: McpServer): void {
  // ─── Tool: passport_inspect ───────────────────────────────────────────────
  server.tool(
    "passport_inspect",
    "Inspect a SkillOS Agent Passport JWT without cryptographic verification. Decodes header, claims, capabilities, rate limits, spend budgets, and threshold constraints.",
    {
      token: z.string().describe("The raw Agent Passport JWT token string."),
    },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "Inspect Passport" },
    async ({ token }) => {
      try {
        const { header, payload } = decodeJwt(token);
        const agent = (payload.agent ?? {}) as Record<string, unknown>;
        const constraints = (payload.constraints ?? {}) as Record<string, unknown>;
        const threshold = constraints.thresholdApproval as Record<string, unknown> | undefined;

        const summaryLines = [
          `# Agent Passport Inspection: ${payload.jti ?? "unknown-jti"}`,
          `- **Issuer:** \`${payload.iss ?? "N/A"}\``,
          `- **Subject:** \`${payload.sub ?? "N/A"}\``,
          `- **Audience:** \`${payload.aud ?? "N/A"}\``,
          `- **Expires:** ${payload.exp ? new Date(Number(payload.exp) * 1000).toISOString() : "Never"}`,
          `- **Algorithm:** \`${header.alg ?? "EdDSA"}\` (Key ID: \`${header.kid ?? "default"}\`)`,
          ``,
          `### Agent Identity`,
          `- **Name:** ${agent.name ?? "Unknown"}`,
          `- **Client ID:** \`${agent.clientId ?? "Unknown"}\``,
          `- **Version:** \`${agent.version ?? "1.0.0"}\``,
          `- **Platform:** \`${agent.platform ?? "generic"}\``,
          ``,
          `### Capabilities & Permissions`,
          ...(Array.isArray(payload.capabilities) && payload.capabilities.length > 0
            ? (payload.capabilities as string[]).map((c) => `- \`${c}\``)
            : ["- *(none declared)*"]),
          ``,
          `### Constraints & Guardrails`,
          `- **Rate Limit:** ${constraints.rateLimit ? JSON.stringify(constraints.rateLimit) : "unbounded"}`,
          `- **Max Spend:** ${constraints.maxSpend ? JSON.stringify(constraints.maxSpend) : "unbounded"}`,
          `- **Threshold Scheme:** ${threshold ? `\`${threshold.scheme}\` (${threshold.k}-of-${threshold.n})` : "none"}`,
        ];

        return {
          content: [{ type: "text", text: summaryLines.join("\n") }],
          structuredContent: {
            validFormat: true,
            header,
            payload,
          },
        };
      } catch (err) {
        return {
          content: [{
            type: "text",
            text: `❌ Passport inspection failed: ${err instanceof Error ? err.message : String(err)}`,
          }],
          isError: true,
        };
      }
    }
  );

  // ─── Tool: passport_verify ────────────────────────────────────────────────
  server.tool(
    "passport_verify",
    "Cryptographically verify a SkillOS Agent Passport JWT. Checks temporal validity (exp/nbf), audience, Ed25519 issuer signature, and optional BLS12-381 aggregate or Feldman VSS DKG group threshold signatures.",
    {
      token: z.string().describe("Agent Passport JWT token to verify."),
      public_key: z.string().optional().describe("Issuer Ed25519 public key (hex or base64) to verify issuer signature."),
      audience: z.string().optional().describe("Expected audience identifier."),
      bls_signature: z.string().optional().describe("Hex-encoded aggregate BLS12-381 signature (48 bytes)."),
      bls_signers: z.array(z.string()).optional().describe("Array of hex-encoded BLS signer public keys (96 bytes each)."),
      dkg_signature: z.string().optional().describe("Hex-encoded Feldman VSS DKG reconstructed group signature (48 bytes)."),
      dkg_group_public_key: z.string().optional().describe("Hex-encoded DKG master group public key (96 bytes)."),
      dkg_indices: z.array(z.number()).optional().describe("Array of 1-based participant indices who contributed shares."),
    },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "Verify Passport" },
    async ({
      token,
      public_key,
      audience,
      bls_signature,
      bls_signers,
      dkg_signature,
      dkg_group_public_key,
      dkg_indices,
    }) => {
      try {
        const { header, payload, signature, signingInput } = decodeJwt(token);
        const nowSec = Math.floor(Date.now() / 1000);

        // 1. Expiration check
        if (typeof payload.exp === "number" && nowSec >= payload.exp) {
          return {
            content: [{
              type: "text",
              text: `❌ Passport Expired: Expired at ${new Date(payload.exp * 1000).toISOString()} (current: ${new Date(nowSec * 1000).toISOString()}).`,
            }],
            isError: true,
            structuredContent: {
              valid: false,
              reason: "token_expired",
              exp: payload.exp,
              now: nowSec,
            },
          };
        }

        // 2. Not before check
        if (typeof payload.nbf === "number" && nowSec < payload.nbf) {
          return {
            content: [{
              type: "text",
              text: `❌ Passport Not Yet Valid: Active after ${new Date(payload.nbf * 1000).toISOString()}.`,
            }],
            isError: true,
            structuredContent: {
              valid: false,
              reason: "token_not_active",
              nbf: payload.nbf,
              now: nowSec,
            },
          };
        }

        // 3. Audience check
        if (audience && payload.aud !== audience) {
          return {
            content: [{
              type: "text",
              text: `❌ Audience Mismatch: Expected '${audience}', received '${payload.aud}'.`,
            }],
            isError: true,
            structuredContent: {
              valid: false,
              reason: "audience_mismatch",
              expected: audience,
              received: payload.aud,
            },
          };
        }

        // 4. Ed25519 Issuer Signature Verification
        let ed25519Verified: boolean | null = null;
        if (public_key) {
          try {
            let keyBuf: Buffer;
            if (/^[0-9a-fA-F]{64}$/.test(public_key.trim())) {
              keyBuf = Buffer.from(public_key.trim(), "hex");
            } else {
              keyBuf = Buffer.from(public_key.trim(), "base64");
            }

            const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
            const derKey = keyBuf.length === 32 ? Buffer.concat([spkiPrefix, keyBuf]) : keyBuf;
            const keyObj = createPublicKey({ key: derKey, format: "der", type: "spki" });

            ed25519Verified = verify(null, Buffer.from(signingInput, "utf8"), keyObj, signature);
            if (!ed25519Verified) {
              return {
                content: [{
                  type: "text",
                  text: `❌ Ed25519 Signature Invalid: Token signature does not match issuer public key.`,
                }],
                isError: true,
                structuredContent: {
                  valid: false,
                  reason: "invalid_issuer_signature",
                },
              };
            }
          } catch (keyErr) {
            return {
              content: [{
                type: "text",
                text: `❌ Public Key Error: ${keyErr instanceof Error ? keyErr.message : String(keyErr)}`,
              }],
              isError: true,
            };
          }
        }

        // 5. BLS Aggregate Signature Verification
        let blsVerified: boolean | null = null;
        if (bls_signature) {
          if (!bls_signers || bls_signers.length === 0) {
            return {
              content: [{
                type: "text",
                text: `❌ Missing BLS Signers: bls_signers public key array is required to verify aggregate BLS signature.`,
              }],
              isError: true,
            };
          }

          const sigBytes = Buffer.from(bls_signature.trim(), "hex");
          const hMsg = bls.hash(Buffer.from(signingInput, "utf8"));
          const rawKeys = bls_signers.map((pkHex) => Buffer.from(pkHex.trim(), "hex"));
          const aggPublicKey = bls.aggregatePublicKeys(rawKeys);

          blsVerified = bls.verify(sigBytes, hMsg, aggPublicKey.toBytes());
          if (!blsVerified) {
            return {
              content: [{
                type: "text",
                text: `❌ BLS Aggregate Signature Invalid: Cryptographic verification failed against ${bls_signers.length} signers.`,
              }],
              isError: true,
              structuredContent: {
                valid: false,
                reason: "invalid_bls_aggregate_signature",
              },
            };
          }
        }

        // 6. Feldman VSS BLS DKG Group Signature Verification
        let dkgVerified: boolean | null = null;
        if (dkg_signature) {
          if (!dkg_group_public_key) {
            return {
              content: [{
                type: "text",
                text: `❌ Missing DKG Group Public Key: dkg_group_public_key is required for O(1) group signature verification.`,
              }],
              isError: true,
            };
          }

          const sigBytes = Buffer.from(dkg_signature.trim(), "hex");
          const hMsg = bls.hash(Buffer.from(signingInput, "utf8"));
          const groupPkBytes = Buffer.from(dkg_group_public_key.trim(), "hex");

          dkgVerified = bls.verify(sigBytes, hMsg, groupPkBytes);
          if (!dkgVerified) {
            return {
              content: [{
                type: "text",
                text: `❌ BLS DKG Group Signature Invalid: Reconstructed group signature failed O(1) verification against master group public key.`,
              }],
              isError: true,
              structuredContent: {
                valid: false,
                reason: "invalid_dkg_group_signature",
              },
            };
          }
        }

        const report = [
          `# Agent Passport Verification: SUCCESS`,
          `- **Status:** ✅ Valid`,
          `- **Subject:** \`${payload.sub}\``,
          `- **Issuer:** \`${payload.iss}\``,
          `- **Audience Check:** ${audience ? `✅ Verified ('${audience}')` : "⚪ Skipped (no audience specified)"}`,
          `- **Temporal Check:** ✅ Valid until ${new Date(Number(payload.exp) * 1000).toISOString()}`,
          `- **Ed25519 Issuer Signature:** ${ed25519Verified !== null ? (ed25519Verified ? "✅ Verified" : "❌ Invalid") : "⚪ Unchecked (no public_key supplied)"}`,
          `- **BLS Aggregate Quorum:** ${blsVerified !== null ? (blsVerified ? `✅ Verified (${bls_signers?.length} signers)` : "❌ Invalid") : "⚪ Not applicable"}`,
          `- **BLS DKG Group Quorum:** ${dkgVerified !== null ? (dkgVerified ? `✅ Verified (O(1) against master PK, indices: [${dkg_indices?.join(", ") ?? "N/A"}])` : "❌ Invalid") : "⚪ Not applicable"}`,
        ];

        return {
          content: [{ type: "text", text: report.join("\n") }],
          structuredContent: {
            valid: true,
            subject: payload.sub,
            issuer: payload.iss,
            expiresAt: payload.exp,
            ed25519Verified,
            blsVerified,
            dkgVerified,
          },
        };
      } catch (err) {
        return {
          content: [{
            type: "text",
            text: `❌ Passport verification error: ${err instanceof Error ? err.message : String(err)}`,
          }],
          isError: true,
        };
      }
    }
  );

  // ─── Tool: passport_threshold_status ──────────────────────────────────────
  server.tool(
    "passport_threshold_status",
    "Evaluate whether an Agent Passport meets declared multi-agent quorum constraints (BLS aggregate or Feldman VSS DKG).",
    {
      token: z.string().describe("Agent Passport JWT token with thresholdApproval constraints."),
      scheme: z.enum(["bls12-381-aggregate", "bls12-381-dkg"]).optional().describe("Threshold scheme to evaluate."),
      signer_count: z.number().int().min(0).optional().describe("Number of participating agent signatures provided."),
    },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "Threshold Status" },
    async ({ token, scheme, signer_count }) => {
      try {
        const { payload } = decodeJwt(token);
        const constraints = (payload.constraints ?? {}) as Record<string, unknown>;
        const threshold = constraints.thresholdApproval as
          | { k: number; n: number; scheme: string; signers?: string[] }
          | undefined;

        if (!threshold) {
          return {
            content: [{
              type: "text",
              text: `ℹ️ Passport has no threshold approval constraints. Single-agent execution authorized.`,
            }],
            structuredContent: {
              hasThreshold: false,
              quorumRequired: false,
            },
          };
        }

        const requiredK = threshold.k;
        const totalN = threshold.n;
        const declaredScheme = threshold.scheme;
        const currentCount = signer_count ?? 0;
        const satisfied = currentCount >= requiredK;

        const lines = [
          `# Agent Passport Threshold Quorum Status`,
          `- **Required Quorum (k):** ${requiredK}`,
          `- **Total Eligible (n):** ${totalN}`,
          `- **Configured Scheme:** \`${declaredScheme}\``,
          `- **Supplied Signers:** ${currentCount}`,
          `- **Quorum Satisfied:** ${satisfied ? "✅ YES (Execution Authorized)" : `❌ NO (Requires ${requiredK - currentCount} more signers)`}`,
        ];

        return {
          content: [{ type: "text", text: lines.join("\n") }],
          structuredContent: {
            hasThreshold: true,
            requiredK,
            totalN,
            declaredScheme,
            currentCount,
            satisfied,
          },
        };
      } catch (err) {
        return {
          content: [{
            type: "text",
            text: `❌ Error checking threshold status: ${err instanceof Error ? err.message : String(err)}`,
          }],
          isError: true,
        };
      }
    }
  );
}
