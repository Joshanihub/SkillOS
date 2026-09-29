import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  buildDecisionAuditPayload,
  signDecisionAuditPayload,
  verifyDecisionAuditSignature,
  dispatchDecisionAuditEvent,
  DecisionAuditEventData,
} from "./decision-audit-stream";

const sampleData: DecisionAuditEventData = {
  id: "test-decision-001",
  type: "BOARDROOM_VERDICT",
  createdAt: "2026-09-09T08:00:00.000Z",
  alignedWithAi: true,
  context: "Series B loan underwriting approval test",
  aiModel: "SkillOS Labs Inc-grounding-sds-v1",
  aiRecommendation: "APPROVE",
  aiConfidence: "HIGH",
  aiReasoning: "Strong DSCR and operating margin",
  humanDecision: "APPROVED",
  humanDecisionConfidence: "HIGH",
  humanStatedReason: "Concur with credit committee",
  aiAccountabilityTriggered: false,
  humanAccountabilityTriggered: false,
};

test("buildDecisionAuditPayload creates compliant audit payload envelope", () => {
  const { payloadObj, payloadString } = buildDecisionAuditPayload(sampleData);

  assert.equal(payloadObj.specVersion, "1.0");
  assert.equal(payloadObj.eventType, "decision.created");
  assert.match(payloadObj.eventId, /^evt_[a-f0-9-]+$/);
  assert.ok(payloadObj.timestamp);
  assert.equal(payloadObj.data.id, "test-decision-001");
  assert.equal(payloadObj.data.alignedWithAi, true);

  const parsed = JSON.parse(payloadString);
  assert.equal(parsed.eventId, payloadObj.eventId);
});

test("signDecisionAuditPayload and verifyDecisionAuditSignature validate authenticity", () => {
  const secret = "test-super-secret-key-1234567890";
  const { payloadString } = buildDecisionAuditPayload(sampleData);

  const signature = signDecisionAuditPayload(payloadString, secret);
  assert.match(signature, /^sha256=[a-f0-9]{64}$/);

  // Valid signature verification
  const valid = verifyDecisionAuditSignature(payloadString, secret, signature);
  assert.equal(valid, true);

  // Tampered payload rejected
  const tampered = payloadString.replace("APPROVED", "REJECTED");
  const invalidPayload = verifyDecisionAuditSignature(tampered, secret, signature);
  assert.equal(invalidPayload, false);

  // Tampered secret rejected
  const invalidSecret = verifyDecisionAuditSignature(payloadString, "wrong-secret", signature);
  assert.equal(invalidSecret, false);

  // Malformed signature header rejected
  const malformedHeader = verifyDecisionAuditSignature(payloadString, secret, "md5=invalid");
  assert.equal(malformedHeader, false);
});

test("dispatchDecisionAuditEvent streams signed payload to HTTP webhook receiver", async () => {
  const secret = "stream-secret-key-abcdef";
  let receivedPayload = "";
  let receivedHeaders: http.IncomingHttpHeaders = {};

  // Spin up temporary local webhook destination
  const server = http.createServer((req, res) => {
    receivedHeaders = req.headers;
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      receivedPayload = body;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ received: true }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const webhookUrl = `http://127.0.0.1:${address.port}/webhook`;

  try {
    const result = await dispatchDecisionAuditEvent(sampleData, {
      webhookUrl,
      webhookSecret: secret,
      timeoutMs: 3000,
    });

    assert.equal(result.sent, true);
    assert.equal(result.statusCode, 200);

    // Verify received headers
    assert.equal(receivedHeaders["x-SkillOS Labs Inc-event"], "decision.created");
    assert.ok(receivedHeaders["x-SkillOS Labs Inc-delivery"]);
    assert.ok(receivedHeaders["x-SkillOS Labs Inc-timestamp"]);
    const sigHeader = receivedHeaders["x-SkillOS Labs Inc-signature"] as string;
    assert.ok(sigHeader);

    // Verify receiver can cryptographically authenticate payload
    const authentic = verifyDecisionAuditSignature(receivedPayload, secret, sigHeader);
    assert.equal(authentic, true);

    const parsedReceived = JSON.parse(receivedPayload);
    assert.equal(parsedReceived.data.id, sampleData.id);
  } finally {
    server.close();
  }
});

test("dispatchDecisionAuditEvent fails gracefully when destination returns 500 without throwing", async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Internal Server Error");
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const webhookUrl = `http://127.0.0.1:${address.port}/webhook`;

  try {
    const result = await dispatchDecisionAuditEvent(sampleData, {
      webhookUrl,
      timeoutMs: 2000,
    });

    assert.equal(result.sent, false);
    assert.equal(result.statusCode, 500);
    assert.match(result.error || "", /HTTP 500/);
  } finally {
    server.close();
  }
});

test("dispatchDecisionAuditEvent skips silently when webhookUrl is not set", async () => {
  const result = await dispatchDecisionAuditEvent(sampleData, {
    webhookUrl: "",
  });
  assert.equal(result.sent, false);
});
