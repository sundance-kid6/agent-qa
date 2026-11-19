-- CreateTable
CREATE TABLE "QADocument" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "sha256" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "extractionJson" TEXT,
    "sourceReviewedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QADocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QADocumentQuestion" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "parentId" TEXT,
    "sourceRevision" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "resultJson" TEXT,
    "reviewedVerdict" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "QADocumentQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QADocumentUsage" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "uploads" INTEGER NOT NULL DEFAULT 0,
    "questions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "QADocumentUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QADocument_shop_createdAt_idx" ON "QADocument"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "QADocument_status_createdAt_idx" ON "QADocument"("status", "createdAt");

-- CreateIndex
CREATE INDEX "QADocument_expiresAt_idx" ON "QADocument"("expiresAt");

-- CreateIndex
CREATE INDEX "QADocumentQuestion_shop_createdAt_idx" ON "QADocumentQuestion"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "QADocumentQuestion_documentId_createdAt_idx" ON "QADocumentQuestion"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "QADocumentQuestion_status_createdAt_idx" ON "QADocumentQuestion"("status", "createdAt");

-- CreateIndex
CREATE INDEX "QADocumentUsage_shop_day_idx" ON "QADocumentUsage"("shop", "day");

-- AddForeignKey
ALTER TABLE "QADocumentQuestion" ADD CONSTRAINT "QADocumentQuestion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "QADocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
