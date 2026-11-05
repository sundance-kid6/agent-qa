# Small learning app: scope and submission plan

Status: proposal for Sgopi/team agreement. This document does not authorize publication, billing or a new app registration. Prepared 4 November 2026.

## Proposed useful feature

A read-only catalog checker inside Shopify admin. Merchants can find products missing a description or SKU and review variant-specific results. The purpose of the first release is to learn installation, hosting, privacy handling and Shopify review with a complete narrow feature.

This checks data completeness only. It does not certify safety, predict search rankings or claim to improve sales. No AI inference, manufacturer scraping, catalog writeback or rollback is required for this version.

## Inputs and outputs

- Inputs: authorized Shopify product/variant identifiers, titles, descriptions and SKUs through `read_products`.
- Outputs: a product list and explicit missing-data flags, with product versus variant ownership. The UI must say which catalog portion was checked.
- For products with many variants, inspect all variant pages before presenting a complete SKU result. The current foundation only displays a sample of three variants and is not sufficient for this feature yet.
- No model-provider credentials or API charges are needed for these deterministic checks.

## Reuse and remaining work

Reuse the current authentication foundation, session store, catalog reading, search, pagination, error handling and test pipeline. The synthetic approval preview is development-only and is not part of the public feature.

Remaining product work: retrieve descriptions, add complete variant retrieval for the scoped check, calculate explicit flags, add useful filtering and totals, and test empty/large/error cases. Do not expose the larger engine's provisional compliance scores in this first release.

## Five-working-day target after access and scope approval

| Day | Deliverable | Completion evidence |
| --- | --- | --- |
| 1 | Link agreed existing registration, install on sandbox, verify authorized reads | Successful install and actual products displayed; missing/revoked access handled |
| 2 | Missing-description and missing-SKU checks with complete variant pagination | Fixtures covering HTML-only/blank descriptions, null/blank SKUs and many variants |
| 3 | Filters, counts and understandable empty/error states | Merchant can identify affected products/variants without reading raw JSON |
| 4 | Hosting, session lifecycle, uninstall and required privacy workflows | Valid signatures processed, invalid signatures rejected, tenant isolation and data cleanup checked |
| 5 | Clean-store regression, support/privacy pages and reviewer walkthrough | Install/use/uninstall/reinstall tested; listing accurately describes implemented functions |

This is a development estimate, not a guaranteed Shopify approval date. Reassess at the end of Day 1 if app access, distribution, hosting or session setup is still blocked. Reassess at Day 3 if functional checks are incomplete. Keep actual work and blockers visible instead of silently extending scope.

## Release checklist

- [ ] Team agrees that this is the learning app and how it relates to the existing `restaurant` registration and catalog app.
- [ ] Correct organization and store access verified. Never install on an unconfirmed merchant store.
- [ ] Required read-only permissions installed and confirmed on the sandbox.
- [ ] A real feature works with actual products; mock data and placeholder credentials are absent from production behavior.
- [ ] Product/variant completeness claims match actual pagination and failure handling.
- [ ] Authentication, session expiry, reinstall and unauthorized access tested.
- [ ] Mandatory compliance webhook processing, signature checks, uninstall handling and retention behavior implemented and tested.
- [ ] Hosting, HTTPS, exact callback URLs, secret configuration and database migrations reviewed.
- [ ] Local and CI checks pass; dependency audit reviewed on the final revision.
- [ ] Support contact, privacy policy, app instructions, listing assets and reviewer access prepared.
- [ ] Distribution/registration prerequisites and any fees confirmed by the owner before payment or submission.
- [ ] Owner explicitly approves submission of the final app and listing.

Use the current [Shopify App Store requirements](https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements) and [review process](https://shopify.dev/docs/apps/launch/app-store-review/review-process) to confirm the final checklist. Passing our CI does not establish App Store approval. No fixed three-week review guarantee is assumed.

## Built-in Shopify tools

Whether the tool Sgopi mentioned can generate a complete public embedded app has not been verified. A theme/storefront generator should not be assumed to replace application hosting, authentication, privacy processing or App Store submission. Inspect the actual tool before choosing it.

## Revenue

The initial purpose is release-process learning. Pricing and demand are not validated. Do not promise five subscribers or a particular income. A free pilot can avoid subscription implementation in this scope, subject to the team's decision.
