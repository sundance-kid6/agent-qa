import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { disableShop } from "../services/qa/store.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  await disableShop(shop);

  return new Response();
};
