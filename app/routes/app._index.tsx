import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Link, useLoaderData, useNavigation, useSearchParams } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { readCatalog } from "../services/catalog.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  try {
    return { catalog: await readCatalog(admin, params), error: null };
  } catch {
    return { catalog: null, error: "Products could not be loaded. Please retry or check the app's product access." };
  }
}

export default function Catalog() {
  const { catalog, error } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const next = new URLSearchParams();
  if (catalog?.search) next.set("q", catalog.search);
  if (catalog?.pageInfo.endCursor) next.set("after", catalog.pageInfo.endCursor);
  return <s-page heading="Product catalog">
    <s-banner heading="Read-only foundation">Products are read from this store. Store updates require a separate approval workflow.</s-banner>
    <p><Link to="/app/catalog-scan">Check first 50 products for missing data</Link></p>
    <s-section heading="Products">
      <Form method="get">
        <label htmlFor="catalog-search">Search catalog</label>{" "}
        <input id="catalog-search" name="q" defaultValue={catalog?.search ?? ""} maxLength={120} />{" "}
        <button type="submit" disabled={navigation.state !== "idle"}>Search</button>
      </Form>
      {navigation.state !== "idle" && <p role="status">Loading products…</p>}
      {error && <p role="alert">{error} <Link to=".">Retry</Link></p>}
      {catalog && (catalog.nodes.length ? <>
        <table style={{ width: "100%", textAlign: "left", marginTop: 20 }}>
          <caption>Up to 25 products per page. Up to three variants shown per product.</caption>
          <thead><tr><th>Product</th><th>Status</th><th>Variant sample</th><th>Assessment</th></tr></thead>
          <tbody>{catalog.nodes.map(product => <tr key={product.id}>
            <td>{product.title}</td><td>{product.status}</td>
            <td>{product.variants.nodes.map(v => `${v.title}${v.sku ? ` (${v.sku})` : ""}`).join(", ")}</td>
            <td>Not scanned</td>
          </tr>)}</tbody>
        </table>
        {catalog.pageInfo.hasNextPage && <Link to={`?${next.toString()}`}>Next page</Link>}
        {params.has("after") && <Link to={catalog.search ? `?q=${encodeURIComponent(catalog.search)}` : "?"}>First page</Link>}
      </> : <p>No products match this search. Try another search or add products in your development store.</p>)}
    </s-section>
  </s-page>;
}
export const headers: HeadersFunction = args => boundary.headers(args);
