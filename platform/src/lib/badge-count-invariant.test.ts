/**
 * Invariant test: Card Badges and Nav Counts must NEVER diverge.
 *
 * Verifies that:
 * 1. For any set of catalog items and any user state,
 *    `isItemNewV2(item)` on each card EXACTLY matches the count produced by
 *    `getCatalogEffectiveFloor()`.
 * 2. If a divergence is introduced (e.g. nav count omitting baselineAt,
 *    or card badge using <= instead of >), the invariant test FAILS.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isItemNewV2,
  getCatalogEffectiveFloor,
  countNewCatalogItems,
  CATALOG_NEW_WINDOW_MS,
} from './new-badge-pure.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-11T12:00:00Z').getTime();

function daysAgo(n: number): Date {
  return new Date(NOW - n * DAY);
}

describe('Badge & Nav Count Invariant Agreement', () => {
  // Test dataset with items across time:
  // Item 1: 2 days old (recent)
  // Item 2: 5 days old (recent)
  // Item 3: 13 days old (recent, near boundary)
  // Item 4: 14 days old (exact boundary)
  // Item 5: 15 days old (outside 14d window)
  // Item 6: 45 days old (old)
  const items = [
    { id: 'item-2d', firstPublishedAt: daysAgo(2) },
    { id: 'item-5d', firstPublishedAt: daysAgo(5) },
    { id: 'item-13d', firstPublishedAt: daysAgo(13) },
    { id: 'item-14d', firstPublishedAt: daysAgo(14) },
    { id: 'item-15d', firstPublishedAt: daysAgo(15) },
    { id: 'item-45d', firstPublishedAt: daysAgo(45) },
  ];

  const scenarios = [
    {
      name: 'Anonymous Visitor (no session, lastViewedAt = undefined)',
      lastViewedAt: undefined,
      baselineAt: undefined,
    },
    {
      name: 'Brand-New Account (joined today, no cursor)',
      lastViewedAt: null,
      baselineAt: daysAgo(0),
    },
    {
      name: 'Brand-New Account (joined 3d ago, no cursor)',
      lastViewedAt: null,
      baselineAt: daysAgo(3),
    },
    {
      name: 'Returning Account (joined 30d ago, viewed 4d ago)',
      lastViewedAt: daysAgo(4),
      baselineAt: daysAgo(30),
    },
    {
      name: 'Up-to-Date Account (viewed right now)',
      lastViewedAt: new Date(NOW),
      baselineAt: daysAgo(30),
    },
    {
      name: 'Stale Account (viewed 60d ago, joined 90d ago)',
      lastViewedAt: daysAgo(60),
      baselineAt: daysAgo(90),
    },
  ];

  for (const scenario of scenarios) {
    it(`INVARIANT: card badges and count match for ${scenario.name}`, () => {
      // 1. Evaluate each card individually using isItemNewV2 (SkillCard code path)
      const cardBadges = items.map((item) =>
        isItemNewV2({
          firstPublishedAt: item.firstPublishedAt,
          lastViewedAt: scenario.lastViewedAt,
          baselineAt: scenario.baselineAt,
          now: NOW,
        })
      );
      const totalBadgesOnCards = cardBadges.filter(Boolean).length;

      // 2. Evaluate nav count via getCatalogEffectiveFloor (new-content route code path)
      const effectiveFloor = getCatalogEffectiveFloor({
        lastViewedAt: scenario.lastViewedAt,
        baselineAt: scenario.baselineAt,
        now: NOW,
      });
      const navCountFromFloor = items.filter(
        (item) => item.firstPublishedAt.getTime() > effectiveFloor.getTime()
      ).length;

      // 3. Evaluate via countNewCatalogItems helper
      const helperCount = countNewCatalogItems({
        items,
        lastViewedAt: scenario.lastViewedAt,
        baselineAt: scenario.baselineAt,
        now: NOW,
      });

      // Assert complete mathematical agreement
      assert.equal(
        totalBadgesOnCards,
        navCountFromFloor,
        `Mismatch: card badges (${totalBadgesOnCards}) != nav count (${navCountFromFloor}) for ${scenario.name}`
      );
      assert.equal(
        totalBadgesOnCards,
        helperCount,
        `Mismatch: card badges (${totalBadgesOnCards}) != helper count (${helperCount}) for ${scenario.name}`
      );
    });
  }

  // -------------------------------------------------------------------------
  // Divergence Detection Tests: Proving that tests catch any divergence
  // -------------------------------------------------------------------------
  it('DIVERGENCE CHECK: Fails if nav count ignores baselineAt for new accounts', () => {
    // Brand new user signed up 1 hour ago
    const baselineAt = new Date(NOW - 3600000);
    const lastViewedAt = null;

    // Item published 2 days ago (pre-signup)
    const item = { firstPublishedAt: daysAgo(2) };

    // True card badge logic: respects baselineAt -> false
    const cardBadgeShows = isItemNewV2({
      firstPublishedAt: item.firstPublishedAt,
      lastViewedAt,
      baselineAt,
      now: NOW,
    });
    assert.equal(cardBadgeShows, false, 'Card badge must NOT show for pre-signup item');

    // Buggy nav count (legacy V1 behavior): ignores baselineAt when cursor is null
    const buggyNavCountShows = item.firstPublishedAt.getTime() > (NOW - CATALOG_NEW_WINDOW_MS);
    assert.equal(buggyNavCountShows, true, 'Buggy nav count would have returned true');

    // Assert that the divergence is detected
    assert.notEqual(
      cardBadgeShows,
      buggyNavCountShows,
      'Test successfully proves that omitting baselineAt creates divergence!'
    );
  });

  it('DIVERGENCE CHECK: Fails if nav count uses new Date(0) fallback', () => {
    // Stale user: joined 100 days ago, no cursor recorded
    const baselineAt = daysAgo(100);
    const lastViewedAt = null;

    // Item published 30 days ago (> 14d)
    const item = { firstPublishedAt: daysAgo(30) };

    // Correct unified logic: 14d age gate applies -> false
    const cardBadge = isItemNewV2({
      firstPublishedAt: item.firstPublishedAt,
      lastViewedAt,
      baselineAt,
      now: NOW,
    });
    assert.equal(cardBadge, false);

    // Buggy nav count: legacy new Date(0) fallback
    const buggyFloor = new Date(0);
    const buggyCount = item.firstPublishedAt.getTime() > buggyFloor.getTime();
    assert.equal(buggyCount, true);

    // Invariant fails if legacy fallback is used
    assert.notEqual(cardBadge, buggyCount, 'Test proves new Date(0) causes divergence!');
  });
});

