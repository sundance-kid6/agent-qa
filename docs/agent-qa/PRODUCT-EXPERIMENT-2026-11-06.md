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

## Development preview refresh investigation and verification

The initial blank-frame checks returned from browser automation before the delayed iframe finished loading. Keeping the originating browser operation active until the iframe was visible allowed the same app and authenticated route to load. This timing differential points to browser-automation response handling; it does not establish an application routing or authentication defect. Cache disabling and duplicate-preview cleanup did not resolve the symptom. Browser cache settings were restored, no browser runtime was patched, and no security controls were disabled.

A second issue was confirmed after the HTML appeared: navigation could be clicked before React hydration attached its handlers. In an initial three-refresh check, all three pages rendered but two immediate Products clicks did not display the product view. A subsequent wait-for-navigation test similarly lost an early click. The dashboard now reports `aria-busy` while starting, shows a brief loading message, and disables its navigation until the client is ready. The browser smoke check waits for this readiness signal before interacting.

Final verification on normal browser caching:

| Check | Ready dashboard | Saved 5/5 results | Elapsed |
| --- | --- | --- | --- |
| Full refresh 1 | Passed | Present | 4.030 s |
| Full refresh 2 | Passed | Present | 2.756 s |
| Full refresh 3 | Passed | Present | 2.671 s |
| Fresh direct opening from Shopify Admin | Passed | Present | 2.655 s |

These four checks test loading, navigation and result persistence, not four additional model runs. The original two successful five-question model runs remain unchanged. All 103 automated app tests, engine/app type checks and the production build passed after the readiness change.

Keep browser navigation and its ready-state wait in the same browser tool operation. Ending navigation before the delayed document arrives can reproduce the automation symptom. This is a verification procedure change, not a patch to the underlying browser runtime. Independent manual browser acceptance remains useful before release. Main, store data, model prompts, expected answers and scopes remain unchanged by this follow-up.

## Follow-up source review

The author separately cross-checked all five expected answers against direct source fields and decimal prices. A grader weakness was corrected: values must now match their claimed field and selected variant, rather than merely appearing somewhere in the product. Nine regression cases were added, bringing the suite to 112 passing tests. Offline regrading of the ten final answers from the two successful saved runs still passes 10/10; no new model calls or database result rewrites were performed. New runs record `field-evidence-v2`. See `PRODUCT-REVIEW-PACKET.md` for findings, source details, reviewer checks and remaining limits. Independent human approval remains pending.
