import "dotenv/config";
import { purgeSearchIndexes } from "../app/services/catalog-search/typesense.server";
const flag = process.argv.indexOf("--shop");
if (flag < 0 || !process.argv[flag + 1])
  throw Error(
    "Usage: npm run search:purge -- --shop exact-store.myshopify.com",
  );
await purgeSearchIndexes(process.argv[flag + 1]);
console.log(
  "Search snapshots removed for the requested store. Shopify and MongoDB data were not changed.",
);
