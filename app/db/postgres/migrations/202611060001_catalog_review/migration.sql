-- CreateTable
CREATE TABLE "CatalogReviewRun" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "schemaVersion" TEXT NOT NULL DEFAULT 'catalog-review-v1',
    "sourcesJson" TEXT NOT NULL,
    "unresolvedJson" TEXT NOT NULL,
    "budgetJson" TEXT NOT NULL,
    "moreProducts" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogReviewRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogProposal" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "proposalJson" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogReviewEvent" (
    "id" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "beforeJson" TEXT NOT NULL,
    "afterJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogReviewEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogReviewRun_shop_createdAt_idx" ON "CatalogReviewRun"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "CatalogProposal_runId_status_idx" ON "CatalogProposal"("runId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogProposal_runId_targetKey_key" ON "CatalogProposal"("runId", "targetKey");

-- CreateIndex
CREATE INDEX "CatalogReviewEvent_proposalId_createdAt_idx" ON "CatalogReviewEvent"("proposalId", "createdAt");

-- AddForeignKey
ALTER TABLE "CatalogProposal" ADD CONSTRAINT "CatalogProposal_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CatalogReviewRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogReviewEvent" ADD CONSTRAINT "CatalogReviewEvent_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "CatalogProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

