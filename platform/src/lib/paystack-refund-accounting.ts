export type RefundedInvoiceStatus = "partially_refunded" | "refunded";

export interface ProcessedInvoiceRefundState {
  status: RefundedInvoiceStatus;
  totalRefundedMinorUnits: number;
}

/** Returns the next invoice state, refusing negative, non-integer, or excess refunds. */
export function calculateProcessedRefundState(
  invoiceTotalMinorUnits: number,
  priorRefundedMinorUnits: number,
  nextRefundMinorUnits: number,
): ProcessedInvoiceRefundState {
  if (![invoiceTotalMinorUnits, priorRefundedMinorUnits, nextRefundMinorUnits].every(Number.isSafeInteger) ||
      invoiceTotalMinorUnits <= 0 || priorRefundedMinorUnits < 0 || nextRefundMinorUnits <= 0) {
    throw new RangeError("Refund accounting values must be positive safe minor-unit integers.");
  }

  const totalRefundedMinorUnits = priorRefundedMinorUnits + nextRefundMinorUnits;
  if (!Number.isSafeInteger(totalRefundedMinorUnits) || totalRefundedMinorUnits > invoiceTotalMinorUnits) {
    throw new RangeError("Processed refunds cannot exceed the invoice total.");
  }

  return {
    status: totalRefundedMinorUnits === invoiceTotalMinorUnits ? "refunded" : "partially_refunded",
    totalRefundedMinorUnits,
  };
}
