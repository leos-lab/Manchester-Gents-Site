-- Chosen beta testers, their checklist ticks and their feedback (/selected-beta-tester).
-- CreateEnum
CREATE TYPE "BetaFeedbackKind" AS ENUM ('STOPPED', 'ANNOYING', 'IDEA');

-- CreateEnum
CREATE TYPE "BetaFeedbackStatus" AS ENUM ('NEW', 'LOOKING', 'FIXED');

-- CreateTable
CREATE TABLE "BetaTester" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invitedAt" TIMESTAMP(3),
    "googleEmail" TEXT,
    "googleAddedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),

    CONSTRAINT "BetaTester_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BetaTesterTick" (
    "userId" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BetaTesterTick_pkey" PRIMARY KEY ("userId","task")
);

-- CreateTable
CREATE TABLE "BetaFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "task" TEXT,
    "body" TEXT NOT NULL,
    "kind" "BetaFeedbackKind",
    "device" TEXT,
    "screenshotRef" TEXT,
    "status" "BetaFeedbackStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BetaFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BetaTester_userId_key" ON "BetaTester"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BetaTester_email_key" ON "BetaTester"("email");

-- CreateIndex
CREATE INDEX "BetaFeedback_status_createdAt_idx" ON "BetaFeedback"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BetaFeedback_userId_idx" ON "BetaFeedback"("userId");

-- AddForeignKey
ALTER TABLE "BetaTester" ADD CONSTRAINT "BetaTester_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BetaTesterTick" ADD CONSTRAINT "BetaTesterTick_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BetaFeedback" ADD CONSTRAINT "BetaFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

