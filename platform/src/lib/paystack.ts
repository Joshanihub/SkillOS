/**
 * Paystack server integration.
 *
 * Failure modes:
 * - Missing or invalid configuration throws PaystackConfigurationError.
 * - Provider network/protocol failures throw PaystackApiError without a secret.
 * - A verification response is not trusted until callers compare reference,
 *   amount, currency, and local payment-attempt ownership.
 */

export type PaystackPlan = "pro" | "team";
export type PaystackInterval = "monthly" | "annual";

export interface PaystackPlanConfiguration {
  planCode: string;
  expectedAmount: number;
  currency: string;
}

export type PaystackPaymentChannel = "card" | "bank" | "ussd" | "qr";

export interface PaystackInitializedTransaction {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export interface PaystackVerifiedTransaction {
  id: string;
  reference: string;
  status: string;
  amount: number;
  currency: string;
  customerCode: string | null;
  subscriptionCode: string | null;
  paidAt: Date | null;
  metadata: Record<string, unknown>;
}

export interface PaystackSubscriptionManagementLink {
  url: string;
}

export function isTrustedPaystackManagementUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const isPaystackHost = url.hostname === "paystack.com" || url.hostname.endsWith(".paystack.com");
    return url.protocol === "https:" && !url.username && !url.password && !url.port && isPaystackHost;
  } catch {
    return false;
  }
}

export class PaystackConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackConfigurationError";
  }
}

export class PaystackApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackApiError";
  }
}

const PAYSTACK_API_URL = "https://api.paystack.co";
// Bound provider latency so network stalls cannot hold a route open indefinitely.
const PAYSTACK_REQUEST_TIMEOUT_MS = 10_000;
const validPlans = new Set<PaystackPlan>(["pro", "team"]);
const validIntervals = new Set<PaystackInterval>(["monthly", "annual"]);

function configurationKey(plan: PaystackPlan, interval: PaystackInterval): string {
  return `PAYSTACK_PLAN_${plan.toUpperCase()}_${interval.toUpperCase()}`;
}

function amountKey(plan: PaystackPlan, interval: PaystackInterval): string {
  return `PAYSTACK_AMOUNT_${plan.toUpperCase()}_${interval.toUpperCase()}`;
}

function parseMinorUnitAmount(rawAmount: string | undefined, envKey: string): number {
  if (!rawAmount || !/^\d+$/.test(rawAmount)) {
    throw new PaystackConfigurationError(`${envKey} must be a positive integer in minor currency units.`);
  }

  const parsedAmount = Number(rawAmount);
  if (!Number.isSafeInteger(parsedAmount) || parsedAmount <= 0) {
    throw new PaystackConfigurationError(`${envKey} must be a positive safe integer in minor currency units.`);
  }

  return parsedAmount;
}

function getConfiguredHttpUrl(envKey: "PAYSTACK_CALLBACK_URL" | "PAYSTACK_WEBHOOK_URL"): URL {
  const rawUrl = process.env[envKey]?.trim();
  if (!rawUrl) {
    throw new PaystackConfigurationError(`${envKey} is not configured.`);
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new PaystackConfigurationError(`${envKey} must be an absolute URL.`);
  }
  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    throw new PaystackConfigurationError(`${envKey} must use http or https.`);
  }
  return parsedUrl;
}

function getSecretKey(): string {
  // PAYSTACK_API_KEY is a legacy/local alias kept for existing deployments.
  // It must be a Paystack secret key; browser publishable keys are never valid
  // for this server-only API client.
  const secretKey = process.env.PAYSTACK_SECRET_KEY ?? process.env.PAYSTACK_API_KEY;
  if (!secretKey) {
    throw new PaystackConfigurationError("PAYSTACK_SECRET_KEY is not configured.");
  }
  return secretKey;
}

/** Paystack signs webhook payloads with the integration secret key. */
export function getPaystackWebhookSigningSecret(): string {
  return getSecretKey();
}

/** Returns the checkout callback URL with a server-generated payment reference. */
export function getPaystackCallbackUrl(reference: string): string {
  const callbackUrl = getConfiguredHttpUrl("PAYSTACK_CALLBACK_URL");
  callbackUrl.searchParams.set("paystack_reference", reference);
  return callbackUrl.toString();
}

/** Validates the operator-recorded webhook endpoint used in the Paystack dashboard. */
export function getPaystackWebhookUrl(): string {
  const webhookUrl = getConfiguredHttpUrl("PAYSTACK_WEBHOOK_URL");
  if (webhookUrl.pathname !== "/api/billing/paystack/webhook") {
    throw new PaystackConfigurationError("PAYSTACK_WEBHOOK_URL must point to /api/billing/paystack/webhook.");
  }
  return webhookUrl.toString();
}

function readObject(rawValue: unknown): Record<string, unknown> {
  if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) return {};
  return rawValue as Record<string, unknown>;
}

function readString(rawValue: unknown): string | null {
  return typeof rawValue === "string" && rawValue.length > 0 ? rawValue : null;
}

function parseMetadata(rawMetadata: unknown): Record<string, unknown> {
  if (typeof rawMetadata === "string") {
    try {
      return readObject(JSON.parse(rawMetadata));
    } catch {
      return {};
    }
  }
  return readObject(rawMetadata);
}

function parseInitializedTransaction(rawResponse: unknown): PaystackInitializedTransaction {
  const response = readObject(rawResponse);
  const payload = readObject(response.data);
  const authorizationUrl = readString(payload.authorization_url);
  const accessCode = readString(payload.access_code);
  const reference = readString(payload.reference);

  if (!authorizationUrl || !accessCode || !reference) {
    throw new PaystackApiError("Paystack returned an incomplete transaction initialization response.");
  }

  return { authorizationUrl, accessCode, reference };
}

function parseVerifiedTransaction(rawResponse: unknown): PaystackVerifiedTransaction {
  const response = readObject(rawResponse);
  const payload = readObject(response.data);
  const id = payload.id;
  const reference = readString(payload.reference);
  const status = readString(payload.status);
  const amount = payload.amount;
  const currency = readString(payload.currency);
  const rawPaidAt = readString(payload.paid_at ?? payload.paidAt);

  if ((typeof id !== "string" && typeof id !== "number") || !reference || !status || typeof amount !== "number" || !currency) {
    throw new PaystackApiError("Paystack returned an incomplete transaction verification response.");
  }

  const customer = readObject(payload.customer);
  const subscription = readObject(payload.subscription);
  const paidAt = rawPaidAt ? new Date(rawPaidAt) : null;
  if (paidAt && !Number.isFinite(paidAt.getTime())) {
    throw new PaystackApiError("Paystack returned an invalid transaction settlement time.");
  }
  return {
    id: String(id),
    reference,
    status,
    amount,
    currency,
    customerCode: readString(customer.customer_code),
    subscriptionCode: readString(subscription.subscription_code),
    paidAt,
    metadata: parseMetadata(payload.metadata),
  };
}

async function paystackRequest(path: string, init: RequestInit): Promise<unknown> {
  const requestController = new AbortController();
  const timeoutHandle = setTimeout(() => requestController.abort(), PAYSTACK_REQUEST_TIMEOUT_MS);
  let response: Response;
  let payload: unknown;
  let requestStage: "fetch" | "body" = "fetch";
  try {
    response = await fetch(`${PAYSTACK_API_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${getSecretKey()}`,
        Accept: "application/json",
        ...init.headers,
      },
      cache: "no-store",
      signal: requestController.signal,
    });
    requestStage = "body";
    payload = await response.json();
  } catch {
    if (requestController.signal.aborted) {
      throw new PaystackApiError("Paystack request timed out. Check provider status before retrying.");
    }
    if (requestStage === "body") {
      throw new PaystackApiError("Paystack returned a non-JSON response.");
    }
    throw new PaystackApiError("Paystack could not be reached. Check provider status before retrying.");
  } finally {
    clearTimeout(timeoutHandle);
  }

  const responseObject = readObject(payload);
  if (!response.ok || responseObject.status !== true) {
    const providerMessage = readString(responseObject.message);
    const errorDetail = `HTTP ${response.status}: ${providerMessage || "Unknown error"}`;
    console.error(`[Paystack API] Request failed: ${errorDetail}`, {
      endpoint: path,
      status: response.status,
      paystackStatus: responseObject.status,
      message: providerMessage,
    });
    throw new PaystackApiError(providerMessage ? `Paystack rejected the request: ${providerMessage}` : "Paystack rejected the request.");
  }

  return payload;
}

/** True only when checkout is explicitly enabled and every server requirement exists. */
export function isPaystackBillingEnabled(): boolean {
  try {
    if (process.env.PAYSTACK_BILLING_ENABLED !== "true") return false;
    getSecretKey();
    getConfiguredHttpUrl("PAYSTACK_CALLBACK_URL");
    getPaystackWebhookUrl();
    getPaystackPlanConfiguration("pro", "monthly");
    getPaystackPlanConfiguration("pro", "annual");
    getPaystackPlanConfiguration("team", "monthly");
    getPaystackPlanConfiguration("team", "annual");
    return true;
  } catch {
    return false;
  }
}

/** Resolves one configured subscription product without guessing a price or currency. */
export function getPaystackPlanConfiguration(plan: PaystackPlan, interval: PaystackInterval): PaystackPlanConfiguration {
  if (!validPlans.has(plan) || !validIntervals.has(interval)) {
    throw new PaystackConfigurationError("Unsupported Paystack plan or billing interval.");
  }

  const planCodeKey = configurationKey(plan, interval);
  const planCode = process.env[planCodeKey]?.trim();
  if (!planCode) {
    throw new PaystackConfigurationError(`${planCodeKey} is not configured.`);
  }

  const currency = process.env.PAYSTACK_CURRENCY?.trim().toUpperCase();
  if (!currency || !/^[A-Z]{3}$/.test(currency)) {
    throw new PaystackConfigurationError("PAYSTACK_CURRENCY must be a three-letter ISO currency code.");
  }

  return {
    planCode,
    expectedAmount: parseMinorUnitAmount(process.env[amountKey(plan, interval)], amountKey(plan, interval)),
    currency,
  };
}

/** Creates a hosted Paystack checkout transaction. It never grants entitlements. */
export async function initializePaystackTransaction(input: {
  email: string;
  reference: string;
  planCode: string;
  currency: string;
  callbackUrl: string;
  metadata: Record<string, string>;
  channels?: PaystackPaymentChannel[];
}): Promise<PaystackInitializedTransaction> {
  const payload = await paystackRequest("/transaction/initialize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      plan: input.planCode,
      reference: input.reference,
      currency: input.currency,
      callback_url: input.callbackUrl,
      metadata: JSON.stringify(input.metadata),
      ...(input.channels && input.channels.length > 0 ? { channels: input.channels } : {}),
    }),
  });

  const initialized = parseInitializedTransaction(payload);
  if (initialized.reference !== input.reference) {
    throw new PaystackApiError("Paystack returned a transaction reference that does not match the requested payment attempt.");
  }
  return initialized;
}

/** Retrieves Paystack's authoritative transaction record for server-side reconciliation. */
export async function verifyPaystackTransaction(reference: string): Promise<PaystackVerifiedTransaction> {
  if (!/^[A-Za-z0-9.=-]+$/.test(reference)) {
    throw new PaystackApiError("Payment reference has an invalid format.");
  }
  const payload = await paystackRequest(`/transaction/verify/${encodeURIComponent(reference)}`, { method: "GET" });
  return parseVerifiedTransaction(payload);
}

/**
 * Returns Paystack's customer-hosted subscription management URL.
 *
 * Failure modes: only provider-issued SUB_ codes are accepted; provider
 * rejection or transport failure throws PaystackApiError. The URL is returned
 * only to the owner after the caller's route handler verifies ownership.
 */
export async function getPaystackSubscriptionManagementLink(subscriptionCode: string): Promise<PaystackSubscriptionManagementLink> {
  if (!/^SUB_[A-Za-z0-9]+$/.test(subscriptionCode)) {
    throw new PaystackApiError("Paystack subscription code has an invalid format.");
  }
  const response = readObject(await paystackRequest(`/subscription/${encodeURIComponent(subscriptionCode)}/manage/link`, { method: "GET" }));
  const data = readObject(response.data);
  const url = readString(data.link);
  if (!url) throw new PaystackApiError("Paystack returned an incomplete subscription management link.");
  if (!isTrustedPaystackManagementUrl(url)) {
    throw new PaystackApiError("Paystack returned an invalid subscription management link.");
  }
  return { url };
}
