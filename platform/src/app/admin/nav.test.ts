import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN_NAV } from "./nav";

test("admin navigation exposes Agent Passports exactly once", () => {
  const passportLinks = ADMIN_NAV.filter((entry) => entry.href === "/admin/agent-passports");

  assert.equal(passportLinks.length, 1);
  assert.equal(passportLinks[0]?.label, "Agent Passports");
});

test("admin navigation does not duplicate route targets", () => {
  const routeTargets = ADMIN_NAV.map((entry) => entry.href);

  assert.equal(new Set(routeTargets).size, routeTargets.length);
});
