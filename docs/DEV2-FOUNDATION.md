# Dev 2 foundation

Prepared 2 November 2026 on local branch `dev2-app-foundation`.

## Implemented

- Shopify's official React Router template integrated with the existing repository. Reference: `Shopify/shopify-app-template-react-router` commit `81eb98b6ca095eb0b92657f6007939a418f61955`. Template license retained.
- Official authentication, App Bridge provider, session storage and uninstall/scope-update handlers retained. Template product-creation demo removed.
- `/app` authenticates through Shopify and reads products, variant identity samples, search and cursor pagination. It has no mutation action and requests `read_products` only. Products remain explicitly unscanned.
- `/preview` is an explicitly enabled development-only screen with synthetic proposals and a before/after evidence view. It is unavailable in production. Apply is disabled.
- Existing ProductSnapshot and BatchAudit models retained. Session fields extended for the official adapter, including expiring offline token support.
- Engine commands and NodeNext compilation preserved. The app has separate Bundler TypeScript configuration.

## Local preview

Dependencies are installed in this checkout. A git-ignored `.env` contains a local SQLite path and obvious fake preview credentials. These cannot connect to Shopify. Never substitute these into the company dashboard.

```sh
npm run dev:preview
```

Open `http://127.0.0.1:3000/preview`. The server binds to loopback. No real data, engine output or successful Shopify authentication is implied by this preview.

For a new checkout, copy `.env.example` to `.env`, populate a local database URL and follow the company app setup below. The preview requires nonempty placeholder Shopify values because the official server initializes its Shopify adapter during rendering.

## Company app setup still required

1. Confirm the company-owned Shopify app, organization access and development store with Max.
2. Run `npm run shopify -- app config link` and select the agreed existing development app. Do not deploy the unlinked configuration with its empty client ID.
3. Review the resulting configuration against this branch's read-only scope and webhook routes. Linking can replace local TOML configuration.
4. Supply actual development credentials through ignored environment configuration. Do not commit credentials or access tokens.
5. Generate the client with `npm run db:generate`. `npm run db:push:dev` is for the disposable local SQLite database only. Production requires reviewed migrations and a separate deployment plan.
6. Run `npm run dev`, install on the development store, and verify real authentication, products, search, pagination and invalid sessions.

Local database commands use `app/db/schema.prisma`. Prisma and its client moved from 5.x to 6.19.x to match the official session adapter. Review this shared dependency change with Max before merging; existing domain models were not removed. Prisma currently warns that `package.json#prisma` configuration will be deprecated in version 7.

## Verification completed

- `npm run typecheck`: passed, engine configuration and app.
- `npm run build`: passed, client and server bundles. React Router reports future-version migration warnings.
- `npm run db:validate`: passed with local environment.
- `npm run db:generate` and `npm run db:push:dev`: passed against local SQLite.
- `npm run test:app`: 7 passed, 0 failed. Covers query-only reads, search/cursor variables, HTTP failures, GraphQL partial errors, malformed responses, distinct variant identities and preview access gating.
- Browser: preview renders; Review opens the comparison with synthetic evidence; Apply is disabled; Close returns to the queue.
- `git diff --check`: passed.

These are local checks. Shopify install/auth, actual API access, webhook delivery and real merchant behavior have not been tested.

## Dependency review before deployment

Updated 4 November: the original seven package findings are cleared by tested dependency changes. The current audit reports zero findings. See [dependency review](DEPENDENCY-REVIEW-2026-11-04.md) for versions, the scoped Prisma transitive override and compatibility limits. Earlier checkpoints below describe the state before these fixes.

## Not implemented

AI scans, engine integration, verified compliance scoring, live approval/writeback, conflict-aware undo, production migrations/hosting, billing, bulk processing, mandatory public-app privacy workflows and App Store submission.

The sample fixture format is provisional and is not a replacement for Max's shared engine schema. Agree on resource IDs, product/variant ownership, typed values, source evidence, unknown states and per-field errors before wiring it in.

## Local review interaction milestone

The sample queue now supports local approval, manual value editing, skipping and status filters. It displays field ownership (product or specific variant) and synthetic source name, location and excerpt beside the comparison. Missing evidence or a blank value prevents local approval. Editing a previously approved value returns it to pending review. These checks only demonstrate review behavior; they do not establish source authenticity or semantic correctness.

All decisions remain in browser memory and reset on refresh. There is no store submission, persistence, writeback or production undo in this milestone. The provisional fixture types live under `app/models`, leaving Dev 1's shared schemas untouched.

Verification: 11 tests passed, type checks passed, production build passed. Browser checks exercised editing, local approval, blocked approval for an unresolved variant, skipping, approved-only filtering and refresh reset. Dependency advisories documented above remain unresolved.


## Draft PR checkpoint, 3 November 2026

Rebased onto Max's `60275e7` shared schema/scoring implementation without changing those files. App tests: 11 passed. Max's schema examples: 3 passed. Max's scoring examples: 3 passed. The latter two scripts were run using `node --import tsx` because the local restricted process runner blocks the tsx CLI's IPC socket. Type checking and client/server build passed after the rebase.

The company development sandbox `restaurant-ppe-sandbox` now exists. Sgopi's existing app registration is in a different organization and currently returns 403 for this account. Use that existing registration once access is granted; do not create another registration. No install or real Admin API read has been verified. The unlinked TOML remains a development template, not deployed configuration. Dependency advisories remain outstanding.


## Hardening checkpoint, 4 November 2026

Added automated GitHub checks and an explicitly proposed small learning-app scope in [SMALL-APP-RELEASE-PROPOSAL.md](SMALL-APP-RELEASE-PROPOSAL.md). Zod is upgraded, filesystem glob routing is replaced by explicit routes, and a scoped Prisma transitive dependency override clears the reported advisories. Existing schemas/scoring source remains untouched. All 17 local checks, type checks and build pass. Actual Shopify installation remains unverified pending access. The learning-app proposal is a scope document, not an implemented feature or approved publication.

## 4 November: working local catalog intake prototype

A separate local `/prototype` route now accepts CSV plus manufacturer files and produces source-backed review findings. It does not change the authenticated catalog route or connect to the future Dev 1 engine contract. See `PROTOTYPE-WORKFLOW.md`, `PROTOTYPE-VERIFICATION-2026-11-04.md` and `MARKET-DECISION-2026-11-04.md` for the demonstrated behavior, limits and commercial evidence. Run `npm run demo:catalog` for a reproducible file-processing sample.
