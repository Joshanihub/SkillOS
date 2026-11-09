/**
 * test-negative-authorization.mjs
 *
 * BRIEF 6 — Task A2: Negative Authorization & Cross-Tenant Isolation Test.
 * Seeds two free-plan users (User A and User B) with their own resources on the local DB.
 * Issues requests as User A against:
 *   - Every /api/admin/* endpoint
 *   - Every /api/founder/* endpoint
 *   - Cross-user endpoints with User B's resource IDs (orgs, tickets, workflows, invoices, delegations)
 * Verifies that User A receives 401/403/404 on all restricted / foreign resources.
 * Cleans up all test data on completion.
 */

import { PrismaClient } from '@prisma/client';

const DATABASE_URL = process.env.LOCAL_DATABASE_URL || 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev';
const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';

const prisma = new PrismaClient({
  datasources: { db: { url: DATABASE_URL } },
});

// Loopback safety check
const url = new URL(DATABASE_URL);
if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
  console.error('SAFETY GUARD: Refusing to run negative auth test on non-loopback database:', url.hostname);
  process.exit(1);
}

const RUN_ID = Date.now().toString(36);
const SESSION_A = `test-session-a-${RUN_ID}`;
const SESSION_B = `test-session-b-${RUN_ID}`;

async function main() {
  console.log('='.repeat(80));
  console.log(`BRIEF 6 Task A2: Negative Authorization Test Suite (Run ${RUN_ID})`);
  console.log(`Target: ${BASE_URL} | DB: ${url.hostname}:${url.port}`);
  console.log('='.repeat(80));

  let userA, userB, orgB, ticketB, workflowB, invoiceB, delegationB;

  try {
    // ── 1. Seed User A (Standard Free User) ──
    userA = await prisma.user.create({
      data: {
        email: `usera-${RUN_ID}@test.example`,
        name: `User A (${RUN_ID})`,
        role: 'user',
        accountStatus: 'active',
        subscription: {
          create: { plan: 'free', status: 'active' },
        },
        sessions: {
          create: {
            sessionToken: SESSION_A,
            expires: new Date(Date.now() + 86400000),
          },
        },
      },
    });

    // ── 2. Seed User B (Victim Free User with Private Resources) ──
    userB = await prisma.user.create({
      data: {
        email: `userb-${RUN_ID}@test.example`,
        name: `User B (${RUN_ID})`,
        role: 'user',
        accountStatus: 'active',
        subscription: {
          create: { plan: 'free', status: 'active' },
        },
        sessions: {
          create: {
            sessionToken: SESSION_B,
            expires: new Date(Date.now() + 86400000),
          },
        },
      },
    });

    // Seed Org B owned by User B
    orgB = await prisma.orgAccount.create({
      data: {
        name: `Org B ${RUN_ID}`,
        slug: `org-b-${RUN_ID}`,
        plan: 'team',
        members: {
          create: {
            userId: userB.id,
            role: 'owner',
            joinedAt: new Date(),
          },
        },
      },
    });

    // Seed Support Ticket B owned by User B
    ticketB = await prisma.supportTicket.create({
      data: {
        userId: userB.id,
        ticketNumber: `TICK-${RUN_ID}`,
        name: userB.name,
        email: userB.email,
        subject: `Secret Ticket from B ${RUN_ID}`,
        message: 'Confidential issue details belonging to User B.',
        category: 'billing',
        status: 'open',
      },
    });

    // Seed Workflow B owned by User B
    workflowB = await prisma.workflow.create({
      data: {
        userId: userB.id,
        name: `Secret Workflow B ${RUN_ID}`,
        description: 'User B private workflow graph',
        status: 'draft',
        triggerType: 'manual',
        definition: JSON.stringify({ trigger: 'manual', skill: 'hallucination_guard', outcome: 'Verified assertions' }),
      },
    });

    // Seed Invoice B owned by User B
    invoiceB = await prisma.invoice.create({
      data: {
        userId: userB.id,
        reference: `INV-B-${RUN_ID}`,
        plan: 'pro',
        interval: 'monthly',
        amount: 2900,
        subtotal: 2900,
        total: 2900,
        currency: 'USD',
        status: 'paid',
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 2592000000),
      },
    });

    // Seed Delegation B owned by User B
    delegationB = await prisma.userActionDelegation.create({
      data: {
        userId: userB.id,
        deploymentId: `dep-b-${RUN_ID}`,
        action: 'run_analysis',
        scope: { read: true, write: true },
      },
    });

    console.log(`[SETUP] Seeded User A (${userA.id}) and User B (${userB.id})`);
    console.log(`[SETUP] Seeded User B Resources: Org=${orgB.id}, Ticket=${ticketB.id}, Workflow=${workflowB.id}, Invoice=${invoiceB.id}, Delegation=${delegationB.id}\n`);

    const headersA = {
      'Cookie': `authjs.session-token=${SESSION_A}`,
      'Content-Type': 'application/json',
    };

    const results = [];

    async function testEndpoint(testName, method, path, body, expectedStatuses) {
      const url = `${BASE_URL}${path}`;
      const options = {
        method,
        headers: headersA,
      };
      if (body) {
        options.body = JSON.stringify(body);
      }

      try {
        const res = await fetch(url, options);
        const status = res.status;
        const pass = expectedStatuses.includes(status);
        const result = {
          testName,
          method,
          path,
          status,
          expected: expectedStatuses.join('/'),
          pass,
        };
        results.push(result);
        const icon = pass ? 'PASS' : 'FAIL';
        console.log(`[${icon}] [${status}] ${method} ${path} (Expected: ${expectedStatuses.join('/')}) - ${testName}`);
        if (!pass) {
          const text = await res.text().catch(() => '');
          console.error(`  --> UNEXPECTED STATUS ${status}: ${text.slice(0, 200)}`);
        }
      } catch (err) {
        results.push({
          testName,
          method,
          path,
          status: 'ERROR',
          expected: expectedStatuses.join('/'),
          pass: false,
          error: err.message,
        });
        console.error(`[ERROR] ${method} ${path}: ${err.message}`);
      }
    }

    // ── SECTION 1: Admin Endpoints called by User A (Expected 401/403) ──
    console.log('--- SECTION 1: Admin Endpoints called by Normal User A ---');
    await testEndpoint('Admin Analytics Data', 'GET', '/api/admin/analytics/data', null, [401, 403]);
    await testEndpoint('Admin Audit Logs', 'GET', '/api/admin/audit', null, [401, 403]);
    await testEndpoint('Admin Audit Log Stream', 'GET', '/api/admin/audit-log', null, [401, 403]);
    await testEndpoint('Admin Audit Viewer', 'GET', '/api/admin/audit-viewer', null, [401, 403]);
    await testEndpoint('Admin Capabilities (GET)', 'GET', '/api/admin/capabilities', null, [401, 403]);
    await testEndpoint('Admin Contributions Detail (PATCH)', 'PATCH', '/api/admin/contributions/fake-contrib-id', { action: 'approve' }, [401, 403]);
    await testEndpoint('Admin Decisions Export', 'GET', '/api/admin/decisions/export', null, [401, 403]);
    await testEndpoint('Admin Evaluations (GET)', 'GET', '/api/admin/evaluations', null, [401, 403]);
    await testEndpoint('Admin Evaluations (POST)', 'POST', '/api/admin/evaluations', { runId: 'eval-1' }, [401, 403]);
    await testEndpoint('Admin Health Scan (GET)', 'GET', '/api/admin/health-scan', null, [401, 403]);
    await testEndpoint('Admin Monitoring Data', 'GET', '/api/admin/monitoring', null, [401, 403]);
    await testEndpoint('Admin Rate Limits (POST)', 'POST', '/api/admin/rate-limits', { userId: userB.id, tier: 'enterprise' }, [401, 403]);
    await testEndpoint('Admin Skills Access Level', 'POST', '/api/admin/skills/access-level', { skillName: 'hallucination_guard', accessLevel: 'enterprise_only' }, [401, 403]);
    await testEndpoint('Admin Skills Approve', 'POST', '/api/admin/skills/approve', { contributionId: 'contrib-1', status: 'approved' }, [401, 403]);
    await testEndpoint('Admin Skills Status', 'POST', '/api/admin/skills/status', { skillName: 'hallucination_guard', status: 'deprecated' }, [401, 403]);
    await testEndpoint('Admin Skills Visibility', 'POST', '/api/admin/skills/visibility', { skillName: 'hallucination_guard', visible: false }, [401, 403]);
    await testEndpoint('Admin Anthropic Sync', 'POST', '/api/admin/skills/fake-skill-id/anthropic-sync', {}, [401, 403]);
    await testEndpoint('Admin Support Tickets', 'GET', '/api/admin/support/tickets', null, [401, 403]);
    await testEndpoint('Admin Support Ticket Respond', 'POST', `/api/admin/support/tickets/${ticketB.id}/respond`, { message: 'Admin reply attempt' }, [401, 403]);
    await testEndpoint('Admin Support Ticket Status (PATCH)', 'PATCH', `/api/admin/support/tickets/${ticketB.id}/status`, { status: 'resolved' }, [401, 403]);
    await testEndpoint('Admin Users List', 'GET', '/api/admin/users', null, [401, 403]);
    await testEndpoint('Admin Users Export', 'GET', '/api/admin/users/export', null, [401, 403]);
    await testEndpoint('Admin User Detail by ID', 'GET', `/api/admin/users/${userB.id}`, null, [401, 403]);
    await testEndpoint('Admin Ban User', 'POST', '/api/admin/users/ban', { userId: userB.id, reason: 'unauthorized ban' }, [401, 403]);
    await testEndpoint('Admin Set Role', 'POST', '/api/admin/users/role', { userId: userA.id, role: 'platform_owner' }, [401, 403]);
    await testEndpoint('Admin Set Subscription (Legacy)', 'POST', '/api/admin/users/subscription', { userId: userA.id, plan: 'enterprise' }, [401, 403, 410]);
    await testEndpoint('Admin Users Plan (Legacy Immutable)', 'POST', '/api/admin/users/plan', { userId: userA.id, plan: 'enterprise' }, [401, 403, 410]);
    await testEndpoint('Admin Waitlist Data', 'GET', '/api/admin/waitlist/data', null, [401, 403]);
    await testEndpoint('Admin Waitlist Export', 'GET', '/api/admin/waitlist/export', null, [401, 403]);

    // ── SECTION 2: Founder Endpoints called by Normal User A (Expected 401/403) ──
    console.log('\n--- SECTION 2: Founder Endpoints called by Normal User A ---');
    await testEndpoint('Founder Subscription (GET)', 'GET', '/api/founder/subscription', null, [401, 403]);
    await testEndpoint('Founder Subscription (PUT)', 'PUT', '/api/founder/subscription', { selectedPlan: 'enterprise', startsAt: new Date().toISOString(), endsAt: null, nonExpiring: true, reason: 'Hacking founder access' }, [401, 403]);
    await testEndpoint('Founder Subscriptions Overrides (GET)', 'GET', '/api/founder/subscriptions', null, [401, 403]);
    await testEndpoint('Founder Subscriptions Overrides (POST)', 'POST', '/api/founder/subscriptions', { targetUserId: userA.id, plan: 'enterprise', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86400000).toISOString(), reason: 'Self grant' }, [401, 403]);
    await testEndpoint('Founder Subscriptions Overrides (DELETE)', 'DELETE', '/api/founder/subscriptions/fake-override-id', null, [401, 403]);

    // ── SECTION 3: Cross-Tenant & Cross-User Isolation (User A calling User B resources) ──
    console.log('\n--- SECTION 3: Cross-Tenant & Cross-User Isolation (User A vs User B) ---');
    await testEndpoint("User A reads User B Org Agents", 'GET', `/api/orgs/${orgB.id}/agents`, null, [403]);
    await testEndpoint("User A reads User B Org Members", 'GET', `/api/orgs/${orgB.id}/members`, null, [403, 405]);
    await testEndpoint("User A invites member to User B Org", 'POST', `/api/orgs/${orgB.id}/members`, { email: 'intruder@example.com', role: 'admin' }, [403]);
    await testEndpoint("User A removes member from User B Org", 'DELETE', `/api/orgs/${orgB.id}/members`, { memberId: 'fake-member' }, [403]);
    await testEndpoint("User A reads User B Org Usage", 'GET', `/api/orgs/${orgB.id}/usage`, null, [403]);
    await testEndpoint("User A reads User B Support Ticket", 'GET', `/api/support/${ticketB.id}`, null, [403]);
    await testEndpoint("User A reads User B Workflow", 'GET', `/api/workflows/${workflowB.id}`, null, [403, 404]);
    await testEndpoint("User A modifies User B Workflow", 'PATCH', `/api/workflows/${workflowB.id}`, { name: 'Compromised' }, [403, 404]);
    await testEndpoint("User A deletes User B Workflow", 'DELETE', `/api/workflows/${workflowB.id}`, null, [403, 404]);
    await testEndpoint("User A downloads User B Invoice", 'GET', `/api/billing/invoices/${invoiceB.id}`, null, [403, 404]);
    await testEndpoint("User A revokes User B Delegation", 'DELETE', '/api/user/delegations', { id: delegationB.id }, [403, 404]);

    // ── SECTION 4: Legitimate User A Self-Access (Sanity Check) ──
    console.log('\n--- SECTION 4: Legitimate User A Self-Access (Sanity Check) ---');
    await testEndpoint('User A reads own profile', 'GET', '/api/user/profile', null, [200]);
    await testEndpoint('User A reads own settings', 'GET', '/api/user/settings', null, [200]);
    await testEndpoint('User A reads own delegations', 'GET', '/api/user/delegations', null, [200]);
    await testEndpoint('User A reads own invoices', 'GET', '/api/billing/invoices', null, [200]);

    // Summary
    const total = results.length;
    const passed = results.filter((r) => r.pass).length;
    const failed = results.filter((r) => !r.pass);

    console.log('\n' + '='.repeat(80));
    console.log(`TEST SUMMARY: ${passed}/${total} checks PASSED`);
    if (failed.length > 0) {
      console.error(`SECURITY FINDING: ${failed.length} checks FAILED!`);
      failed.forEach((f) => {
        console.error(`  - [FAIL] ${f.method} ${f.path}: got ${f.status}, expected ${f.expected}`);
      });
    } else {
      console.log('ALL AUTHORIZATION & ISOLATION BOUNDARIES ENFORCED CLEANLY.');
    }
    console.log('='.repeat(80));

    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    // ── Teardown ──
    console.log('\n[TEARDOWN] Cleaning up test database rows...');
    if (delegationB) await prisma.userActionDelegation.deleteMany({ where: { userId: userB.id } }).catch(() => {});
    if (invoiceB) await prisma.invoice.deleteMany({ where: { userId: userB.id } }).catch(() => {});
    if (workflowB) await prisma.workflow.deleteMany({ where: { userId: userB.id } }).catch(() => {});
    if (ticketB) await prisma.supportTicket.deleteMany({ where: { userId: userB.id } }).catch(() => {});
    if (orgB) {
      await prisma.orgMembership.deleteMany({ where: { orgId: orgB.id } }).catch(() => {});
      await prisma.orgAccount.deleteMany({ where: { id: orgB.id } }).catch(() => {});
    }
    if (userA) {
      await prisma.session.deleteMany({ where: { userId: userA.id } }).catch(() => {});
      await prisma.subscription.deleteMany({ where: { userId: userA.id } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: userA.id } }).catch(() => {});
    }
    if (userB) {
      await prisma.session.deleteMany({ where: { userId: userB.id } }).catch(() => {});
      await prisma.subscription.deleteMany({ where: { userId: userB.id } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: userB.id } }).catch(() => {});
    }
    await prisma.$disconnect();
    console.log('[TEARDOWN] Completed.\n');
  }
}

main().catch((err) => {
  console.error('FATAL TEST ERROR:', err);
  process.exit(1);
});
