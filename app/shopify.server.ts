import "dotenv/config";
import "@shopify/shopify-app-react-router/adapters/node";
import {
  ApiVersion,
  AppDistribution,
  shopifyApp,
} from "@shopify/shopify-app-react-router/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import prisma, { createSessionStoragePrisma } from "./db.server";
import { setupEquipmentMetafields } from "./services/catalog-review/metafield-setup.server";
import { startQAScheduler } from "./services/qa/scheduler.server";

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY,
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
  apiVersion: ApiVersion.October26,
  scopes: process.env.SCOPES?.split(","),
  appUrl: process.env.SHOPIFY_APP_URL || "",
  authPathPrefix: "/auth",
  sessionStorage: new PrismaSessionStorage(createSessionStoragePrisma(prisma)),
  distribution: AppDistribution.AppStore,
  hooks: {
    afterAuth: async ({ admin, session }) => {
      if (session.isOnline) return;
      try {
        const result = await setupEquipmentMetafields(session.shop, admin);
        if (result.status === "complete")
          console.info("Equipment metafield setup verified:", result.existing, "existing,", result.created.length, "created.");
        if (result.status === "conflict" || result.status === "permission_required")
          console.warn("Equipment metafield setup requires review:", result.status);
      } catch {
        console.warn("Equipment metafield setup paused. Shopify authentication can continue.");
      }
    },
  },
  future: {
    expiringOfflineAccessTokens: true,
  },
  ...(process.env.SHOP_CUSTOM_DOMAIN
    ? { customShopDomains: [process.env.SHOP_CUSTOM_DOMAIN] }
    : {}),
});

export default shopify;
export const apiVersion = ApiVersion.October26;
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders;
export const authenticate = shopify.authenticate;
export const unauthenticated = shopify.unauthenticated;
export const login = shopify.login;
export const registerWebhooks = shopify.registerWebhooks;
export const sessionStorage = shopify.sessionStorage;

startQAScheduler({
  adminFor: async (shop) => (await unauthenticated.admin(shop)).admin,
});
