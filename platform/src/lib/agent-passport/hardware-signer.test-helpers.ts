/**
 * Software-generated proofs for parser and signature-verification tests.
 * These helpers do not contact a WebAuthn authenticator or Cloud HSM and do not
 * establish hardware backing. Production code must never import this module.
 */
import { webcrypto } from "node:crypto";
import { createWebAuthnChallenge, sha256, type TrusteeSignatureProof } from "./hardware-signer";

export async function createMockWebAuthnAssertion(params: {
  canonicalPayload: string;
  userPresent?: boolean;
  userVerified?: boolean;
  tamperChallenge?: boolean;
}): Promise<{ proof: TrusteeSignatureProof; privateKey: CryptoKey; publicKeyHex: string }> {
  const { canonicalPayload, userPresent = true, userVerified = true, tamperChallenge = false } = params;
  const keyPair = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  ) as CryptoKeyPair;
  const publicKeyHex = Buffer.from(await webcrypto.subtle.exportKey("raw", keyPair.publicKey)).toString("hex");
  const relyingPartyUrl = new URL(process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz");
  const clientDataObject = {
    type: "webauthn.get",
    challenge: tamperChallenge
      ? Buffer.from("corrupted-challenge-for-testing").toString("base64url")
      : createWebAuthnChallenge(canonicalPayload),
    origin: relyingPartyUrl.origin,
  };
  const clientDataJSON = Buffer.from(JSON.stringify(clientDataObject), "utf8").toString("base64url");
  const clientDataHash = sha256(Buffer.from(JSON.stringify(clientDataObject), "utf8"));
  const authData = Buffer.alloc(37);
  Buffer.from(sha256(relyingPartyUrl.hostname)).copy(authData, 0);
  authData[32] = (userPresent ? 0x01 : 0) | (userVerified ? 0x04 : 0);
  authData.writeUInt32BE(1, 33);
  const signedBytes = Buffer.concat([authData, Buffer.from(clientDataHash)]);
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, signedBytes,
  );

  return {
    proof: {
      signerType: "WEBAUTHN_FIDO2",
      signatureHex: Buffer.from(signature).toString("hex"),
      publicKeyHex,
      algorithm: "ES256",
      webAuthn: {
        clientDataJSON,
        authenticatorData: authData.toString("hex"),
        userPresent,
        userVerified,
      },
    },
    privateKey: keyPair.privateKey,
    publicKeyHex,
  };
}

export async function createMockCloudHSMSignature(params: {
  canonicalPayload: string;
  provider?: "AWS_KMS" | "AZURE_KEYVAULT" | "GCP_KMS";
  keyArn: string;
}): Promise<{ proof: TrusteeSignatureProof; publicKeyHex: string }> {
  const keyPair = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  ) as CryptoKeyPair;
  const publicKeyHex = Buffer.from(await webcrypto.subtle.exportKey("raw", keyPair.publicKey)).toString("hex");
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keyPair.privateKey,
    Buffer.from(params.canonicalPayload, "utf8"),
  );
  return {
    proof: {
      signerType: "CLOUD_HSM",
      signatureHex: Buffer.from(signature).toString("hex"),
      publicKeyHex,
      algorithm: "ES256",
      hsm: {
        provider: params.provider ?? "AWS_KMS",
        keyArn: params.keyArn,
      },
    },
    publicKeyHex,
  };
}
