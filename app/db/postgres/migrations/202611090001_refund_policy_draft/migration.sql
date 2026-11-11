CREATE TABLE "RefundPolicyDraft" (
    "shop" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "proposedText" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RefundPolicyDraft_pkey" PRIMARY KEY ("shop"),
    CONSTRAINT "RefundPolicyDraft_shop_fkey" FOREIGN KEY ("shop") REFERENCES "QASettings"("shop") ON DELETE CASCADE ON UPDATE CASCADE
);
