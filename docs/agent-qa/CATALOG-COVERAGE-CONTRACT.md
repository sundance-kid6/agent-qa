# Catalog coverage baseline and proposed engine boundary

Date: 2026-11-06. Branch: feat/product-experiment-2026-11-06. Review proposal, not an agreed team contract.

## Implemented baseline

`/app/catalog-scan` reads up to 50 most recently updated products from the authenticated store. It checks title, description, vendor, category, SKU and barcode presence, shows per-product and sample-level coverage, and lists the first ten review issues. It does not verify barcode validity, certifications, brand identity, merchant requirements or AI ranking.

The service exports `CatalogCoverageReport`, with schemaVersion `catalog-coverage-v1`. Fields:

- shop, scannedAt, durationMs and selection identify this assessment.
- products contains productId, title, coveragePercent, checks and issues.
- checks uses field and status: present, missing or unverified.
- issues carries field, status and recommendation; no fabricated replacement value.
- moreProducts and nextCursor expose unscanned products.
- budget retains Shopify's requested/actual cost and returned throttle status.

Coverage is the percentage of six presence checks that passed, averaged across the checked products. Empty catalogs have null coverage. A known missing variant value is missing. If the sampled variants all contain a value but more variants remain, the field is unverified. At most ten variants are read per product. The first ten issues follow product/field order and are not ranked by expected commercial impact.

No records are written to Shopify. This screen is a synchronous, read-only first-page check. It does not persist scan history, run the remaining catalog in the background, resume scans, pace successive requests or generate/apply improvements.

## Proposed boundary for Max's improvement engine

Keep the coverage report distinct from generated proposals. Each future proposal should contain:

- schemaVersion, runId and shop.
- proposalId, productId and optional variantId. Variant fields require variantId.
- field target: resource type, namespace/key for a metafield, type and API field name where relevant.
- expectedBefore, proposedAfter and source snapshot identifier.
- evidence: source identifier, exact quote/value, field or page location, and applicable product/variant.
- validation status, confidence basis and review reason. Unsupported or conflicting facts remain unresolved.

The app will render proposed changes without automatically applying them. The apply service must reread current values and reject stale approvals; undo must reject intervening edits rather than overwrite newer merchant changes. Product versus variant ownership, policy write permissions and final vertical schema still require agreement before implementing writes.

## Verification

- Max's a410974 Main update integrated, retaining his 40 dynamic policy questions and the existing product experiment.
- Tests written before this feature: initial run failed because its service did not exist.
- Development-store browser run: 17 products, 0.3 seconds, 39% presence coverage.
- Shopify returned requested cost 59, actual cost 13, remaining budget 1987/2000 and restore rate 100 points/second.
- These are real development-store observations, not a 50-product load test or a performance guarantee.
- Screenshot and visible results saved locally under outputs/catalog-scan-2026-11-06.

## Follow-up review slice

The development review at `/app/catalog-review` now persists bounded technical-spec proposals and approve/edit/reject decisions. Its exact implemented scope and remaining gaps are in `CATALOG-REVIEW-2026-11-06.md`. Approval saves a review decision only and does not apply a Shopify change.

## Full v4 work still pending

Full vertical extraction and calibrated validation, AI-generated title/description/policy improvements, production approval flow, apply/undo, automatic metafield definitions, durable catalog batch/resume, pacing/telemetry across all requests, scale-tier gates and an independent review of real examples. The initial three-field extraction, optional merchant-fact form and saved review controls are implemented in the follow-up slice; they are not the complete launch gate. The separate internal dashboard and real external AI shelf experiment are later work. No App Store release or paid plan was activated.
