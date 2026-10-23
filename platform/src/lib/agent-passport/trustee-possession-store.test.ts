import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import {
  createTrusteePossessionChallenge,
  verifyAndActivateTrustee,
} from "./consortium-registry-store";

interface FakeTrustee {
  consortiumId: string;
  did: string;
  name: string;
  role: string;
  publicKeyHex: string;
  status: string;
  expiresAt: bigint;
}

function createTransactionalTrusteeStore(seed: FakeTrustee) {
  let state = {
    trustees: new Map([[`${seed.consortiumId}:${seed.did}`, structuredClone(seed)]]),
    challenges: new Map<string, Record<string, any>>(),
  };
  let transactionQueue = Promise.resolve();

  const database = {
    $transaction: (callback: (transaction: any) => Promise<unknown>) => {
      const transactionRun = transactionQueue.then(async () => {
        const staged = {
          trustees: new Map(Array.from(state.trustees, ([key, value]) => [key, structuredClone(value)])),
          challenges: new Map(Array.from(state.challenges, ([key, value]) => [key, structuredClone(value)])),
        };
        const transaction = {
          consortiumTrustee: {
            findUnique: async ({ where }: any) => structuredClone(staged.trustees.get(`${where.consortiumId_did.consortiumId}:${where.consortiumId_did.did}`) ?? null),
            updateMany: async ({ where, data }: any) => {
              const key = `${where.consortiumId}:${where.did}`;
              const trustee = staged.trustees.get(key);
              if (!trustee || trustee.status !== where.status || trustee.publicKeyHex !== where.publicKeyHex || trustee.expiresAt <= where.expiresAt.gt) return { count: 0 };
              Object.assign(trustee, data);
              return { count: 1 };
            },
          },
          consortiumTrusteeChallenge: {
            findUnique: async ({ where }: any) => structuredClone(staged.challenges.get(where.id) ?? null),
            deleteMany: async ({ where }: any) => {
              for (const [id, challenge] of staged.challenges) {
                if (challenge.consortiumId === where.consortiumId && challenge.did === where.did && challenge.consumedAt === where.consumedAt) {
                  staged.challenges.delete(id);
                }
              }
              return { count: 0 };
            },
            create: async ({ data }: any) => {
              staged.challenges.set(data.id, structuredClone({ consumedAt: null, ...data }));
              return data;
            },
            updateMany: async ({ where, data }: any) => {
              const challenge = staged.challenges.get(where.id);
              if (
                !challenge || challenge.consumedAt !== where.consumedAt ||
                challenge.expiresAt <= where.expiresAt.gt || challenge.nonceHash !== where.nonceHash
              ) return { count: 0 };
              Object.assign(challenge, data);
              return { count: 1 };
            },
          },
        };
        const result = await callback(transaction);
        state = staged;
        return result;
      });
      transactionQueue = transactionRun.then(() => undefined, () => undefined);
      return transactionRun;
    },
  };

  return {
    database: database as never,
    readTrustee: () => state.trustees.get(`${seed.consortiumId}:${seed.did}`),
    readChallenges: () => Array.from(state.challenges.values()),
  };
}

function buildFixture() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const did = "did:web:example.test:trustee-1";
  const consortiumId = "consortium-test";
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const store = createTransactionalTrusteeStore({
    consortiumId,
    did,
    name: "Test Trustee",
    role: "Auditor",
    publicKeyHex: publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex"),
    status: "PENDING_VERIFICATION",
    expiresAt,
  });
  return { ...store, privateKey, did, consortiumId };
}

test("challenge issuance persists only a hash and accepts only pending, unexpired trustees", async () => {
  const fixture = buildFixture();
  const challenge = await createTrusteePossessionChallenge({ consortiumId: fixture.consortiumId, did: fixture.did }, fixture.database);
  const [stored] = fixture.readChallenges();

  assert.equal(challenge.nonce.length, 64);
  assert.equal(stored.nonceHash.length, 64);
  assert.equal("nonce" in stored, false);
  assert.equal(stored.keyFingerprint.length, 64);
  assert.equal(fixture.readTrustee()?.status, "PENDING_VERIFICATION");
});

test("invalid nonce or signature leaves a trustee pending; a valid proof activates it once", async () => {
  const fixture = buildFixture();
  const challenge = await createTrusteePossessionChallenge({ consortiumId: fixture.consortiumId, did: fixture.did }, fixture.database);
  const signatureHex = sign(null, Buffer.from(challenge.message), fixture.privateKey).toString("hex");

  await assert.rejects(
    verifyAndActivateTrustee({ ...fixture, challengeId: challenge.id, nonce: "00".repeat(32), signatureHex }, fixture.database),
    /TRUSTEE_CHALLENGE_NONCE_INVALID/
  );
  await assert.rejects(
    verifyAndActivateTrustee({ ...fixture, challengeId: challenge.id, nonce: challenge.nonce, signatureHex: "00".repeat(64) }, fixture.database),
    /TRUSTEE_SIGNATURE_INVALID/
  );
  assert.equal(fixture.readTrustee()?.status, "PENDING_VERIFICATION");

  await verifyAndActivateTrustee({ ...fixture, challengeId: challenge.id, nonce: challenge.nonce, signatureHex }, fixture.database);
  assert.equal(fixture.readTrustee()?.status, "ACTIVE");
  await assert.rejects(
    verifyAndActivateTrustee({ ...fixture, challengeId: challenge.id, nonce: challenge.nonce, signatureHex }, fixture.database),
    /TRUSTEE_CHALLENGE_ALREADY_USED/
  );
});

test("concurrent reuse of one possession proof activates at most once", async () => {
  const fixture = buildFixture();
  const challenge = await createTrusteePossessionChallenge({ consortiumId: fixture.consortiumId, did: fixture.did }, fixture.database);
  const signatureHex = sign(null, Buffer.from(challenge.message), fixture.privateKey).toString("hex");
  const proof = { consortiumId: fixture.consortiumId, did: fixture.did, challengeId: challenge.id, nonce: challenge.nonce, signatureHex };

  const results = await Promise.allSettled([
    verifyAndActivateTrustee(proof, fixture.database),
    verifyAndActivateTrustee(proof, fixture.database),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  assert.equal(fixture.readTrustee()?.status, "ACTIVE");
});
