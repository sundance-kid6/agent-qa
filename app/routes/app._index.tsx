import { readCatalogCategories } from "../services/catalog-categories.server";
import { CatalogCategoryBrowser } from "../components/catalog-category-browser";
import { useEffect, useState } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Link, useLoaderData, useNavigation, useSearchParams, useFetcher } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { readSearchableCatalog } from "../services/catalog-search/reader.server";
import { CatalogLineSheet } from "../components/catalog-line-sheet";
import "../components/catalog-line-sheet.css";

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  try { const [catalog,directory]=await Promise.all([readSearchableCatalog(admin,session.shop,params),readCatalogCategories(session.shop,params.get("categorySearch")??"")]); return {catalog,directory,error:null}; }
  catch { return { catalog: null, directory:null, error: "Products could not be loaded. Please retry or check the app's product access." }; }
}

export default function Catalog() {
  const { catalog, directory, error } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const suggestions = useFetcher<{query:string;products:{id:string;title:string;vendor:string}[]}>();
  const [query,setQuery]=useState(params.get("q")??"");
  const {load}=suggestions;
  useEffect(()=>setQuery(params.get("q")??""),[params]);
  useEffect(()=>{
    if(query.trim().length<2 || query===(params.get("q")??"")) return;
    const timer=setTimeout(()=>{const filters=new URLSearchParams(params);filters.delete("after");filters.set("q",query.slice(0,120));load(`/app/catalog-search?${filters}`);},250);
    return ()=>clearTimeout(timer);
  },[query,load,params]);
  const next = new URLSearchParams();
  for (const key of ["q", "vendor", "category", "categoryId", "categorySearch"]) if (params.get(key)) next.set(key, params.get(key)!);
  const first = next.toString();
  if (catalog?.pageInfo.endCursor) next.set("after", catalog.pageInfo.endCursor);
  const filtered = ["q", "vendor", "category", "categoryId", "categorySearch"].some(key => params.get(key));
  return <main className="line-sheet" aria-busy={navigation.state !== "idle"}>
    <header className="line-sheet-header"><div><p className="line-sheet-eyebrow">AGENTPROOF / PRODUCT WORKSPACE</p><h1>Your catalog, at a glance.</h1><p>Find a product. Explore its variants. Know what needs attention.</p></div><Link className="line-sheet-button line-sheet-button-dark" to="/app/catalog-scan">Check catalog data <span aria-hidden="true">↗</span></Link></header>
    <nav className="line-sheet-nav" aria-label="Workspace"><Link to="/app/agent-qa?tab=dashboard">QA dashboard</Link><span aria-current="page">Product catalog</span><Link to="/app/document-tests">Document tests</Link><Link to="/app/catalog-review">Review suggestions</Link></nav>
    <section className="line-sheet-intro"><div><p className="line-sheet-eyebrow">CATALOG LINE SHEET</p><h2>Everything in its place.</h2><p>Product images, configurations and prices from your Shopify catalog.</p></div><div className="line-sheet-readonly"><span aria-hidden="true">◈</span> Browse safely <small>This view does not change your products.</small></div></section>
    {directory&&<CatalogCategoryBrowser {...directory} search={params.get("categorySearch")??""} params={params}/>}
    {catalog&&<p role="status" className="line-sheet-search-status">{catalog.searchNotice} <Link to="/app/catalog-scan">Refresh search index</Link></p>}
    <section className="line-sheet-search" aria-label="Find products"><Form method="get" key={params.toString()}>
      {params.get("categoryId")&&<><input type="hidden" name="categoryId" value={params.get("categoryId")!}/><p>Shopify category: {params.get("categoryId")} · <Link to="/app">Clear category</Link></p></>}<div className="line-sheet-search-main"><label htmlFor="catalog-search">Find a product</label><div><span aria-hidden="true">⌕</span><input type="search" id="catalog-search" name="q" placeholder="Search product name, model in title, or SKU" value={query} onChange={e=>setQuery(e.target.value)} maxLength={120}/></div></div>
      <div><label htmlFor="catalog-vendor">Brand / vendor</label><input id="catalog-vendor" name="vendor" list="catalog-vendors" placeholder="Any brand" defaultValue={params.get("vendor") ?? ""} maxLength={120}/></div>
      <div><label htmlFor="catalog-category">Product type</label><input id="catalog-category" name="category" list="catalog-categories" placeholder="Any product type" defaultValue={params.get("category") ?? ""} maxLength={120}/></div>
      <button className="line-sheet-button line-sheet-button-dark" type="submit" disabled={navigation.state !== "idle"}>{navigation.state !== "idle" ? "Searching…" : "Search catalog"}</button>
    </Form>
    <datalist id="catalog-vendors">{catalog?.vendors.map(v=><option key={v} value={v}/>)}</datalist>
    <datalist id="catalog-categories">{catalog?.categories.map(c=><option key={c} value={c}/>)}</datalist>
    {query.trim().length>=2 && query!==(params.get("q")??"") && suggestions.data?.query===query.trim().slice(0,120) && suggestions.data.products.length ? <ul className="line-sheet-suggestions" aria-label="Suggested products">{suggestions.data.products.map(p=><li key={p.id}><Link to={`?q=${encodeURIComponent(p.title)}`}>{p.title}<small>{p.vendor}</small></Link></li>)}</ul>:null}
    <p>Search runs across your Shopify catalog. The category tree uses Shopify category assignments from your last complete check. Product type filters use your existing Shopify product types.{(catalog?.moreCategories || catalog?.moreVendors) && " Suggestions show the first 100 values; type any exact brand or product type to filter."}</p></section>
    {!!catalog?.categories.length && <nav className="line-sheet-categories" aria-label="Browse product types"><Link to="/app" aria-current={!params.get("category")?"page":undefined}>All types</Link>{catalog.categories.map(c=><Link key={c} to={`?category=${encodeURIComponent(c)}`} aria-current={params.get("category")===c?"page":undefined}>{c}</Link>)}</nav>}
    <div className="line-sheet-results-heading"><h2>{filtered ? "Search results" : "Product collection"} {catalog && <span>{catalog.nodes.length} on this page</span>}</h2>{filtered && <Link to="/app">Clear filters</Link>}<span>25 products per page</span></div>
    {navigation.state !== "idle" && <p role="status" className="line-sheet-message">Loading your products…</p>}
    {error && <div role="alert" className="line-sheet-message is-error"><h2>We couldn’t load your catalog</h2><p>{error}</p><Link to={`?${params.toString()}`}>Try again</Link></div>}
    {catalog && (catalog.nodes.length ? <CatalogLineSheet products={catalog.nodes} currency={catalog.currency}/> : <div className="line-sheet-message"><h2>{filtered ? "No products match these filters" : "Your catalog starts here"}</h2><p>{filtered ? "Try a shorter product name or check the brand and product type." : "Add products in Shopify, then return here to browse their details."}</p>{filtered && <Link to="/app">Show all products</Link>}</div>)}
    {catalog && <nav className="line-sheet-pagination" aria-label="Catalog pages"><span>{catalog.pageInfo.hasNextPage ? "More products available" : "End of results"}</span><div>{params.has("after") && <Link className="line-sheet-button" to={first ? `?${first}` : "/app"}>First page</Link>}{catalog.pageInfo.hasNextPage && <Link className="line-sheet-button line-sheet-button-dark" to={`?${next.toString()}`}>Next page →</Link>}</div></nav>}
    <footer className="line-sheet-footnote">Live catalog data · Prices are displayed in the store’s currency when available. Product browsing does not measure AI search rankings.</footer>
  </main>;
}
export const headers: HeadersFunction = args => boundary.headers(args);
