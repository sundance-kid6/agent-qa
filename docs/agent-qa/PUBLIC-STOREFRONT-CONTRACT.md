# Public Storefront Ingestion Contract & Edge Cases

*Dev 1 Engine Architecture · Unauthenticated Catalog & Policy Ingestion*

This document defines the endpoints, normalization rules, and defensive edge cases for the **Public-Page Reader & Catalog Ingestion** engine (`engine/parsers/public-storefront.ts`).

---

## 1. Overview & Business Purpose

The Public Storefront Ingestion pipeline operates **without Shopify app installation, OAuth tokens, or GraphQL access**. It powers:
1. **Free 1-Page Audits** (25 products + policies) used by the PM for client outreach and Sprint sales from Day 1–3.
2. **Consulting Sprint Ingestion** (when clients provide a store URL rather than a CSV export).
3. **Public Lead Tool** (the optional Day 7 free web tool).

All ingested products are transformed directly into the canonical [`EngineProduct`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/engine/data/product.ts) format with `source: "public_storefront"`.

---

## 2. Public Storefront Endpoints

| Target | URL Pattern | Expected Format | Purpose |
| :--- | :--- | :--- | :--- |
| **Catalog Feed** | `https://{domain}/products.json?limit={250}&page={page}` | JSON | Bulk product facts, titles, HTML descriptions, variants, SKUs, barcodes, images |
| **Individual Product** | `https://{domain}/products/{handle}.json` | JSON | Deep inspection of specific product/variant metadata |
| **Store Policies** | `https://{domain}/policies.json` *(or `/policies/{type}`)* | JSON / HTML | Written return, refund, shipping, terms of service, and privacy policies |
| **Agent Template** | `https://{domain}/agents.md` | Markdown / Text | Audit whether the store is using Shopify's default unedited template |
| **Robots Directives**| `https://{domain}/robots.txt` | Text | Audit whether AI crawlers (GPTBot, ClaudeBot, PerplexityBot) are allowed |
| **Storefront Fallback** | `https://{domain}/products/{handle}` | HTML (JSON-LD) | Schema.org structured data extraction when `/products.json` is disabled |

---

## 3. Data Transformation to `EngineProduct`

The public JSON response (`/products.json`) maps to [`EngineProduct`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/engine/data/product.ts) as follows:

| Public JSON Field | `EngineProduct` Target | Transformation & Normalization |
| :--- | :--- | :--- |
| `product.id` | `id` | Standardized to `gid://shopify/Product/{id}` |
| `product.handle` | `handle` | URL handle slug (used for public link generation) |
| `product.title` | `title` | Trimmed string |
| `product.body_html` | `descriptionHtml` | Null if empty/whitespace-only |
| `product.product_type` | `productType` | Null if empty; maps to vertical category |
| `product.vendor` | `vendor` | Null if empty |
| `product.images` | `images` | Mapped to `EngineImage[]` (`{ url: src, altText: alt }`) |
| `product.variants` | `variants` | Mapped to `EngineVariant[]` (`id`, `title`, `sku`, `barcode`, `price`, `inventoryQuantity: null`) |
| `product.published_at` | `status` | `"ACTIVE"` if published, else `"DRAFT"` |
| `product.updated_at` | `updatedAt` | ISO 8601 string |
| *Synthesized* | `source` | `"public_storefront"` |
| `product.tags` | `attributes` | Key/value attributes extracted from tagged specs (e.g. `specs:voltage=208`) |

---

## 4. Edge Cases & Defensive Safeguards

### A. SSRF Protection & Hostname Sanitization
- **Rule**: Never allow requests to loopback addresses, local network IPs, or non-standard ports.
- **Validation**:
  - Reject `localhost`, `127.0.0.1`, `::1`, and private IP ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`).
  - Strip protocol (`http://`, `https://`), userinfo, query strings, and paths before constructing the request hostname.
  - Enforce standard HTTPS (port 443) only.

### B. Password-Protected & Staging Stores
- **Symptom**: Unlaunched stores redirect requests to `/password` (HTTP 302 or HTML login screen).
- **Handling**:
  - Check for redirects to `/password` or presence of `<input type="password" name="password">`.
  - Fail closed with typed error: `STOREFRONT_PASSWORD_PROTECTED`.
  - Do not treat as an empty catalog or 0/100 score.

### C. Headless / Hydrogen Storefronts
- **Symptom**: Custom Next.js, Gatsby, or Hydrogen frontends often do not implement `/products.json` (returns 404 Not Found) or route traffic to third-party endpoints.
- **Handling**:
  - If `/products.json` returns 404, attempt fallback to `https://{domain}/collections/all` or parse schema.org JSON-LD from the root page.
  - If still inaccessible, return typed result: `HEADLESS_STOREFRONT_DETECTED`.

### D. IP Rate Limiting (HTTP 429) & Polite Pacing
- **Symptom**: Shopify throttles public `/products.json` endpoints per IP with HTTP 429 and optional `Retry-After` headers.
- **Handling**:
  - Cap initial audit scans at **25 products** (Page 1) to satisfy the sub-2-minute PM audit target without triggering IP throttles.
  - Implement exponential backoff (e.g. 1s, 2s, 4s) when HTTP 429 is received.
  - Cache responses during local development and testing to prevent repeated requests against prospect domains.

### E. Blocked `agents.md` & `robots.txt`
- **Symptom**: Stores may disallow web crawlers or have an untouched template `agents.md`.
- **Handling**:
  - Audit `agents.md` against Shopify's official default template text:
    `"This is a default Shopify agents.md file..."`
  - If identical to the default template, flag: `AGENTS_MD_UNCONFIGURED`.
  - If missing (404), flag: `AGENTS_MD_MISSING`.

### F. Barcode / GTIN Preservations on Public Variants
- **Symptom**: Variant barcodes in `/products.json` may be null or empty strings, or string numbers with leading zeros (e.g. `"012345678905"`).
- **Handling**:
  - Never convert barcodes to numbers (which strips leading zeros).
  - Treat `""`, `"0"`, and `"null"` as `null` (unassigned).
