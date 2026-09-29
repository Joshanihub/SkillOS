import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

export interface DecisionAuditEventData {
  id: string;
  type: string;
  createdAt: Date | string;
  alignedWithAi: boolean;
  context: string;
  aiModel?: string;
  aiRecommendation: string;
  aiConfidence?: string;
  aiReasoning?: string;
  aiEvidenceCited?: string[];
  aiWarningsIssued?: string[];
  humanDecision: string;
  humanDecisionConfidence?: string;
  humanStatedReason?: string;
  humanOutcomePrediction?: string;
  aiAccountabilityTriggered?: boolean;
  humanAccountabilityTriggered?: boolean;
}

export interface DecisionAuditWebhookPayload {
  specVersion: "1.0";
  eventId: string;
  eventType: "decision.created";
  timestamp: string;
  data: DecisionAuditEventData;
}

export interface DispatchAuditResult {
  sent: boolean;
  destination?: string;
  statusCode?: number;
  error?: string;
}

/**
 * Computes a cryptographic HMAC-SHA256 signature for the audit payload.
 */
export function signDecisionAuditPayload(payload: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

/**
 * Verifies the cryptographic HMAC-SHA256 signature on an incoming audit export.
 */
export function verifyDecisionAuditSignature(
  payload: string,
  secret: string | undefined,
  signatureHeader: string | null
): boolean {
  if (!secret || !signatureHeader?.startsWith("sha256=")) {
    return false;
  }
  const expected = signDecisionAuditPayload(payload, secret);
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(signatureHeader, "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Builds the canonical structured audit payload for compliance export.
 */
export function buildDecisionAuditPayload(
  data: DecisionAuditEventData
): { payloadString: string; payloadObj: DecisionAuditWebhookPayload } {
  const payloadObj: DecisionAuditWebhookPayload = {
    specVersion: "1.0",
    eventId: `evt_${randomUUID()}`,
    eventType: "decision.created",
    timestamp: new Date().toISOString(),
    data,
  };
  return {
    payloadObj,
    payloadString: JSON.stringify(payloadObj),
  };
}

/**
 * Asynchronously dispatches a cryptographically signed decision audit event
 * to the configured external compliance webhook destination (e.g. S3 ingest, Datadog, CloudWatch).
 * Does NOT throw errors to prevent interrupting primary decision persistence.
 */
export async function dispatchDecisionAuditEvent(
  data: DecisionAuditEventData,
  overrides?: { webhookUrl?: string; webhookSecret?: string; timeoutMs?: number }
): Promise<DispatchAuditResult> {
  const webhookUrl = overrides?.webhookUrl || process.env.DECISION_AUDIT_WEBHOOK_URL;
  const webhookSecret = overrides?.webhookSecret || process.env.DECISION_AUDIT_WEBHOOK_SECRET || "";
  const timeoutMs = overrides?.timeoutMs || 4000;

  if (!webhookUrl) {
    // Audit stream destination is optional; silently skip if not configured.
    return { sent: false };
  }

  const { payloadString, payloadObj } = buildDecisionAuditPayload(data);
  const signature = webhookSecret ? signDecisionAuditPayload(payloadString, webhookSecret) : "";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "SkillOS Labs Inc-AuditStream/1.0",
    "X-SkillOS Labs Inc-Event": payloadObj.eventType,
    "X-SkillOS Labs Inc-Delivery": payloadObj.eventId,
    "X-SkillOS Labs Inc-Timestamp": payloadObj.timestamp,
  };

  if (signature) {
    headers["X-SkillOS Labs Inc-Signature"] = signature;
  }

  try {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
    if (timeoutHandle.unref) timeoutHandle.unref();

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: payloadString,
      signal: controller.signal,
    }).finally(() => clearTimeout(timeoutHandle));

    if (!response.ok) {
      const errorMsg = `Audit destination returned HTTP ${response.status}: ${response.statusText}`;
      console.warn(`[decision-audit-stream] Webhook delivery failed: ${errorMsg}`);
      return { sent: false, destination: webhookUrl, statusCode: response.status, error: errorMsg };
    }

    return { sent: true, destination: webhookUrl, statusCode: response.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[decision-audit-stream] Failed to deliver decision audit webhook: ${msg}`);
    return { sent: false, destination: webhookUrl, error: msg };
  }
}
