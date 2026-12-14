import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { readSearchSuggestions } from "../services/catalog-search/reader.server";
export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const q = (new URL(request.url).searchParams.get("q") ?? "")
    .trim()
    .slice(0, 120);
  if (q.length < 2) return { query: q, products: [] };
  try {
    const products = await readSearchSuggestions(
      admin,
      session.shop,
      new URLSearchParams(
        [...new URL(request.url).searchParams].filter(([key]) =>
          ["q", "vendor", "category", "categoryId"].includes(key),
        ),
      ),
    );
    return { query: q, products };
  } catch {
    return { query: q, products: [] };
  }
}
