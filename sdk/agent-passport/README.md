# SkillOS Agent Passport SDK

TypeScript SDK for capability-based agent authorization with verifiable evidence receipts.

## Features

- **Ed25519 signatures**: Fast, quantum-resistant cryptography
- **Offline-first**: Verify passports locally without API calls
- **Evidence receipts**: Tamper-evident audit trail
- **Policy-driven**: Explicit ALLOW/DENY/REQUIRE_APPROVAL/INCONCLUSIVE decisions
- **Delegation chains**: Scope reduction enforced cryptographically
- **Provider adapters**: GitHub, AWS, OpenAI, Anthropic (more coming)

## Installation

```bash
npm install @skillos/agent-passport
```

## Quick Start

### 1. Issue a Passport

```typescript
import { AgentPassportClient } from '@skillos/agent-passport';

const client = new AgentPassportClient({
  apiUrl: 'https://api.skillos.com',
  apiKey: process.env.SKILLOS_API_KEY,
});

const passport = await client.issuePassport({
  agent: {
    name: 'Documentation Bot',
    clientId: 'bot-docs-001',
    version: '1.0.0',
    platform: 'claude-desktop',
  },
  purpose: 'Update documentation after PR merge',
  capabilities: ['repository.write', 'pull_request.merge'],
  resources: ['repository:acme-corp/docs'],
  constraints: {
    durationSeconds: 3600, // 1 hour
    maxActions: 10,
    humanApprovalRequired: ['repository.delete'],
  },
});

console.log('Passport issued:', passport.jti);
console.log('Expires:', passport.expiresAt);
```

### 2. Use a Provider Adapter

```typescript
import { GitHubProviderAdapter } from '@skillos/agent-passport/providers';

const adapter = new GitHubProviderAdapter(passport.token, {
  requestIp: '203.0.113.1',
  userAgent: 'SkillOS-Agent/1.0',
  environment: 'production',
});

const result = await adapter.execute({
  capability: 'pull_request.merge',
  resource: 'repository:acme-corp/docs',
  intent: 'Merge documentation PR #142',
  method: 'PUT',
  endpoint: '/repos/acme-corp/docs/pulls/142/merge',
  payload: { merge_method: 'squash' },
  githubToken: process.env.GITHUB_TOKEN!,
});

if (result.success) {
  console.log('PR merged!');
  console.log('Evidence receipt:', result.evidence.receiptId);
  console.log('Rate limit remaining:', result.rateLimit?.remaining);
} else {
  console.error('Operation failed:', result.error?.message);
  console.log('Evidence collected:', result.evidence.receiptId);
}
```

### 3. Verify Evidence Offline

```typescript
import { verifyEvidence } from '@skillos/agent-passport';

const isValid = await verifyEvidence(result.evidence, {
  publicKey: await client.getPublicKey(passport.keyId),
  checkRevocation: false, // Offline mode
});

console.log('Evidence verified:', isValid);
```

## Core Concepts

### Capabilities

Capabilities define what an agent can do. Format: `domain.action`

Examples:
- `repository.read` - Read repository contents
- `repository.write` - Create commits, branches
- `pull_request.merge` - Merge pull requests
- `deployment.trigger` - Trigger deployments
- `financial.read` - View financial data
- `financial.transfer` - Transfer funds (always requires approval)

### Resources

Resources define where capabilities apply. Format: `type:identifier`

Examples:
- `repository:owner/repo` - Specific GitHub repository
- `project:campaign-42` - Project or campaign
- `org:acme-corp:production` - Organization environment
- `connector:*` - All connectors (wildcard)

### Constraints

Constraints limit passport usage:

```typescript
{
  durationSeconds: 3600,           // Expires in 1 hour
  maxSpend: {                      // Maximum cost
    currency: 'USD',
    amount: '100.00',
  },
  maxActions: 50,                  // Maximum operations
  humanApprovalRequired: [         // Always require approval
    'repository.delete',
    'financial.transfer',
  ],
  rateLimit: {                     // Rate limiting
    actions: 10,
    windowSeconds: 60,
  },
  allowedIpRanges: [               // IP restrictions
    '203.0.113.0/24',
  ],
  allowedTimeWindows: [            // Time-of-day restrictions
    {
      startTime: '09:00',
      endTime: '17:00',
      timezone: 'America/New_York',
    },
  ],
}
```

### Authorization Decisions

Policy engine returns explicit decisions:

- **ALLOW**: Grant execution permit (includes short-lived grant token)
- **DENY**: Explicitly prohibited by policy
- **REQUIRE_APPROVAL**: Human confirmation needed
- **INCONCLUSIVE**: Insufficient policy data

Never use boolean authorization - explicit states enable clear audit trails.

## Advanced Usage

### Delegation

```typescript
// Issue parent passport
const parentPassport = await client.issuePassport({ /* ... */ });

// Delegate subset of capabilities
const delegatedPassport = await client.issuePassport({
  agent: { /* ... */ },
  purpose: 'Limited delegation for subtask',
  capabilities: ['repository.read'], // Subset of parent
  resources: ['repository:acme-corp/docs'], // Same or narrower
  constraints: {
    durationSeconds: 1800, // Shorter than parent
  },
  parentPassport: parentPassport.token, // Link to parent
});
```

Delegation enforces **monotonic scope reduction**:
- Cannot add new capabilities
- Cannot widen resource scope
- Cannot extend expiration
- Revocation cascades down chain

### Policy Bundles

```typescript
// Create reusable policy
const policy = await client.createPolicyBundle({
  name: 'Safe Repository Operations',
  description: 'Read-heavy operations with write approval',
  capabilities: {
    'repository.read': 'ALLOW',
    'repository.write': 'REQUIRE_APPROVAL',
    'repository.delete': 'DENY',
  },
  constraints: {
    maxActions: 100,
    rateLimit: {
      actions: 10,
      windowSeconds: 60,
    },
  },
  isPublic: false,
});

// Issue passport with policy
const passport = await client.issuePassport({
  /* ... */
  policyBundleId: policy.id,
});
```

### Evidence Export

```typescript
// Export evidence for compliance
const evidence = await client.exportEvidence({
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  format: 'csv', // or 'json'
  includePassportDetails: true,
});

// Evidence includes:
// - Receipt ID
// - Decision ID
// - Capability exercised
// - Resource accessed
// - Execution timestamps
// - Outcome
// - Cost (if applicable)
// - Cryptographic signature
```

### Custom Provider Adapters

```typescript
import { ProviderAdapter } from '@skillos/agent-passport';

class CustomProviderAdapter extends ProviderAdapter {
  async execute(operation: CustomOperation) {
    // 1. Request authorization
    const auth = await this.authorize({
      capability: operation.capability,
      resource: operation.resource,
      intent: operation.intent,
    });

    if (auth.decision !== 'ALLOW') {
      return this.handleDenial(auth);
    }

    // 2. Execute operation
    const result = await this.performOperation(operation);

    // 3. Collect evidence
    const evidence = await this.collectEvidence({
      decision: auth,
      operation,
      result,
    });

    return { success: true, data: result, evidence };
  }
}
```

## API Reference

### AgentPassportClient

```typescript
class AgentPassportClient {
  constructor(options: {
    apiUrl: string;
    apiKey: string;
    timeout?: number;
  });

  issuePassport(request: IssuePassportRequest): Promise<IssuedPassport>;
  verifyPassport(token: string): Promise<VerificationResult>;
  revokePassport(jti: string, reason: string): Promise<void>;
  listPassports(filters?: PassportFilters): Promise<Passport[]>;
  
  createPolicyBundle(bundle: PolicyBundleRequest): Promise<PolicyBundle>;
  getPolicyBundle(id: string): Promise<PolicyBundle>;
  
  getPublicKey(keyId: string): Promise<Uint8Array>;
  exportEvidence(query: EvidenceQuery): Promise<EvidenceExport>;
}
```

### GitHubProviderAdapter

```typescript
class GitHubProviderAdapter {
  constructor(passport: string, context?: Record<string, unknown>);

  execute<T>(operation: GitHubOperation): Promise<GitHubOperationResult<T>>;
  executeBatch<T>(operations: GitHubOperation[]): Promise<GitHubOperationResult<T>[]>;

  static capabilityToScopes(capability: GitHubCapability): string[];
}
```

## Security

### Key Rotation

```typescript
// Generate new signing key
const newKey = await client.rotateKey({
  purpose: 'passport_signing',
  expiresInDays: 90,
});

// Old passports remain valid until expiry
// New passports use new key
```

### Revocation

```typescript
// Revoke single passport
await client.revokePassport(passport.jti, 'Suspected compromise');

// Revoke with cascade (all child delegations)
await client.revokePassport(passport.jti, 'Policy violation', {
  revokeChain: true,
});
```

### Offline Verification

```typescript
import { verifyPassportOffline } from '@skillos/agent-passport';

// No API call - pure cryptographic verification
const result = await verifyPassportOffline(token, {
  publicKey: publicKeyBytes,
  audience: 'my-service',
  checkExpiry: true,
  checkRevocation: false, // Can't check revocation offline
});

if (result.valid) {
  // Passport signature, expiry, audience all verified
  // Still need online check for revocation
  console.log('Claims:', result.claims);
}
```

## Examples

See `/examples` directory:
- `basic-workflow.ts` - Simple passport issuance and usage
- `github-automation.ts` - GitHub PR automation
- `delegation-chain.ts` - Multi-level delegation
- `approval-flow.ts` - Human-in-the-loop approval
- `cost-tracking.ts` - Track API costs across agents
- `evidence-export.ts` - Compliance evidence export

## TypeScript Support

Full TypeScript support with comprehensive type definitions:

```typescript
import type {
  SignedPassport,
  PassportClaims,
  AuthorizationDecision,
  EvidenceReceipt,
  ExecutionOutcome,
} from '@skillos/agent-passport';
```

## License

BSL 1.1 → Apache 2.0 (Feb 2027)

## Support

- Documentation: https://docs.skillos.com/agent-passport
- GitHub: https://github.com/SkillOsInc/SkillOS
- Discord: https://discord.gg/skillos
