# Scalability implementation and test environment

## Purpose and current release status

AgentReady is a merchant QA application. It tests policy answers and document answers, and reviews catalog data. It is not a storefront builder or an AI search-ranking guarantee. This change prepares a larger, measurable private beta. It is not evidence that public launch or every scalability requirement is complete.

Test store: https://admin.shopify.com/store/agentready-scale-test/products

The new free Shopify development store is isolated from the existing test stores. Its catalog import contains exactly 10,000 fictional products, 15 product types and five fictional vendors, all with draft status and `Published=FALSE`. Every description identifies the product as synthetic and not for sale. The initial catalog has one configuration per product. Multi-variant cases still need adding and testing separately. Confirm the import has completed before claiming a 10,000-product Shopify test passed.

## Implemented

- Product browsing continues to use Shopify's indexed server search and cursor pagination, 25 products at a time. No 10,000-option product dropdown or full-catalog browser download is introduced.
- Category links and brand/type input suggestions come from Shopify's store-wide directories, not just the current page of products. Each directory is bounded to 100 entries and visibly explains when more entries exist; exact typed values still work.
- Typing at least two characters requests up to eight product suggestions after a 250 ms delay. The endpoint authenticates the merchant and reads only that merchant's Shopify catalog. Stale suggestion responses are not shown for a newer search string.
- A library may retain 100 documents. Uploads remain bounded to five per UTC day and questions to 50 per UTC day. Each source is still limited to 5 MB, five PDF pages and 20,000 extracted characters. Retention is still 30 days. This does not mean 100 PDFs can be uploaded in one batch or used in one question.
- The document library fetches source text and saved answer evidence only for the selected conversation. Other library entries contain navigation/status metadata.
- Background extraction saves structured `QADocumentPage`, `QADocumentProduct`, `QADocumentFact` and `QADocumentTerm` records. Rows are scoped by shop, document and revision. MongoDB stores these as collections of documents, not CSV files or relational tables.
- Keyword equality lookups use compound database indexes. Small sources retain all readable pages so search cannot unnecessarily drop an exception. Larger sources use ranked, unchanged source pages, limited to 12,000 page characters plus 5,000 characters of fact metadata. Selected product anchors are prioritized. Common buyer terms such as fridge/temperature and support/load/capacity are expanded.
- Both answer generation and independent checking receive the selected evidence. Original page numbering, exact quotations, revision, file name and source hash remain available in the saved result.
- When retrieval omits readable pages, the answer remains a reviewable draft even if a provider proposes a pass. The UI states coverage. This conservative safeguard is a known limitation, not a fix for all source-check false negatives.
- Existing extraction snapshots remain for backward compatibility and auditing. A legacy document gets structured records on its first question without a second extraction or paid request. A replacement atomically replaces its derived records; deletion and expiration cascade to them. Paid AI requests are not automatically replayed after interruption.
- SQLite and PostgreSQL schemas remain compatible with local development and the legacy copy tool; MongoDB is the deployment destination.

## Data flow

```mermaid
flowchart TD
  A[Merchant uploads a source] --> B[Existing background extraction worker]
  B --> C[Verify page accounting and exact source quotes]
  C --> D[MongoDB source, page, product and fact records]
  C --> E[Indexed keyword records]
  F[Merchant selects a document and optionally a product] --> G[Buyer question]
  G --> H[Search within shop, document and revision]
  E --> H
  D --> H
  H --> I[Bounded original pages and facts]
  I --> J[Generate document answer]
  I --> K[Independent source check]
  J --> K
  K --> L{All readable pages included?}
  L -->|Yes| M[Validated verdict and cited evidence]
  L -->|No| N[Draft and review-needed coverage notice]
  M --> O[Saved question and history]
  N --> O
```

## Reproduce the synthetic test set

From the repository root:

```sh
node scripts/fixtures/create-scale-catalog.mjs /tmp/agentready-scale-fixtures
python3 scripts/fixtures/create-scale-pdfs.py /tmp/agentready-scale-fixtures
```

The Python generator requires `reportlab` and `pypdf`. It generates 100 PDFs with five pages and 100 models each, plus a ground-truth record file. All 100 PDFs together cover the same 10,000 models as the Shopify CSV. Every hundredth product intentionally lacks its specification so missing-evidence behavior can be exercised. Supplier PDFs include return conditions and fees. They are test fixtures, not real certification or suitability evidence.

Import `catalog-10000-products.csv` only into the named development store. Review the preview count and Draft status. Never import this fixture into a merchant's real store.

## Local benchmark

Generate the MongoDB application client and apply the schema only to an isolated localhost replica set with `test` in the database name, then run:

```sh
npm run db:generate:mongo
npm run db:push:mongo
node --import tsx scripts/benchmark-document-search.ts /tmp/agentready-scale-fixtures
```

Set `DATABASE_URL` privately to that local test database before these commands. The benchmark refuses a remote database. It creates a random test shop, reads each PDF once, writes the verified structured records, executes 100 evidence lookups and deletes its disposable data. It makes zero AI calls. It does not bypass production quotas to populate a real shop.

The measured run is recorded in `document-search-benchmark.json`: 100 documents, 500 pages, 10,000 product records and 54,800 keyword records. Local parsing plus index ingestion took 4.525 seconds; retrieval median was 3.98 ms and p95 was 11.9 ms. The example explain plan used an index and examined six records. The library loaded one conversation's source in 25.44 ms. The largest supplied page/fact context was 10,727 characters.

These timings measure local database and fixture processing only. They exclude Atlas/Render network latency, AI answer latency, paid model extraction, Shopify import duration and concurrent production traffic. They do not measure retrieval recall over arbitrary merchant documents.

## Deploy on MongoDB

Max can deploy ordinary application code from the PR; no second AI agent is needed.

1. Review the PR and passing checks.
2. Keep the current MongoDB URI in Render's existing secret environment. Do not put it in this file or Git.
3. Run the existing MongoDB schema/index setup before serving the new application: `npm run db:generate:mongo`, then `npm run db:push:mongo`. This adds derived collections and indexes; it does not require copying Neon again.
4. Build and start using the repository's existing MongoDB deployment setup. Do not generate the default SQLite client after generating the MongoDB client for a production build.
5. Existing uploads are indexed lazily from their saved extraction; they do not need re-uploading.
6. Verify the new store has app installation permission and has been explicitly added to the AI allowlist before making paid AI tests there. The current single-store AI flags must not be overwritten blindly if another test store is active.
7. Retest auth, old history/downloads, new extraction, a policy question, product-specific evidence, source replacement, retest and deletion. Inspect worker errors and Atlas storage usage.

## Remaining release gates

- Finish and verify the Shopify CSV import, then exercise search, filters and cursor navigation near the start, middle and end of the 10,000-product catalog.
- Install the app on the new development store, enable that store's AI access through the operator, and run real hosted end-to-end tests.
- Add a small suite of real multi-variant examples, intentionally similar product names, conflicting source values, unknown specifications and the October 25 / November 23 return question.
- Confirm all explicit facts in realistic uploaded PDFs are found. A small hand-written synonym list does not establish general retrieval recall. The partial-source draft safeguard remains until this is independently assessed.
- The catalog scan/review engine's existing 50-product and per-product variant batch limits are not removed by the browse UI changes. Store-wide resumable scans and complete variant traversal need separate implementation/verification before a full-catalog audit can be claimed.
- Cross-document questions, bulk PDF uploads, deeper category taxonomies and a general search service such as Typesense are not implemented here. No paid search or database plan has been added.
- Select and admit at most ten beta merchants only after the gates pass. No beta merchants have been selected or invited yet. Public release remains pending.
