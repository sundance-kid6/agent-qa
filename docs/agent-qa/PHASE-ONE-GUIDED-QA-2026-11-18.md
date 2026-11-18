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
| Store truth | Written policies and default structured return rules. No live shipping-rate, carrier-date or pickup-location reader is added. |
| Results | Correct, Wrong, Missing answer, Off topic, Needs review, Evidence unavailable, Sources disagree, and transport states remain distinct. |
| Failure guidance | Captured expected answer, explanation, suggested manual action and installed-store settings link. No model-generated navigation URL. |
| AI | Optional Gemini assessment of captured evidence. Exact source quotes required, decisive grades require confidence >= 0.95, hard numeric contradictions and source conflicts cannot be overridden. Confidence and quote checks are safeguards, not demonstrated grading accuracy. |
| Retest | Saves a new run linked to the original. Questions, country and language stay fixed; before/after comparison requires matching context. |
| Rate limits | Honors Retry-After, saves cooldown and answers, resumes unanswered question, preserves prior 429 attempts, stops after four rate-limit responses. No fabricated answers or duplicate successful probes. |
| Queue | Opening/polling the authenticated dashboard kicks due work. A continually available worker is needed for unattended completion; free-host sleep can delay work. |
| Store separation | Retest parent must belong to authenticated store. Existing session, lease, retention and uninstall controls remain in use. |

Shipping and pickup questions can receive answers, but this change deliberately leaves them for review instead of claiming a verified live operational fact. International policy text is also not a verification of duties, live rates or location-specific eligibility.

## Deployment sequence

1. Review and merge this PR.
2. Back up the database and run `npm run db:migrate:production` against the intended PostgreSQL environment. New migration `202611180002_guided_policy_tests` adds `parentRunId`, `notBefore`, and `retryCount`. Do not deploy code that queries the new fields before migration.
3. Generate the production Prisma client with `npm run db:generate:production`, build, and redeploy the app. The existing Render command must still generate the PostgreSQL client rather than the development SQLite client. No service URL, Shopify scopes or credentials need changing for this feature.
4. Leave AI disabled for initial smoke testing. To enable a bounded test for one authorized store, set `QA_AI_ENABLED=1`, `QA_AI_SHOP=<exact myshopify.com domain>` and securely configure `GEMINI_API_KEY`. No key belongs in GitHub, screenshots or chat. The provider uses the existing Gemini 3.1 Flash-Lite adapter. At most 15 calls per execution and input limits apply; a failed or invalid response stops further AI calls in that execution.
5. Run a custom question and the fixed suite on the installed development store. Verify raw responses, source snapshots, cooldown recovery, saved history and exact before/after links. Do not change merchant policy merely to force a pass.
6. Independently review live answer grades against an agreed reference set before enabling wider AI use. Deterministic tests with injected provider responses are not a live model accuracy evaluation.

No paid AI calls, new live Shopify permissions, deployment or submission are performed by this PR. Account configuration and a deployed end-to-end check remain release gates.

## Verification

- 345 automated tests pass, including a saved wrong-to-correct retest, tenant isolation, cooldown recovery, exact source citations, source conflicts, transport failures and AI budget safeguards.
- Type checks and production build pass.
- Local browser walkthrough uses the actual dashboard component with clearly labelled synthetic answers. It verifies custom question submission, failure guidance, linked before/after rendering, and the 15-test action. It does not prove Shopify or live AI behavior.
- Earlier hosted verification of Main (before this PR) saved a real custom answer. The 40-question hosted run hit HTTP 429 after 19 answers, which motivated durable cooldown recovery. No successful 15-question hosted run is claimed here.

## Still required for full Phase 1 release

- Merge, apply the additive migration and deploy this PR.
- Verify configured AI on the authorized test store and independently review real grades.
- Complete the deployed manual-correction and linked retest walkthrough with genuine Shopify answers.
- Agree supported operational coverage. Full live shipping/pickup checks need suitable truth readers and context rather than treating policy text as the whole truth.
- Complete the existing App Store pricing, listing, privacy, compliance and submission checklist separately.

## Screenshots of the local synthetic walkthrough

These show the actual component with fixture answers, not a live merchant result.

1. [Open Testing chat](images/phase-one-2026-11-18/01-testing-chat.png).
2. [Question, failed comparison and correction guidance](images/phase-one-2026-11-18/02-failure-and-guidance.png).
3. [Linked before/after retest](images/phase-one-2026-11-18/03-before-and-after.png).
