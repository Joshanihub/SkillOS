import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  inspectPassportCommand,
  verifyPassportCommand,
  keygenPassportCommand,
  refreshEpochPassportCommand,
  reshareCommitteePassportCommand,
} from "./passport";

async function loadBls(): Promise<any> {
  const mod: any = await eval('import("@noble/curves/bls12-381.js")');
  return mod.bls12_381;
}

function createTestToken(payloadOverrides: Record<string, unknown> = {}, keypair?: { privateKey: Buffer; publicKey: Buffer }) {
  const kp = keypair ?? (() => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519", {
      privateKeyEncoding: { type: "pkcs8", format: "der" },
      publicKeyEncoding: { type: "spki", format: "der" },
    });
    return { privateKey: Buffer.from(privateKey), publicKey: Buffer.from(publicKey) };
  })();

  const header = { alg: "EdDSA", typ: "JWT", kid: "test_key" };
  const payload = {
    jti: "test-jti-123",
    iss: "skillos",
    sub: "agent-1",
    aud: "skillos:api",
    exp: Math.floor(Date.now() / 1000) + 3600,
    agent: {
      name: "Test Agent",
      clientId: "agent-01",
      version: "1.0.0",
      platform: "cli",
    },
    capabilities: ["fs.read", "cluster.inspect"],
    resources: ["repo:*"],
    constraints: {},
    ...payloadOverrides,
  };

  const headerB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;

  const sig = sign(null, Buffer.from(signingInput), {
    key: kp.privateKey,
    format: "der",
    type: "pkcs8",
  });
  const sigB64 = Buffer.from(sig).toString("base64url");

  return { token: `${signingInput}.${sigB64}`, publicKeyHex: kp.publicKey.toString("hex"), payload };
}

test("cli passport: inspectPassportCommand decodes token in json mode", () => {
  const { token, payload } = createTestToken();
  let captured = "";
  const origLog = console.log;
  console.log = (msg: string) => { captured += msg; };

  try {
    inspectPassportCommand(token, { json: true });
    const parsed = JSON.parse(captured);
    assert.equal(parsed.payload.jti, payload.jti);
    assert.equal(parsed.payload.agent.name, "Test Agent");
  } finally {
    console.log = origLog;
  }
});

test("cli passport: verifyPassportCommand verifies valid token with public key", async () => {
  const { token, publicKeyHex } = createTestToken();
  let captured = "";
  const origLog = console.log;
  console.log = (msg: string) => { captured += msg; };

  try {
    await verifyPassportCommand(token, { publicKey: publicKeyHex, audience: "skillos:api", json: true });
    const result = JSON.parse(captured);
    assert.equal(result.valid, true);
    assert.equal(result.checks.length, 3); // exp, aud, sig
  } finally {
    console.log = origLog;
  }
});

test("cli passport: verifyPassportCommand detects expired token", async () => {
  const { token, publicKeyHex } = createTestToken({ exp: Math.floor(Date.now() / 1000) - 300 });
  let captured = "";
  const origLog = console.log;
  console.log = (msg: string) => { captured += msg; };

  try {
    await verifyPassportCommand(token, { publicKey: publicKeyHex, json: true });
    const result = JSON.parse(captured);
    assert.equal(result.valid, false);
    const expCheck = result.checks.find((c: any) => c.name === "Expiration");
    assert.equal(expCheck.pass, false);
  } finally {
    console.log = origLog;
  }
});

test("cli passport: verifyPassportCommand verifies BLS12-381 aggregate signature", async () => {
  const bls12_381 = await loadBls();
  const bls = bls12_381.shortSignatures;

  const sk1 = bls12_381.utils.randomSecretKey();
  const pk1 = Buffer.from(bls.getPublicKey(sk1).toBytes()).toString("hex");

  const sk2 = bls12_381.utils.randomSecretKey();
  const pk2 = Buffer.from(bls.getPublicKey(sk2).toBytes()).toString("hex");

  const { token } = createTestToken({
    constraints: {
      thresholdApproval: {
        threshold: 2,
        scheme: "bls12-381",
        approverPublicKeys: [pk1, pk2],
      },
    },
  });

  const parts = token.split(".");
  const signingInput = `${parts[0]}.${parts[1]}`;
  const hMsg = bls.hash(Buffer.from(signingInput, "utf8"));

  const sig1 = bls.sign(hMsg, sk1);
  const sig2 = bls.sign(hMsg, sk2);
  const aggSig = bls.aggregateSignatures([sig1, sig2]);
  const aggSigHex = Buffer.from(aggSig.toBytes()).toString("hex");

  let captured = "";
  const origLog = console.log;
  console.log = (msg: string) => { captured += msg; };

  try {
    await verifyPassportCommand(token, {
      blsSig: aggSigHex,
      blsSigners: `${pk1},${pk2}`,
      json: true,
    });
    const result = JSON.parse(captured);
    assert.equal(result.valid, true);
    const blsCheck = result.checks.find((c: any) => c.name === "BLS12-381 Aggregate Quorum");
    assert.equal(blsCheck.pass, true);
  } finally {
    console.log = origLog;
  }
});

test("cli passport: keygenPassportCommand generates ed25519, bls, and dkg keys in json mode", async () => {
  let captured = "";
  const origLog = console.log;
  console.log = (msg: string) => { captured += msg; };

  try {
    await keygenPassportCommand("ed25519", { json: true });
    const ed = JSON.parse(captured);
    assert.equal(ed.scheme, "ed25519");
    assert.ok(ed.publicKey.length > 0);

    captured = "";
    await keygenPassportCommand("bls", { json: true });
    const blsRes = JSON.parse(captured);
    assert.equal(blsRes.scheme, "bls12-381");
    assert.equal(blsRes.publicKey.length, 192); // 96 bytes in hex

    captured = "";
    await keygenPassportCommand("dkg", { threshold: 2, total: 3, json: true });
    const dkg = JSON.parse(captured);
    assert.equal(dkg.scheme, "bls12-381-dkg");
    assert.equal(dkg.shares.length, 3);
  } finally {
    console.log = origLog;
  }
});

test("cli passport: refreshEpochPassportCommand rotates shares in json mode preserving master key", async () => {
  let captured = "";
  const origLog = console.log;
  console.log = (msg: string) => { captured += msg; };

  try {
    await refreshEpochPassportCommand({ threshold: 2, total: 3, epoch: 1, json: true });
    const res = JSON.parse(captured);
    assert.equal(res.scheme, "bls12-381-pss-refresh");
    assert.equal(res.oldEpoch, 1);
    assert.equal(res.newEpoch, 2);
    assert.equal(res.groupPublicKey.length, 192); // 96 bytes hex
    assert.equal(res.refreshedShares.length, 3);
  } finally {
    console.log = origLog;
  }
});

test("cli passport: reshareCommitteePassportCommand dynamically reshares swarm in json mode", async () => {
  let captured = "";
  const origLog = console.log;
  console.log = (msg: string) => { captured += msg; };

  try {
    await reshareCommitteePassportCommand({ oldThreshold: 2, newThreshold: 3, newTotal: 5, epoch: 1, json: true });
    const res = JSON.parse(captured);
    assert.equal(res.scheme, "bls12-381-dynamic-reshare");
    assert.equal(res.oldCommittee.threshold, 2);
    assert.equal(res.newCommittee.threshold, 3);
    assert.equal(res.newCommittee.totalParticipants, 5);
    assert.equal(res.groupPublicKey.length, 192);
    assert.equal(res.newShares.length, 5);
  } finally {
    console.log = origLog;
  }
});

