import assert from "node:assert/strict";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import { buildPlanPresentation } from "@/lib/plan-presentation";

const require = createRequire(import.meta.url);

// Mock CSS modules
require.extensions[".css"] = (module) => {
  module.exports = {
    default: new Proxy({}, { get: (_target, key) => String(key) }),
  };
};

const { ProfileClient } = require("./ProfileClient") as typeof import("./ProfileClient");

test("ProfileClient renders clean 'Your plan' summary for normal users without operator fields", () => {
  const normalUserPlanPresentation = buildPlanPresentation({
    founderAccess: false,
    effectivePlan: "free",
    accessSource: "billing_subscription",
    selection: null,
    subscription: {
      plan: "free",
      status: "active",
      paymentProvider: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    },
    overrides: [],
    isOperator: false,
  });

  const markup = renderToStaticMarkup(
    React.createElement(ProfileClient, {
      initialUser: {
        id: "normal-user-1",
        name: "Normal User",
        email: "normal@example.com",
        image: null,
        bio: null,
        role: "user",
        githubHandle: null,
        linkedProviders: [],
        availableProviders: [],
        createdAt: "2026-10-01T00:00:00.000Z",
        subscription: { plan: "free", status: "active", currentPeriodEnd: null },
        planPresentation: normalUserPlanPresentation,
        counts: {
          apiKeys: 1,
          connectors: 0,
          workflows: 2,
          memoryRecords: 0,
          supportTickets: 0,
          skillActivations: 5,
        },
      },
    })
  );

  // Normal user sees clean summary
  assert.match(markup, /<h3[^>]*>Your plan<\/h3>/);
  assert.match(markup, /Current plan/);
  assert.match(markup, /free tier/);
  assert.match(markup, /Upgrade plan/);

  // Negative checks: Zero operator terminology or diagnostic fields
  assert.doesNotMatch(markup, /Founder access/);
  assert.doesNotMatch(markup, /Founder plan selection/);
  assert.doesNotMatch(markup, /Effective access plan/);
  assert.doesNotMatch(markup, /Administrative overrides/);
  assert.doesNotMatch(markup, /Manage founder plan selection/);
  assert.doesNotMatch(markup, /billing subscription/);
  assert.doesNotMatch(markup, /no billing provider/);
});

test("ProfileClient renders full 'Plan and access' diagnostic panel for operators", () => {
  const operatorPlanPresentation = buildPlanPresentation({
    founderAccess: true,
    effectivePlan: "enterprise",
    accessSource: "founder_selection",
    selection: { selectedPlan: "enterprise", startsAt: new Date("2026-01-01"), endsAt: null },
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
    React.createElement(ProfileClient, {
      initialUser: {
        id: "operator-user-1",
        name: "Operator User",
        email: "founder@example.com",
        image: null,
        bio: null,
        role: "platform_owner",
        githubHandle: "founder-gh",
        linkedProviders: [],
        availableProviders: [],
        createdAt: "2026-09-01T00:00:00.000Z",
        subscription: { plan: "free", status: "active", currentPeriodEnd: null },
        planPresentation: operatorPlanPresentation,
        counts: {
          apiKeys: 3,
          connectors: 2,
          workflows: 5,
          memoryRecords: 10,
          supportTickets: 1,
          skillActivations: 20,
        },
      },
    })
  );

  // Operator sees full diagnostic panel
  assert.match(markup, /<h3[^>]*>Plan and access<\/h3>/);
  assert.match(markup, /Founder access/);
  assert.match(markup, /Effective access plan/);
  assert.match(markup, /Founder plan selection/);
  assert.match(markup, /Purchased subscription/);
  assert.match(markup, /Administrative overrides/);
  assert.match(markup, /Manage founder plan selection/);
});
