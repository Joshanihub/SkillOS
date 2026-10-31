import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateEd25519KeyPair,
  signJwt,
  verifyJwtSignature,
  AgentPassportClient,
  verifyPassportLocally,
  verifyEvidence,
  checkMonotonicAttenuation,
  GitHubProviderAdapter,
} from './index.js';

test('agent-passport: generates Ed25519 keypair and signs/verifies JWT', () => {
  const keypair = generateEd25519KeyPair('test_key_1');
  assert.ok(keypair.privateKey.length > 0);
  assert.ok(keypair.publicKey.length > 0);

  const payload = { sub: 'usr_123', iss: 'skillos', exp: Math.floor(Date.now() / 1000) + 3600 };
  const token = signJwt(payload, keypair.privateKey, keypair.keyId);

  const isValid = verifyJwtSignature(token, keypair.publicKey);
  assert.equal(isValid, true);

  // Tampering with payload segment should fail verification
  const parts = token.split('.');
  const tamperedPayload = Buffer.from(JSON.stringify({ ...payload, sub: 'usr_hacked' })).toString('base64url');
  const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
  assert.equal(verifyJwtSignature(tamperedToken, keypair.publicKey), false);
});

test('agent-passport: issues passport and verifies locally offline', async () => {
  const client = new AgentPassportClient();
  const issued = await client.issuePassport({
    agent: {
      name: 'PR Review Bot',
      clientId: 'bot-001',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Review and approve safe documentation changes',
    capabilities: ['repository.read', 'pull_request.comment'],
    resources: ['repository:acme/docs'],
    constraints: {
      durationSeconds: 1800,
    },
  });

  assert.ok(issued.token);
  assert.equal(issued.claims.capabilities.length, 2);

  const verification = await verifyPassportLocally(issued.token, {
    publicKey: client.ensureSigningKey().publicKey,
  });

  assert.equal(verification.valid, true);
  assert.equal(verification.claims?.agent.name, 'PR Review Bot');
  assert.equal(verification.claims?.capabilities.includes('repository.read'), true);
});

test('agent-passport: rejects expired passports', async () => {
  const client = new AgentPassportClient();
  const issued = await client.issuePassport({
    agent: {
      name: 'Expiring Bot',
      clientId: 'bot-002',
      version: '1.0.0',
      platform: 'claude-desktop',
    },
    purpose: 'Short test',
    capabilities: ['repository.read'],
    resources: ['repository:acme/docs'],
    constraints: {
      durationSeconds: -10, // Already expired in the past
    },
  });

  const verification = await verifyPassportLocally(issued.token, {
    toleranceSeconds: 0,
  });

  assert.equal(verification.valid, false);
  assert.ok(verification.reason?.includes('expired'));
});

test('agent-passport: enforces monotonic scope attenuation on delegation', async () => {
  const client = new AgentPassportClient();

  // 1. Issue parent passport with repository.read and repository.write
  const parent = await client.issuePassport({
    agent: {
      name: 'Lead Agent',
      clientId: 'agent-lead',
      version: '1.0.0',
      platform: 'skillos',
    },
    purpose: 'Full repository management',
    capabilities: ['repository.read', 'repository.write'],
    resources: ['repository:acme/docs', 'repository:acme/backend'],
    constraints: {
      durationSeconds: 3600,
      humanApprovalRequired: ['repository.delete'],
    },
  });

  // 2. Valid delegation: strict subset of capabilities and resources
  const validChild = await client.issuePassport({
    agent: {
      name: 'Sub-agent',
      clientId: 'agent-sub',
      version: '1.0.0',
      platform: 'skillos',
    },
    purpose: 'Documentation writer',
    capabilities: ['repository.read', 'repository.write'],
    resources: ['repository:acme/docs'],
    parentPassport: parent.token,
    constraints: {
      durationSeconds: 1800,
      humanApprovalRequired: ['repository.delete'],
    },
  });
  assert.ok(validChild.token);

  // 3. Invalid delegation: attempting to escalate capabilities ($C_{child} \not\subseteq C_{parent}$)
  await assert.rejects(
    async () => {
      await client.issuePassport({
        agent: {
          name: 'Rogue Agent',
          clientId: 'agent-rogue',
          version: '1.0.0',
          platform: 'skillos',
        },
        purpose: 'Privilege escalation attempt',
        capabilities: ['repository.read', 'financial.transfer'], // Not in parent!
        resources: ['repository:acme/docs'],
        parentPassport: parent.token,
      });
    },
    (err: Error) => {
      assert.ok(err.message.includes('Monotonic scope reduction violated'));
      assert.ok(err.message.includes('financial.transfer'));
      return true;
    }
  );

  // 4. Invalid delegation: attempting to widen resource scope
  await assert.rejects(
    async () => {
      await client.issuePassport({
        agent: {
          name: 'Wider Agent',
          clientId: 'agent-wide',
          version: '1.0.0',
          platform: 'skillos',
        },
        purpose: 'Resource widening attempt',
        capabilities: ['repository.read'],
        resources: ['repository:unauthorized/repo'], // Not in parent!
        parentPassport: parent.token,
      });
    },
    (err: Error) => {
      assert.ok(err.message.includes('Monotonic scope reduction violated'));
      assert.ok(err.message.includes('repository:unauthorized/repo'));
      return true;
    }
  );
});

test('agent-passport: evaluates quad-state capability decisions', async () => {
  const client = new AgentPassportClient();
  const passport = await client.issuePassport({
    agent: {
      name: 'Deployment Agent',
      clientId: 'deploy-bot',
      version: '1.0.0',
      platform: 'skillos',
    },
    purpose: 'Deploy and rollback services',
    capabilities: ['deployment.trigger', 'deployment.rollback'],
    resources: ['project:staging/*'],
    constraints: {
      durationSeconds: 3600,
      humanApprovalRequired: ['deployment.rollback'],
    },
  });

  // Case 1: ALLOW
  const allowDecision = await client.authorize({
    passport: passport.token,
    action: 'deployment.trigger',
    resource: 'project:staging/frontend',
    intent: 'Deploy commit abc1234',
  });
  assert.equal(allowDecision.decision, 'ALLOW');
  assert.ok(allowDecision.grantToken?.startsWith('grant_'));

  // Case 2: REQUIRE_APPROVAL (configured in humanApprovalRequired)
  const approvalDecision = await client.authorize({
    passport: passport.token,
    action: 'deployment.rollback',
    resource: 'project:staging/frontend',
    intent: 'Rollback broken release',
  });
  assert.equal(approvalDecision.decision, 'REQUIRE_APPROVAL');
  assert.ok(approvalDecision.requiredApprovals?.includes('deployment.rollback'));

  // Case 3: DENY (unauthorized capability)
  const denyCapDecision = await client.authorize({
    passport: passport.token,
    action: 'database.drop',
    resource: 'project:staging/frontend',
    intent: 'Destructive action',
  });
  assert.equal(denyCapDecision.decision, 'DENY');

  // Case 4: DENY (unauthorized resource scope)
  const denyResDecision = await client.authorize({
    passport: passport.token,
    action: 'deployment.trigger',
    resource: 'project:production/core', // Staging only!
    intent: 'Deploy production without scope',
  });
  assert.equal(denyResDecision.decision, 'DENY');
});

test('agent-passport: provider adapter enforces boundaries and emits verifiable evidence', async () => {
  const client = new AgentPassportClient();
  const passport = await client.issuePassport({
    agent: {
      name: 'GitHub PR Bot',
      clientId: 'gh-bot-01',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Read repo data and merge documentation PRs',
    capabilities: ['pull_request.merge'],
    resources: ['repository:acme/docs'],
    constraints: {
      durationSeconds: 3600,
    },
  });

  // Mock fetch for deterministic testing without external network calls
  let fetchCalled = false;
  const mockFetch: typeof fetch = async (url, init) => {
    fetchCalled = true;
    return new Response(JSON.stringify({ merged: true, message: 'PR successfully merged' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const adapter = new GitHubProviderAdapter(passport.token, {
    client,
    fetchFn: mockFetch,
  });

  // 1. Permitted execution
  const result = await adapter.execute({
    capability: 'pull_request.merge',
    resource: 'repository:acme/docs',
    intent: 'Merge docs update PR #42',
    method: 'PUT',
    endpoint: '/repos/acme/docs/pulls/42/merge',
  });

  assert.equal(result.success, true);
  assert.equal(fetchCalled, true);
  assert.ok(result.evidence);
  assert.equal(result.evidence.decision, 'ALLOW');
  assert.equal(result.evidence.outcome, 'COMPLETED');
  assert.ok(result.evidence.requestDigest);
  assert.ok(result.evidence.responseDigest);

  // Verify the emitted evidence receipt offline
  const isReceiptValid = await verifyEvidence(result.evidence, {
    publicKey: client.ensureSigningKey().publicKey,
  });
  assert.equal(isReceiptValid, true);

  // 2. Denied execution (unauthorized capability)
  fetchCalled = false;
  const deniedResult = await adapter.execute({
    capability: 'repository.delete',
    resource: 'repository:acme/docs',
    intent: 'Unauthorized delete',
  });

  assert.equal(deniedResult.success, false);
  assert.equal(fetchCalled, false); // Blocked before calling network!
  assert.equal(deniedResult.evidence.decision, 'DENY');
  assert.equal(deniedResult.evidence.outcome, 'NOT_EXECUTED');
});
