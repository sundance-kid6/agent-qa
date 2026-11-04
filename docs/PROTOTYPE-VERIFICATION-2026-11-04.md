# Prototype verification, 4 November 2026

## Code checks

- `npm test`: **35 checks passed**: three existing schema checks, three existing scoring checks, and 29 app tests. Eighteen of the app tests cover the new file intake path.
- `npm run typecheck`: passed for app and engine configurations.
- `npm run build`: passed.
- `npm audit --audit-level=moderate`: zero reported vulnerabilities at check time. This is not a security guarantee.
- `git diff --check`: passed.

The first test run found an unhelpful single-column CSV error and an unsupported PDF.js option. Both were corrected before the final passing run. The real-PDF experiment also exposed table drawing-order issues; coordinate-based row reconstruction was added and the checks rerun.

## Integration and browser checks

- Local GET `/prototype`: HTTP 200.
- Multipart POST with catalog CSV, mapping CSV, synthetic PDF and HTML: HTTP 200; extracted 115V, 208V and 30,000 BTU/hour in the expected variant contexts.
- Browser clicked the synthetic sample action and displayed twelve findings: five supported, seven unresolved, initially zero selected.
- Unsupported/missing fields displayed disabled approval checkboxes.
- Selecting the first voltage suggestion updated the count to one selected.
- Download button generated `catalog-review-not-for-shopify-import.csv` in Downloads. Although the browser automation download-wait timed out, the file was then inspected directly: twelve rows, exactly one approved row, SKU `STORE-ONE`, field `voltage`. This confirms the download and selected decision were preserved.
- Browser screenshot saved locally at `outputs/catalog-prototype-2026-11-04/prototype-proof.png`. It shows unresolved fields blocked from approval and the report export control.

## Extraction experiments

`npm run demo:catalog` processed the synthetic sample in about 800 ms on this run, including PDF reader startup. This is one small run, not a throughput benchmark or a promised production latency.

A two-page public Atosa manufacturer sheet was also read locally. For manufacturer model MBF8001GR, the prototype returned voltage `115V`, phase `1-Phase`, page-two evidence and unresolved BTU. The raw result is saved locally at `outputs/catalog-prototype-2026-11-04/real-document-boundary.json`.

Manufacturer source:
https://atosausa.com/wp-content/uploads/2023/10/MBF15FSGR_MBF15FSGRL_8001GR_8001GRL_8002GR_8003GR_specsheet_09252025.pdf

The synthetic fixture and one real sheet are insufficient for an accuracy claim. The prototype only proposes three fields, requires checked identity mapping, and uses deterministic extraction. No live Shopify installation, store mutations, deployed undo, external AI provider, billing, merchant pilot or App Store review was tested.

## Local evidence files

Under the ignored `outputs/catalog-prototype-2026-11-04/` folder:

- `tests.log`, `typecheck.log`, `build.log`, `audit.log`
- `sample-result.json`, `sample-review-not-for-import.csv`
- `browser-selected-review.csv`
- `real-document-boundary.json`
- `prototype-proof.png`

Downloaded manufacturer documents and raw HTTP responses remain local rather than being committed to the repository.
