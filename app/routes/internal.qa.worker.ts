import {
  purgeDocuments,
  kickDocumentWorker,
} from "../services/documents/store.server";
import { workerAuthorized } from "../services/qa/worker-auth";
import type { ActionFunctionArgs } from "react-router";
import { queueDue } from "../services/qa/runner.server";
import { kickWorker } from "../services/qa/dashboard.server";
export const loader = () => new Response("Method not allowed", { status: 405 });
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST")
    return new Response("Method not allowed", { status: 405 });
  if (
    !workerAuthorized(
      request.headers.get("authorization"),
      process.env.QA_WORKER_SECRET,
    )
  )
    return new Response("Unauthorized", { status: 401 });
  await purgeDocuments();
  if (process.env.QA_DOCUMENT_AI_SHOP)
    kickDocumentWorker(process.env.QA_DOCUMENT_AI_SHOP);
  await queueDue();
  kickWorker();
  return Response.json(
    { accepted: true },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}
