# Merchant question tester

A merchant can open **Returns QA → Ask a buyer question**, choose a policy topic, type a question, and inspect the exact answer alongside available policy evidence. This is an authenticated Shopify Admin tool. It is not a customer-facing storefront widget and does not modify themes, create orders, change permissions, or introduce a separate paid model call.

## Behavior

- The existing authenticated action derives the store from Shopify's session. Submitted store names or endpoints cannot choose a different tenant.
- The 5–1,000-character trimmed question and explicit topic are persisted in `QARun.requestJson` before queueing.
- The existing leased worker discovers and calls the installed store's answer service exactly once for the custom question, with the saved country/language preferences.
- Saved results retain the original question, raw answer, source snapshot, available policy excerpts, transport state and review notes. The latest question opens automatically in the Ask view. History persists in the existing database and follows existing retention/uninstall deletion.
- A free-form answer is not assigned a correctness score. A matching return-window number does not prove that every qualification in the question was answered. Supported source conflicts, missing evidence, empty answers and endpoint failures remain distinct.
- Custom-question runs are kept out of the normal 40-question dashboard score and score-drop comparison. They appear in the Ask view and full history. They do not silently reuse an unrelated active run.
- The merchant can save an evidence-based human assessment through the existing review controls. This is not a validated LLM grader.

## Deploy

1. Apply the additive PostgreSQL migration with `npm run db:migrate:production` before starting the new build. Generate the production client with `npm run db:generate:production` as in the existing deployment.
2. Preserve `read_products,read_legal_policies` and existing Shopify authentication settings. No scope expansion or new credential is needed for this feature.
3. The production runner derives `/ucp/ask-profile.json` from the HTTPS `SHOPIFY_APP_URL` by default. `QA_AGENT_PROFILE_URL` remains an optional explicit override. Verify the profile is publicly reachable after deployment. Failures now identify the failing stage without exposing raw exception details; source settings are retained if discovery fails.
4. Open the app from Shopify in the test store. Ask a policy question without personal data, inspect the answer/evidence, refresh, and confirm it remains saved. This hosted verification is required after review/merge; local synthetic checks are not proof of a live answer.

## Validation

- 332 local tests passed, including 11 new input, queue, tenant isolation, transport and conservative-assessment checks.
- Type checks passed; production build passed.
- Browser interface tested using the real React dashboard with synthetic loader/action fixtures. No Shopify or model calls were made by that interface check.

## Architecture gaps that remain

- Current truth reader covers written refund/shipping/terms policies and default return-rule snapshots. It does not implement complete shipping-rate, delivery-estimate, pickup-location, market or product-exception coverage. Those need API/permission and applicability design before expansion.
- Scheduler and debounced webhook handler exist. Production worker availability and released change subscriptions still need a live check. Dashboard alerts exist; outbound email/Slack delivery does not.
- A human-reviewed independent real-answer set and calibrated LLM fallback are still needed. Synthetic test success is not an accuracy claim on real stores.
- Checkout/browser probes remain a separate post-launch phase under the original architecture.
- Listing completion, approved pricing, finalized privacy text, media and Shopify automated checks remain separate release gates.

## Follow-up investigation

The current hosted release produced an error with zero answers on the first-install test store. Its generic error cannot establish the root cause. This change removes the redundant required profile variable and saves safe stage diagnostics, but needs deployment and a hosted rerun before claiming resolution.

The dependency audit still reports GHSA-fc5q-39xc-vjpf against picomatch <=4.0.7; 4.0.7 is still the latest published release. GitHub marks the advisory withdrawn on November 18, while npm audit still reports it. No automatic major downgrade or audit bypass has been applied.
