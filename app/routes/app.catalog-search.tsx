import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { readCatalog } from "../services/catalog.server";
export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  const q = (new URL(request.url).searchParams.get("q") ?? "")
    .trim()
    .slice(0, 120);
  if (q.length < 2) return { query: q, products: [] };
  try {
    const catalog = await readCatalog(
      admin,
      new URLSearchParams({ q }),
      8,
      false,
    );
    return {
      query: q,
      products: catalog.nodes.map(({ id, title, vendor }) => ({
        id,
        title,
        vendor,
      })),
    };
  } catch {
    return { query: q, products: [] };
  }
}
