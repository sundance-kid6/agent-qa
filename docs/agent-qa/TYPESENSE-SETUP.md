# Typesense product search: implementation and deployment

Product search and typing suggestions use Typesense after a whole-catalog check has completely built the store's index. MongoDB remains the application database. Document evidence retrieval continues to use MongoDB's source indexes; this change is for product discovery, not LLM answering or specification verification.

## Data flow

```mermaid
flowchart TD
  A[Shopify authenticated store] --> B[Whole-catalog worker: saved batches]
  B --> C[MongoDB progress and coverage results]
  B --> D[Typesense snapshot for this store and run]
  D --> E[Title, variant title, SKU, brand, product type and category]
  C --> F{Entire check complete?}
  F -->|Yes| G[MongoDB publishes the completed index generation]
  F -->|No| H[Keep previous completed generation or Shopify search]
  I[Merchant types or searches] --> J[Authenticated server search]
  G --> J
  J --> K[Typesense typo-tolerant search and literal filters]
  K --> L[Product IDs grouped across variants]
  L --> M[Fetch current products, prices and images from Shopify]
  M --> N[Catalog results or suggestions]
  O[Product-change webhook] --> P[Mark index stale in MongoDB]
  P --> H
  H --> Q[Merchant refreshes whole-catalog check]
```

Each store/run has a separate collection with a hashed store prefix. The browser never receives the Typesense URL or key. Shopify authentication supplies the store; users cannot select another store or collection with URL input. Brand/type/category filter values are hashed rather than interpolated into Typesense filter syntax. Numeric and alphanumeric typo correction is disabled so a mistyped model number is not typo-corrected into a neighboring product. Prefixes can still return multiple choices while typing. Ordinary words tolerate typos. Full SKU pages are indexed, and variants are grouped back into one product result.

Only title, variant title, SKU, vendor, product type, product/category IDs and category path enter Typesense. Prices, images and current product details are fetched from Shopify for each result page. Deleted Shopify products are omitted. No customer data, uploaded files, policy text, session tokens, AI answers or OpenAI keys enter this search index.

## Max's production steps

1. Provide a running Typesense **30.2** service on existing approved infrastructure. A self-hosted Docker Compose definition is in `deploy/typesense.compose.yml`. It binds the host port only to localhost and creates persistent search storage; no Typesense Cloud subscription or paid server is provisioned. Hosting still needs adequate RAM/disk and an approved network path from the app. If existing infrastructure cannot run it, choose infrastructure before promising zero additional hosting cost.
2. Create a private Typesense API key and set it in the service environment. In the application service's Render Environment, set `TYPESENSE_URL` to the server root URL and `TYPESENSE_API_KEY` to its server-side indexing key. Use HTTPS or a trusted private network remotely. Do not put keys in Git, Shopify metafields, browser code, a screenshot, chat or this document. A local example URL is `http://127.0.0.1:8108`; localhost on Render refers to that Render instance, not a separate machine.
3. Deploy this app commit. Retain the confirmed pre-deploy command `npm run db:push:mongo`; it adds nullable `QASettings.catalogChangedAt`. PostgreSQL deployments use the included migration. Do not change existing MongoDB, Shopify or AI keys.
4. Publish the updated Shopify app configuration using the team's normal `shopify app deploy` process. This adds `products/create`, `products/update` and `products/delete` subscriptions to `/webhooks/qa/change`, under the existing `read_products` access. These events only mark search data stale and retain the existing policy-test scheduling behavior. Register these webhooks before enabling Typesense for merchants.
5. Open the synthetic store's **Catalog check** and run **Check the whole catalog**. This is also the rebuild action for product search. No AI requests are made. A completed old scan cannot retroactively populate Typesense; run a fresh scan after configuring the service.
6. Wait for **Catalog check complete**. The catalog page must then say **Typesense search**. Verify an ordinary-word typo such as `refrgerator`, an exact late-page variant SKU, brand/type/category filters, and the final test model. A missing model must not be replaced by a similar numeric ID.
7. Update a synthetic product and verify search reports **Catalog changed** and uses live Shopify search. Run a new whole-catalog check to refresh Typesense. This implementation invalidates stale snapshots; it does not automatically schedule a full rebuild for every product edit.
8. Temporarily make the search service unavailable in a test environment and verify the catalog clearly reports fallback to live Shopify search. A failure must not masquerade as a successful empty Typesense result. Restore service and retest.

The UI refresh action uses the existing resumable coverage worker and merchant billing gate. A configured but unavailable Typesense service pauses a rebuild with an actionable message; completed previous indexes remain available if still fresh. Resume uses idempotent upserts into the same isolated generation. Incomplete generations are never selected for search. The new index becomes visible through the MongoDB completed-run state only after every import has succeeded.

## Retention and cleanup

After a successful indexed scan, older snapshots for that store are removed while retaining any newer queued/running/completed generation. Uninstall and verified shop redaction attempt to purge all collections for that store after disabling database access. Cleanup errors are logged without service details or keys. A service outage can delay physical removal of a snapshot; it must not be described as guaranteed immediate remote deletion. Retry cleanup after recovery:

```sh
npm run search:purge -- --shop exact-store.myshopify.com
```

This removes only that store's rebuildable Typesense snapshots, not Shopify or MongoDB records. Supply the same service URL/key through the process environment. For installed stores, run a whole-catalog check afterward to restore Typesense search. If the app/database's history retention removes the source run, search falls back to Shopify until a new indexed scan completes. Monitor Typesense storage, logs, backups and cleanup failures separately from MongoDB.

## Verification

- Standard application tests include empty, in-progress, interrupted and completed-but-unscorable dashboard wording.
- `npm run test:typesense` targets a disposable local Typesense at `http://127.0.0.1:18108` with a test-only key. It checks real typo search, exact numeric identities, category/brand filters, injection attempts, variant grouping/pagination, full worker import including later SKU pages, live-price hydration, deleted products, stale indexes, outages and uninstall cleanup.
- `npm run search:benchmark -- /tmp/typesense-benchmark.json` creates and removes a synthetic 10,000-product/20,000-record local index and asserts 100 exact intended-product matches. It excludes Shopify hydration, hosted network latency and AI time. It refuses non-local test URLs.
- GitHub runs a dedicated real Typesense integration and benchmark job in addition to the existing application/MongoDB jobs.

Official references: [installation](https://typesense.org/docs/guide/install-typesense.html), [search parameters](https://typesense.org/docs/30.2/api/search.html), [document import](https://typesense.org/docs/30.2/api/documents.html).
