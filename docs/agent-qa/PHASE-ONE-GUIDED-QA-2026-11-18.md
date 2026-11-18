# Phase 1 guided merchant testing

## Scope and status

Implemented for review, not deployed by this change. The app opens on **Testing chat**. It lets a merchant run 15 fixed buyer questions or type one custom policy question, inspect the exact store answer and captured evidence, open Shopify settings, and run the same questions again. It does not add a customer-facing storefront chatbot or automatically change policies.

```mermaid
flowchart TD
  A[Merchant opens Testing chat] --> B{Choose a test}
  B --> C[Run 15 fixed buyer questions]
  B --> D[Type a custom policy question]
  C --> E[Read store policies and default return rules]
  D --> E
  E --> F[Ask the store Shopify answer service]
  F --> G{Service response}
  G -->|429| H[Save progress and cooldown; resume unanswered question]
  H --> F
  G -->|Answer| I[Bounded checks plus optional AI evidence assessment]
  I --> J[Show result, expected answer, evidence, reason and manual fix link]
  J --> K[Merchant reviews and edits Shopify settings]
  K --> L[Test again with identical questions and buyer context]
  L --> M[Save linked history and show before / after]
  M --> E
  classDef implemented fill:#e5f3eb,stroke:#28744f,color:#163b28;
  classDef manual fill:#fff3d6,stroke:#ac7920,color:#574010;
  class A,B,C,D,E,F,G,H,I,J,L,M implemented;
  class K manual;
```

Green means implemented in this PR, not verified in production. Yellow is the merchant's manual step.

## What is covered

| Requirement | Implementation and boundary |
| --- | --- |
| Merchant testing conversation | Default Testing chat view, automatic test button and custom question form. |
| Fixed repeatable test suite | 15 versioned questions from the existing policy categories. Max's 40-question builder remains available in code; it is not the default launch button. |
| Store truth | Written policies, default return rules, shipping profiles/zones/methods/conditions/configured prices and active/inactive pickup locations with configured pickup estimates. Readers use existing granted access only. |
| Results | Correct, Wrong, Missing answer, Off topic, Needs review, Evidence unavailable, Sources disagree, and transport states remain distinct. |
| Failure guidance | Captured expected answer, explanation, suggested manual action and installed-store settings link. No model-generated navigation URL. |
| AI | Optional Gemini assessment of captured evidence. Exact source quotes required, decisive grades require confidence >= 0.95, hard numeric contradictions and source conflicts cannot be overridden. Confidence and quote checks are safeguards, not demonstrated grading accuracy. |
| Retest | Saves a new run linked to the original. Questions, country and language stay fixed; before/after comparison requires matching context. |
| Rate limits | Honors Retry-After, saves cooldown and answers, resumes unanswered question, preserves prior 429 attempts, stops after four rate-limit responses. No fabricated answers or duplicate successful probes. |
| Queue | Opening/polling the authenticated dashboard kicks due work. A continually available worker is needed for unattended completion; free-host sleep can delay work. |
| Store separation | Retest parent must belong to authenticated store. Existing session, lease, retention and uninstall controls remain in use. |

Shipping and pickup configuration questions can use captured configuration in the AI assessment when coverage is complete. Live order charges, arrival/readiness promises, stock, curbside service, opening hours, duties and checkout eligibility remain for review. International policy text is not proof of a live rate or duties. Market-driven shipping cannot be assessed from legacy profiles.

## Deployment sequence

1. Review and merge this PR.
2. Back up the database and run `npm run db:migrate:production` against the intended PostgreSQL environment. New migration `202611180002_guided_policy_tests` adds `parentRunId`, `notBefore`, and `retryCount`. Do not deploy code that queries the new fields before migration.
3. Generate the production Prisma client with `npm run db:generate:production`, build, and redeploy the app. The existing Render command must still generate the PostgreSQL client rather than the development SQLite client. No service URL or credentials need changing for the interface. Delivery readers need existing read_shipping and read_locations access (or corresponding write access). This PR does not expand scopes or grant permissions. The configuration declares them as optional. Release that Shopify configuration, then the merchant can choose **Review optional shipping and pickup access**. Shopify controls the grant/decline screen; no permission request occurs automatically. Required installation scopes stay unchanged.
4. Leave AI disabled for initial smoke testing. To enable a bounded test for one authorized store, set `QA_AI_ENABLED=1`, `QA_AI_SHOP=<exact myshopify.com domain>` and securely configure `GEMINI_API_KEY`. No key belongs in GitHub, screenshots or chat. The provider uses the existing Gemini 3.1 Flash-Lite adapter. At most 15 calls per execution and input limits apply; a failed or invalid response stops further AI calls in that execution.
5. Run a custom question and the fixed suite on the installed development store. Verify raw responses, source snapshots, cooldown recovery, saved history and exact before/after links. Do not change merchant policy merely to force a pass.
6. Independently review live answer grades against an agreed reference set before enabling wider AI use. Deterministic tests with injected provider responses are not a live model accuracy evaluation.

No paid AI calls, new live Shopify permissions, deployment or submission are performed by this PR. Account configuration and a deployed end-to-end check remain release gates.

## Verification

- 360 automated tests pass, including a saved wrong-to-correct retest, tenant isolation, cooldown recovery, exact source citations, source conflicts, transport failures and AI budget safeguards.
- Type checks and production build pass.
- Local browser walkthrough uses the actual dashboard component with clearly labelled synthetic answers. It verifies custom question submission, failure guidance, linked before/after rendering, and the 15-test action. It does not prove Shopify or live AI behavior.
- Earlier hosted verification of Main (before this PR) saved a real custom answer. The 40-question hosted run hit HTTP 429 after 19 answers, which motivated durable cooldown recovery. No successful 15-question hosted run is claimed here.

## Still required for full Phase 1 release

- Merge, apply the additive migration and deploy this PR.
- Verify configured AI on the authorized test store and independently review real grades.
- Complete the deployed manual-correction and linked retest walkthrough with genuine Shopify answers.
- Verify delivery readers on an authorized installation. The first saved-session check received HTTP 401. Reopening the installed app renewed normal sign-in. A subsequent successful read-only check confirmed that the installation lacks both read_shipping and read_locations. Both sources correctly returned not_authorized. Live settings queries still require merchant-approved access. No new permissions or store changes were made.
- Checkout quotes, inventory readiness, market-driven rates and opening hours are outside this configuration-based Phase 1 check.
- Complete the existing App Store pricing, listing, privacy, compliance and submission checklist separately.

## Screenshots of the local synthetic walkthrough

These show the actual component with fixture answers, not a live merchant result.

1. [Open Testing chat](images/phase-one-2026-11-18/01-testing-chat.png).
2. [Question, failed comparison and correction guidance](images/phase-one-2026-11-18/02-failure-and-guidance.png).
3. [Linked before/after retest](images/phase-one-2026-11-18/03-before-and-after.png).
4. [Delivery coverage and optional-access explanation](images/phase-one-2026-11-18/04-delivery-access.png).


## Shipping and pickup implementation details

The runner captures delivery configuration before questions and again after them. Configuration enters the stability fingerprint, so a mid-run change cannot silently retain an automatic pass. Missing access, failed reads, incomplete pagination and read-budget exhaustion stay distinct from a setting being disabled.

The readers paginate profiles, per-location-group zones, methods and pickup locations. A 50-query shared read budget prevents runaway work. Repeated cursors, disappearing zones, duplicate IDs or data changes make the source partial/unavailable. No address, phone, order, customer, inventory or checkout data is queried. Configured rate conditions and provider type are retained; carrier-backed methods are not represented as a static price.

The dashboard displays shipping and pickup coverage per saved run, captured expectations and targeted manual settings guidance. Pickup enabled at a location does not imply item availability or an order ready for collection. The versioned default suite is now `phase-one-15-v2`; its two delivery questions ask about listed destinations/methods and local pickup locations rather than pretending to verify a live order quote. Linked retests still use their original frozen question wording.

Official references checked on 2026-11-18:

- [Delivery profiles and market-driven shipping](https://shopify.dev/docs/api/admin-graphql/latest/objects/DeliveryProfile).
- [Delivery methods and conditions](https://shopify.dev/docs/api/admin-graphql/latest/objects/DeliveryMethodDefinition).
- [Local pickup configuration](https://shopify.dev/docs/api/admin-graphql/latest/objects/DeliveryLocalPickupSettings).
- [Locations pagination](https://shopify.dev/docs/api/admin-graphql/latest/queries/locations).


## Optional access approval

`shopify.app.toml` keeps the existing required scopes and declares only `read_shipping` and `read_locations` as optional. The authenticated `delivery_access` action uses Shopify's scope helper, requests only missing declared reads, handles existing write-implied reads, and preserves Shopify consent redirects. It cannot accept arbitrary scopes from a form. If the configuration is not yet released, it explains that rather than attempting undeclared access. Declining access leaves the policy-only workflow available and delivery configuration unverified.

The source reader logs numeric Shopify request-cost and throttle information and pauses when the remaining budget drops below a 25% reserve (maximum reserve 500 points). Excessive restoration waits produce incomplete coverage instead of unbounded retries.

[Shopify optional access and merchant consent](https://shopify.dev/docs/apps/build/authentication-authorization/manage-access-scopes).

The repository privacy draft has been updated to describe optional delivery configuration and AI policy-comparison processing. The company must review and publish the matching disclosure before enabling these capabilities for external merchants.
