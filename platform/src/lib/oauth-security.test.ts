import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isOAuthClientAuthenticated,
  isRegisteredOAuthRedirectUriAllowed,
  isSafeOAuthRedirectUri,
  isValidS256CodeChallenge,
  parseOAuthClientCredentials,
  activeOAuthTokenUserWhere,
  areSupportedOAuthScopes,
  hashOAuthClientSecret,
  supportsOAuthGrant,
  verifyS256CodeVerifier,
} from "./oauth-security";

const RFC7636_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const RFC7636_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

test("PKCE S256 validates the RFC vector and rejects malformed or mismatched verifiers", () => {
  assert.equal(isValidS256CodeChallenge(RFC7636_CHALLENGE, "S256"), true);
  assert.equal(isValidS256CodeChallenge(RFC7636_CHALLENGE, "plain"), false);
  assert.equal(isValidS256CodeChallenge("short", "S256"), false);
  assert.equal(verifyS256CodeVerifier(RFC7636_VERIFIER, RFC7636_CHALLENGE), true);
  assert.equal(verifyS256CodeVerifier(`${RFC7636_VERIFIER}x`, RFC7636_CHALLENGE), false);
});

test("OAuth redirect URI schemes allow HTTPS, loopback HTTP, and native app schemes only", () => {
  assert.equal(isSafeOAuthRedirectUri("https://client.example/callback"), true);
  assert.equal(isSafeOAuthRedirectUri("http://localhost:51234/callback"), true);
  assert.equal(isSafeOAuthRedirectUri("http://127.0.0.1:51234/callback"), true);
  assert.equal(isSafeOAuthRedirectUri("http://attacker.example/callback"), false);
  assert.equal(isSafeOAuthRedirectUri("javascript://callback"), false);
  assert.equal(isSafeOAuthRedirectUri("ftp://client.example/callback"), false);
  assert.equal(isSafeOAuthRedirectUri("https://user:pass@client.example/callback"), false);
  assert.equal(isSafeOAuthRedirectUri(" https://client.example/callback"), false);
});

test("OAuth redirect matching is exact except for a registered loopback port", () => {
  const registered = JSON.stringify(["https://client.example/callback?source=app", "http://127.0.0.1:3000/callback"]);
  assert.equal(isRegisteredOAuthRedirectUriAllowed(registered, "https://client.example/callback?source=app"), true);
  assert.equal(isRegisteredOAuthRedirectUriAllowed(registered, "https://client.example/callback"), false);
  assert.equal(isRegisteredOAuthRedirectUriAllowed(registered, "http://127.0.0.1:49152/callback"), true);
  assert.equal(isRegisteredOAuthRedirectUriAllowed(registered, "http://localhost:49152/callback"), false);
  assert.equal(isRegisteredOAuthRedirectUriAllowed(registered, "http://127.0.0.1:49152/other"), false);
  assert.equal(isRegisteredOAuthRedirectUriAllowed(JSON.stringify(["javascript://callback"]), "javascript://callback"), false);
  assert.equal(isRegisteredOAuthRedirectUriAllowed("not-json", "https://client.example/callback"), false);
});

test("OAuth grant list parsing fails closed for malformed registrations", () => {
  assert.equal(supportsOAuthGrant('["authorization_code","refresh_token"]', "authorization_code"), true);
  assert.equal(supportsOAuthGrant('["authorization_code"]', "refresh_token"), false);
  assert.equal(supportsOAuthGrant("not-json", "authorization_code"), false);
});

test("OAuth client credentials support public clients and confidential client secrets", () => {
  const publicCredentials = parseOAuthClientCredentials({ authorization: null, clientId: "public-client", clientSecret: undefined });
  assert.equal(isOAuthClientAuthenticated("public-client", null, publicCredentials), true);
  assert.equal(isOAuthClientAuthenticated("public-client", null, { ...publicCredentials, clientSecret: "unexpected" }), false);

  const basic = Buffer.from("confidential-client:secret-value").toString("base64");
  const confidentialCredentials = parseOAuthClientCredentials({ authorization: `Basic ${basic}`, clientId: undefined, clientSecret: undefined });
  assert.equal(isOAuthClientAuthenticated("confidential-client", "secret-value", confidentialCredentials), true);
  assert.equal(isOAuthClientAuthenticated("confidential-client", "other-secret", confidentialCredentials), false);
  const hashedSecret = hashOAuthClientSecret("secret-value");
  assert.match(hashedSecret, /^sha256-v1\$/);
  assert.equal(isOAuthClientAuthenticated("confidential-client", hashedSecret, confidentialCredentials), true);
  assert.equal(isOAuthClientAuthenticated("confidential-client", hashOAuthClientSecret("other-secret"), confidentialCredentials), false);
  assert.equal(parseOAuthClientCredentials({
    authorization: `Basic ${basic}`,
    clientId: "confidential-client",
    clientSecret: "secret-value",
  }).malformed, true);
  assert.equal(parseOAuthClientCredentials({ authorization: "Bearer token", clientId: "x", clientSecret: undefined }).malformed, true);
});

test("OAuth scope validation permits only declared platform scopes", () => {
  assert.equal(areSupportedOAuthScopes("openid profile mcp:read"), true);
  assert.equal(areSupportedOAuthScopes("mcp:admin unknown:admin"), false);
  assert.equal(areSupportedOAuthScopes("   "), false);
});

test("active OAuth user query excludes an unexpired revoked token or grant family", () => {
  const now = new Date("2026-10-24T12:00:00.000Z");
  assert.deepEqual(activeOAuthTokenUserWhere({ userId: "user-1", jti: "token-1", familyId: "family-1", now }), {
    id: "user-1",
    oauthAccessTokenRevocations: {
      none: {
        expiresAt: { gt: now },
        OR: [{ jti: "token-1" }, { familyId: "family-1" }],
      },
    },
  });
  assert.deepEqual(activeOAuthTokenUserWhere({ userId: "user-1" }), { id: "user-1" });
});
