# Agent QA launch readiness, November 22, 2026

## Decision

Not ready to submit. Passing unit tests and a live server do not demonstrate that all advertised features work on a fresh reviewer installation.

## Verified

- GitHub Main `5b99734` includes PR #26 and its CI passed.
- The hosted Document tests page offers Whole document by default, including policies. Product focus is optional.
- The existing uploaded supplier PDF contains four named products, a 600 lb evenly distributed table capacity, and a 30-calendar-day return policy. Its older extraction lists only two products. Replacement is needed to refresh that inventory.
- An unsigned POST to the hosted compliance endpoint returned HTTP 401. This verifies signature rejection only, not successful redaction or deletion.
- Local regression on the diagnostic fix: 405 tests passed; type checks and production build passed.

## Observed live failure

The whole-document question “The stainless steel prep table is rated for what load, and can it support 700 lbs?” failed on the hosted app. No answer or pass was produced. The source contains the 600 lb limit. The existing worker hides the failure cause. This PR adds sanitized diagnostic categories and logs, preserving strict evidence validation. It does not claim to fix the underlying provider/evidence failure. Deploy this change, explicitly retest, and use the returned category to resolve the underlying issue.

## Submission blockers

1. Resolve the live document-answer failure, then test table capacity, return policy, and all four product names on a refreshed extraction. Keep the original source and before/after evidence.
2. Enable advertised AI and document features for a fresh reviewer installation with bounded allowances. Current code uses single-store server-side flags (`QA_AI_SHOP` and `QA_DOCUMENT_AI_SHOP`). Do not merely advertise features inaccessible to reviewers.
3. Public pricing: Shopify currently shows zero public plans and one private plan. The application still labels paid plans as proposals and blocks enabled billing until subscription verification is configured. Agree exact allowances and price, implement entitlement verification and test billing before advertising paid functionality. Do not equate the developer registration payment with merchant subscription pricing.
4. Privacy: the public URL opens, but still labels itself an unpublished draft. Publish an owner-reviewed policy covering the current document upload and AI assessment paths. The repository privacy draft contains the newer document disclosure. Confirm actual provider regions and backup retention rather than inventing them.
5. Listing: Shopify reports missing app icon, feature media, at least three desktop screenshots, privacy URL, pricing plans and reviewer screencast URL. A marketing feature image may replace the optional marketing video; the reviewer screencast remains separate.
6. Verify signed privacy notifications and uninstall/redaction against disposable test data, plus a fresh install, retained history, permissions refusal, worker execution and full policy test completion. Do not run a destructive shop-redaction test against the working development store.

## Recording handoff for Max

Record the deployed app, using fictional store/document data and no credentials or personal account details. Explain in English or add English subtitles.

1. Open the app inside Shopify, show the Dashboard and start the fixed policy test suite.
2. Open one result: buyer question, actual store answer, source evidence, verdict and recommended manual correction.
3. Ask a custom buyer question in Testing Chat. Explain that the merchant is simulating a shopper question.
4. Open the relevant settings, make a test correction and retest in the same saved thread. Show the actual before/after outcome, including Review needed where evidence is insufficient.
5. Upload the reviewed sample supplier document, choose Whole document, ask about the return window and table capacity, and show page/quote evidence. Do not record this as successful until the live failure is resolved.
6. Show History and Settings, the free allowance and paid upgrade only after the real pricing flow works.

## Completion rule

Submission is complete only when Shopify accepts the submitted review form and displays its review status. App hosting, a released configuration, and a saved listing are not App Store approval.
