import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { disableShop } from "../services/qa/store.server";
export async function action({ request }: ActionFunctionArgs) {
  // The SDK rejects invalid signatures before any data operation.
  const { shop, topic } = await authenticate.webhook(request);
  if (topic === "SHOP_REDACT") await disableShop(shop, true);
  else if (!["CUSTOMERS_DATA_REQUEST", "CUSTOMERS_REDACT"].includes(topic))
    return new Response("Unsupported topic", { status: 400 });
  // No customer/order identifiers are ingested by Agent QA. Do not retain the
  // customer's request payload, email address, order IDs or the webhook body.
  return new Response(null, { status: 200 });
}
