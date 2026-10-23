import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPair, signPayload } from "./crypto";
import { generateMLDSAKeyPair, signMLDSA } from "./pqc-signatures";
import {
  decapsulateSecret,
  decryptRatchetMessage,
  encapsulateSecret,
  encryptRatchetMessage,
  generateMLKEMKeyPair,
  initializeRatchetSession,
  type RatchetEncryptedMessage,
} from "./quantum-ratchet";

test("native ML-KEM-768 round-trips and rejects a mismatched key pair", async () => {
  const recipient = await generateMLKEMKeyPair();
  const otherRecipient = await generateMLKEMKeyPair();
  const encapsulated = await encapsulateSecret(recipient.publicKeyHex);

  assert.equal(encapsulated.keyFingerprint, recipient.keyFingerprint);
  assert.equal(encapsulated.sharedSecretHex.length, 64);
  assert.equal(
    await decapsulateSecret(encapsulated.ciphertextHex, recipient.privateKeyHex, recipient.publicKeyHex),
    encapsulated.sharedSecretHex,
  );
  await assert.rejects(
    decapsulateSecret(encapsulated.ciphertextHex, otherRecipient.privateKeyHex, recipient.publicKeyHex),
    /do not form a pair/,
  );
  await assert.rejects(encapsulateSecret("not-hex"), /hexadecimal/);
});

async function createRatchetMessage(): Promise<{
  state: ReturnType<typeof initializeRatchetSession>;
  message: RatchetEncryptedMessage;
  classicalPublicKeyHex: string;
  pqcPublicKeyHex: string;
  classicalPrivateKey: Uint8Array;
  pqcPrivateKeyHex: string;
}> {
  const recipient = await generateMLKEMKeyPair();
  const encapsulated = await encapsulateSecret(recipient.publicKeyHex);
  const sharedSecret = await decapsulateSecret(
    encapsulated.ciphertextHex,
    recipient.privateKeyHex,
    recipient.publicKeyHex,
  );
  const state = initializeRatchetSession({
    sessionId: "ratchet-test-session",
    localConsortiumId: "consortium-a",
    remoteConsortiumId: "consortium-b",
    sharedSecretHex: sharedSecret,
  });
  const classicalSigner = await generateKeyPair("ratchet-test-notary");
  const pqcSigner = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });
  const { encryptedMessage } = await encryptRatchetMessage({
    state,
    payload: JSON.stringify({ event: "test", count: 1 }),
    classicalSigner: {
      privateKey: classicalSigner.privateKey,
      publicKeyHex: Buffer.from(classicalSigner.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcSigner.privateKeyHex,
      publicKeyHex: pqcSigner.publicKeyHex,
    },
  });
  return {
    state,
    message: encryptedMessage,
    classicalPublicKeyHex: Buffer.from(classicalSigner.publicKey).toString("hex"),
    pqcPublicKeyHex: pqcSigner.publicKeyHex,
    classicalPrivateKey: classicalSigner.privateKey,
    pqcPrivateKeyHex: pqcSigner.privateKeyHex,
  };
}

test("ratchet requires pinned notaries and rejects authenticated tampering", async () => {
  const fixture = await createRatchetMessage();
  const trustedNotary = {
    classicalPublicKeyHex: fixture.classicalPublicKeyHex,
    pqcPublicKeyHex: fixture.pqcPublicKeyHex,
  };

  const result = await decryptRatchetMessage({
    state: fixture.state,
    encryptedMessage: fixture.message,
    trustedNotary,
  });
  assert.equal(result.attestationValid, true);
  assert.equal(result.nextState.epoch, 1);
  assert.equal(JSON.parse(result.plaintext).event, "test");

  const untrusted = await decryptRatchetMessage({
    state: fixture.state,
    encryptedMessage: fixture.message,
    trustedNotary: {
      classicalPublicKeyHex: Buffer.alloc(32).toString("hex"),
      pqcPublicKeyHex: fixture.pqcPublicKeyHex,
    },
  });
  assert.equal(untrusted.attestationValid, false);
  assert.equal(untrusted.nextState.epoch, fixture.state.epoch);
  assert.equal(untrusted.plaintext, "");

  const tampered = { ...fixture.message, macHex: Buffer.alloc(16).toString("hex") };
  const signedPayload = JSON.stringify([
    tampered.sessionId,
    tampered.epoch,
    tampered.nonceHex,
    tampered.ciphertextHex,
    tampered.macHex,
    tampered.senderFingerprint,
    tampered.timestamp,
  ]);
  const [classicalSignatureHex, pqcSignatureHex] = await Promise.all([
    signPayload(signedPayload, fixture.classicalPrivateKey),
    signMLDSA(signedPayload, fixture.pqcPrivateKeyHex, "ML-DSA-65"),
  ]);
  const authenticatedTamper = {
    ...tampered,
    notaryAttestation: {
      ...tampered.notaryAttestation,
      classicalSignatureHex,
      pqcSignatureHex,
    },
  };
  await assert.rejects(
    decryptRatchetMessage({ state: fixture.state, encryptedMessage: authenticatedTamper, trustedNotary }),
    /message authentication failed/,
  );
});

test("ratchet rejects replayed or out-of-order epochs", async () => {
  const fixture = await createRatchetMessage();
  await assert.rejects(
    decryptRatchetMessage({
      state: { ...fixture.state, epoch: 1 },
      encryptedMessage: fixture.message,
      trustedNotary: {
        classicalPublicKeyHex: fixture.classicalPublicKeyHex,
        pqcPublicKeyHex: fixture.pqcPublicKeyHex,
      },
    }),
    /epoch does not match/,
  );
});
