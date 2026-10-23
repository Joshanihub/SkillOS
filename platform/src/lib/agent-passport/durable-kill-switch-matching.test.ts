import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesKillSwitchCapability } from "./durable-kill-switch-store";

test("capability controls match exact execution capabilities", () => {
  assert.equal(matchesKillSwitchCapability("skill.review", ["skill.review", "agent.execute"]), true);
  assert.equal(matchesKillSwitchCapability("skill.review", ["skill.publish", "agent.execute"]), false);
});

test("capability namespace controls match descendants without matching adjacent namespaces", () => {
  assert.equal(matchesKillSwitchCapability("billing.*", ["billing.refund", "workflow.execute"]), true);
  assert.equal(matchesKillSwitchCapability("billing.*", ["billing", "billingAdmin.refund"]), false);
});
