/**
 * SubscriptionDashboard render tests (node:test + renderToStaticMarkup).
 *
 * Goal: verify that the operator-only diagnostic section ("Access and billing
 * are separate", "Payment Rail" row) is hidden from normal users and visible
 * to operators.  Uses renderToStaticMarkup so no browser/jsdom needed.
 *
 * Router stub: SubscriptionDashboard calls useRouter() at component mount.
 * We inject a minimal stub into require.cache *before* requiring the component
 * so it never reaches the real next/navigation invariant check.
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import { buildPlanPresentation } from "@/lib/plan-presentation";

const require = createRequire(import.meta.url);

// ── 1. next/navigation stub (must be injected before SubscriptionDashboard) ──
const navResolvedPath = require.resolve("next/navigation");
require.cache[navResolvedPath] = {
  id: navResolvedPath,
  filename: navResolvedPath,
  loaded: true,
  exports: {
    useRouter: () => ({
      push: () => {},
      replace: () => {},
      prefetch: () => {},
      back: () => {},
      forward: () => {},
      refresh: () => {},
    }),
    useSearchParams: () => new URLSearchParams(),
    usePathname: () => "/dashboard/subscription",
    useParams: () => ({}),
    useSelectedLayoutSegment: () => null,
    useSelectedLayoutSegments: () => [],
  },
} as NodeJS.Module;

// ── 2. next/link stub ──
const linkResolvedPath = require.resolve("next/link");
require.cache[linkResolvedPath] = {
  id: linkResolvedPath,
  filename: linkResolvedPath,
  loaded: true,
  exports: {
    __esModule: true,
    default: ({ href, children, ...rest }: any) =>
      React.createElement("a", { href, ...rest }, children),
  },
} as NodeJS.Module;

// ── 3. CSS modules stub ──
require.extensions[".css"] = (module: NodeJS.Module) => {
  module.exports = {
    default: new Proxy({}, { get: (_target, key) => String(key) }),
  };
};

// ── 4. Load the component (after stubs are in place) ──
const SubscriptionDashboardModule = require("./SubscriptionDashboard") as {
  default: React.ComponentType<any>;
};
const SubscriptionDashboard = SubscriptionDashboardModule.default;

// ── Shared fixtures ───────────────────────────────────────────────────────────

const BASE_USER = {
  id: "test-user-sub-1",
  name: "Test Subscriber",
  email: "sub@example.com",
  plan: "pro" as const,
  orgSlug: null,
};

const BASE_QUOTA_METRICS = {
  ordinaryUsed: 10,
  ordinaryQuota: "1,000 / day",
  premiumUsed: 2,
  premiumQuota: "100 / day",
  scope: "personal" as const,
  orgName: null,
};

const BASE_SUBSCRIPTION = {
  id: "sub-1",
  plan: "pro",
  status: "active",
  paymentProvider: "paystack",
  paymentCustomerId: "CUS_123",
  canManagePaystackSubscription: true,
  currentPeriodStart: "2026-10-01T00:00:00.000Z",
  currentPeriodEnd: "2026-11-01T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  trialEndsAt: null,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

test(
  "SubscriptionDashboard omits internal diagnostic section and payment rail for normal users",
  () => {
    const normalPresentation = buildPlanPresentation({
      founderAccess: false,
      effectivePlan: "pro",
      accessSource: "billing_subscription",
      selection: null,
      subscription: {
        plan: "pro",
        status: "active",
        paymentProvider: "paystack",
        currentPeriodStart: new Date("2026-10-01"),
        currentPeriodEnd: new Date("2026-11-01"),
        cancelAtPeriodEnd: false,
      },
      overrides: [],
      isOperator: false,
    });

    const markup = renderToStaticMarkup(
      React.createElement(SubscriptionDashboard, {
        user: BASE_USER,
        subscription: BASE_SUBSCRIPTION,
        planPresentation: normalPresentation,
        billingProvider: "paystack",
        searchParams: {},
        quotaMetrics: BASE_QUOTA_METRICS,
        quotaMatrix: null,
      })
    );

    // Normal user sees the plan title
    assert.match(markup, /Pro Plan/);

    // Negative / security checks: internal diagnostic content MUST be absent
    assert.doesNotMatch(markup, /Access and billing are separate/);
    assert.doesNotMatch(markup, /Founder access/);
    assert.doesNotMatch(markup, /Founder-selected plan/);
    assert.doesNotMatch(markup, /Payment Rail/);
    assert.doesNotMatch(markup, /Local Database/);
    assert.doesNotMatch(markup, /Manage founder plan selection/);
    assert.doesNotMatch(
      markup,
      /Founder access provides product entitlements independently/
    );
  }
);

test(
  "SubscriptionDashboard renders diagnostic telemetry section and payment rail for operators",
  () => {
    const operatorPresentation = buildPlanPresentation({
      founderAccess: true,
      effectivePlan: "enterprise",
      accessSource: "founder_selection",
      selection: {
        selectedPlan: "enterprise",
        startsAt: new Date("2026-01-01"),
        endsAt: null,
      },
      subscription: {
        plan: "free",
        status: "active",
        paymentProvider: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      },
      overrides: [],
      isOperator: true,
    });

    const markup = renderToStaticMarkup(
      React.createElement(SubscriptionDashboard, {
        user: { ...BASE_USER, plan: "enterprise" },
        subscription: null,
        planPresentation: operatorPresentation,
        billingProvider: "paystack",
        searchParams: {},
        quotaMetrics: {
          ...BASE_QUOTA_METRICS,
          ordinaryQuota: "Unlimited",
          premiumQuota: "Unlimited",
          ordinaryUsed: 0,
          premiumUsed: 0,
        },
        quotaMatrix: null,
      })
    );

    // Operator sees diagnostic telemetry section
    assert.match(markup, /Access and billing are separate/);
    assert.match(markup, /Founder access/);
    assert.match(markup, /Payment Rail/);
    assert.match(markup, /Effective access plan/);
    assert.match(markup, /Founder-selected plan/);
    assert.match(markup, /Purchased subscription/);
    assert.match(markup, /Administrative overrides/);
    assert.match(markup, /Manage founder plan selection/);
  }
);
