import test from "node:test";
import assert from "node:assert/strict";
import { InformationFlowController } from "./information-flow-isolation";

test("IFC: public channels can freely flow into restricted channels", () => {
  const ifc = new InformationFlowController();
  ifc.appendMessage("chan_public", { role: "user", content: "General inquiry" }, "public");
  ifc.appendMessage("chan_restricted", { role: "user", content: "Patient secret notes" }, "restricted");

  const flow = ifc.canFlow("chan_public", "chan_restricted");
  assert.equal(flow.allowed, true);
});

test("IFC: restricted channels BLOCKED from flowing into public channels without sanitization", () => {
  const ifc = new InformationFlowController();
  ifc.appendMessage("chan_restricted", { role: "user", content: "Secret token: AKIA12345" }, "restricted");
  ifc.appendMessage("chan_public", { role: "user", content: "Public response channel" }, "public");

  const flow = ifc.canFlow("chan_restricted", "chan_public");
  assert.equal(flow.allowed, false);
  assert.ok(flow.reason?.includes("Information-Flow Violation"));
});

test("IFC: multi-turn isolation prevents permanent session contamination", () => {
  const ifc = new InformationFlowController();

  // Turn 1 (Public inquiry)
  ifc.appendMessage("turn_1", { role: "user", content: "Summarize resume" }, "public");
  assert.equal(ifc.isEgressAllowed("turn_1", "public_hosted_cloud"), true);

  // Turn 2 (Restricted document processing in isolated channel)
  ifc.appendMessage("turn_2_quarantine", { role: "user", content: "Confidential employee salary sheet" }, "restricted");
  assert.equal(ifc.isEgressAllowed("turn_2_quarantine", "public_hosted_cloud"), false);
  assert.equal(ifc.isEgressAllowed("turn_2_quarantine", "local_device"), true);

  // Turn 3 (Public follow-up in new channel is NOT contaminated)
  ifc.appendMessage("turn_3", { role: "user", content: "Write a polite follow-up email" }, "public");
  assert.equal(ifc.isEgressAllowed("turn_3", "public_hosted_cloud"), true);

  // Verify Turn 2 cannot leak into Turn 3
  const leakAttempt = ifc.canFlow("turn_2_quarantine", "turn_3");
  assert.equal(leakAttempt.allowed, false);
});

test("IFC: flowWithSanitization permits declassification when policy filter runs", () => {
  const ifc = new InformationFlowController();
  ifc.appendMessage("chan_restricted", { role: "user", content: "Token is secret_998877" }, "restricted");
  ifc.getOrCreateChannel("chan_public", "public");

  const result = ifc.flowWithSanitization(
    "chan_restricted",
    "chan_public",
    (raw) => raw.replace(/secret_\d+/, "[REDACTED]")
  );

  assert.equal(result.allowed, true);
  assert.equal(result.sanitizedContent, "Token is [REDACTED]");
  const targetChannel = ifc.getOrCreateChannel("chan_public");
  assert.ok(targetChannel.messages[0].content.includes("[REDACTED]"));
});
