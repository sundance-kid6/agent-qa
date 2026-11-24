import React from "react";
import type { CatalogProduct } from "../services/catalog.server";

function money(value: string | undefined, currency: string | null) {
  if (value === undefined || !Number.isFinite(Number(value))) return "Price unavailable";
  if (!currency) return value;
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(value)); }
  catch { return `${value} ${currency}`; }
}
function productAdminPath(id: string) {
  const match = id.match(/^gid:\/\/shopify\/Product\/(\d+)$/);
  return match ? `shopify://admin/products/${match[1]}` : null;
}
export function CatalogLineSheet({ products, currency }: { products: CatalogProduct[]; currency: string | null }) {
  return <div className="line-sheet-list">
    {products.map(product => {
      const adminPath = productAdminPath(product.id);
      const prices = product.variants.nodes.map(v => Number(v.price)).filter(Number.isFinite);
      const lowest = prices.length ? Math.min(...prices) : null;
      const mixed = new Set(prices).size > 1;
      const safeImage = product.featuredImage?.url.startsWith("https://") ? product.featuredImage : null;
      return <article className="line-sheet-product" key={product.id} aria-label={product.title}>
        <div className="line-sheet-image">
          {safeImage ? <img src={safeImage.url} alt={safeImage.altText ?? product.title} loading="lazy" /> :
            <div className="line-sheet-image-empty"><svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M8 15 24 7l16 8v20l-16 8-16-8V15Z M8 15l16 8 16-8M24 23v20M16 11l16 8" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/></svg><span>No product image</span></div>}
        </div>
        <div className="line-sheet-product-content">
          <div className="line-sheet-product-top"><div>
            <p className="line-sheet-eyebrow">{product.vendor || "Brand not provided"}</p>
            <h2>{product.title}</h2>
            <div className="line-sheet-tags"><span className={`line-sheet-status ${product.status === "ACTIVE" ? "is-active" : ""}`}>{product.status.charAt(0) + product.status.slice(1).toLowerCase()}</span><span>{product.productType || "Product type not set"}</span></div>
          </div><div className="line-sheet-price">{lowest === null ? "Price unavailable" : <>{mixed && <small>From </small>}{money(String(lowest), currency)}<small>{currency ? `${currency} · catalog price` : "Catalog price"}</small></>}</div></div>
          <details className="line-sheet-variants" open={products.length === 1}>
            <summary>View {product.variants.nodes.length}{product.variants.pageInfo?.hasNextPage ? "+" : ""} variant{product.variants.nodes.length === 1 ? "" : "s"} <span>Configuration, SKU & price</span></summary>
            <div className="line-sheet-table-scroll"><table><caption className="line-sheet-sr-only">Variants for {product.title}</caption><thead><tr><th scope="col">Variant</th><th scope="col">SKU</th><th scope="col">Price</th></tr></thead><tbody>{product.variants.nodes.map(variant => <tr key={variant.id}><td>{variant.title === "Default Title" ? "Standard" : variant.title}</td><td className="line-sheet-sku">{variant.sku || "Not provided"}</td><td>{money(variant.price, currency)}</td></tr>)}</tbody></table></div>
            {product.variants.pageInfo?.hasNextPage && <p className="line-sheet-note">Showing the first 10 variants. Open the Shopify product to see all configurations.</p>}
          </details>
          <div className="line-sheet-product-footer"><span><i aria-hidden="true"/> QA check not run from this view</span>{adminPath && <a href={adminPath} target="_top">Open product in Shopify <span aria-hidden="true">↗</span></a>}</div>
        </div>
      </article>;
    })}
  </div>;
}
