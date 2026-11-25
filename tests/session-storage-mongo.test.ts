import test from "node:test";
import assert from "node:assert/strict";
import { Session } from "@shopify/shopify-api";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import { createSessionStoragePrisma } from "../app/db.server";

test("PrismaSessionStorage strips id from upsert.update for MongoDB compatibility", async () => {
  const upserts: Array<{ where: unknown; update: Record<string, unknown>; create: Record<string, unknown> }> = [];
  const fakePrisma = {
    session: {
      count: async () => 0,
      upsert: async (args: { where: unknown; update: Record<string, unknown>; create: Record<string, unknown> }) => {
        upserts.push(args);
        return args.create;
      },
    },
  };

  const storage = new PrismaSessionStorage(
    createSessionStoragePrisma(fakePrisma as unknown as Parameters<typeof createSessionStoragePrisma>[0]) as never,
  );
  const session = new Session({
    id: "offline_test-shop.myshopify.com",
    shop: "test-shop.myshopify.com",
    state: "",
    isOnline: false,
    accessToken: "shpat_test",
    scope: "read_products",
  });

  await storage.storeSession(session);

  assert.equal(upserts.length, 1);
  assert.deepEqual(upserts[0].where, { id: "offline_test-shop.myshopify.com" });
  assert.equal("id" in upserts[0].update, false);
  assert.equal(upserts[0].update.shop, "test-shop.myshopify.com");
  assert.equal(upserts[0].create.id, "offline_test-shop.myshopify.com");
});
