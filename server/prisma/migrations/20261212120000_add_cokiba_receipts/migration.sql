-- Recibos de pago de COKIBA (solo agrega tablas; no modifica datos existentes).
CREATE TABLE IF NOT EXISTS "CokibaReceipt" (
  "id" TEXT NOT NULL,
  "receiptNumber" TEXT NOT NULL,
  "paymentDate" TIMESTAMP(3) NOT NULL,
  "grossAmount" DECIMAL(12,2) NOT NULL,
  "contributionAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "subsidyAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "bankFeeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "coinsuranceAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "matriculaAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "otherDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "netAmount" DECIMAL(12,2) NOT NULL,
  "account" TEXT NOT NULL DEFAULT 'BANCO_PROVINCIA',
  "notes" TEXT,
  "cashFlowId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CokibaReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CokibaReceiptLine" (
  "id" TEXT NOT NULL,
  "receiptId" TEXT NOT NULL,
  "obraSocialId" TEXT,
  "obraSocialName" TEXT NOT NULL,
  "serviceMonth" TEXT,
  "grossAmount" DECIMAL(12,2) NOT NULL,
  "invoiceId" TEXT,
  "billingPaymentId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CokibaReceiptLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CokibaReceipt_receiptNumber_key" ON "CokibaReceipt"("receiptNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "CokibaReceipt_cashFlowId_key" ON "CokibaReceipt"("cashFlowId");
CREATE INDEX IF NOT EXISTS "CokibaReceipt_paymentDate_idx" ON "CokibaReceipt"("paymentDate");
CREATE UNIQUE INDEX IF NOT EXISTS "CokibaReceiptLine_billingPaymentId_key" ON "CokibaReceiptLine"("billingPaymentId");
CREATE INDEX IF NOT EXISTS "CokibaReceiptLine_receiptId_idx" ON "CokibaReceiptLine"("receiptId");
CREATE INDEX IF NOT EXISTS "CokibaReceiptLine_obraSocialId_idx" ON "CokibaReceiptLine"("obraSocialId");
CREATE INDEX IF NOT EXISTS "CokibaReceiptLine_invoiceId_idx" ON "CokibaReceiptLine"("invoiceId");

DO $$ BEGIN
  ALTER TABLE "CokibaReceipt" ADD CONSTRAINT "CokibaReceipt_cashFlowId_fkey" FOREIGN KEY ("cashFlowId") REFERENCES "CashFlow"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "CokibaReceiptLine" ADD CONSTRAINT "CokibaReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "CokibaReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "CokibaReceiptLine" ADD CONSTRAINT "CokibaReceiptLine_obraSocialId_fkey" FOREIGN KEY ("obraSocialId") REFERENCES "ObraSocial"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "CokibaReceiptLine" ADD CONSTRAINT "CokibaReceiptLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "CokibaReceiptLine" ADD CONSTRAINT "CokibaReceiptLine_billingPaymentId_fkey" FOREIGN KEY ("billingPaymentId") REFERENCES "BillingPayment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
