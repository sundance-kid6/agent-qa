import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { recordQaChangeWebhook } from "../services/qa/store.server";
export async function action({ request }: ActionFunctionArgs) {
  const { shop, topic } = await authenticate.webhook(request);
  await recordQaChangeWebhook(shop, topic);
  return new Response();
}
