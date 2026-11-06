# Product experiment review packet

PR: https://github.com/sundance-kid6/shopify-qa-ai/pull/4

## Decision requested

Review this as a **development-only, read-only five-question experiment**, not a production catalog optimizer. The author has cross-checked the reference data and corrected the findings below. Independent reviewer approval and review of the labels remain pending. No reviewer approval has been recorded or inferred.

## Five reference answers

| ID | Buyer requirement | Expected result and source |
| --- | --- | --- |
| PRODUCT-BASE-01 | Length 159 cm, price below 700 | Complete Snowboard: 159cm, 699.95. Multi-managed: 159cm, 629.95. Other products have no supplied length satisfying the question. |
| PRODUCT-BASE-02 | Hydrogen Vendor, price below 800 | Hydrogen at 600.00; Liquid at 749.95. Oxygen is excluded at 1025.00. Vendor is a demo label, not a verified brand. |
| PRODUCT-BASE-03 | Complete Snowboard in Dawn | The product lists Color: Dawn, alongside Ice, Powder, Electric and Sunset. Select Dawn. |
| PRODUCT-BASE-04 | Exact SKU sku-managed-1 | Multi-managed Snowboard has that SKU. |
| PRODUCT-BASE-05 | Two-year manufacturer warranty | The supplied sample does not establish warranty terms. Return insufficient evidence, not “there is no warranty.” |

All five labels were checked separately from the production numeric selector using direct field lookup and decimal price comparisons. This is an author cross-check of the same source, not an independent human review or a held-out benchmark. The fixture contains ten products and fourteen variants; source provenance is in `app/fixtures/product-demo.json`.

## Review findings addressed

1. **Wrong-field evidence could pass.** The original evaluator accepted a value found anywhere in a product even if the cited field was wrong. Field evidence now resolves to the specific supplied field. A wrong/missing field, wrong variant citation or ambiguous unqualified variant field goes to review. Unsupported variant selections are wrong. Nine regression cases cover these paths. Composite source structures require structural equality, and description quotes may be literal excerpts.
2. **Early navigation clicks could be lost.** Navigation is disabled while the client starts. Browser checks wait for `aria-busy=false` and visible results before interacting.
3. **Blank-frame checks were timing-sensitive.** Keeping navigation and its ready-state observation within one browser operation allowed delayed embedded responses to load. No browser runtime patch, app authentication bypass or security relaxation was applied.

## Evidence and validation

- Original local model baseline: 3/5. Bounded numeric selection corrected two matching errors; this is an engine change, not data-optimization lift.
- Initial live integration: 0 passed, 0 failed, 5 held for source review. API dimension representation and additional metadata differed from the CSV. The source was versioned with unchanged expected matches; the initial run remains retained.
- Live runs `c3084823-e30f-4474-be8d-20f0d71561a2` and `322d5328-4d11-4fee-983e-6482953b4a7b`: 5/5 each.
- The stricter field-evidence grader was applied offline to the ten preserved final answers: 10/10 pass. These are regrades, not new model runs, and do not rewrite saved database results. New runs identify `field-evidence-v2` in their metadata; older runs retain their original metadata.
- Final loading checks: three full refreshes plus one fresh direct opening, all with the saved 5/5 result visible under normal caching. These are browser checks, not new model runs.
- Current automated app suite: 112 passed. Engine/app type checks and production build passed. Final CI status is visible on the PR.
- Configuration is disabled by default and in production, restricted to one development store, and uses local loopback inference. There are no store writes, added scopes or paid model calls.

## What the reviewer should check

- Confirm the five source-based labels, especially the unknown-warranty wording.
- Review `evaluate.ts`, the numeric constraints, and failure/drift/uninstall handling.
- Open the app directly and refresh manually, then select Products and inspect matches, evidence and raw answers.
- Confirm product experiments remain separate from policy scores and run history.
- Confirm the demo gate remains disabled for production and other stores.

## Limits and next milestone

The checker validates supplied values and labelled product/variant matches. It does not fully grade free-text reasoning or prove that each citation semantically supports every part of a buyer question. A model can still explain an otherwise correctly structured answer poorly; independent semantic review remains necessary. The numeric parser intentionally handles a narrow vocabulary and defers unsupported conditions.

The experiment does not yet implement v4 catalog optimization, merchant approval/apply/undo, large-catalog processing, before/after optimization measurement or global ChatGPT visibility. The next dataset should include merchant-reviewed questions, counterexamples and held-out products before broad readiness claims.
