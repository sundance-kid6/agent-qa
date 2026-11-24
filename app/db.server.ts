import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobal: PrismaClient;
}

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = new PrismaClient();
  }
}

const prisma = global.prismaGlobal ?? new PrismaClient();

export default prisma;

// MongoDB uses snapshot transactions and does not accept SQL isolation levels.
// A common timeout keeps this object assignable for either generated client.
export const documentTransactionOptions: { timeout: number; isolationLevel?: "Serializable" } = {
  timeout: 5000,
  ...(process.env.DATABASE_URL?.startsWith("mongodb") ? {} : { isolationLevel: "Serializable" as const }),
};
