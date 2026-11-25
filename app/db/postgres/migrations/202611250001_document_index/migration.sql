-- CreateTable
CREATE TABLE "QADocumentPage" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "page" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "readable" BOOLEAN NOT NULL,

    CONSTRAINT "QADocumentPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QADocumentProduct" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "sku" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "quote" TEXT NOT NULL,

    CONSTRAINT "QADocumentProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QADocumentFact" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "sku" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "quote" TEXT NOT NULL,

    CONSTRAINT "QADocumentFact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QADocumentTerm" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "term" TEXT NOT NULL,
    "page" INTEGER NOT NULL,

    CONSTRAINT "QADocumentTerm_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QADocumentPage_shop_documentId_revision_idx" ON "QADocumentPage"("shop", "documentId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "QADocumentPage_documentId_revision_page_key" ON "QADocumentPage"("documentId", "revision", "page");

-- CreateIndex
CREATE INDEX "QADocumentProduct_shop_documentId_revision_sku_idx" ON "QADocumentProduct"("shop", "documentId", "revision", "sku");

-- CreateIndex
CREATE INDEX "QADocumentProduct_shop_documentId_revision_idx" ON "QADocumentProduct"("shop", "documentId", "revision");

-- CreateIndex
CREATE INDEX "QADocumentFact_shop_documentId_revision_page_idx" ON "QADocumentFact"("shop", "documentId", "revision", "page");

-- CreateIndex
CREATE INDEX "QADocumentFact_shop_documentId_revision_idx" ON "QADocumentFact"("shop", "documentId", "revision");

-- CreateIndex
CREATE INDEX "QADocumentTerm_shop_documentId_revision_term_idx" ON "QADocumentTerm"("shop", "documentId", "revision", "term");

-- CreateIndex
CREATE INDEX "QADocumentTerm_shop_documentId_revision_idx" ON "QADocumentTerm"("shop", "documentId", "revision");

-- AddForeignKey
ALTER TABLE "QADocumentPage" ADD CONSTRAINT "QADocumentPage_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "QADocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QADocumentProduct" ADD CONSTRAINT "QADocumentProduct_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "QADocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QADocumentFact" ADD CONSTRAINT "QADocumentFact_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "QADocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QADocumentTerm" ADD CONSTRAINT "QADocumentTerm_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "QADocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

