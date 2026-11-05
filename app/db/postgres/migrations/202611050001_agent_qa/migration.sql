-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" TIMESTAMP(3),
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductSnapshot" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "originalTitle" TEXT NOT NULL,
    "originalBodyHtml" TEXT NOT NULL,
    "originalMetafields" TEXT NOT NULL,
    "enrichedTitle" TEXT NOT NULL,
    "enrichedMetafields" TEXT NOT NULL,
    "readinessScoreBefore" INTEGER NOT NULL,
    "readinessScoreAfter" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "appliedAt" TIMESTAMP(3),
    "revertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BatchAudit" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "totalProducts" INTEGER NOT NULL,
    "averageScore" INTEGER NOT NULL,
    "criticalGaps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BatchAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QASettings" (
    "shop" TEXT NOT NULL,
    "installed" BOOLEAN NOT NULL DEFAULT true,
    "scheduleEnabled" BOOLEAN NOT NULL DEFAULT false,
    "intervalHours" INTEGER NOT NULL DEFAULT 24,
    "nextRunAt" TIMESTAMP(3),
    "activeRunId" TEXT,
    "retentionDays" INTEGER NOT NULL DEFAULT 30,
    "country" TEXT NOT NULL DEFAULT 'US',
    "language" TEXT NOT NULL DEFAULT 'en',
    "alertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QASettings_pkey" PRIMARY KEY ("shop")
);

-- CreateTable
CREATE TABLE "QARun" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "trigger" TEXT NOT NULL DEFAULT 'manual',
    "status" TEXT NOT NULL DEFAULT 'queued',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "truthJson" TEXT,
    "finalTruthJson" TEXT,
    "discoveryJson" TEXT,
    "summaryJson" TEXT,
    "error" TEXT,

    CONSTRAINT "QARun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QAResult" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT,
    "transport" TEXT NOT NULL,
    "verdict" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "evidenceJson" TEXT NOT NULL,
    "rawJson" TEXT NOT NULL,
    "elapsedMs" INTEGER NOT NULL,
    "reviewedVerdict" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "QAResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QAAlert" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QAAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductSnapshot_shop_productId_idx" ON "ProductSnapshot"("shop", "productId");

-- CreateIndex
CREATE INDEX "ProductSnapshot_status_idx" ON "ProductSnapshot"("status");

-- CreateIndex
CREATE INDEX "QARun_shop_createdAt_idx" ON "QARun"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "QARun_status_createdAt_idx" ON "QARun"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QAResult_runId_questionId_key" ON "QAResult"("runId", "questionId");

-- CreateIndex
CREATE INDEX "QAAlert_shop_createdAt_idx" ON "QAAlert"("shop", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QAAlert_shop_fingerprint_key" ON "QAAlert"("shop", "fingerprint");

-- AddForeignKey
ALTER TABLE "QAResult" ADD CONSTRAINT "QAResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "QARun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
