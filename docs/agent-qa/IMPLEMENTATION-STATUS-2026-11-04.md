# Agent QA: first experiment and implementation boundary

4 November 2026, America/Chicago. Separate work from the equipment extraction prototype.

> Historical first-experiment report. The 5 November dashboard implementation supersedes the remaining-work list below: see [current dashboard status](DASHBOARD-2026-11-05.md) and [release checklist](RELEASE-CHECKLIST.md).

## Implemented

- A standalone Node policy client and six buyer-question templates, without a model API or app-screen dependency.
- Current Ask draft capability negotiation through Shopify's published test profile.
- Tool discovery before querying, raw JSON-RPC responses and selected protocol headers, per-call timing, HTTP/RPC/tool/unavailable/missing distinction.
- Sequential requests with spacing, timeouts, explicit host lists, no automatic retry or challenge bypass. Stops a store after rate limiting.
- Offline expandable question/answer report, raw results, unverified manual-review template and Markdown summary.
- Six dedicated client checks covering input restrictions, request shape, JSON/SSE parsing, protocol errors, unavailable/empty answers, and rejection of non-policy RPC methods.

## Correction to the supplied guide

The initial proposed `/api/mcp` policy call is not the current documented integration. [Shopify's migration guide](https://shopify.dev/docs/apps/build/storefront-mcp) maps policy questions to `ask_business` on `/api/ucp/mcp`. [Ask MCP](https://shopify.dev/docs/agents/ask) is draft-only, declares `dev.ucp.common.ask`, and requires an agent profile. The public example profile is for testing. A production integration needs its own hosted profile and ongoing compatibility checks.

Do not assume every custom/headless storefront exposes this endpoint, and do not assume a successful HTTP response contains a useful policy answer.

## Boundaries

This experiment observes the public policy tool, not the exact complete experience of ChatGPT, Gemini or another shopping assistant. It does not create a cart, test checkout, measure ranking or quantify lost sales.

No merchant Admin truth was available. Responses are **unverified**, not correct or wrong by default. Questions about price, delivery and pickup can require product, basket or location context; an honest refusal to confirm can be correct. Endpoint availability is not an answer-accuracy score.

The existing 41 checks belong to the catalog/app baseline. The Agent QA client adds six checks. Passing software checks does not validate an LLM grader or demonstrate merchant demand.

## What is not done

- Authorized Admin API settings snapshot and field/scope validation.
- Known sandbox policy/rules mismatch, seeded with owner authorization.
- Human ground-truth labels, grader calibration or a representative golden set.
- Embedded Agent QA screens and persisted run history.
- Scheduling, alerts, commercial billing, privacy/uninstall workflows, hosting and App Store release.
- Checkout/browser probes, production profile or a live merchant pilot.

## Next gate

Use the existing reusable app scaffold to verify development-store installation. Then verify the minimum Admin fields/scopes for returns-only truth, representing inaccessible settings as unknown. Test an explicit known mismatch in that sandbox before expanding to shipping/markets or adding an LLM grader. No extra permissions or store settings are changed by this spike.

Suggested collaboration: Rakshitha owns the protocol experiment and reusable Shopify integration; Max can review the ground-truth contract and error/score semantics; Finn can validate interest. These are proposed tasks, not assignments or messages sent to the team.

## Observed result

The initial ten-store batch yielded 48 responses from eight stores. Three supplementary discoveries were made, yielding two more responding stores. Across all batches: **13 domains probed, 10 responding stores, 60 questions sent, 60 nonempty unverified answers**. Three store discoveries returned HTTP 404, 429/challenge and 403 respectively; their 18 question slots were skipped, not failed answer tests. No retries or access-control bypass were attempted.

All 60 answers were inspected for information coverage. Responses often explicitly said cancellation deadlines, delivery estimates or pickup availability were not specified. This is an observation about these responses, not proof of wrong merchant settings. The sample includes generic questions without product/cart identity and uses US/English context; it cannot establish item-specific shipping, international storefront routing or pickup accuracy.

Local verification: **47 checks passed** (3 schema, 3 scoring, 41 app tests), including the 6 Agent QA client checks. App/engine type checks and production build passed. An automated score, calibrated grader, merchant demand or release readiness is not established.

Raw evidence and an expandable offline report are saved under `outputs/agent-qa-2026-11-04/combined/`. These local artifacts are deliberately not committed. The tracked summary is `RESULTS-2026-11-04.md`.
