import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isIpInRange, isIpRangeSubset, isWithinTimeWindow, getTrustedRequestIp } from './constraints';

test('IPv4 range matching handles network membership and boundaries', () => {
  assert.equal(isIpInRange('192.0.2.12', '192.0.2.0/24'), true);
  assert.equal(isIpInRange('192.0.3.12', '192.0.2.0/24'), false);
  assert.equal(isIpInRange('192.0.2.1', '192.0.2.1/32'), true);
  assert.equal(isIpInRange('192.0.2.2', '192.0.2.1/32'), false);
  assert.equal(isIpInRange('203.0.113.3', '0.0.0.0/0'), true);
});

test('IPv6 ranges handle compressed, expanded, and IPv4-mapped forms', () => {
  assert.equal(isIpInRange('2001:db8::1234', '2001:db8:0:0::/64'), true);
  assert.equal(isIpInRange('2001:db9::1', '2001:db8::/32'), false);
  assert.equal(isIpInRange('::ffff:192.0.2.12', '::ffff:c000:200/120'), true);
  assert.equal(isIpInRange('2001:db8::1', '::/0'), true);
  assert.equal(isIpInRange('192.0.2.1', '::/0'), false);
  assert.equal(isIpInRange('2001:db8::1', '2001:db8::1/128'), true);
});

test('CIDR subset checks reject broader, malformed, and cross-family delegations', () => {
  assert.equal(isIpRangeSubset('10.1.2.0/24', '10.1.0.0/16'), true);
  assert.equal(isIpRangeSubset('10.1.0.0/16', '10.1.2.0/24'), false);
  assert.equal(isIpRangeSubset('2001:db8:1::/48', '2001:db8::/32'), true);
  assert.equal(isIpRangeSubset('10.0.0.0/8', '::/0'), false);
  assert.equal(isIpRangeSubset('10.0.0.0/', '0.0.0.0/0'), false);
  assert.equal(isIpRangeSubset('10.0.0.0/not-a-prefix', '0.0.0.0/0'), false);
});

test('malformed addresses and ranges fail closed', () => {
  assert.equal(isIpInRange('not-an-ip', '0.0.0.0/0'), false);
  assert.equal(isIpInRange('192.0.2.1', '192.0.2.0/33'), false);
  assert.equal(isIpInRange('192.0.2.1', ' 192.0.2.0/24'), false);
  assert.equal(isIpInRange('2001:db8::1', '2001:db8::/129'), false);
});

test('time windows handle normal, overnight, and invalid configuration cases', () => {
  assert.equal(isWithinTimeWindow(new Date('2026-10-22T12:30:00Z'), { startTime: '12:00', endTime: '13:00' }, 'UTC'), true);
  assert.equal(isWithinTimeWindow(new Date('2026-10-22T23:30:00Z'), { startTime: '22:00', endTime: '06:00' }, 'UTC'), true);
  assert.equal(isWithinTimeWindow(new Date('2026-10-22T12:30:00Z'), { startTime: '12:00', endTime: '13:00' }, 'Not/A_Timezone'), false);
  assert.equal(isWithinTimeWindow(new Date('2026-10-22T12:30:00Z'), { startTime: '25:00', endTime: '13:00' }, 'UTC'), false);
});

test('client supplied IP headers are not trusted outside the Vercel runtime', () => {
  const originalVercel = process.env.VERCEL;
  delete process.env.VERCEL;
  try {
    assert.equal(getTrustedRequestIp(new Headers({ 'x-forwarded-for': '198.51.100.10' })), undefined);
  } finally {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  }
});
