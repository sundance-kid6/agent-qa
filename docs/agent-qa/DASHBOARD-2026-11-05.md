# Agent QA dashboard implementation

5 November 2026, America/Chicago. Development app only.

## Workflow

```mermaid
flowchart LR
  A[Merchant opens authenticated app] --> B[Run check]
  B --> C[Durable per-store queue]
  C --> D[Read policy and return settings]
  D --> E[Ask six public buyer questions]
  E --> F[Bounded fact checks]
  F --> G[Save answers, sources and verdicts]
  G --> H[Dashboard and run history]
  G --> I[New-issue and settings-drift alerts]
  H --> J[Independent review and export]
  K[Opt-in daily or weekly schedule] --> C
```

The root launch URL and `/app/agent-qa` share the dashboard. Neither accepts an arbitrary target store. Authentication selects the installed `myshopify.com` domain; every history/review/alert operation is scoped to that domain.

## Implemented

- One button queues six policy questions, reads current policy/return truth, discovers `ask_business`, asks sequential questions and saves each exact response.
- Queued/running/complete/error states with UI polling. The browser does not hold the long network loop open. A persistent server continues work after the merchant leaves the page.
- SQLite development persistence for settings, runs, question results and in-app alerts. A PostgreSQL schema and initial migration are prepared separately for production.
- Atomic job claims, one active run per shop, ten-minute leases, recovery of interrupted work without silently repeating already-sent questions, rate-limit stop and retained partial results.
- Before/after settings snapshots prevent definitive grading when sources change or become unavailable during a run.
- Read-only policy checks, including return window/origin, explicit used-item conditions, supported cancellation hours and explicit Canada shipping statements. They are bounded fact comparisons, not a calibrated general LLM grader.
- Exact shipping cost, pickup-today promises, qualifiers, ambiguous sources and unsupported phrasing remain explicit unknown/review states.
- Supported-fact score and separate evidence coverage. Unknown/skipped/unavailable results never become passes. Human reviews are stored separately and do not rewrite automated results.
- Raw-response and truth evidence download. Only relevant written policies are retained; customer/order data and authentication tokens are not part of run snapshots.
- Opt-in daily/weekly runs, a protected cron endpoint, an optional once-per-minute in-process scheduler, five-minute debouncing on configured shop-update webhooks, retention cleanup and new-issue/score-drop/settings-drift in-app alerts. No email is sent.
- Uninstall stops schedules and deletes QA history. Verified shop-redaction removes the remaining store app data. Mandatory privacy handlers use Shopify SDK HMAC authentication and do not persist customer request payloads.
- A public read-only Ask profile at `/ucp/ask-profile.json`. Production requires `QA_AGENT_PROFILE_URL` on a permanent HTTPS host. Development can use Shopify's test profile.
- Paid-plan proposal screen. No charges are created or pricing selected on behalf of the owner.

## Production operation

Use a continuously running server with durable PostgreSQL. Set the actual app URL, SDK credentials, database URL and profile URL in the hosting provider's secret/environment configuration. Generate the production client with `npm run db:generate:production` and apply the initial migration to an empty dedicated database with `npm run db:migrate:production`. Back up any existing database and inspect migration SQL before applying it. Do not run the development SQLite schema against production.

Either set `QA_SCHEDULER_ENABLED=1` on the continuously running app process, or configure a trusted cron to POST `/internal/qa/worker` with `Authorization: Bearer <QA_WORKER_SECRET>`. The secret must have at least 32 characters. The endpoint fails closed if it is not configured. A successful 202 means work was accepted, not that all tests passed. Persist and monitor the server/worker; this is not a serverless fire-and-forget deployment.

Schedules remain off per store until the merchant opts in. The local development server and its temporary tunnel are not permanent hosting. History cleanup needs an operational scheduler/cron. Webhook code and TOML preparation are not proof that the subscriptions are deployed and delivering.

## Paid-plan proposal, pending owner approval

| Plan | Proposed USD/month | Proposed six-question runs/month |
| --- | ---: | ---: |
| Free | 0 | 3 |
| Starter | 29 | 30 |
| Monitor | 79 | 120 |

These are review proposals, not validated willingness to pay, approved quotas or live charges. No automatic overages. Measure endpoint reliability, worker/hosting costs and support effort before approving commercial limits.

Shopify's current guidance uses Shopify App Pricing for supported new public apps. Configure plans in the submission/pricing dashboard and verify current subscriptions with the Partner API before enabling paid features. Do not create recurring charges with legacy `billing.request`, trust a `plan_handle` query parameter, or unlock a new managed-pricing plan using a legacy Admin billing query. Setting `QA_BILLING_ENABLED=1` currently fails closed because live Partner API verification has not been configured. Development stays free.

## Evaluation boundary

See `golden/README.md`. The 54 synthetic development cases are labelled by the author. Independent held-out review of at least 50 real merchant examples and measured agreement remain launch gates. The public-store experiment's 60 answers remain unverified; they are not relabelled as passes by this dashboard work.

## Authoritative references

- [Ask MCP and draft profile requirements](https://shopify.dev/docs/agents/ask)
- [Shopify App Pricing, plan approval and current Partner API verification](https://shopify.dev/docs/apps/launch/billing/shopify-app-pricing)
- [Mandatory privacy webhooks and signature verification](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance)
