# Equipment experiment: decisions and comparison readiness

## What is ready

- Original 10-SKU/20-question proposal and its 20 unscored model responses are preserved.
- A proposed correction/decision manifest is in `app/fixtures/equipment-option2.review-decisions.json`.
- A separate pending experiment input is in `app/fixtures/equipment-option2.review-candidate.json`. It keeps the original questions and expected matches for review, but intentionally contains no approved structured facts and has no reviewer approval.
- A controlled comparison runner can test a reviewed fixture in baseline and enriched conditions using identical product titles, source text, variants, question text and model behavior. Only reviewed metafield structure is added in the enriched condition.

The earlier baseline cannot serve as the before condition after product identities/specifications are corrected. Both conditions must be run again from the same frozen source version.

## Confirm with Finn and Max

| Decision | Input needed |
| --- | --- |
| SKU-002 | Exact cut sheet for M3F48-2-N, or explicit confirmation of a different model. Do not silently use M3F47-2-N dimensions. |
| SKU-003 | MBF8005GR two-door model, or intended MBF8004GR single-door model? |
| SKU-004 | Exact gas configuration for the 215,000 BTU/hour rating. |
| SKU-005 | Complete configured model establishing four burners, LP, griddle size and output. |
| SKU-007 | MSF8307GR 24-pan model, or intended MSF8306GR 18-pan model? |
| SKU-009 | Exact factory cut sheet/model for the proposed TUC-28F-N. |
| All ten source rows | Confirm revisions and exact model-level certifications and plug configurations. Add verified door/pan/blade counts to the shared source text. |
| Q04 | Keep exact 120V, or supply factory evidence for an explicitly allowed operating-voltage range. |
| Q08 and Q15 | Exact dimensions, or versioned nominal-size questions with stated tolerances? |
| Under/over questions | Strict < and > versus explicit at most/at least bounds. |
| Q05, Q09 and Q11 | Define low draw/high output and remove or explicitly state the hidden 12-inch griddle criterion. |
| Field mapping | Agree on `specs.*` benchmark fields and `agent_ready.*` app fields, units and product/variant ownership. |

Two non-identity candidate changes are recorded for review: add the manufacturer-supported door count of two to SKU-001, and review the current manufacturer amperage of 5.8 A for SKU-006 instead of 4.3 A. They are not silently applied to an approved experiment. Detailed source links remain in `EQUIPMENT-DATASET-REVIEW-2026-11-06.md`.

## Review and execution protocol

1. Resolve the decisions, source the intended configurations and populate the reviewed fact array. Each structured field needs an exact quote present in the shared source text and a source URL. A quote is traceability, not proof that an arbitrary normalized value is correct; the reviewer must verify normalization, units and model applicability.
2. Recalculate expected SKU sets across the entire corrected candidate pool. Include reviewed no-match cases where appropriate. Do not preserve wrong positive expectations merely to make a test green.
3. Review each exact question, including boundary and nominal-size semantics. Update the fixture version when a question or source changes.
4. Compute the content fingerprint with `node --import tsx scripts/run-equipment-comparison.ts PATH_TO_REVIEWED_FIXTURE --fingerprint`. After actual review, record reviewer, timestamp, the exact hash, approved status and an empty open-decisions list in that versioned fixture. A hash prevents stale approval; it does not authenticate reviewer identity or replace review.
5. Run `node --import tsx scripts/run-equipment-comparison.ts PATH_TO_REVIEWED_FIXTURE NEW_OUTPUT_DIRECTORY`.
6. The script locks the output directory, preserves partial evidence, refuses to overwrite existing results, and does not put answer keys or predicted failures into model input. Failed inference stops the run; partial runs do not produce full-run accuracy.
7. Interpret the score correctly: it measures exact returned SKU sets on this controlled local catalog. Explanation/evidence quality, detailed variant assignments, Shopify native search behavior, external AI ranking and commercial benefit need separate evaluation.

## Current execution evidence

The pending candidate was passed through the readiness check. It correctly reported `blocked`, zero model calls, no accuracy and no uplift because sources/expectations are unapproved, reviewed structured facts are absent, decisions remain open and no current approval hash exists. That readiness check is not another set of 20 model simulations.

All 156 software tests, engine/app type checks and build passed. Nine new comparison tests cover pending/stale review, evidence and ID integrity, unchanged facts between conditions, answer-key exclusion, negative-case abstentions, duplicate/contradictory outputs, synthetic before/after metric calculation and incomplete runs. The synthetic scoring test is not a measured result on Finn's equipment data.

No Shopify data, production environment, paid model service or Main branch was changed.
