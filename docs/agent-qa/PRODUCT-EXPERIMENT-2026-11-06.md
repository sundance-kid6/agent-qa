# Development-store product matching experiment

## Scope and workflow

The Products tab adds a read-only experiment alongside the existing policy dashboard:

```mermaid
flowchart LR
 A[Merchant starts five questions] --> B[Durable per-store queue]
 B --> C[Read live Admin API product sample]
 C --> D[Save source snapshot and compare reference]
 D --> E[Local Nemotron answer]
 E --> F[Bounded numeric selection when supported]
 F --> G[Compare fixed expected products and evidence]
 G --> H[Read catalog again and check for drift]
 H --> I[Save results, raw replies and evidence]
 I --> J[Dashboard history and JSON export]
```

This does not optimize product content, write metafields, measure Shopify search rank, or prove recommendation visibility in ChatGPT. The five labels are author-labelled examples, not an independently reviewed merchant benchmark. Product results are excluded from policy scores and policy comparisons.

## Configuration and reproduction

Use the existing development app and `read_products` scope. Refresh the existing Shopify session if it has expired. No extra permissions, migration, product changes, policy changes or billing activation are required.

Server-only development configuration:

```dotenv
QA_PRODUCT_DEMO_ENABLED=1
QA_PRODUCT_DEMO_SHOP=restaurant-ppe-sandbox.myshopify.com
QA_LOCAL_PRODUCT_MODEL=hf.co/unsloth/NVIDIA-Nemotron-3.5-Bolt-E4B-GGUF:UD-Q4_K_XL
```

The model runs through fixed loopback Ollama at port 11434. This experiment is disabled in production, disabled by default, and restricted to the configured store. Start the local model, start Shopify CLI, open Agent QA Sandbox in the development store, choose Products, and select Run five product tests. A single active job per store prevents duplicate clicks from producing overlapping runs.

The API reads up to 50 products, ten variants and five metafields per product. The experiment explicitly selects the ten original demo products. Missing sample products or incomplete nested pages stop execution. This is not the v4 large-catalog ingestion implementation. API requested/actual cost and remaining budget are retained with the snapshots.

## Questions and expected results

| Question | Fixed expected result |
| --- | --- |
| 159 cm long and below 700 | Complete Snowboard and Multi-managed Snowboard |
| Hydrogen Vendor below 800 | Hydrogen and Liquid, excluding Oxygen at 1025 |
| Complete Snowboard in Dawn | Complete Snowboard, Color: Dawn |
| SKU sku-managed-1 | Multi-managed Snowboard |
| Two-year manufacturer warranty | Insufficient evidence; no warranty invented |

Expected labels are never sent to the model. The numeric selector uses catalog values and bounded comparisons, not question IDs, product names, expected handles or fixture-specific constants. Unsupported conditions are held for review. Raw model replies and numeric selection decisions remain separately inspectable. Non-numeric questions keep the model answer.

## Source format issue found during integration

Initial live run `14ba33cc-f55e-4a0b-9059-1145b3096a34` finished with **0 passed, 0 failed, 5 needs review**. Its live source differed from the original CSV reference: Admin API included SEO/weight metadata, and dimension values were JSON using `CENTIMETERS` rather than the CSV string `159.0cm`.

A failing unit test reproduced the dimension issue before the reader was corrected. The reader now normalizes explicit dimension JSON with supported case-insensitive unit names. Weight and other metadata remain intact. The original run is retained, not relabelled.

Reference `product-demo-live-v2` is a versioned copy of that captured live source, with explicit dimension normalization. Its provenance includes the original CSV hash and live capture/run ID. The same five questions and expected matches were retained. Both source snapshots must remain compatible and stable for a result to pass.

## Verification

- 103 automated app checks passed, including existing policy checks.
- Engine and app type checks passed; production build passed.
- Tests cover numeric boundaries, units, product-type filtering, unknown conditions, unavailable/truncated model answers, duplicate starts, store isolation, source changes, mid-run drift and uninstall during execution.
- Live integrated run `c3084823-e30f-4474-be8d-20f0d71561a2`: **5 passed, 0 failed, 0 review, 0 errors**; ten sample products, stable before/after snapshots, compatible reference.
- Final live repeat `322d5328-4d11-4fee-983e-6482953b4a7b`: **5 passed, 0 failed, 0 review, 0 errors** on the final code, also stable and source-compatible. Both passing runs retain all five raw replies. The dashboard JSON download was verified on disk.

The original local CSV/model baseline was 3/5; adding numeric selection corrected two failures. That is an engine change, not a measured improvement from optimizing Shopify content. Do not present these as before/after SEO or AI-discovery lift.

## Limits and next work

An independent reviewer should validate the labels and evidence. Current evidence verification is a bounded source-value check, not proof of every semantic claim. Expand to merchant-reviewed query sets, separate held-out evaluation data, paginated catalog ingestion, before/after content improvements, and production model selection before making broader readiness claims. Dataset generation, processing and verification can become separate services with versioned inputs; a multi-agent SDK has not been added by this change.

Saved exports contain product facts and test answers. Never share the development database, session table, auth URLs or local backup, which contain credentials.

## Development preview refresh follow-up

The user approved reopening the existing temporary Cloudflare destination. The sign-in entry successfully reopened the embedded dashboard, and both saved passing runs remained intact. Repeating a full Shopify page refresh still produced a blank frame. The same behavior occurred on the standard `/app/agent-qa` route.

Temporary response diagnostics showed successful authenticated HTML responses containing the dashboard. Chrome DevTools separately showed the current iframe document request stalled with zero bytes transferred, before a server response was received. These observations do not establish the exact root cause: the successful server requests may be other preview requests. Closing duplicate Agent QA preview tabs did not resolve the refresh failure. Temporary diagnostics were removed.

The sign-in route recovered the working view again, and the five saved checks still display as passed. No new simulations were run in this follow-up, and no app logic was changed speculatively. The direct-launch/full-refresh problem remains open and blocks calling this preview fully reliable. Investigate the browser/CLI/tunnel request path next; a code-level cause has not been confirmed. Main and store data remain unchanged.
