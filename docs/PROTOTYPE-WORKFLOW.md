# Catalog intake prototype: what it does and where data comes from

Prepared 4 November 2026. Local proof of workflow, not a released Shopify app.

## Thirty-second explanation

A merchant exports their existing products from Shopify. They supply the manufacturer specification sheets they already use. A small mapping file links each store SKU to the manufacturer's model number and source filename. Our prototype reads the files, proposes three kinds of specifications, and shows the source text and PDF page. The merchant selects supported suggestions and downloads a review report. It does not update the store.

## Inputs and responsibility

| Input | Who provides it | Format | Example |
| --- | --- | --- | --- |
| Existing catalog | Merchant, exported from Shopify | CSV | `Handle`, `Title`, `Variant SKU` |
| Manufacturer facts | Merchant or manufacturer, with permission to use the files | Text PDF, HTML file or TXT | Exact model and its electrical specifications |
| Product-to-source identity | Merchant or operator checks this mapping | Separate CSV | `Variant SKU`, `Model`, `Source File` |

The source map is our prototype format. It is not part of Shopify's standard export. A store SKU need not equal the manufacturer model. Incorrect mappings can produce incorrect suggestions, so the mapping is part of human review. No web crawling, merchant file sharing, hosted database, external AI API or automatic source discovery is used in this prototype.

## Workflow diagram

```mermaid
flowchart LR
    A[Merchant's Shopify product CSV] --> D[Validate CSV and variant identity]
    B[Manufacturer PDF, HTML or text] --> E[Read source text and reconstruct PDF rows]
    C[SKU to model and source mapping] --> D
    D --> F[Match exact manufacturer model]
    E --> F
    F --> G{Supported unambiguous value?}
    G -->|Yes| H[Show suggestion, quoted source and page]
    G -->|No| I[Show missing, conflict or unmapped]
    H --> J[Merchant selects suggestions]
    I --> K[Keep unresolved facts in report]
    J --> L[Download review CSV]
    K --> L
```

## Run it

From the repository root:

```sh
npm ci
PORT=3001 npm run dev:preview
```

Open http://127.0.0.1:3001/prototype. Click **Run the synthetic sample PDF + HTML** or upload your own files. Sample inputs are in `examples/catalog-prototype/`.

A reproducible command-line sample is also available:

```sh
node --import tsx scripts/demo-catalog.ts
```

It writes JSON findings and a review CSV under `outputs/catalog-prototype-2026-11-04/`. The review CSV includes unresolved rows and source evidence. It is deliberately **not a Shopify import file**. Browser approval choices are temporary and reset when a new analysis is submitted or the page reloads.

## Implemented boundaries

- Three variant-specific fields: voltage, electrical phase and BTU/hour.
- Deterministic text extraction and matching, not an AI extraction engine. No per-product facts are hardcoded.
- Exact model token matching, duplicate-SKU/mapping checks and explicit unresolved results.
- PDF row reconstruction using coordinates. Electrical tuples such as `115/60/1` yield both electrical fields only when the source declares V/Hz/Ph units. A labelled Voltage tuple inside an explicit single-model electrical section can support voltage alone; phase remains unresolved without explicit units. Model heading and electrical row are included together in evidence.
- Missing facts, multiple voltages/ranges and some uncertain wording stay unresolved. This is conservative filtering, not a complete semantic verifier.
- Local preview guard returns 404 in production or without explicit local enablement.
- Files are processed in memory. Requests are limited to 500 CSV rows, ten sources, twenty pages per PDF, five MB per source and twelve MB total. This is not a hardened public upload service.
- HTML is read as text, never executed or inserted as markup. URLs are not fetched from user input.

## Actual experiments

Synthetic fixture: four variants, three field checks each. Five specifications are present in the files, seven are unresolved. These counts are not an accuracy score and the seven unresolved checks are not seven failed tests.

Public manufacturer experiment: Atosa's multi-model spec sheet for MBF8001GR and related models. The initial plain-text-order reader abstained on all three fields. After adding coordinate-based row reconstruction and source-declared V/Hz/Ph handling, MBF8001GR returned 115V and 1-Phase, with page evidence. BTU remained missing. One document is a boundary experiment, not a representative accuracy benchmark.

Source: https://atosausa.com/wp-content/uploads/2023/10/MBF15FSGR_MBF15FSGRL_8001GR_8001GRL_8002GR_8003GR_specsheet_09252025.pdf

## Five-product validation report

After analysis, record specification accuracy, correct model/variant assignment, minutes spent reviewing, and errors or unresolved details per variant. Human checks start as **not checked**; supported extraction is not an accuracy score. Download the separate validation summary CSV before refreshing. The original field report remains available with all source quotes. Competitor comparison is explicitly untested.

For the five public-source models, run `node --import tsx scripts/validate-public-sample.ts` after supplying the two downloaded PDFs at the documented local output paths. Results are 15 field checks: eight supported, one conflict, six missing. This is a narrow exploratory sample, not a merchant benchmark.

## Not yet implemented or established

- General PDF layout handling, OCR, arbitrary languages, scanned tables, robust negation or source authenticity checking.
- Extraction of certification fields or verification of legal compliance. Finding text never establishes certification or installation suitability.
- Production engine integration, AI provider benchmarking, supplier feeds or 10,000-SKU performance.
- Live Shopify installation/authentication verification, persistent review decisions, writeback, concurrency protection or undo.
- Billing, public hosting, mandatory privacy workflows or App Store submission.
- Merchant willingness to pay, validated pricing or a defensible business moat.

The prototype demonstrates data flow and a narrow extraction path. It must not be described as a complete catalog enrichment product or a compliance engine.
