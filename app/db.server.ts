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

/**
 * `@shopify/shopify-app-session-storage-prisma` passes `id` inside `upsert.update`.
 * Prisma's MongoDB connector forbids updating `_id` (`id`) in `SessionUpdateInput`,
 * so strip `id` from `update` before delegating to `prisma.session.upsert`.
 */
export function createSessionStoragePrisma<T extends Pick<PrismaClient, "session">>(
  client: T,
): T {
  const sessionProxy = new Proxy(client.session, {
    get(target, prop) {
      if (prop === "upsert") {
        return (args: Parameters<T["session"]["upsert"]>[0]) => {
          const { id: _ignoredId, ...update } = args.update as Record<string, unknown>;
          return target.upsert({
            ...args,
            update: update as typeof args.update,
          });
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return new Proxy(client, {
    get(target, prop) {
      if (prop === "session") return sessionProxy;
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
