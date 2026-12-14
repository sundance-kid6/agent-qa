-- AlterTable
ALTER TABLE "QACatalogCoverageResult" ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "categoryPath" TEXT,
ADD COLUMN     "categorySearch" TEXT;

-- CreateTable
CREATE TABLE "QALibraryQuestion" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "parentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "resultJson" TEXT,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QALibraryQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QALibrarySource" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,

    CONSTRAINT "QALibrarySource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QALibraryQuestion_shop_createdAt_idx" ON "QALibraryQuestion"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "QALibraryQuestion_shop_status_createdAt_idx" ON "QALibraryQuestion"("shop", "status", "createdAt");

-- CreateIndex
CREATE INDEX "QALibraryQuestion_expiresAt_idx" ON "QALibraryQuestion"("expiresAt");

-- CreateIndex
CREATE INDEX "QALibrarySource_shop_documentId_idx" ON "QALibrarySource"("shop", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "QALibrarySource_questionId_documentId_key" ON "QALibrarySource"("questionId", "documentId");

-- CreateIndex
CREATE INDEX "QADocumentTerm_shop_term_documentId_revision_idx" ON "QADocumentTerm"("shop", "term", "documentId", "revision");

-- CreateIndex
CREATE INDEX "QACatalogCoverageResult_shop_runId_categorySearch_idx" ON "QACatalogCoverageResult"("shop", "runId", "categorySearch");

-- AddForeignKey
ALTER TABLE "QALibrarySource" ADD CONSTRAINT "QALibrarySource_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "QALibraryQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QALibrarySource" ADD CONSTRAINT "QALibrarySource_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "QADocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

