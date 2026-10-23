# Agent Passport & Evidence Gateway Interoperability Specification
**Version:** 1.0.0  
**Status:** DRAFT — current implementation does not provide all guarantees described below
**Published:** 2026-10-13  
**Maintainer:** SkillOS Labs Inc Architecture Group  
**Compatibility:** RFC 7519 (JWT), RFC 8693 (OAuth Token Exchange), RFC 8032 (Ed25519)

---

## 1. Abstract

This document is a proposed interoperability design, not a verified conformance claim. Current SkillOS code implements only selected passport and receipt paths. In particular, receipt signatures cover recorded fields but do not independently prove that an external action occurred or establish signer identity from an untrusted key bundle.

Conforming systems that implement this specification can achieve **"SkillOS Compatible"** status, verified via automated conformance test suites rather than proprietary certifications.

---

## 2. Core Architectural Model

The governance plane separates authority into three discrete, auditable boundaries:

```
[Agent Runtime / Client]
         │
         │ 1. Present Agent Passport (RFC 7519 / Ed25519)
         ▼
[Policy Engine / Gateway] ─── Evaluates ───► [Manifest v2 / Policy Bundle]
         │
         │ 2. Issues Scoped Grant (ALLOW / REQUIRE_APPROVAL)
         ▼
[Capability Adapter / Tool]
         │
         │ 3. Executes within explicit resource constraints
         ▼
[Evidence Gateway] ─── Emits ───► [Signed Evidence Receipt]
```

### Trust & Adversarial Invariants
1. **Never Boolean Authorization:** Authorization responses are strictly quad-state (`ALLOW`, `DENY`, `REQUIRE_APPROVAL`, `INCONCLUSIVE`). Binary `true/false` flags are rejected to prevent unmodeled degraded states.
2. **Fail-Closed Default:** Any parse failure, signature expiration, unknown algorithm, or offline gateway error evaluates strictly to `DENY` or `INCONCLUSIVE`.
3. **Monotonic Scope Attenuation:** In delegation chains, child passports cannot grant capabilities absent from the parent passport ($C_{child} \subseteq C_{parent}$).
4. **Audience Binding:** Execution grants and delegated tokens MUST be explicitly bound to the downstream receiving service (`aud` claim). Re-use across boundaries is a confused-deputy violation.
5. **No Secrets in Receipts:** Evidence receipts record content hashes (SHA-256) and semantic metadata, never cleartext secrets, keys, or bearer tokens.

---

## 3. Agent Passport Specification (v1.0)

An **Agent Passport** is a compact JSON Web Signature (JWS) signed with Ed25519 (`EdDSA`), asserting identity, permitted capability scope, and operational boundaries.

### 3.1 Claims Schema

```json
{
  "iss": "skillos:org:labs-inc",
  "sub": "usr_948fbc21a4",
  "aud": "skillos-platform",
  "jti": "pass_01h8x4a9k2m1n8",
  "iat": 1791850200,
  "nbf": 1791850200,
  "exp": 1791853800,
  "agent": {
    "id": "agent_code_reviewer_v2",
    "name": "Code Review Agent",
    "platform": "cursor",
    "version": "2.4.1"
  },
  "purpose": "PR security scan and architecture linting",
  "capabilities": [
    "repository.read",
    "evaluation.run"
  ],
  "resources": [
    "repository:Joshanihub/SkillOS"
  ],
  "constraints": {
    "maxDurationMs": 120000,
    "maxCostUsd": 0.50,
    "maxDelegationDepth": 2,
    "allowedModelProviders": ["anthropic", "openai", "google"],
    "requireHumanApprovalFor": ["repository.write", "deployment.trigger"],
    "networkIsolation": true
  },
  "policy": {
    "name": "standard-code-review-policy",
    "version": "1.0.0",
    "policyHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  },
  "delegationDepth": 0,
  "parentPassportId": null
}
```

### 3.2 Standard Claims Definitions

| Claim | Type | Required | Description |
|---|---|---|---|
| `iss` | string | Yes | Organization or authority issuing the passport. |
| `sub` | string | Yes | Accountable human principal or root service identity. |
| `aud` | string | Yes | Audience restriction for passport validity. |
| `jti` | string | Yes | Globally unique token identifier (entropy $\ge 128$ bits). |
| `iat` | number | Yes | Unix epoch timestamp of issuance. |
| `exp` | number | Yes | Expiration timestamp (maximum lifetime: 24 hours). |
| `nbf` | number | No | Not-before timestamp. |
| `agent` | object | Yes | Agent runtime identifier, name, platform, and version. |
| `purpose` | string | Yes | Human-intelligible task or delegation objective. |
| `capabilities` | string[] | Yes | Array of permitted capability strings (dot-separated). |
| `resources` | string[] | Yes | Array of target resource patterns (prefix-matched). |
| `constraints` | object | Yes | Quantitative operational boundaries and cost caps. |
| `policy` | object | Yes | Policy bundle identifier and content hash. |

---

## 4. RFC 8693 Delegated Authentication Bridge

For downstream service access, external agents exchange an Agent Passport for an audience-bound ID token using standard **RFC 8693 (OAuth 2.0 Token Exchange)**.

### 4.1 Request Protocol

- **Endpoint:** `POST /api/oauth/delegate`
- **Content-Type:** `application/x-www-form-urlencoded`

```http
POST /api/oauth/delegate HTTP/1.1
Host: platform.skillos.app
Content-Type: application/x-www-form-urlencoded

grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Atoken-exchange
&client_id=mcp-client-claude-desktop
&subject_token=eyJhbGciOiJFZERTQSI...
&subject_token_type=urn%3Aietf%3Aparams%3Aoauth%3Atoken-type%3Ajwt
&audience=https%3A%2F%2Fapi.github.com
&scope=repository.read
```

### 4.2 Security Processing Rules
1. **Grant Type Validation:** Must strictly equal `urn:ietf:params:oauth:grant-type:token-exchange`.
2. **Audience Check:** Target `audience` is mandatory. Wildcards (`*`) are rejected.
3. **Scope Attenuation:** `scope` requested must be a subset of the passport's `capabilities`. Any expansion returns `400 invalid_scope`.
4. **Replay Defense:** The gateway records exchange nonces with single-use semantics.
5. **Token Issuance:** Response returns an RFC 8693 response with `token_type=Bearer`, `issued_token_type=urn:ietf:params:oauth:token-type:id_token`, and a maximum expiration of 300 seconds (5 minutes).

---

## 5. Policy Decision Contract

### 5.1 Authorization Request

```json
{
  "passportToken": "eyJhbGciOiJFZERTQSI...",
  "capability": "repository.read",
  "resource": "repository:Joshanihub/SkillOS",
  "intent": "Read PR diff to check conformance",
  "context": {
    "prNumber": 42,
    "action": "pull_request.review"
  }
}
```

### 5.2 Authorization Response

```json
{
  "decision": "ALLOW",
  "decisionId": "dec_8f1a23c0b1",
  "reason": "Capability granted by standard-code-review-policy and within resource bounds",
  "policy": {
    "name": "standard-code-review-policy",
    "version": "1.0.0",
    "hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  },
  "grant": {
    "grantId": "grnt_09c314a51e",
    "grantType": "SINGLE_USE",
    "expiresAt": "2026-10-13T00:35:00.000Z",
    "signature": "3a01f82c...hex"
  }
}
```

---

## 6. Evidence Receipt Specification

Only paths that call the receipt collector create a database receipt. Database rows are not immutable. The Ed25519 signature detects changes to signed fields when checked against a public key that the verifier trusts independently.

### 6.1 Receipt Schema

```json
{
  "receiptId": "rcpt_98124bca81",
  "decisionId": "dec_8f1a23c0b1",
  "passportId": "pass_01h8x4a9k2m1n8",
  "policyHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "capability": "repository.read",
  "resource": "repository:Joshanihub/SkillOS",
  "requestFingerprint": "8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918",
  "requestMethod": "GET",
  "requestPath": "/repos/Joshanihub/SkillOS/pulls/42",
  "modelId": "claude-3-7-sonnet-20250219",
  "modelProvider": "anthropic",
  "modelConfigHash": "9f83c24abc...",
  "resultArtifactHash": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  "resultSize": 4512,
  "outcome": "COMPLETED",
  "outcomeReason": "File tree read successfully",
  "errorCode": null,
  "costCurrency": "USD",
  "costAmount": "0.0042",
  "startedAt": "2026-10-13T00:30:00.000Z",
  "completedAt": "2026-10-13T00:30:01.450Z",
  "durationMs": 1450,
  "signingKeyId": "key_ed25519_2026a",
  "recordSource": "SERVER_SIDE_ADAPTER_ASSERTION",
  "recordedByUserId": null,
  "signature": "b92476ae01fc93..."
}
```

### 6.2 Offline Verification Algorithm
The current implementation serializes an ordered JSON array with version tag `skillos.evidence-receipt.v1`, key ID, record source, submitter ID, and every exported receipt field except the database-local row ID and signature. It verifies the Ed25519 signature over the UTF-8 bytes of that array; it does not pre-hash the payload.

The public verification endpoint reports `signatureValid`, not an overall authenticity verdict. Offline verification uses the key supplied with the request, so the verifier must pin that key through a separate trusted channel. Online verification uses the key associated with the database row and is not an independent trust anchor. `AUTHENTICATED_USER_ASSERTION` means the account submitted an outcome claim; it does not mean SkillOS observed the external action. Existing SHA-256-shaped legacy signatures do not pass Ed25519 verification.

The current key-management implementation stores private key bytes directly in the application database. Until private-key custody moves to a separately protected signing service or KMS and public keys are independently anchored, this implementation must not be described as resistant to a database operator or as providing independent signer attestation.

---

## 7. Skill Manifest v2 Specification

Skills in the SkillOS ecosystem ship as dual-artifact packages:
1. **Prose SDS (`.md`):** Human-readable instructions, domain taxonomies, and behavioral contracts.
2. **Manifest v2 (`.manifest.yaml`):** Machine-enforceable policy declarations, capability boundaries, and sandbox definitions.

```yaml
schemaVersion: "2.0.0"
skillName: "model_intelligence"
version: "1.0.0"
displayName: "Model Intelligence & Reasoning Architect"
tier: 1
domain: "ai_engineering"
capabilities:
  required:
    - "repository.read"
    - "evaluation.run"
  optional:
    - "benchmarking.external"
constraints:
  networkAccess: "restricted"
  timeoutMs: 60000
  allowedFileExtensions: [".md", ".json", ".ts", ".py"]
policyBundle: "standard-code-review-policy"
conformance:
  minPassRate: 0.95
  acceptanceSuite: "suites/model_intelligence_v1.json"
```

---

## 8. Conformance & Compatibility Program

### 8.1 Status Definitions
- `VERIFIED`: Passed automated end-to-end conformance test suite in production or CI within 24 hours.
- `PARTIAL`: Capabilities implemented but missing cryptographic receipt generation or runtime constraint enforcement.
- `UNAVAILABLE`: Capability declared but adapter is unverified or failing automated checks.

### 8.2 Badge & Matrix Endpoints
- Matrix: `GET /api/conformance/matrix`
- Badge: `GET /api/conformance/badge/{tool}` (Shields.io endpoint schema)
