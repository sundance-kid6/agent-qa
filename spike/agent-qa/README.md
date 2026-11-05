# Agent QA: policy-only feasibility experiment

Standalone read-only experiment, separate from the catalog extraction pipeline. No store credentials or API keys are required for these public Ask probes. This is not the complete Agent QA app.

## Run

Requires Node 22.13 or newer, with no additional dependencies:

```sh
node spike/agent-qa/run.mjs spike/agent-qa/stores.json outputs/agent-qa-2026-11-04
node spike/agent-qa/report.mjs outputs/agent-qa-2026-11-04
```

Open `START-HERE.html` from that output directory. `results.json` preserves raw requests/responses, endpoint, HTTP status, selected protocol headers and elapsed time. No cookies, authorization or session headers are retained. `manual-review.json` starts unverified. `REPORT.md` records totals. Do not run the report before the experiment finishes.

The explicit ten-host list is a convenience sample, not a representative sample or ten merchants who consented to private settings access. At most six public policy questions are sent per available store. Discovery failure skips the questions and records why. A 429 stops further questions for that store; no challenge bypass is attempted. Requests are sequential with at least 1.1 seconds between questions. There is no retry loop.

## Protocol correction to the supplied development guide

Current primary docs map policy questions to `ask_business` on `/api/ucp/mcp`, not the guide's old `search_shop_policies_and_faqs` call. Ask is a UCP draft capability. Every request uses the documented `meta.ucp-agent.profile` value, with Shopify's public example Ask profile permitted for testing. Production must host its own profile and re-check API compatibility.

- https://shopify.dev/docs/agents/ask
- https://shopify.dev/docs/apps/build/storefront-mcp
- Test profile: https://shopify.dev/ucp/agent-profiles/examples/draft/ask.json

## Meaning of results

`answered_unverified` means a nonempty answer was returned, not that it is correct. HTTP/RPC/tool failures, unavailable tools and empty answers are separate statuses. Do not count skipped questions as completed tests or set a score from answer availability. A statement that the tool cannot confirm a shipping estimate can be appropriate rather than a failure.

A public storefront response is not authoritative ground truth for another storefront response. Merchant installation and authorized Admin settings are required for settings comparison. Do not invent return rules, delivery estimates, pickup availability or cancellation settings.

## Next implementation gates

1. Verify the embedded app on the development store; keep the catalog prototype unchanged.
2. Verify supported Admin GraphQL fields and minimum permissions for a narrow returns-policy truth snapshot. Represent unavailable settings as unknown, not false or zero. Some settings require product/market context.
3. Seed explicit sandbox test cases only with owner authorization, including a known policy/rules mismatch.
4. Add human labels and a grader with held-out checks. Endpoint failures remain separate from policy verdicts. The goal is to investigate whether a problem exists, not to force examples of bad answers.
5. Then build run history and UI. Scheduling, alerts, billing, privacy handling and submission follow separately. Checkout tests remain out of scope.

No emails are sent. No cart, checkout, order, payment, storefront change, Shopify setting change, permission change or model API call is made by these scripts.
