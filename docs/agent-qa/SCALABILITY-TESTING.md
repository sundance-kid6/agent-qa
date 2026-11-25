# Scalability implementation and test environment

## Purpose and current release status

AgentReady is a merchant QA application. It tests policy answers and document answers, and reviews catalog data. It is not a storefront builder or an AI search-ranking guarantee. This change prepares a larger, measurable private beta. It is not evidence that public launch or every scalability requirement is complete.

Test store: https://admin.shopify.com/store/agentready-scale-test/products

The new free Shopify development store is isolated from the existing test stores. Its catalog import contains exactly 10,000 fictional products, 15 product types and five fictional vendors, all with draft status and `Published=FALSE`. Every description identifies the product as synthetic and not for sale. AgentReady has been installed on this store with the user’s approval, and the existing hosted dashboard, model search and next-page navigation were verified. AI assessment is not enabled for this store yet. The initial catalog has one configuration per product. Multi-variant cases still need adding and testing separately. Confirm the import has completed before claiming a 10,000-product Shopify test passed.

## Implemented

- The read-only catalog coverage check now traverses the whole product connection in pages of 25 and follows every variant page, rather than stopping at 50 products or ten variants. It uses the existing background queue, saves a bounded checkpoint, and yields after at most 20 processing steps so other shops can run. It honors reported Shopify throttling, retries only free read requests up to five times, supports explicit stop/resume, and never makes AI calls. Results are stored as individual `QACatalogCoverageResult` records and displayed 50 at a time. Run retention/deletion cascades to these rows. This is field-presence coverage, not technical-fact validation.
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

## Catalog coverage flow

```mermaid
flowchart TD
  A[Merchant starts a whole-catalog check] --> B[One queued job for the store]
  B --> C[Read 25 products from Shopify]
  C --> D[Follow remaining variant pages]
  D --> E[Check six fields for presence]
  E --> F[Atomically save product rows and progress cursor]
  F --> G{More products or variants?}
  G -->|Yes| H[Yield, respect throttle budget and resume the saved job]
  H --> C
  G -->|No| I[Mark complete and release the store slot]
  F --> J[Merchant reviews 50 saved results per page]
  K[Connection failure or repeated cursor] --> L[Pause with saved progress]
  L -->|Merchant resumes| B
```

This traversal calls Shopify and the database only. The separate evidence-backed AI suggestion workflow keeps its own bounded product budget.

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

## Full-catalog worker benchmark

`node --import tsx scripts/benchmark-catalog-coverage.ts` refuses remote databases and creates only disposable local test data. It supplies 10,000 simulated Shopify products to the real queue worker, confirms all 10,000 results are saved, and removes them afterward. The run made 400 simulated product-page reads across 40 chunks. See `catalog-coverage-benchmark.json` for the measured database-processing time and checkpoint size observed between chunks. This excludes real Shopify latency, throttle waiting, UI polling delays and AI. Separate integration tests cover later variant pages, interrupted connections, tenant isolation, repeated-page rejection, stop safety and resume without duplicate rows. The small local UI preview uses clearly labeled fictional example results; it is not a hosted scan result.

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
- App installation is complete. Enable that store's AI access through the operator and run real hosted end-to-end tests after deploying this PR. Do not confuse the existing hosted browse smoke test with a hosted test of the new full-catalog worker.
- Add a small suite of real multi-variant examples, intentionally similar product names, conflicting source values, unknown specifications and the October 25 / November 23 return question.
- Confirm all explicit facts in realistic uploaded PDFs are found. A small hand-written synonym list does not establish general retrieval recall. The partial-source draft safeguard remains until this is independently assessed.
- The new full-catalog coverage worker is implemented and locally tested, but its hosted run still needs verification after deployment. The separate evidence-backed suggestion/AI review workflow remains a bounded review batch; this PR does not run paid AI over 10,000 products automatically.
- Cross-document questions, bulk PDF uploads, deeper category taxonomies and a general search service such as Typesense are not implemented here. No paid search or database plan has been added.
- Select and admit at most ten beta merchants only after the gates pass. No beta merchants have been selected or invited yet. Public release remains pending.

## Batch uploads, library questions and category navigation

The next increment adds a library-question page at `/app/library-tests`, linked from Document tests. A question freezes the versions of up to 100 ready, merchant-reviewed, unexpired documents. Uploaded PDFs are parsed during ingestion, not on every question. An indexed keyword lookup selects at most eight unchanged pages and 12,000 source-text characters. Each quote identifies its document, version and page; source links require that version to remain available. Supplier policies must not be conflated with another supplier or with Shopify's live store policies.

An independent source comparison is required before a supported verdict. When only some library pages are supplied, the result remains a draft requiring review, even if the comparison supports the retrieved passages. This conservative limit is explicit in the UI; keyword search does not guarantee recall or exhaustive comparisons. A failed or interrupted paid request is not automatically replayed. Retesting creates a new question with current reviewed source versions. Expiry, deletion and uninstall clean up library conversations and source references. Questions share the existing 50-per-day allowance with single-document tests.

Multi-file upload accepts one to five files, at most 5 MB combined. The existing five-uploads-per-UTC-day allowance still counts each file, not each batch. All files are validated before saving; a transaction rolls back the whole batch and its quota on failure. The saved-library limit is 100 documents, not 100 uploads per day or 100 PDFs in one request.

Category navigation uses native Shopify category IDs and full taxonomy paths captured by a newly completed whole-catalog coverage check. It shows expandable parents and product-count links at assigned categories, with category search and a 1,000-category display bound. Counts describe the last complete scan, not a live inventory count. Legacy scans require refreshing before populating this directory. Product-type chips remain available when taxonomy assignments are absent. No paid search service or additional database is introduced.

```mermaid
flowchart TD
  A[Upload one to five files] --> B[Validate batch and reserve per-file allowance]
  B --> C[Extract once and save original plus indexed source records in MongoDB]
  C --> D[Merchant reviews each document]
  D --> E[Ask library question and freeze reviewed versions]
  E --> F[Indexed keyword lookup across saved sources]
  F --> G[Selected pages with document/version/page IDs]
  G --> H[Answer plus independent evidence comparison]
  H --> I[Show citations and coverage; partial results stay drafts]
  I --> J[Retest against current reviewed versions]
```

Validation for this increment: 446 standard tests and five isolated MongoDB integration tests passed; SQLite and MongoDB application type checks passed, and the application production build passed. Browser previews checked the actual category and library components with clearly labeled fictional data. These are local validations, not a hosted load test or live AI evaluation.

### Operator and hosted verification still required

1. Deploy the merged build with the confirmed `npm run db:push:mongo` pre-deploy command. Retain all existing credentials and settings.
2. Verify Render reports the expected commit as live; a screen still saying “Check first 50 products” is an older build.
3. Include `agentready-scale-test.myshopify.com` in both approved-store AI flags if authorizing AI tests there; preserve approved existing stores and the ten-store maximum.
4. Run the complete catalog check on the synthetic draft-product development store. Record actual products, variants, elapsed time, stop/resume behavior and logs; do not substitute the local mocked benchmark for this check.
5. Upload small synthetic PDFs from different suppliers, review both, and test source-specific and cross-document questions, retests, revision changes and deletion. Confirm sources and incomplete-coverage notices are visible.
6. Assign native Shopify categories to a few synthetic products, complete a fresh scan, then verify hierarchy links filter the intended category and work with product search and pagination.
7. Choose up to ten beta merchants and collect real usability feedback before a broader release. No testers have been selected yet.
