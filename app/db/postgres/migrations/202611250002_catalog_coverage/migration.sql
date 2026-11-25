-- CreateTable
CREATE TABLE "QACatalogCoverageResult" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "variants" INTEGER NOT NULL,
    "coveragePercent" INTEGER NOT NULL,
    "checksJson" TEXT NOT NULL,
    "issuesJson" TEXT NOT NULL,

    CONSTRAINT "QACatalogCoverageResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QACatalogCoverageResult_shop_runId_productId_idx" ON "QACatalogCoverageResult"("shop", "runId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "QACatalogCoverageResult_runId_productId_key" ON "QACatalogCoverageResult"("runId", "productId");

-- AddForeignKey
ALTER TABLE "QACatalogCoverageResult" ADD CONSTRAINT "QACatalogCoverageResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "QARun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

