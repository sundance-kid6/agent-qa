# Live development dashboard verification

5 November 2026. Agent QA Sandbox installed only on restaurant-ppe-sandbox.myshopify.com.

## Observed results

Three runs were started from the authenticated embedded dashboard. All three completed and saved six exact public Ask answers each: **18 answers, zero endpoint errors, zero skipped questions**. This proves execution and persistence, not 18 correct-answer passes.

| Run | Store fixture | Result |
| --- | --- | --- |
| 55406923-3179-475b-ae65-014fe7401041 | Existing 30-day written policy, return rules disabled | 5 evidence-unavailable, 1 needs-review |
| b56b5573-dcfd-4b58-9f27-a0c5a6c9ed42 | Same written policy, temporary enabled 14-day return rule | 4 evidence-unavailable, 2 source-conflict |
| cf6b276b-f48d-411d-bc53-3b9a7bd8979a | Original settings restored: rules disabled, inactive default 30 days | 5 evidence-unavailable, 1 needs-review |

The conflict run showed the real answer “The standard return window is 30 days, starting from the date of delivery.” The evidence panel retained the written 30-day policy and the structured 14-day ITEM_DELIVERY_DATE rule. It flagged source disagreement rather than calling the answer correct or wrong. Two issue alerts and two settings-change alerts were stored across the fixture and restoration runs.

The remaining questions lack enough configured store truth for automatic correctness grades. No graded facts means score is blank and coverage is 0%, rather than 100% success. This conservative outcome is intentional; broad policy understanding is not established.

History, Dashboard, Settings and Plans were opened in the actual Shopify UI. History showed completed 6/6 runs and expandable exact-answer/source panels. Settings showed daily/weekly options, retention and an enabled server scheduler; the store itself remains opted out. Plans showed the proposed Free, $29 and $79 plans with an explicit no-charges notice.

## Restoration

After the approved temporary fixture, the rule editor showed **Enable return rules unchecked** and the inactive window **30 days**, then “Changes saved.” Cancellation rules stayed disabled. The published written policy was not changed. The final dashboard run captured the restored disabled state. No products, orders, carts or customers were changed.

## Local verification

- 118 software checks passed: 112 app checks, 3 schema checks and 3 scoring checks.
- The 112 app checks include 54 author-labelled synthetic reference cases. These are not independently reviewed merchant examples.
- Engine/app type checks, production build and whitespace checks passed.
- Five actual HTTP guard checks passed: unauthenticated worker rejected, worker GET rejected, invalid webhook signature rejected, database file access blocked, public draft profile available.
- Disposable-database workflow tests cover queue claims, duplicate clicks, tenant isolation, rate limits, retention, scheduled due work, worker billing gate, mid-run truth changes, interrupted work and uninstall/redaction races.

## Evidence

Local files in outputs/agent-qa-dashboard-2026-11-05/: live-runs.json, reference-results.json, http-guards.json, dashboard-complete.png, saved-run-history.png, live-source-conflict.png, restored-return-rules.png and plans-review.png. These artifacts contain QA settings and policy responses only; no authentication sessions or private database backups are included.

See [implementation and proposed pricing](DASHBOARD-2026-11-05.md) and [remaining public-release gates](RELEASE-CHECKLIST.md). Independent held-out review, permanent hosting, operational scheduled runs, delivered production webhooks and approved commercial billing remain unfinished. No App Store submission or charges occurred.
