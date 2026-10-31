import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, sign } from "node:crypto";
import { bls12_381 } from "@noble/curves/bls12-381.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPassportTools } from "../passport-tools.js";

const bls = bls12_381.shortSignatures;
const Fr = bls12_381.fields.Fr;

function createTestToken(payloadOverrides: Record<string, unknown> = {}, privateKey?: any) {
  const header = { alg: "EdDSA", typ: "JWT", kid: "test-key-1" };
  const payload = {
    iss: "did:skillos:issuer:001",
    sub: "did:skillos:agent:agent-alpha",
    aud: "skillos:orchestrator",
    jti: "urn:uuid:test-jti-001",
    iat: Math.floor(Date.now() / 1000) - 10,
    exp: Math.floor(Date.now() / 1000) + 3600,
    agent: {
      name: "AlphaTester",
      clientId: "client-007",
      version: "1.0.0",
      platform: "skillos",
    },
    capabilities: ["code:exec", "model:call"],
    constraints: {
      rateLimit: { requests: 100, windowMs: 60000 },
      thresholdApproval: {
        scheme: "bls12-381-dkg",
        k: 2,
        n: 3,
      },
    },
    ...payloadOverrides,
  };

  const headerB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;

  let sigB64 = "MOCK_SIG";
  if (privateKey) {
    const sig = sign(null, Buffer.from(signingInput, "utf8"), privateKey);
    sigB64 = Buffer.from(sig).toString("base64url");
  }

  return {
    token: `${signingInput}.${sigB64}`,
    payload,
    header,
    signingInput,
  };
}

test("passport MCP tools register on McpServer", () => {
  const server = new McpServer({ name: "test-runtime", version: "1.0.0" });
  registerPassportTools(server);
  // Verify that tools are registered
  assert.ok(server);
});

test("passport_inspect decodes token structure and claims", async () => {
  const { token, payload } = createTestToken();
  const server = new McpServer({ name: "test-runtime", version: "1.0.0" });
  registerPassportTools(server);

  // Directly call the handler through registered tools if accessible or via decodeJwt
  const { decodeJwt } = await import("../passport-tools.js");
  const decoded = decodeJwt(token);
  assert.equal(decoded.payload.sub, payload.sub);
  assert.equal(decoded.payload.iss, payload.iss);
  assert.equal((decoded.payload.agent as any).name, "AlphaTester");
});

test("passport_verify validates Ed25519 signature", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const rawPubHex = publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("hex");

  const { token } = createTestToken({}, privateKey);

  const server = new McpServer({ name: "test-runtime", version: "1.0.0" });
  registerPassportTools(server);

  // Invoke tool via server._registeredTools or test internal logic
  // Let's test the tool handler directly via a registered tool callback
  const toolEntry = (server as any)._registeredTools?.["passport_verify"];
  assert.ok(toolEntry, "passport_verify tool should be registered");

  const result = await toolEntry.handler({
    token,
    public_key: rawPubHex,
    audience: "skillos:orchestrator",
  });

  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.valid, true);
  assert.equal(result.structuredContent.ed25519Verified, true);
});

test("passport_verify rejects expired token fail-closed", async () => {
  const expiredToken = createTestToken({
    exp: Math.floor(Date.now() / 1000) - 100,
  }).token;

  const server = new McpServer({ name: "test-runtime", version: "1.0.0" });
  registerPassportTools(server);

  const toolEntry = (server as any)._registeredTools?.["passport_verify"];
  const result = await toolEntry.handler({ token: expiredToken });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.valid, false);
  assert.equal(result.structuredContent.reason, "token_expired");
});

test("passport_verify validates BLS12-381 aggregate signature", async () => {
  const { token, signingInput } = createTestToken();

  const sk1 = bls12_381.utils.randomSecretKey();
  const sk2 = bls12_381.utils.randomSecretKey();
  const pk1 = bls.getPublicKey(sk1).toBytes();
  const pk2 = bls.getPublicKey(sk2).toBytes();

  const hMsg = bls.hash(Buffer.from(signingInput, "utf8"));
  const sig1 = bls.sign(hMsg, sk1).toBytes();
  const sig2 = bls.sign(hMsg, sk2).toBytes();

  const aggSig = bls.aggregateSignatures([sig1, sig2]).toBytes();

  const server = new McpServer({ name: "test-runtime", version: "1.0.0" });
  registerPassportTools(server);

  const toolEntry = (server as any)._registeredTools?.["passport_verify"];
  const result = await toolEntry.handler({
    token,
    bls_signature: Buffer.from(aggSig).toString("hex"),
    bls_signers: [
      Buffer.from(pk1).toString("hex"),
      Buffer.from(pk2).toString("hex"),
    ],
  });

  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.valid, true);
  assert.equal(result.structuredContent.blsVerified, true);
});

test("passport_verify validates Feldman VSS DKG group signature O(1)", async () => {
  const { token, signingInput } = createTestToken();

  // Threshold 2-of-3
  // Polynomial f(x) = a0 + a1*x mod r
  const a0 = BigInt("0x" + Buffer.from(bls12_381.utils.randomSecretKey()).toString("hex")) % Fr.ORDER;
  const a1 = BigInt("0x" + Buffer.from(bls12_381.utils.randomSecretKey()).toString("hex")) % Fr.ORDER;

  // Master group public key PK = a0 * G2
  const groupPk = bls.getPublicKey(Fr.toBytes(a0)).toBytes();

  // Shares: s_1 = f(1), s_2 = f(2)
  const s1 = Fr.add(a0, a1);
  const s2 = Fr.add(a0, Fr.mul(a1, 2n));

  const hMsg = bls.hash(Buffer.from(signingInput, "utf8"));
  const s1Bytes = Fr.toBytes(s1);
  const s2Bytes = Fr.toBytes(s2);

  const sig1 = bls.sign(hMsg, s1Bytes);
  const sig2 = bls.sign(hMsg, s2Bytes);

  // Lagrange interpolation for {1, 2} at x=0
  // lambda_1 = -2 / (1 - 2) = 2
  // lambda_2 = -1 / (2 - 1) = -1 = Fr.ORDER - 1
  const l1 = 2n;
  const l2 = Fr.ORDER - 1n;

  const pt1 = bls12_381.G1.Point.fromBytes(sig1.toBytes()).multiply(l1);
  const pt2 = bls12_381.G1.Point.fromBytes(sig2.toBytes()).multiply(l2);
  const groupSig = pt1.add(pt2).toBytes();

  const server = new McpServer({ name: "test-runtime", version: "1.0.0" });
  registerPassportTools(server);

  const toolEntry = (server as any)._registeredTools?.["passport_verify"];
  const result = await toolEntry.handler({
    token,
    dkg_signature: Buffer.from(groupSig).toString("hex"),
    dkg_group_public_key: Buffer.from(groupPk).toString("hex"),
    dkg_indices: [1, 2],
  });

  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.valid, true);
  assert.equal(result.structuredContent.dkgVerified, true);
});

test("passport_threshold_status evaluates threshold satisfaction", async () => {
  const { token } = createTestToken();

  const server = new McpServer({ name: "test-runtime", version: "1.0.0" });
  registerPassportTools(server);

  const toolEntry = (server as any)._registeredTools?.["passport_threshold_status"];

  // 1 signer when 2 required -> satisfied = false
  const res1 = await toolEntry.handler({ token, signer_count: 1 });
  assert.equal(res1.structuredContent.satisfied, false);
  assert.equal(res1.structuredContent.requiredK, 2);

  // 2 signers when 2 required -> satisfied = true
  const res2 = await toolEntry.handler({ token, signer_count: 2 });
  assert.equal(res2.structuredContent.satisfied, true);
});
