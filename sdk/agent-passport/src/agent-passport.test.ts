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
  CryptographicStatusList,
  verifyRevocationWitness,
  SoftwareMemorySigner,
  ThresholdQuorumBuilder,
  cosignPassport,
  evaluateThresholdQuorum,
  generateBlsKeyPair,
  signBls,
  aggregateBlsSignatures,
  aggregateBlsPublicKeys,
  verifyBlsAggregate,
  BlsThresholdQuorumBuilder,
  evaluateBlsQuorum,
  generateThresholdKeyPackage,
  verifyParticipantShare,
  signThresholdShare,
  reconstructGroupSignature,
  verifyGroupSignature,
  BlsDkgQuorumBuilder,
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

test('agent-passport: hardware TPM/PKCS#11 signer emits silicon attestation', async () => {
  const { HardwareTpmPkcs11Signer } = await import('./hardware-signer.js');

  const hwSigner = new HardwareTpmPkcs11Signer({
    keyId: 'hw_key_enterprise_001',
    siliconVendor: 'Yubico',
    tpmHandle: 'slot-0-ed25519',
  });

  assert.equal(hwSigner.isHardwareBacked(), true);
  assert.equal(hwSigner.storageType, 'webcrypto-tpm');

  const attestation = await hwSigner.getHardwareAttestation();
  assert.equal(attestation.siliconVendor, 'Yubico');
  assert.equal(attestation.isNonExtractable, true);
  assert.ok(attestation.attestationDigest.length === 64); // SHA-256

  // Signing works through hardware abstraction
  const signature = await hwSigner.sign('critical_financial_transfer_payload');
  assert.ok(signature.length > 0);
});

test('agent-passport: anthropic provider adapter enforces model capability and emits evidence', async () => {
  const { AnthropicProviderAdapter } = await import('./providers/anthropic.js');
  const client = new AgentPassportClient();

  const passport = await client.issuePassport({
    agent: {
      name: 'Claude Agent',
      clientId: 'claude-bot',
      version: '1.0.0',
      platform: 'claude-desktop',
    },
    purpose: 'Reasoning and code generation',
    capabilities: ['model.claude-3-5-sonnet'],
    resources: ['model:anthropic/*'],
  });

  const mockFetch: typeof fetch = async () => {
    return new Response(
      JSON.stringify({
        id: 'msg_01X',
        type: 'message',
        role: 'assistant',
        content: [{ type: 'text', text: 'Hello from Claude' }],
        model: 'claude-3-5-sonnet-20241022',
        usage: { input_tokens: 15, output_tokens: 8 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };

  const adapter = new AnthropicProviderAdapter(passport.token, {
    client,
    fetchFn: mockFetch,
  });

  // Allowed model execution
  const res = await adapter.execute({
    capability: 'model.claude-3-5-sonnet',
    resource: 'model:anthropic/claude-3-5-sonnet',
    intent: 'Generate TypeScript interface',
    model: 'claude-3-5-sonnet-20241022',
    messages: [{ role: 'user', content: 'Say hello' }],
  });

  assert.equal(res.success, true);
  assert.equal(res.evidence.decision, 'ALLOW');
  assert.equal(res.evidence.outcome, 'COMPLETED');
  assert.ok(res.evidence.responseDigest);

  // Denied execution (unauthorized model)
  const deniedRes = await adapter.execute({
    capability: 'model.claude-3-opus', // Not in passport
    resource: 'model:anthropic/claude-3-opus',
    intent: 'Heavy reasoning',
    model: 'claude-3-opus-20240229',
    messages: [{ role: 'user', content: 'Opus query' }],
  });

  assert.equal(deniedRes.success, false);
  assert.equal(deniedRes.evidence.decision, 'DENY');
  assert.equal(deniedRes.evidence.outcome, 'NOT_EXECUTED');
});

test('agent-passport: openai provider adapter enforces model capability and emits evidence', async () => {
  const { OpenAIProviderAdapter } = await import('./providers/openai.js');
  const client = new AgentPassportClient();

  const passport = await client.issuePassport({
    agent: {
      name: 'GPT Agent',
      clientId: 'gpt-bot',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Code editing',
    capabilities: ['model.gpt-4o'],
    resources: ['model:openai/*'],
  });

  const mockFetch: typeof fetch = async () => {
    return new Response(
      JSON.stringify({
        id: 'chatcmpl_01Y',
        object: 'chat.completion',
        created: 1700000000,
        model: 'gpt-4o',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Hello from GPT' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };

  const adapter = new OpenAIProviderAdapter(passport.token, {
    client,
    fetchFn: mockFetch,
  });

  // Allowed execution
  const res = await adapter.execute({
    capability: 'model.gpt-4o',
    resource: 'model:openai/gpt-4o',
    intent: 'Refactor function',
    model: 'gpt-4o',
    messages: [{ role: 'user', content: 'Refactor' }],
  });

  assert.equal(res.success, true);
  assert.equal(res.evidence.decision, 'ALLOW');
  assert.equal(res.evidence.outcome, 'COMPLETED');

  // Denied execution
  const denied = await adapter.execute({
    capability: 'model.o1-preview',
    resource: 'model:openai/o1-preview',
    intent: 'Deep math reasoning',
    model: 'o1-preview',
    messages: [{ role: 'user', content: 'Solve theorem' }],
  });

  assert.equal(denied.success, false);
  assert.equal(denied.evidence.decision, 'DENY');
});

test('agent-passport: cryptographic status list flips bits and round-trips compressed representation', () => {
  const statusList = new CryptographicStatusList(1024);

  // Initial state: all active (false / 0)
  assert.equal(statusList.isRevoked(0), false);
  assert.equal(statusList.isRevoked(42), false);
  assert.equal(statusList.isRevoked(999), false);

  // Revoke agent 42 and 999
  statusList.setRevocationStatus(42, true);
  statusList.setRevocationStatus(999, true);

  assert.equal(statusList.isRevoked(42), true);
  assert.equal(statusList.isRevoked(999), true);
  assert.equal(statusList.isRevoked(43), false);

  // Export compressed base64url and re-import
  const compressed = statusList.exportCompressed();
  assert.ok(compressed.length > 0);

  const restored = CryptographicStatusList.importCompressed(compressed, 1024);
  assert.equal(restored.isRevoked(42), true);
  assert.equal(restored.isRevoked(999), true);
  assert.equal(restored.isRevoked(41), false);
});

test('agent-passport: verifies succinct O(log N) witness proof against 32-byte accumulator root', async () => {
  const statusList = new CryptographicStatusList(512);

  // Mark agent 17 as revoked, agent 18 as active
  statusList.setRevocationStatus(17, true);

  const root = statusList.getAccumulatorRoot();
  assert.ok(root.length === 64); // 32 bytes in hex

  // Witness for active agent 18
  const witness18 = statusList.generateWitness(18);
  const verify18 = verifyRevocationWitness(witness18, root);
  assert.equal(verify18.valid, true);
  assert.equal(verify18.isRevoked, false);

  // Witness for revoked agent 17
  const witness17 = statusList.generateWitness(17);
  const verify17 = verifyRevocationWitness(witness17, root);
  assert.equal(verify17.valid, true);
  assert.equal(verify17.isRevoked, true);

  // Tampered witness: change chunk data or accumulator root
  const tamperedWitness = {
    ...witness18,
    chunkDataHex: 'ff'.repeat(8),
  };
  const verifyTampered = verifyRevocationWitness(tamperedWitness, root);
  assert.equal(verifyTampered.valid, false);
  assert.equal(verifyTampered.isRevoked, true);
});

test('agent-passport: verifyPassportLocally enforces air-gapped accumulator root fail-closed', async () => {
  const client = new AgentPassportClient();
  const statusList = new CryptographicStatusList(256);
  const root = statusList.getAccumulatorRoot();

  // Issue passport with status list index 5
  const issued = await client.issuePassport({
    agent: {
      name: 'Accumulator Monitored Agent',
      clientId: 'agent-acc-1',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Autonomous testing',
    capabilities: ['fs.read'],
    resources: ['repo:*'],
    statusListIndex: 5,
  });

  const witness = statusList.generateWitness(5);

  // 1. Should verify successfully with witness when active
  const activeVerification = await verifyPassportLocally(issued.token, {
    publicKey: client.ensureSigningKey().publicKey,
    trustedAccumulatorRoot: root,
    revocationWitness: witness,
  });
  assert.equal(activeVerification.valid, true);

  // 2. Fail-closed: missing witness when root required
  const missingWitnessVerification = await verifyPassportLocally(issued.token, {
    publicKey: client.ensureSigningKey().publicKey,
    trustedAccumulatorRoot: root,
  });
  assert.equal(missingWitnessVerification.valid, false);
  assert.ok(missingWitnessVerification.reason?.includes('witness required'));

  // 3. Mark agent index 5 as revoked and generate updated witness
  statusList.setRevocationStatus(5, true);
  const updatedRoot = statusList.getAccumulatorRoot();
  const revokedWitness = statusList.generateWitness(5);

  const revokedVerification = await verifyPassportLocally(issued.token, {
    publicKey: client.ensureSigningKey().publicKey,
    trustedAccumulatorRoot: updatedRoot,
    revocationWitness: revokedWitness,
  });
  assert.equal(revokedVerification.valid, false);
  assert.ok(revokedVerification.reason?.includes('revoked'));
});

test('agent-passport: multi-agent threshold cosigning accumulates signatures and satisfies quorum', async () => {
  const issuerClient = new AgentPassportClient();

  // Three distinct signer identities (e.g. Agent A, Agent B, Security Gate C)
  const signerA = new SoftwareMemorySigner('signer_a');
  const signerB = new SoftwareMemorySigner('signer_b');
  const signerC = new SoftwareMemorySigner('signer_c');
  const unauthorizedSignerD = new SoftwareMemorySigner('signer_d');

  const pubA = Buffer.from(await signerA.getPublicKey()).toString('hex');
  const pubB = Buffer.from(await signerB.getPublicKey()).toString('hex');
  const pubC = Buffer.from(await signerC.getPublicKey()).toString('hex');

  // Issue passport requiring 2-of-3 threshold approval
  const issued = await issuerClient.issuePassport({
    agent: {
      name: 'High-Risk Production Deployer',
      clientId: 'agent-deploy-01',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Deploy database migration to production',
    capabilities: ['production.deploy'],
    resources: ['infrastructure:production/db'],
    constraints: {
      thresholdApproval: {
        threshold: 2,
        approverPublicKeys: [pubA, pubB, pubC],
      },
    },
  });

  const token = issued.token;

  // 1. Verification fails without any co-signatures
  const noSigResult = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
  });
  assert.equal(noSigResult.valid, false);
  assert.ok(noSigResult.reason?.includes('Threshold quorum failed'));

  // 2. Co-sign with Signer A only (1 of 2 required)
  const sigA = await cosignPassport(token, signerA);
  const oneSigResult = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    thresholdSignatures: [sigA],
  });
  assert.equal(oneSigResult.valid, false);
  assert.ok(oneSigResult.reason?.includes('received 1 verified signatures, minimum required is 2'));

  // 3. Sybil resistance: Signer A signs twice -> should still count as 1 and fail
  const duplicateSigResult = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    thresholdSignatures: [sigA, sigA],
  });
  assert.equal(duplicateSigResult.valid, false);
  assert.ok(duplicateSigResult.reason?.includes('received 1 verified signatures'));

  // 4. Unauthorized signer D attempts to co-sign -> rejected
  const sigD = await cosignPassport(token, unauthorizedSignerD);
  const unauthorizedResult = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    thresholdSignatures: [sigA, sigD],
  });
  assert.equal(unauthorizedResult.valid, false);
  assert.ok(unauthorizedResult.reason?.includes('received 1 verified signatures'));

  // 5. Co-sign with Signer B -> meets 2-of-3 threshold!
  const sigB = await cosignPassport(token, signerB);
  const twoSigResult = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    thresholdSignatures: [sigA, sigB],
  });
  assert.equal(twoSigResult.valid, true);

  // 6. ThresholdQuorumBuilder accumulates signatures and builds envelope
  const builder = new ThresholdQuorumBuilder(token, {
    threshold: 2,
    approverPublicKeys: [pubA, pubB, pubC],
  });
  assert.equal(builder.isComplete(), false);
  assert.equal(builder.addSignature(sigA), true);
  assert.equal(builder.isComplete(), false);
  assert.equal(builder.addSignature(sigD), false); // Rejected: not in approver list
  assert.equal(builder.addSignature(sigB), true);
  assert.equal(builder.isComplete(), true);

  const envelope = builder.buildEnvelope();
  assert.equal(envelope.token, token);
  assert.ok(envelope.thresholdSignatures);
  assert.equal(envelope.thresholdSignatures.length, 2);
});

test('agent-passport: monotonic attenuation enforces threshold approval constraints in delegations', async () => {
  const client = new AgentPassportClient();
  const signerA = new SoftwareMemorySigner('lead_signer');
  const signerB = new SoftwareMemorySigner('peer_signer');
  const pubA = Buffer.from(await signerA.getPublicKey()).toString('hex');
  const pubB = Buffer.from(await signerB.getPublicKey()).toString('hex');

  // Parent passport requires 2 signers
  const parent = await client.issuePassport({
    agent: {
      name: 'Parent Autonomous Agent',
      clientId: 'agent-parent',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Governance administration',
    capabilities: ['cluster.admin'],
    resources: ['k8s:*'],
    constraints: {
      thresholdApproval: {
        threshold: 2,
        approverPublicKeys: [pubA, pubB],
      },
    },
  });

  // Satisfy parent passport quorum with valid co-signatures
  const sigA = await cosignPassport(parent.token, signerA);
  const sigB = await cosignPassport(parent.token, signerB);

  // Attempt delegation that relaxes threshold from 2 to 1 -> must throw monotonic violation
  await assert.rejects(
    async () => {
      await client.issuePassport({
        parentPassport: parent.token,
        parentThresholdSignatures: [sigA, sigB],
        agent: {
          name: 'Child Rogue Agent',
          clientId: 'agent-child',
          version: '1.0.0',
          platform: 'cursor',
        },
        purpose: 'Relaxed cluster administration',
        capabilities: ['cluster.admin'],
        resources: ['k8s:*'],
        constraints: {
          thresholdApproval: {
            threshold: 1, // Illegal relaxation
            approverPublicKeys: [pubA, pubB],
          },
        },
      });
    },
    /Monotonic scope reduction violated: Parent passport requires threshold approval of at least 2 signers/
  );
});

test('agent-passport: BLS12-381 keygen, constant 48-byte signature aggregation, and pairing check', () => {
  const keyA = generateBlsKeyPair('approver_a');
  const keyB = generateBlsKeyPair('approver_b');
  const keyC = generateBlsKeyPair('approver_c');

  assert.equal(keyA.secretKey.length, 32);
  assert.equal(keyA.publicKey.length, 96);
  assert.equal(keyA.publicKeyHex.length, 192);

  const message = 'header.payload.canonic-test-digest';

  // Individual signatures are 48 bytes (G1)
  const sigA = signBls(message, keyA.secretKey);
  const sigB = signBls(message, keyB.secretKey);
  const sigC = signBls(message, keyC.secretKey);

  assert.equal(sigA.length, 48);
  assert.equal(sigB.length, 48);
  assert.equal(sigC.length, 48);

  // Aggregated signature remains constant 48 bytes whether 2 or 3 signers!
  const agg2 = aggregateBlsSignatures([sigA, sigB]);
  assert.equal(agg2.length, 48);

  const agg3 = aggregateBlsSignatures([sigA, sigB, sigC]);
  assert.equal(agg3.length, 48);

  // Single pairing verification check
  const valid2 = verifyBlsAggregate(agg2, message, [keyA.publicKeyHex, keyB.publicKeyHex]);
  assert.equal(valid2, true);

  const valid3 = verifyBlsAggregate(agg3, message, [keyA.publicKeyHex, keyB.publicKeyHex, keyC.publicKeyHex]);
  assert.equal(valid3, true);

  // Tamper detection: wrong message or wrong signer public keys
  const tamperedMsgResult = verifyBlsAggregate(agg2, 'tampered.message', [keyA.publicKeyHex, keyB.publicKeyHex]);
  assert.equal(tamperedMsgResult, false);

  const wrongSignerResult = verifyBlsAggregate(agg2, message, [keyA.publicKeyHex, keyC.publicKeyHex]);
  assert.equal(wrongSignerResult, false);
});

test('agent-passport: BlsThresholdQuorumBuilder accumulates signatures, enforces Sybil resistance and build aggregate', () => {
  const keyA = generateBlsKeyPair('approver_a');
  const keyB = generateBlsKeyPair('approver_b');
  const keyC = generateBlsKeyPair('approver_c');
  const unauthorizedKeyD = generateBlsKeyPair('unauthorized_d');

  const token = 'headerSegment.payloadSegment.sigSegment';
  const requirement = {
    threshold: 2,
    approverPublicKeys: [keyA.publicKeyHex, keyB.publicKeyHex, keyC.publicKeyHex],
  };

  const builder = new BlsThresholdQuorumBuilder(token, requirement);
  assert.equal(builder.isComplete(), false);

  // 1. Unauthorized key D cannot be added
  const cosignD = builder.cosign(unauthorizedKeyD);
  assert.equal(cosignD, false);
  assert.equal(builder.isComplete(), false);

  // 2. Add signer A
  assert.equal(builder.cosign(keyA), true);
  assert.equal(builder.isComplete(), false);

  // 3. Sybil resistance: adding signer A again does not increase count
  assert.equal(builder.cosign(keyA), true);
  assert.equal(builder.isComplete(), false);

  // 4. Add signer B -> quorum reached (2 of 3)
  assert.equal(builder.cosign(keyB), true);
  assert.equal(builder.isComplete(), true);

  // 5. Build aggregate envelope
  const aggregate = builder.buildAggregate();
  assert.equal(aggregate.scheme, 'bls12-381');
  assert.equal(Buffer.from(aggregate.aggregateSignature, 'hex').length, 48);
  assert.equal(aggregate.signerPublicKeys.length, 2);

  // 6. Evaluate quorum
  const evalResult = evaluateBlsQuorum(token, requirement, aggregate);
  assert.equal(evalResult.valid, true);
  assert.equal(evalResult.verifiedCount, 2);
});

test('agent-passport: verifyPassportLocally enforces BLS12-381 aggregate multi-signatures fail-closed', async () => {
  const issuerClient = new AgentPassportClient();

  const approver1 = generateBlsKeyPair('bls_gate_1');
  const approver2 = generateBlsKeyPair('bls_gate_2');
  const approver3 = generateBlsKeyPair('bls_gate_3');

  // Issue passport requiring BLS12-381 2-of-3 threshold approval
  const issued = await issuerClient.issuePassport({
    agent: {
      name: 'High-Value Transfer Agent',
      clientId: 'agent-swarm-bls-01',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Execute 1,000,000 USD treasury rebalance',
    capabilities: ['treasury.transfer'],
    resources: ['vault:treasury/main'],
    constraints: {
      thresholdApproval: {
        threshold: 2,
        scheme: 'bls12-381',
        approverPublicKeys: [approver1.publicKeyHex, approver2.publicKeyHex, approver3.publicKeyHex],
      },
    },
  });

  const token = issued.token;

  // 1. Verification fails without any BLS aggregate signature
  const failNoSig = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
  });
  assert.equal(failNoSig.valid, false);
  assert.ok(failNoSig.reason?.includes('BLS12-381 aggregate signature required'));

  // 2. Accumulate signatures with BlsThresholdQuorumBuilder
  const builder = issuerClient.createBlsQuorumBuilder(token, {
    threshold: 2,
    approverPublicKeys: [approver1.publicKeyHex, approver2.publicKeyHex, approver3.publicKeyHex],
  });

  builder.cosign(approver1);
  builder.cosign(approver2);
  assert.equal(builder.isComplete(), true);

  const aggregateEnvelope = builder.buildAggregate();

  // 3. Verification succeeds with valid BLS aggregate signature
  const passResult = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    blsAggregateSignature: aggregateEnvelope,
  });
  assert.equal(passResult.valid, true);

  // 4. Fail-closed on corrupted aggregate signature
  const corruptedEnvelope = {
    ...aggregateEnvelope,
    aggregateSignature: 'aa'.repeat(48), // random bytes
  };
  const failCorrupted = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    blsAggregateSignature: corruptedEnvelope,
  });
  assert.equal(failCorrupted.valid, false);
  assert.ok(failCorrupted.reason?.includes('BLS aggregate signature cryptographic verification failed'));
});

test('agent-passport: Feldman VSS verifiable secret sharing and BLS Lagrange threshold reconstruction', () => {
  // 2-of-3 threshold group
  const pkg = generateThresholdKeyPackage(2, 3, 'test_group_cluster');

  assert.equal(pkg.threshold, 2);
  assert.equal(pkg.totalParticipants, 3);
  assert.equal(pkg.commitmentsHex.length, 2);
  assert.equal(pkg.shares.length, 3);
  assert.equal(pkg.groupPublicKey.length, 96);

  // 1. Each participant independently verifies their share against Feldman VSS commitments
  for (const share of pkg.shares) {
    const isShareValid = verifyParticipantShare(share, pkg.commitmentsHex);
    assert.equal(isShareValid, true);
  }

  const message = 'production.cluster.drain.authorization';

  // 2. Participants 1 and 3 sign the message
  const sig1 = signThresholdShare(message, pkg.shares[0]); // index 1
  const sig3 = signThresholdShare(message, pkg.shares[2]); // index 3

  assert.equal(sig1.length, 48);
  assert.equal(sig3.length, 48);

  // 3. Reconstruct group signature from shares {1, 3}
  const reconstructedGroupSig = reconstructGroupSignature([
    { participantIndex: 1, signature: sig1 },
    { participantIndex: 3, signature: sig3 },
  ]);

  assert.equal(reconstructedGroupSig.length, 48);

  // 4. Constant O(1) single pairing verification against master group public key
  const isMasterValid = verifyGroupSignature(reconstructedGroupSig, message, pkg.groupPublicKeyHex);
  assert.equal(isMasterValid, true);

  // 5. Participants 2 and 3 reconstruct the EXACT same group signature
  const sig2 = signThresholdShare(message, pkg.shares[1]); // index 2
  const reconstructed23 = reconstructGroupSignature([
    { participantIndex: 2, signature: sig2 },
    { participantIndex: 3, signature: sig3 },
  ]);

  // Both subsets produce identical 48-byte master group signatures!
  assert.equal(Buffer.from(reconstructedGroupSig).toString('hex'), Buffer.from(reconstructed23).toString('hex'));

  // 6. Tamper detection: altered message fails
  const tamperedResult = verifyGroupSignature(reconstructedGroupSig, 'tampered.message', pkg.groupPublicKeyHex);
  assert.equal(tamperedResult, false);
});

test('agent-passport: verifyPassportLocally enforces BLS12-381 DKG group threshold envelope with zero public keys', async () => {
  const issuerClient = new AgentPassportClient();
  const pkg = generateThresholdKeyPackage(2, 4, 'prod_governance_gate');

  // Issue passport requiring BLS12-381 DKG master group approval
  const issued = await issuerClient.issuePassport({
    agent: {
      name: 'Autonomous Infrastructure Scaler',
      clientId: 'agent-swarm-dkg-01',
      version: '1.0.0',
      platform: 'cursor',
    },
    purpose: 'Provision 500 GPU instances for LLM fine-tuning',
    capabilities: ['cloud.provision'],
    resources: ['compute:cloud/gpu/*'],
    constraints: {
      thresholdApproval: {
        threshold: 2,
        scheme: 'bls12-381-dkg',
        approverPublicKeys: [pkg.groupPublicKeyHex], // Single 96-byte master group public key
      },
    },
  });

  const token = issued.token;

  // 1. Verification fails without DKG group envelope
  const failNoEnvelope = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
  });
  assert.equal(failNoEnvelope.valid, false);
  assert.ok(failNoEnvelope.reason?.includes('BLS12-381 DKG group threshold signature required'));

  // 2. Accumulate shares using BlsDkgQuorumBuilder
  const builder = issuerClient.createDkgQuorumBuilder(token, 2, pkg.groupPublicKeyHex);
  builder.cosign(pkg.shares[1]); // participant 2
  builder.cosign(pkg.shares[3]); // participant 4

  assert.equal(builder.isComplete(), true);
  const groupEnvelope = builder.buildEnvelope();

  assert.equal(groupEnvelope.scheme, 'bls12-381-dkg');
  assert.equal(Buffer.from(groupEnvelope.groupSignature, 'hex').length, 48); // 48 bytes constant!
  assert.equal(groupEnvelope.participatingIndices.length, 2);

  // 3. Verification succeeds with valid DKG group threshold envelope
  const passResult = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    groupThresholdEnvelope: groupEnvelope,
  });
  assert.equal(passResult.valid, true);

  // 4. Fail-closed: unauthorized group public key
  const roguePkg = generateThresholdKeyPackage(2, 3, 'rogue_group');
  const failWrongKey = await verifyPassportLocally(token, {
    publicKey: issuerClient.ensureSigningKey().publicKey,
    groupThresholdEnvelope: {
      ...groupEnvelope,
      groupPublicKey: roguePkg.groupPublicKeyHex,
    },
  });
  assert.equal(failWrongKey.valid, false);
  assert.ok(failWrongKey.reason?.includes('not in authorized threshold approver list'));
});

test('agent-passport: PSS epoch refresh preserves master group public key and prevents cross-epoch share mixing', async () => {
  const { runPedersenDkgCeremony } = await import('./bls-pedersen-dkg.js');
  const { refreshSwarmEpoch } = await import('./bls-pss-resharing.js');
  const { signThresholdShare, reconstructGroupSignature, verifyGroupSignature } = await import('./bls-dkg-threshold.js');

  // 1. Initial dealerless Pedersen DKG ceremony: 3-of-5
  const initial = runPedersenDkgCeremony(3, 5);
  const initialGroupPk = initial.groupPublicKeyHex;

  // 2. Refresh epoch 1 -> epoch 2
  const refreshed = refreshSwarmEpoch(initial.finalShares, 3, 5, 1);

  assert.equal(refreshed.epoch, 2);
  assert.equal(refreshed.groupPublicKeyHex.toLowerCase(), initialGroupPk.toLowerCase());
  assert.equal(refreshed.refreshedShares.length, 5);

  // Shares must have changed
  assert.notEqual(refreshed.refreshedShares[0].secretShareHex, initial.finalShares[0].secretShareHex);

  // 3. Any 3 refreshed shares sign message m and reconstruct group signature
  const message = 'autonomous_swarm_critical_action';

  const sig1 = signThresholdShare(message, {
    participantIndex: refreshed.refreshedShares[0].participantIndex,
    secretShare: Buffer.from(refreshed.refreshedShares[0].secretShareHex, 'hex'),
  } as any);
  const sig3 = signThresholdShare(message, {
    participantIndex: refreshed.refreshedShares[2].participantIndex,
    secretShare: Buffer.from(refreshed.refreshedShares[2].secretShareHex, 'hex'),
  } as any);
  const sig5 = signThresholdShare(message, {
    participantIndex: refreshed.refreshedShares[4].participantIndex,
    secretShare: Buffer.from(refreshed.refreshedShares[4].secretShareHex, 'hex'),
  } as any);

  const reconstructedSig = reconstructGroupSignature([
    { participantIndex: 1, signature: sig1 },
    { participantIndex: 3, signature: sig3 },
    { participantIndex: 5, signature: sig5 },
  ]);

  // Verify group signature against original master group public key
  const isValid = verifyGroupSignature(reconstructedSig, message, initialGroupPk);
  assert.equal(isValid, true);

  // 4. Cross-epoch corruption: mixing 1 share from epoch 1 and 2 shares from epoch 2 fails
  const corruptSig1 = signThresholdShare(message, {
    participantIndex: 1,
    secretShare: Buffer.from(initial.finalShares[0].secretShareHex, 'hex'), // Epoch 1!
  } as any);

  const corruptReconstructed = reconstructGroupSignature([
    { participantIndex: 1, signature: corruptSig1 },
    { participantIndex: 3, signature: sig3 },
    { participantIndex: 5, signature: sig5 },
  ]);

  const corruptIsValid = verifyGroupSignature(corruptReconstructed, message, initialGroupPk);
  assert.equal(corruptIsValid, false);
});

test('agent-passport: dynamic committee resharing migrates (t,n) to (t\',n\') preserving master group public key', async () => {
  const { runPedersenDkgCeremony } = await import('./bls-pedersen-dkg.js');
  const { reshareSwarmCommittee } = await import('./bls-pss-resharing.js');
  const { signThresholdShare, reconstructGroupSignature, verifyGroupSignature } = await import('./bls-dkg-threshold.js');

  // 1. Initial swarm: 2-of-3
  const initial = runPedersenDkgCeremony(2, 3);
  const initialGroupPk = initial.groupPublicKeyHex;

  // 2. Reshare to new committee: 3-of-5
  const reshared = reshareSwarmCommittee(initial.finalShares, 2, 3, 5, 1);

  assert.equal(reshared.oldThreshold, 2);
  assert.equal(reshared.newThreshold, 3);
  assert.equal(reshared.newTotalParticipants, 5);
  assert.equal(reshared.groupPublicKeyHex.toLowerCase(), initialGroupPk.toLowerCase());
  assert.equal(reshared.newShares.length, 5);

  // 3. In the new committee, any 3 of 5 participants reconstruct the group signature
  const message = 'scaled_committee_migration_envelope';

  const sig2 = signThresholdShare(message, {
    participantIndex: reshared.newShares[1].participantIndex,
    secretShare: Buffer.from(reshared.newShares[1].secretShareHex, 'hex'),
  } as any);
  const sig3 = signThresholdShare(message, {
    participantIndex: reshared.newShares[2].participantIndex,
    secretShare: Buffer.from(reshared.newShares[2].secretShareHex, 'hex'),
  } as any);
  const sig5 = signThresholdShare(message, {
    participantIndex: reshared.newShares[4].participantIndex,
    secretShare: Buffer.from(reshared.newShares[4].secretShareHex, 'hex'),
  } as any);

  const reconstructedNew = reconstructGroupSignature([
    { participantIndex: 2, signature: sig2 },
    { participantIndex: 3, signature: sig3 },
    { participantIndex: 5, signature: sig5 },
  ]);

  const isValid = verifyGroupSignature(reconstructedNew, message, initialGroupPk);
  assert.equal(isValid, true);
});




