-- Gastos compartidos y hora del movimiento.
-- Solo agrega columnas, tipos y una tabla nueva: no cambia montos ni fechas existentes.

ALTER TYPE "FlowType" ADD VALUE IF NOT EXISTS 'REIMBURSEMENT';

CREATE TYPE "ExpensePayer" AS ENUM ('KAREH', 'KATIA', 'ADMIN');
CREATE TYPE "FundingTreatment" AS ENUM ('REIMBURSABLE', 'CONTRIBUTION');

ALTER TABLE "CashFlow" ADD COLUMN "cashAmount" DECIMAL(10,2);
ALTER TABLE "CashFlow" ADD COLUMN "hasTime" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "CashFlow" ADD COLUMN "reimbursedFundingId" TEXT;

-- Los movimientos guardados solo con fecha quedaron a las 12:00 de Argentina (15:00 UTC)
-- o a medianoche UTC: se marcan sin hora para mostrar solo el día.
UPDATE "CashFlow"
SET "hasTime" = false
WHERE (EXTRACT(HOUR FROM "date") = 15 OR EXTRACT(HOUR FROM "date") = 0)
  AND EXTRACT(MINUTE FROM "date") = 0
  AND EXTRACT(SECOND FROM "date") = 0;

CREATE TABLE "ExpenseFunding" (
  "id" TEXT NOT NULL,
  "cashFlowId" TEXT NOT NULL,
  "payer" "ExpensePayer" NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "paidAt" TIMESTAMP(3) NOT NULL,
  "treatment" "FundingTreatment",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExpenseFunding_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ExpenseFunding_cashFlowId_idx" ON "ExpenseFunding"("cashFlowId");
CREATE INDEX "ExpenseFunding_payer_idx" ON "ExpenseFunding"("payer");
CREATE INDEX "CashFlow_reimbursedFundingId_idx" ON "CashFlow"("reimbursedFundingId");

ALTER TABLE "ExpenseFunding" ADD CONSTRAINT "ExpenseFunding_cashFlowId_fkey"
  FOREIGN KEY ("cashFlowId") REFERENCES "CashFlow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CashFlow" ADD CONSTRAINT "CashFlow_reimbursedFundingId_fkey"
  FOREIGN KEY ("reimbursedFundingId") REFERENCES "ExpenseFunding"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
