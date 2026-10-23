export interface ProcessedPaystackRefund {
  refundReference: string;
  transactionReference: string;
  amount: number;
  currency: string;
  providerProcessedAt: Date | null;
}

export class PaystackRefundPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackRefundPayloadError";
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function reference(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function amountInMinorUnits(value: unknown): number | null {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Parse the official refund.processed payload; pending refund events never change invoice state. */
export function parseProcessedPaystackRefund(payload: unknown): ProcessedPaystackRefund | null {
  const envelope = asRecord(payload);
  const data = asRecord(envelope?.data);
  if (envelope?.event !== "refund.processed") return null;
  if (data?.status !== "processed") {
    throw new PaystackRefundPayloadError("A refund.processed event must include a processed refund status.");
  }

  const nestedTransaction = asRecord(data.transaction);
  const refundReference = reference(data.refund_reference);
  const transactionReference = reference(data.transaction_reference) ?? reference(nestedTransaction?.reference);
  const amount = amountInMinorUnits(data.amount);
  const currency = typeof data.currency === "string" ? data.currency.trim().toUpperCase() : "";
  const rawProcessedAt = data.processed_at ?? data.refunded_at;
  const providerProcessedAt = typeof rawProcessedAt === "string" ? new Date(rawProcessedAt) : null;

  if (!refundReference || !transactionReference || amount === null || !/^[A-Z]{3}$/.test(currency)) {
    throw new PaystackRefundPayloadError("A processed Paystack refund is missing its refund reference, transaction reference, amount, or currency.");
  }
  if (providerProcessedAt && !Number.isFinite(providerProcessedAt.getTime())) {
    throw new PaystackRefundPayloadError("The Paystack refund processed timestamp is invalid.");
  }

  return { refundReference, transactionReference, amount, currency, providerProcessedAt };
}
