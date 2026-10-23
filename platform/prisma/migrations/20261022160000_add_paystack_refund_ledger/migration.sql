CREATE TABLE "paystack_refunds" (
  "id" TEXT NOT NULL,
  "refundReference" TEXT NOT NULL,
  "transactionReference" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'processed',
  "providerProcessedAt" TIMESTAMP(3),
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "paystack_refunds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "paystack_refunds_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "paystack_refunds_refundReference_key" ON "paystack_refunds"("refundReference");
CREATE INDEX "paystack_refunds_invoiceId_recordedAt_idx" ON "paystack_refunds"("invoiceId", "recordedAt");
CREATE INDEX "paystack_refunds_transactionReference_idx" ON "paystack_refunds"("transactionReference");
