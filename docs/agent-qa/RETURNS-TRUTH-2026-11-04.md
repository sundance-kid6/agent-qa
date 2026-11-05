# Returns-only truth reader and conflict proof

4 November 2026, America/Chicago. Prepared on the Agent QA branch. This document separates software verification from live integration.

## Implemented

- `app/services/returns-truth.server.ts`: authenticated Admin GraphQL reader for written refund policy and return policy profiles. Read-only queries, no mutation. Separates missing policy, denied/invalid data, disabled rules and ambiguous profiles.
- `app/services/returns-compare.ts`: bounded comparison of explicit numerical return-window statements. Detects disagreement between written policy and structured default rules. It does not grade full natural-language answers or determine item eligibility.
- `/app/agent-qa`: authenticated screen to read current settings, optionally compare an exact answer, inspect evidence and download a snapshot. Persistent history is not implemented.
- Local app scope proposal includes `read_legal_policies`; the environment template matches it and no longer contains duplicated credential/scope entries or a write-products scope. This does not grant permission to an installed app by itself.
- `scripts/demo-returns-truth.ts`: reproducible synthetic 30-day policy / 14-day rule example. Its source is explicitly `synthetic_fixture`, never presented as a live result.

## Source schema checked

- https://shopify.dev/docs/api/admin-graphql/2026-10/queries/returnPolicyProfiles
- https://shopify.dev/docs/api/admin-graphql/latest/objects/ReturnPolicyProfile
- https://shopify.dev/docs/api/admin-graphql/latest/objects/ReturnPoliciesReturnRules
- https://shopify.dev/docs/api/admin-graphql/latest/objects/ShopPolicy

The current docs list `read_legal_policies` for both policy text and structured profiles. This is different from `read_returns`, which concerns returns for actual orders; no customer or order access is needed here.

Only one untruncated default profile with enabled returns, finite window, individual-delivery start and no business-day extension can be compared automatically. Multiple/market profiles, disabled rules, unavailable values, unlimited windows and last-item timing require review. Product exceptions and overrides are not resolved.

## Comparison semantics

- `source_conflict`: written policy and default rule differ. Ask the merchant to resolve it before assigning an answer-correctness grade.
- `answer_differs`: a narrowly parsed answer differs from an available default nominal rule, without a detected policy conflict. Other claims are not graded.
- `matches_default_window`: only the supported day-count/start-point comparison matches. This is not a full correct-answer verdict.
- `truth_unavailable`, `needs_review`, `answer_missing`: no invented default or pass/fail grade.

The parser accepts only a small set of complete numerical statements. It deliberately declines negation, qualifiers, multiple numbers, spelled-out values and unsupported prose. A test initially caught a negated sentence being read as positive; matching was restricted before the final passing checks. This is a deterministic proof, not an LLM grader or validated 50-example golden set.

## Live baseline observed

The named development store `restaurant-ppe-sandbox` was accessible through Shopify Admin. The Policies page showed **No policy set** for refund policy and **No rules set** for default rules. The public sandbox MCP endpoint returned HTTP 200 and offered `ask_business`. Its baseline question/response is saved locally. This does not verify app authentication or Admin API access.

## Approved live sandbox test completed

The user approved the registration, sandbox-only read permissions and temporary fixture. The CLI linked **Agent QA Sandbox** (client ID `75fb101e9d0ba3c40950f58a00ef4a2e`) under NeuroHeart AI Labs LLC. Its dev preview auto-granted only `read_products,read_legal_policies` on `restaurant-ppe-sandbox`.

On resuming the browser, the 30-day written policy was already published, with API timestamp `2026-11-05T05:15:58Z`. It was preserved as the current baseline, rather than removed based on the older no-policy observation. Default return rules were still disabled (`returnRules: null`).

The temporary rule was enabled at 14 days from individual item delivery, with no business-day extension. Shopify Admin confirmed the save. The real Admin GraphQL API, accessed through the official CLI GraphiQL interface, returned the 14-day default and the existing 30-day refund policy. The public `ask_business` answer was:

> The standard return window is 30 days, starting from the date of delivery.

The existing comparator returned **source_conflict**, policyDrift true. This is a real source conflict, not a synthetic fixture. Its strict answer parser declined this particular natural-language phrasing, so `answerClaim` and `answerVsRule` are null. No whole-answer correctness score is claimed.

### Restoration

The temporary rule was disabled and its inactive UI default restored to 30 days. Shopify confirmed the save. The real Admin API then returned `returnRules: null`, timestamp `2026-11-05T05:28:55Z`. The previously published 30-day written policy was left unchanged. No products, customers, orders, billing or production stores were modified.

### Embedded launch fix and live UI verification

The launch route now authenticates incoming Shopify requests and renders Returns QA directly inside AppProvider, rather than redirecting the initial iframe request to `/app`. The direct `/app/agent-qa` route remains available. Both the launch loader and comparison POST retain `authenticate.admin`; no authentication or scope checks were removed. Shopify boundary headers/error handling were added to this entry route.

After this change, the real embedded screen became visible in Shopify Admin. Its comparison form was submitted with the real public answer. At `2026-11-05T05:44:35.220Z`, the app returned a snapshot with source `admin_api`, written policy available and structured rules disabled. It correctly reported `truth_unavailable` with “No unambiguous enabled default profile.” This is the expected outcome after restoring disabled rules, not a failed API call.

The authenticated sandbox Session now exists with only `read_products,read_legal_policies`. During diagnosis, stopped development tunnel addresses also produced DNS/WebSocket errors. Development preview addresses are temporary and the CLI process must stay running. The source fix was tested through the active CLI preview, not deployed to production or the App Store.

`embedded-settings-read-success.png` in the local evidence folder shows the working form and real settings result. No new policy mutation was made during this UI check. Software verification remained 58 passing checks; application type checking and production build passed.

The runtime is isolated outside the repository because archived share packs under `outputs/` contain extra backend configuration files that Shopify CLI otherwise detects. Existing deliverables were preserved.

### Local evidence

`outputs/agent-qa-truth-2026-11-04/` contains:

- `live-fixture-policy-response.json`, `live-fixture-rules-response.json`: actual API data captured from GraphiQL's displayed response.
- `live-fixture-answer.json`: raw public question and answer.
- `live-mismatch-proof.json`: normalized actual API evidence and comparator output.
- `live-restored-rules-response.json`: restoration confirmed by API.
- API, restored-settings and blank-preview screenshots.

These local evidence files contain no app secret or access token. Browser API-explorer screenshots should be shared only after hiding the local explorer's URL key.

## Verification

58 software checks passed (3 schema, 3 scoring, 52 app tests including 11 new truth/comparison checks). App/engine type checks, production build and diff checks passed. The live source-conflict test now also passed through CLI GraphiQL and the public Ask endpoint. Embedded authentication, screen rendering and a real settings-form submission have now also been verified. This does not complete the broader dashboard, grader, automation, billing or release work.
