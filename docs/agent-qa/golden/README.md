# Reference set and independent review

The 54 cases in `cases.json` are author-labelled synthetic reference scenarios. Each has a fixed expected verdict, source facts and rationale. They cover return-day/origin conflicts, used-item eligibility, cancellation deadlines, Canada destination statements, missing context, unavailable endpoints and explicit unknowns. `review-template.json` contains the same reference inputs with empty reviewer fields and without the author verdicts. It is a reference review aid, not a new held-out set.

These are development regression cases, not 54 independently reviewed merchant answers and not proof of general semantic accuracy. All were visible during implementation. Do not call their pass rate a held-out accuracy score.

Run `npm run qa:reference`. The JSON result under `outputs/agent-qa-dashboard-2026-11-05/reference-results.json` reports reference regression agreement separately from live runs and human review.

For calibration:

1. A teammate independently labels at least 50 new real question/answer examples against the exact policy/settings snapshot captured at that time. Review the supported fact and mark contextual uncertainty instead of guessing. Keep these examples out of development until evaluation.
2. Use the dashboard's review controls to save a verdict and evidence note without overwriting the automated verdict. Download the runs and combine them into `{ "runs": [...] }`.
3. Add `independentReview: { reviewer: "reviewer name", reviewedAt: "ISO timestamp", heldOut: true }` only if that review actually happened. The evaluator reports this as a declaration, not independently authenticated proof.
4. Run `npm run qa:evaluate-reviewed -- reviewed-runs.json report.json`. The review gate requires at least 50 unique reviewed cases and at least 90% agreement. Inspect false wrong-answer flags and category coverage as well as aggregate agreement.
5. Record failures and changes. Freeze a new held-out set when the implementation has been tuned against the old one.

No independent team calibration has been completed by creating this reference set. Unsupported wording, compound statements, product exceptions, market profiles, shipping rates, inventory and delivery guarantees still need review.
