-- How often sign-ins and floods are turned away, for each ten minutes.
-- A new table only, so the code already live carries on as it is.
-- CreateTable
CREATE TABLE "SecurityCount" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "SecurityCount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SecurityCount_at_idx" ON "SecurityCount"("at");
