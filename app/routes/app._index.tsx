import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Link, useLoaderData, useNavigation, useSearchParams } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { readCatalog } from "../services/catalog.server";
import { CatalogLineSheet } from "../components/catalog-line-sheet";
import "../components/catalog-line-sheet.css";

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  try { return { catalog: await readCatalog(admin, params), error: null }; }
  catch { return { catalog: null, error: "Products could not be loaded. Please retry or check the app's product access." }; }
}

export default function Catalog() {
  const { catalog, error } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const next = new URLSearchParams();
  for (const key of ["q", "vendor", "category"]) if (params.get(key)) next.set(key, params.get(key)!);
  const first = next.toString();
  if (catalog?.pageInfo.endCursor) next.set("after", catalog.pageInfo.endCursor);
  const filtered = ["q", "vendor", "category"].some(key => params.get(key));
  return <main className="line-sheet" aria-busy={navigation.state !== "idle"}>
    <header className="line-sheet-header"><div><p className="line-sheet-eyebrow">AGENT QA / PRODUCT WORKSPACE</p><h1>Your catalog, at a glance.</h1><p>Find a product. Explore its variants. Know what needs attention.</p></div><Link className="line-sheet-button line-sheet-button-dark" to="/app/catalog-scan">Check catalog data <span aria-hidden="true">↗</span></Link></header>
    <nav className="line-sheet-nav" aria-label="Workspace"><Link to="/app/agent-qa?tab=dashboard">QA dashboard</Link><span aria-current="page">Product catalog</span><Link to="/app/document-tests">Document tests</Link><Link to="/app/catalog-review">Review suggestions</Link></nav>
    <section className="line-sheet-intro"><div><p className="line-sheet-eyebrow">CATALOG LINE SHEET</p><h2>Everything in its place.</h2><p>Product images, configurations and prices from your Shopify catalog.</p></div><div className="line-sheet-readonly"><span aria-hidden="true">◈</span> Browse safely <small>This view does not change your products.</small></div></section>
    <section className="line-sheet-search" aria-label="Find products"><Form method="get" key={params.toString()}>
      <div className="line-sheet-search-main"><label htmlFor="catalog-search">Find a product</label><div><span aria-hidden="true">⌕</span><input type="search" id="catalog-search" name="q" placeholder="Search product name, model in title, or SKU" defaultValue={params.get("q") ?? ""} maxLength={120}/></div></div>
      <div><label htmlFor="catalog-vendor">Brand / vendor</label><input id="catalog-vendor" name="vendor" placeholder="Any brand" defaultValue={params.get("vendor") ?? ""} maxLength={120}/></div>
      <div><label htmlFor="catalog-category">Category / product type</label><input id="catalog-category" name="category" placeholder="Any product type" defaultValue={params.get("category") ?? ""} maxLength={120}/></div>
      <button className="line-sheet-button line-sheet-button-dark" type="submit" disabled={navigation.state !== "idle"}>{navigation.state !== "idle" ? "Searching…" : "Search catalog"}</button>
    </Form><p>Search runs across your Shopify catalog. Category uses your existing product type; no categories are generated.</p></section>
    <div className="line-sheet-results-heading"><h2>{filtered ? "Search results" : "Product collection"} {catalog && <span>{catalog.nodes.length} on this page</span>}</h2>{filtered && <Link to="/app">Clear filters</Link>}<span>25 products per page</span></div>
    {navigation.state !== "idle" && <p role="status" className="line-sheet-message">Loading your products…</p>}
    {error && <div role="alert" className="line-sheet-message is-error"><h2>We couldn’t load your catalog</h2><p>{error}</p><Link to={`?${params.toString()}`}>Try again</Link></div>}
    {catalog && (catalog.nodes.length ? <CatalogLineSheet products={catalog.nodes} currency={catalog.currency}/> : <div className="line-sheet-message"><h2>{filtered ? "No products match these filters" : "Your catalog starts here"}</h2><p>{filtered ? "Try a shorter product name or check the brand and product type." : "Add products in Shopify, then return here to browse their details."}</p>{filtered && <Link to="/app">Show all products</Link>}</div>)}
    {catalog && <nav className="line-sheet-pagination" aria-label="Catalog pages"><span>{catalog.pageInfo.hasNextPage ? "More products available" : "End of results"}</span><div>{params.has("after") && <Link className="line-sheet-button" to={first ? `?${first}` : "/app"}>First page</Link>}{catalog.pageInfo.hasNextPage && <Link className="line-sheet-button line-sheet-button-dark" to={`?${next.toString()}`}>Next page →</Link>}</div></nav>}
    <footer className="line-sheet-footnote">Live catalog data · Prices are displayed in the store’s currency when available. Product browsing does not measure AI search rankings.</footer>
  </main>;
}
export const headers: HeadersFunction = args => boundary.headers(args);
