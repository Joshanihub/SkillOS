# @skillos/agent-passport

[![npm version](https://img.shields.io/npm/v/@skillos/agent-passport?color=blue&label=npm)](https://www.npmjs.com/package/@skillos/agent-passport)
[![License](https://img.shields.io/badge/license-Apache--2.0-green)](LICENSE)
[![SkillOS MCP server](https://mcprush.com/badge/skillos-mcp/card.svg)](https://mcprush.com/to/skillos-mcp?ref=badge)

> Capability-based agent authorization with verifiable evidence receipts, BLS12-381 threshold cosigning, and dealerless Pedersen DKG — all fully offline-verifiable.

---

## Why

AI agents need more than API keys. They need:

- **Scoped capabilities** — *what* an agent can do, not just *who* it is
- **Threshold approval** — high-risk actions require multi-agent consensus
- **Verifiable evidence** — every decision leaves a cryptographically-signed receipt
- **Zero-trust key generation** — no single coordinator ever holds the master secret

`@skillos/agent-passport` delivers all four in ~50 kB, with no server round-trips required for verification.

---

## Install

```bash
npm install @skillos/agent-passport
```

---

## Quick Start

### 1 — Issue a Passport

```typescript
import { AgentPassportClient } from '@skillos/agent-passport';

const client = new AgentPassportClient();

const { token } = await client.issuePassport({
  agent: { name: 'Code Reviewer', clientId: 'agent-cr-01', version: '1.0.0', platform: 'cursor' },
  purpose: 'Review and merge PRs for project alpha',
  capabilities: ['repository.read', 'repository.write'],
  resources: ['repository:acme/alpha'],
  ttlSeconds: 3600,
});
```

### 2 — Verify Offline

```typescript
import { verifyPassportLocally } from '@skillos/agent-passport';

const result = await verifyPassportLocally(token, {
  publicKey: client.ensureSigningKey().publicKey,
});

console.log(result.valid, result.claims?.capabilities);
```

### 3 — Evaluate a Decision

```typescript
const client2 = new AgentPassportClient({ token });
const decision = await client2.evaluateDecision({
  capability: 'repository.write',
  resource: 'repository:acme/alpha',
  intent: 'Merge PR #42 after review',
});
// { decision: 'ALLOW' | 'DENY' | 'REQUIRE_APPROVAL' | 'INCONCLUSIVE' }
```

---

## BLS12-381 Aggregate Threshold Cosigning

Multiple agents each sign the token; a single 48-byte aggregate signature is verified in one pairing check.

```typescript
import { BlsThresholdQuorumBuilder, generateBlsKeyPair } from '@skillos/agent-passport';

const agent1 = await generateBlsKeyPair();
const agent2 = await generateBlsKeyPair();
const agent3 = await generateBlsKeyPair();

// Issue passport requiring 2-of-3 BLS aggregate approval
const { token } = await client.issuePassport({
  ...params,
  constraints: {
    thresholdApproval: {
      threshold: 2,
      scheme: 'bls12-381',
      approverPublicKeys: [agent1.publicKeyHex, agent2.publicKeyHex, agent3.publicKeyHex],
    },
  },
});

// Agents cosign
const builder = new BlsThresholdQuorumBuilder(token, 2, [agent1.publicKeyHex, agent2.publicKeyHex, agent3.publicKeyHex]);
await builder.cosign(agent1.secretKeyHex);
await builder.cosign(agent2.secretKeyHex);

const { aggregateSignatureHex } = builder.buildAggregate();

// Verify offline — O(1) pairing check
const result = await verifyPassportLocally(token, {
  publicKey: issuerPubKey,
  blsAggregateSignature: { aggregateSignatureHex, signerPublicKeyHexes: [...] },
});
```

---

## Feldman VSS — Dealer-Based Threshold DKG

A trusted dealer generates a polynomial and distributes shares to participants.

```typescript
import { generateThresholdKeyPackage, BlsDkgQuorumBuilder } from '@skillos/agent-passport';

// 2-of-4 threshold
const pkg = generateThresholdKeyPackage(2, 4, 'governance-gate-v1');

const { token } = await client.issuePassport({
  ...params,
  constraints: {
    thresholdApproval: {
      threshold: 2,
      scheme: 'bls12-381-dkg',
      approverPublicKeys: [pkg.groupPublicKeyHex],
    },
  },
});

const builder = client.createDkgQuorumBuilder(token, 2, pkg.groupPublicKeyHex);
builder.cosign(pkg.shares[0]); // participant 1
builder.cosign(pkg.shares[2]); // participant 3

const envelope = builder.buildEnvelope();
// envelope.groupSignature — constant 48 bytes
```

---

## Pedersen DKG — Dealerless Threshold (Zero-Trust Swarms)

No coordinator. No trusted dealer. The master group secret scalar **never exists** on any single machine.

Each participant $k$ independently generates a random polynomial $f_k(x)$ and broadcasts commitments $C_{kj} = a_{kj} \cdot G_2$. Each agent's final share is the sum of sub-shares from all other participants: $s_i = \sum_{k=1}^{n} f_k(i) \bmod r$.

```typescript
import { AgentPassportClient, PedersenDkgQuorumBuilder } from '@skillos/agent-passport';

// Simulate a full 3-of-5 dealerless ceremony
const ceremony = AgentPassportClient.runPedersenDkgCeremony(3, 5);
// ceremony.groupPublicKeyHex — 96-byte G2 point: sum of all C_{k0}
// ceremony.participantShares  — distribute securely to each participant

const { token } = await client.issuePassport({
  ...params,
  constraints: {
    thresholdApproval: {
      threshold: 3,
      scheme: 'bls12-381-pedersen-dkg',
      approverPublicKeys: [ceremony.groupPublicKeyHex],
    },
  },
});

// Participants cosign using their Lagrange-reconstructed share
const builder = client.createPedersenDkgQuorumBuilder(token, 3, ceremony.groupPublicKeyHex);
builder.addPartialSignature(ceremony.participantShares[0]);
builder.addPartialSignature(ceremony.participantShares[1]);
builder.addPartialSignature(ceremony.participantShares[2]);

const envelope = builder.buildEnvelope();

// Constant O(1) pairing check — no master secret ever materialised
const result = await verifyPassportLocally(token, {
  publicKey: issuerPubKey,
  groupThresholdEnvelope: envelope,
});
```

### Security Guarantee

| Property | Feldman VSS (dealer) | Pedersen DKG (dealerless) |
|----------|---------------------|--------------------------|
| Master secret materialises | ✅ At dealer | ❌ Never |
| Trust assumption | Dealer honest | None (cryptographic) |
| Collusion resistance | $t-1$ out of $n$ | $t-1$ out of $n$ |
| Group signature size | 48 bytes (constant) | 48 bytes (constant) |
| Verification cost | $O(1)$ pairing | $O(1)$ pairing |

---

## Revocation

```typescript
import { RevocationAccumulator } from '@skillos/agent-passport';

const acc = new RevocationAccumulator();
const { root, witness } = acc.add('agent-passport-id-001');

// Verify in O(log N) without downloading the full list
const check = await verifyPassportLocally(token, {
  publicKey: issuerPubKey,
  trustedAccumulatorRoot: root,
  revocationWitness: witness,
});
```

---

## Provider Adapters

Wrap any AI provider to auto-enforce passport constraints on every call:

```typescript
import { AnthropicPassportAdapter } from '@skillos/agent-passport/providers/anthropic';
import Anthropic from '@anthropic-ai/sdk';

const sdk = new Anthropic();
const adapter = new AnthropicPassportAdapter(sdk, {
  passportToken: token,
  issuerPublicKey: issuerPubKey,
  allowedModels: ['claude-opus-4-5'],
});

// Throws if passport expired, capability denied, or threshold not met
const response = await adapter.createMessage({ model: 'claude-opus-4-5', ... });
```

Adapters available: `github`, `anthropic`, `openai`.

---

## MCP Integration

The SkillOS MCP server exposes `passport_keygen` and `passport_dkg_ceremony` tools that run key generation server-side via BLS12-381, with no private key storage:

```
npx skillos-cli passport keygen --type pedersen-dkg --threshold 2 --total 4 --json
```

---

## API

| Export | Description |
|--------|-------------|
| `AgentPassportClient` | Issue passports, evaluate decisions, build quorums |
| `verifyPassportLocally` | Offline JWT + threshold + revocation verification |
| `evaluateDecisionLocally` | Offline quad-state ALLOW/DENY/REQUIRE_APPROVAL/INCONCLUSIVE |
| `generateBlsKeyPair` | Generate BLS12-381 keypair |
| `BlsThresholdQuorumBuilder` | Accumulate aggregate BLS signatures |
| `generateThresholdKeyPackage` | Generate Feldman VSS t-of-n key package (dealer) |
| `BlsDkgQuorumBuilder` | Accumulate DKG group shares into constant 48-byte signature |
| `AgentPassportClient.runPedersenDkgCeremony` | Simulate dealerless Pedersen DKG ceremony |
| `PedersenDkgQuorumBuilder` | Accumulate Pedersen DKG partial signatures |
| `RevocationAccumulator` | Sparse Merkle accumulator for O(log N) revocation |
| `checkMonotonicAttenuation` | Enforce delegation scope narrowing |

---

## License

Apache-2.0 © SkillOS Labs Inc
