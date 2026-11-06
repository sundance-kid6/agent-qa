# Finn Option 2 dataset: source and fixture review

Reviewed 2026-11-06. Original: 10 seed SKUs and 20 fixed questions. The proposed JSON was imported without changing the original claims or expected matches.

## Release gate

**Not yet an approved golden dataset.** The automatic integrity check found 14 review findings across 11 questions. These are data/criteria findings, not 14 model failures. No accuracy or improvement percentage should be published from the proposed labels.

## Manufacturer cross-check

| SKU | Status | Finding and source |
| --- | --- | --- |
| SKU-001 | supported_subset | Core model, width, amperage, voltage and plug configuration corroborated. Door count is 2 but missing from the proposed metafields; certifications still need exact-source review. [Manufacturer source](https://www.truemfg.com/product/t-49-hc/) |
| SKU-002 | unverified_model | Exact M3F48-2-N was not verified. The manufacturer page located is M3F47-2-N, 51.75 inches wide, not the claimed 49.625. Do not substitute the model silently. [Manufacturer source](https://www.turboairinc.com/products/m3f47-2-n/) |
| SKU-003 | identity_conflict | MBF8005GR is a two-door model, not the single-door unit described. Current manufacturer data lists 3.2 A and about 51.75 inch width. If a single-door product is intended, confirm its actual model rather than relabelling this one. [Manufacturer source](https://atosausa.com/product/mbf8005gr-top-mount-two-2-door-reach-in-refrigerator/) |
| SKU-004 | configuration_review | Base model supports natural gas or propane. The 215000 rating must be tied to the correct gas configuration; manufacturer catalog distinguishes 36S-6BN and 36S-6BP. [Manufacturer source](https://www.vulcanequipment.com/ranges/endurance-series-stainless-steel-36-gas-range-6-30000-btu-burners-standard-oven) |
| SKU-005 | configuration_review | Manufacturer 436 sheet describes multiple burner and griddle configurations. Confirm the complete configured model, gas type and thermal rating; the base model name alone does not establish four burners plus a 12-inch griddle. [Manufacturer source](https://southbendnc.com/wp-content/uploads/2020/08/436.pdf) |
| SKU-006 | specification_conflict | Current manufacturer page lists 5.8 A rather than the proposed 4.3 A. Width, depth, voltage and 12-pan capacity are supported; pin the specification revision. [Manufacturer source](https://www.truemfg.com/product/tssu-48-12-hc/) |
| SKU-007 | identity_conflict | Manufacturer mini catalog identifies MSF8307GR as the 60.2-inch, 24-pan model; 48.2 inches and 18 pans belong to MSF8306GR. Confirm the intended SKU and current revision. [Manufacturer source](https://www.atosausa.com/wp-content/uploads/2023/10/MiniCatalog.pdf) |
| SKU-008 | supported_subset | Manufacturer EDGE13 sheet supports a manual 13-inch blade, 120/60/1, 4 A and NSF-rated description. Dimensions differ from the proposed table, and the exact EDGE13-11 suffix/plug/configuration still needs corroboration. [Manufacturer source](https://www.centerlinefoodequipment.com/sites/default/files/webdam-assets/EDGE13%20Slicer%20Spec%20Sheet%20F40468%20(11-22).pdf) |
| SKU-009 | unverified_model | Exact Turbo Air TUC-28F-N was not verified in the manufacturer materials located. Obtain the actual cut sheet; do not borrow dimensions from a similarly named freezer. [Manufacturer source](https://www.turboairinc.com/product-category/product-category/undercounters/freezers-undercounters/?results=20) |
| SKU-010 | supported_subset | Manufacturer model sheet supports two glass doors, dimensions, 115/60/1, 8.5 A and 5-15P. Do not treat every claimed certification, especially NSF-7, as verified solely from general logos or NSF-approved interior materials. [Manufacturer source](https://www.truemfg.com/wp-content/uploads/true-media/spec-sheets/GDM-49-HC-LD.pdf) |

## Fixture issues

| Question | Field | Review finding |
| --- | --- | --- |
| Q02 | specs.door_count | missing_expected_fact: The expected product lacks the structured fact required by this question. |
| Q02 | specs.amperage | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |
| Q03 | specs.door_count | missing_expected_fact: The expected product lacks the structured fact required by this question. |
| Q04 | specs.voltage | voltage_requirement_widened: An explicit voltage query is paired with a range. Electrical compatibility must not be inferred from that range. |
| Q07 | specs.total_btu | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |
| Q08 | specs.width_in | expected_match_contradicts_criterion: The expected product fails a predicate in the supplied fixture. |
| Q10 | specs.total_btu | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |
| Q12 | specs.door_count | missing_expected_fact: The expected product lacks the structured fact required by this question. |
| Q12 | specs.width_in | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |
| Q13 | specs.width_in | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |
| Q14 | specs.door_count | missing_expected_fact: The expected product lacks the structured fact required by this question. |
| Q15 | specs.width_in | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |
| Q15 | specs.depth_in | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |
| Q16 | specs.height_in | boundary_wording_review: Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary. |

Additional interpretation review: low draw / high output need a stated ranking rule; nominal 36/48-inch classes need explicit tolerances; a query mentioning griddle does not by itself specify a minimum 12-inch griddle. The overview example also suggests a 54.125-inch product satisfies under 54 inches, which is false under an exact dimensional rule.

## Baseline method

The runner asks the same 20 questions of the configured local model using only the ten PDF-claimed product specification paragraphs and titles. Proposed metafields, expected matches and predicted failure modes are excluded from model input. Records are saved incrementally; existing question records are not repeated on resume. Accuracy is withheld while source identities and answer labels are unapproved.

This is a controlled local PDF-claims baseline. It is not a merchant storefront baseline, Shopify native search measurement, vector-search experiment, global Catalog MCP test or ChatGPT ranking result. The PDF does not provide complete actual merchant listings or linked manufacturer evidence for every claim; its baseline failure descriptions remain hypotheses.

## Integration notes

Finn uses specs.* target fields; the current three-field review prototype uses agent_ready.*. Agree on one versioned mapping before any Shopify writes. The new fixture is kept separate from the existing five-question snowboard experiment and its saved scores. No products were seeded, no store data was changed and no paid model API was called.

## What to confirm with Finn and Max

1. Confirm intended models for SKU-002, SKU-003, SKU-005, SKU-007 and SKU-009, with exact factory cut sheet/revision and gas or electrical configuration.
2. Approve corrections, then regenerate expected matches across all ten products. Do not force the system to reproduce the old labels.
3. Add missing door counts and define exact versus nominal dimensions, strict bounds and allowable electrical configurations.
4. Review certification evidence at the unit/model level; neither interior material approval nor a broad certification logo proves every named standard.
5. Freeze a reviewed version and run baseline versus enriched representation with the same products, questions, model settings and retrieval rules. Only then calculate accuracy and uplift.

## Completed run

All twenty questions completed against the local model with no inference errors. They remain unscored; the raw answers and per-question table are linked in [the baseline report](EQUIPMENT-BASELINE-2026-11-06.md). The complete local suite passed 147 tests, plus type checks and build. Those software checks are separate from validating the factory facts and expected matches.
