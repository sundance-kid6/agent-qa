import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const d = await db.qADocument.findFirst({
    where: { id: params.id, shop: session.shop, expiresAt: { gt: new Date() } },
  });
  if (!d) throw new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(d.bytes), {
    headers: {
      "Content-Type": d.mimeType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(d.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
