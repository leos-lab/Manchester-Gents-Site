-- CreateTable
CREATE TABLE "Supporter" (
    "userId" TEXT NOT NULL,
    "stripeCustomerId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "status" TEXT,
    "amountPence" INTEGER,
    "since" TIMESTAMP(3),
    "paidUntil" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "shown" BOOLEAN NOT NULL DEFAULT true,
    "checkoutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supporter_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Supporter_stripeCustomerId_key" ON "Supporter"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "Supporter_subscriptionId_key" ON "Supporter"("subscriptionId");

-- CreateIndex
CREATE INDEX "Supporter_status_idx" ON "Supporter"("status");

-- AddForeignKey
ALTER TABLE "Supporter" ADD CONSTRAINT "Supporter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
