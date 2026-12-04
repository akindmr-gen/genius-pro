-- CreateTable
CREATE TABLE "PayoutAttempt" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "providerId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutRefund" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "amount" DECIMAL(20,4) NOT NULL,
    "matched" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'AWAITING_FUNDS',
    "requestedById" TEXT,
    "lineIds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutRefund_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PayoutAttempt_createdAt_idx" ON "PayoutAttempt"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutAttempt_transactionId_attempt_key" ON "PayoutAttempt"("transactionId", "attempt");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutRefund_transactionId_key" ON "PayoutRefund"("transactionId");
