import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogLineSheet } from "../app/components/catalog-line-sheet";
import { readCatalog, catalogSearchQuery, type CatalogProduct } from "../app/services/catalog.server";
const product: CatalogProduct = {
  id: "gid://shopify/Product/123", title: "Prep Table <script>alert(1)</script>", handle: "prep", status: "DRAFT",
  vendor: "True", productType: "Prep tables", featuredImage: null,
  variants: { nodes: [{ id: "v1", title: "115 V", sku: "T-115", price: "1499.00" }, { id: "v2", title: "208 V", sku: null, price: "1599.00" }], pageInfo: { hasNextPage: true } },
};
test("line sheet keeps variant SKU and actual currency together without inventing QA results", () => {
  const html = renderToStaticMarkup(createElement(CatalogLineSheet, { products: [product], currency: "EUR" }));
  assert.match(html, /T-115/); assert.match(html, /€1,499\.00/); assert.match(html, /208 V/);
  assert.match(html, /Not provided/); assert.match(html, /first 10 variants/);
  assert.match(html, /QA check not run/); assert.match(html, /No product image/);
  assert.match(html, /shopify:\/\/admin\/products\/123/);
  assert.ok(!html.includes("<script>")); assert.match(html, /&lt;script&gt;/);
});
test("line sheet only uses secure product images and never assumes dollars", () => {
  const p = { ...product, featuredImage: { url: "javascript:alert(1)", altText: "bad" } };
  const html = renderToStaticMarkup(createElement(CatalogLineSheet, { products: [p], currency: null }));
  assert.ok(!html.includes("javascript:")); assert.ok(!html.includes("$"));
});
test("catalog search quotes merchant input and combines server-side filters", () => {
  assert.equal(catalogSearchQuery("T-115", "True", "Prep tables"), '(title:"T-115"* OR sku:"T-115"*) AND vendor:"True" AND product_type:"Prep tables"');
  assert.equal(catalogSearchQuery("", "", ""), null);
  const query = catalogSearchQuery('range" OR status:ACTIVE', "", "");
  assert.ok(query?.includes('range\\"'));
});
test("catalog pagination retains the cursor and retrieves live image/variant metadata", async () => {
  let variables: unknown;
  const result = await readCatalog({ graphql: async (query, options) => {
    assert.match(query, /featuredImage/); assert.match(query, /variants\(first: 10\)/);
    variables = options.variables;
    return { ok: true, json: async () => ({ data: { shop: { currencyCode: "CAD" }, products: { nodes: [product], pageInfo: { hasNextPage: true, endCursor: "next" } } } }) };
  } }, new URLSearchParams({ q: "Prep", vendor: "True", category: "Prep tables", after: "prior" }));
  assert.equal((variables as any).after, "prior"); assert.equal(result.currency, "CAD");
  assert.equal(result.vendor, "True"); assert.equal(result.nodes[0].variants.nodes.length, 2);
});
test("catalog failures remain errors rather than appearing as no search results", async () => {
  await assert.rejects(readCatalog({ graphql: async () => ({ ok: true, json: async () => ({ errors: [{ message: "Denied" }] }) }) }, new URLSearchParams()));
});
test("category navigation reads store-wide types instead of deriving categories from one product page", async () => {
 const result=await readCatalog({graphql:async(query)=>{
  assert.match(query,/productTypes\(first: 100\)/);
  return {ok:true,json:async()=>({data:{products:{nodes:[],pageInfo:{hasNextPage:false,endCursor:null}},productTypes:{edges:[{node:'Refrigerators'},{node:'Prep Tables'}],pageInfo:{hasNextPage:true}},productVendors:{edges:[{node:'FrostLine'}],pageInfo:{hasNextPage:false}}}})};
 }},new URLSearchParams());
 assert.deepEqual(result.categories,['Refrigerators','Prep Tables']);
 assert.deepEqual(result.vendors,['FrostLine']);
 assert.equal(result.moreCategories,true);
});
test("typing suggestions limit product results without requesting the full category directory", async () => {
 await readCatalog({graphql:async(query,options)=>{
  assert.equal(options.variables.first,8);
  assert.equal(options.variables.after,null);
  assert.doesNotMatch(query,/productTypes\(/);
  return {ok:true,json:async()=>({data:{products:{nodes:[product],pageInfo:{hasNextPage:true,endCursor:'next'}}}})};
 }},new URLSearchParams({q:'Prep'}),8,false);
});
