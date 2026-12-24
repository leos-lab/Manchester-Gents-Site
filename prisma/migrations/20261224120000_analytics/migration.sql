-- Analytics: website visits, how members sign in and app update take-up.
-- New tables only, so the code already live carries on as it is.
-- CreateEnum
CREATE TYPE "SignInKind" AS ENUM ('IPHONE_APP', 'ANDROID_APP', 'APP', 'WEB');

-- CreateTable
CREATE TABLE "SignIn" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "SignInKind" NOT NULL,
    "osVersion" TEXT,
    "appVersion" TEXT,
    "signedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "SignIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignInOptOut" (
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignInOptOut_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "ActivityDay" (
    "day" DATE NOT NULL,
    "webOnly" INTEGER NOT NULL,
    "appOnly" INTEGER NOT NULL,
    "both" INTEGER NOT NULL,

    CONSTRAINT "ActivityDay_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "PageVisit" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "visitor" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "referrer" TEXT,
    "source" TEXT,
    "medium" TEXT,
    "campaign" TEXT,
    "content" TEXT,
    "country" TEXT,
    "region" TEXT,
    "city" TEXT,
    "device" TEXT NOT NULL,

    CONSTRAINT "PageVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebJoin" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "referrer" TEXT,
    "source" TEXT,
    "medium" TEXT,
    "campaign" TEXT,

    CONSTRAINT "WebJoin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppInstall" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "runtimeVersion" TEXT NOT NULL,
    "updateId" TEXT,
    "builtIn" BOOLEAN NOT NULL,
    "onLatest" BOOLEAN NOT NULL,
    "failedUpdateIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppInstall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppInstallUpdate" (
    "installId" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppInstallUpdate_pkey" PRIMARY KEY ("installId","updateId")
);

-- CreateTable
CREATE TABLE "AppUpdate" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "runtimeVersion" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "message" TEXT NOT NULL,

    CONSTRAINT "AppUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SignIn_userId_idx" ON "SignIn"("userId");

-- CreateIndex
CREATE INDEX "SignIn_lastUsedAt_idx" ON "SignIn"("lastUsedAt");

-- CreateIndex
CREATE INDEX "PageVisit_day_idx" ON "PageVisit"("day");

-- CreateIndex
CREATE INDEX "WebJoin_day_idx" ON "WebJoin"("day");

-- CreateIndex
CREATE INDEX "AppInstall_lastSeenAt_idx" ON "AppInstall"("lastSeenAt");

-- AddForeignKey
ALTER TABLE "SignIn" ADD CONSTRAINT "SignIn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignInOptOut" ADD CONSTRAINT "SignInOptOut_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstallUpdate" ADD CONSTRAINT "AppInstallUpdate_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

