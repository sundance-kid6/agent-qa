import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
export async function action({ request }: ActionFunctionArgs) {
  const { shop,topic } = await authenticate.webhook(request);
  if(["PRODUCTS_CREATE","PRODUCTS_UPDATE","PRODUCTS_DELETE"].includes(topic)) await db.qASettings.updateMany({where:{shop,installed:true},data:{catalogChangedAt:new Date()}});
  // Only an opted-in installed shop gets a debounced future run. No webhook
  // payload is persisted, and the webhook never performs a long network test.
  await db.qASettings.updateMany({
    where: { shop, installed: true, scheduleEnabled: true },
    data: { nextRunAt: new Date(Date.now() + 5 * 60000) },
  });
  return new Response();
}
