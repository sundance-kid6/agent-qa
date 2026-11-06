# Equipment baseline: 20 fixed questions

**All 20 questions received model responses; none are graded as a pass or fail.** Manufacturer and expected-match review is pending. This run uses the proposed PDF specification text, not actual Shopify listings.

Expected answers, target metafields and predicted failures were excluded from the model input. No deterministic answer override was applied.

Responses: 20; inference errors: 0. Reported model elapsed time: 217.9 seconds across all calls, including the first warm-up.

| Question | Model status | Returned products | Time | Reference review findings |
| --- | --- | --- | --- | --- |
| Q01 | insufficient_evidence (unscored) | None | 38.1s | 0 |
| Q02 | insufficient_evidence (unscored) | None | 4.8s | 2 |
| Q03 | insufficient_evidence (unscored) | None | 11.2s | 1 |
| Q04 | matched (unscored) | SKU-008 | 12.2s | 1 |
| Q05 | matched (unscored) | SKU-009 | 13.3s | 0 |
| Q06 | insufficient_evidence (unscored) | None | 3.1s | 0 |
| Q07 | insufficient_evidence (unscored) | None | 10.6s | 1 |
| Q08 | matched (unscored) | SKU-005 | 15.2s | 1 |
| Q09 | insufficient_evidence (unscored) | None | 8.6s | 0 |
| Q10 | insufficient_evidence (unscored) | None | 8.0s | 1 |
| Q11 | insufficient_evidence (unscored) | None | 7.7s | 0 |
| Q12 | insufficient_evidence (unscored) | None | 7.9s | 2 |
| Q13 | insufficient_evidence (unscored) | None | 16.2s | 1 |
| Q14 | insufficient_evidence (unscored) | None | 14.5s | 1 |
| Q15 | insufficient_evidence (unscored) | None | 8.8s | 2 |
| Q16 | insufficient_evidence (unscored) | None | 6.1s | 1 |
| Q17 | insufficient_evidence (unscored) | None | 8.9s | 0 |
| Q18 | insufficient_evidence (unscored) | None | 3.1s | 0 |
| Q19 | insufficient_evidence (unscored) | None | 5.8s | 0 |
| Q20 | insufficient_evidence (unscored) | None | 13.8s | 0 |

These are model outputs, not approved recommendations. Even a syntactically complete response can be wrong or unsupported. A model returning insufficient evidence is not automatically a failure.

Raw outputs: [equipment-baseline-2026-11-06.json](evidence/equipment-baseline-2026-11-06.json). Source and criteria review: [dataset review](EQUIPMENT-DATASET-REVIEW-2026-11-06.md).

The enriched run is intentionally not scored or presented as uplift until a reviewed fixture is frozen. The PDF itself does not establish actual native Shopify search failures, and this local experiment cannot establish external AI ranking.

## Observed model behavior requiring review

The model returned `insufficient_evidence` on 17 questions and `matched` on three. This is not a 3/20 accuracy result.

- Q08 returned the 36.5-inch product for the 36-inch query and called it the closest match. That tolerance was not authorized by the question. The supplied expected label has the same contradiction, so agreement with it would hide the problem.
- Q01 misdescribed the freezer as a refrigerator in its explanation, then discussed returning matches while its structured matches array remained empty.
- Q07, Q13, Q14 and Q16 contain explanations acknowledging a product satisfies the stated constraints while the structured status remains insufficient_evidence. These are observed response-consistency problems, not automatically valid abstentions.
- Q02/Q12, Q17/Q18 and Q19 lack explicit door count, pan capacity or blade size in the unstructured input paragraph. Proposed structured fields include some of those facts, but they were deliberately withheld from the baseline. Additional source evidence is required before treating their later addition as validated extraction.

No prompt was changed, answer key supplied, result overwritten or after-fix uplift claimed to make these outputs appear successful. Raw answers remain available for engine review.
