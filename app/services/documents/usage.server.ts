import type { Prisma } from "@prisma/client";
import { DocumentInputError } from "./contract";
export async function reserveDocumentUsage(
  tx: Prisma.TransactionClient,
  shop: string,
  kind: "uploads" | "questions",
) {
  const day = new Date().toISOString().slice(0, 10),
    id = `${shop}:${day}`;
  await tx.qADocumentUsage.upsert({
    where: { id },
    create: { id, shop, day },
    update: {},
  });
  const result = await tx.qADocumentUsage.updateMany({
    where: { id, [kind]: { lt: kind === "uploads" ? 5 : 50 } },
    data: { [kind]: { increment: 1 } },
  });
  if (!result.count)
    throw new DocumentInputError(
      "Today's document testing allowance has been reached.",
    );
}
