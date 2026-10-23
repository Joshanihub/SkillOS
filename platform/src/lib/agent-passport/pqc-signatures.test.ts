import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateHybridKeyPair,
  generateMLDSAKeyPair,
  signHybridPayload,
  signMLDSA,
  verifyHybridSignatureProof,
  verifyMLDSA,
} from './pqc-signatures';

test('native ML-DSA keypairs sign and reject modified messages for every parameter set', async () => {
  for (const algorithm of ['ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87'] as const) {
    const keyPair = await generateMLDSAKeyPair({ algorithm });
    const signature = await signMLDSA('accountable execution', keyPair.privateKeyHex, algorithm);

    assert.equal(await verifyMLDSA('accountable execution', signature, keyPair.publicKeyHex, algorithm), true);
    assert.equal(await verifyMLDSA('modified execution', signature, keyPair.publicKeyHex, algorithm), false);
    assert.equal(await verifyMLDSA('accountable execution', signature, keyPair.publicKeyHex, 'ML-DSA-44' === algorithm ? 'ML-DSA-65' : 'ML-DSA-44'), false);
  }
});

test('hybrid Ed25519 and ECDSA schemes use matching classical algorithms and real ML-DSA', async () => {
  for (const hybridScheme of ['HYBRID_ED25519_MLDSA44', 'HYBRID_ECDSA_MLDSA65', 'HYBRID_ED25519_MLDSA87'] as const) {
    const hybridKeyPair = await generateHybridKeyPair({ hybridScheme });
    const proof = await signHybridPayload({ payload: 'hybrid proof payload', hybridKeyPair });
    const verification = await verifyHybridSignatureProof({ payload: 'hybrid proof payload', proof });

    assert.equal(proof.metadata?.dualVerified, false, 'signing alone is not verification');
    assert.equal(verification.valid, true);
    assert.equal(verification.classicalValid, true);
    assert.equal(verification.pqcValid, true);
  }
});

test('unsupported deterministic key generation and legacy simulated keys fail closed', async () => {
  await assert.rejects(
    generateMLDSAKeyPair({ seedHex: '01'.repeat(32) }),
    /Deterministic ML-DSA key generation is not supported/,
  );
  assert.equal(await verifyMLDSA('payload', '00', 'ab'.repeat(1952)), false);
});
