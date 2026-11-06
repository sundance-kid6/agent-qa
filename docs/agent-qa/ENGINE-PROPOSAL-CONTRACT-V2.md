# Engine-to-dashboard proposals, version 2

This implements the three contract extensions discussed with Max on November 6, 2026: explicit native-field targets, explained impact/confidence, and dynamic display labels. It does not make every displayed field writable or certify the engine's facts.

## Integration entrypoint

Use `saveEngineDrafts(session.shop, proposals, admin)` from `app/services/catalog-review/drafts.server.ts`, inside an already authenticated server/worker path. Do not take the shop or an Admin client from untrusted request input. The function does not expose a new public endpoint.

The function accepts 1–500 proposals covering at most 50 distinct products. It validates the versioned format, rejects duplicate destinations, rereads the exact Shopify products and verifies their snapshot hashes and variant ownership. It checks literal store-description and selected-option quotes against those sources. Product-title baselines must match the reread title. Display names come from the reread products, rather than trusting engine-supplied names.

For Max's current `formatCoreSuggestion` / `formatMetafieldSuggestion` constructors, use `saveUnifiedEngineDrafts(session.shop, suggestions, admin)` from `engine-adapter.server.ts`. It converts supported `core` destinations into explicit product/variant targets, maps evidence provenance and preserves schema labels. It returns `{run, warnings}`. The original source hash is preserved and must already use the shared reader's snapshot format; the adapter never silently rebinds an old proposal to current data. SKU/vendor/product-type updates, inferred facts and unqualified metafield evidence are rejected until their adapters are supported.

The engine constructors currently supply impact/confidence defaults without separate rationales. The bridge omits these scores with explicit warnings unless `impactReason` / `confidenceReason` are supplied alongside them. A default 1.0 is not treated as calibrated accuracy. Explicit explained scores remain engine-reported and do not grant approval or write access. Source-title quotes are checked against the current title; description quotes against the description. Incorrect provenance must be fixed upstream rather than relabelled as verified evidence.

It saves a `catalog-review-v2-drafts` run and `engine_draft` proposal rows using the existing Prisma JSON fields. No migration is needed. Loading the review again reads those saved rows. No Shopify mutation is performed.

Manufacturer-document/merchant evidence, description HTML baselines, barcode baselines and arbitrary metafield baselines are **not independently verified by this entrypoint**. They remain reported draft data. Do not label a parsed or saved proposal as a verified specification or calibrated result.

## Example proposal

```json
{
  "schemaVersion": "catalog-proposal-v2",
  "productId": "gid://shopify/Product/123",
  "productTitle": "Prep table",
  "variantId": null,
  "variantTitle": null,
  "target": { "kind": "product_field", "field": "title" },
  "label": "Product title",
  "expectedBefore": "Prep table",
  "proposedValue": "208V prep table",
  "evidence": {
    "source": "store_description",
    "location": "description",
    "quote": "208V"
  },
  "snapshotHash": "<64-character SHA-256 from sourceFingerprint on readSuggestionSources output>",
  "reason": "Expose an existing electrical specification in the proposed title.",
  "impact": "high",
  "impactReason": "The existing title omits an electrical attribute used in buyer questions.",
  "confidence": 0.92,
  "confidenceReason": "Literal source match; score is not independently calibrated."
}
```

The example is illustrative, not a production SKU or a measured confidence result. Use the actual source hash and existing values. Omit impact/confidence and their reasons when they have not been assessed; the dashboard shows unknown, not an invented zero or 100%.

## Target variants

| Destination | `target` | Owner requirements |
| --- | --- | --- |
| Product title | `{ "kind": "product_field", "field": "title" }` | Product ID; variant ID/title must be null |
| Product HTML description | `{ "kind": "product_field", "field": "descriptionHtml" }` | Product ID; variant ID/title must be null |
| Variant barcode | `{ "kind": "variant_field", "field": "barcode" }` | Exact product and variant IDs; variant title required |
| Product metafield | `{ "kind": "metafield", "owner": "product", "namespace": "specs", "key": "material", "type": "single_line_text_field" }` | Product ID; variant ID/title must be null |
| Variant metafield | Same metafield shape with `"owner": "variant"` | Exact product and variant IDs; variant title required |

`namespace: "core"` is not stored in v2. It is accepted only by the engine compatibility bridge and converted to an explicit native target. Native fields have no namespace. Reserved/app-owned namespace encodings and unknown target kinds/types are rejected. Metafield draft types are single-line text, multiline text, integer, decimal, boolean and JSON-encoded lists of nonempty single-line strings. Basic value/type compatibility is checked; category-specific ranges and real-world correctness still require validation. Engine labels are plain text, length-bounded, and never interpreted as HTML.

The `barcode` target is a **semantic review target**, not a Shopify mutation payload. Preserve leading zeroes as a string. Shopify's current variant input documents a newer `barcodes` set and deprecates the singular write input; a future adapter must handle the applicable API version without replacing unrelated barcode entries. Never generate a missing barcode or infer one from a SKU.

## Ranking and review safety

- Show the first ten proposals by reported impact (high, medium, low, unknown), then reported confidence, with a stable saved-ID tie breaker. Show all remains available, so no proposals are discarded.
- A display filter shows engine confidence of at least 90%. This is a display threshold, not a calibrated approval threshold.
- Engine scores and reasons are labelled engine-reported. Confidence does not prove source correctness, expected business impact or external AI rank improvement.
- Existing technical proposals retain their original decisions and write protections. They have no supplied impact/confidence, so the UI displays them as not assessed/not supplied.
- Version 2 drafts now have a separate individual review path for supported targets, described in [ENGINE-INDIVIDUAL-REVIEW.md](ENGINE-INDIVIDUAL-REVIEW.md). It saves `review_approved`, not the technical writer’s `approved` state. Existing bulk approval and the technical writer still reject/skip v2 proposals, including stale or forged statuses. Native apply/undo and in-screen editing remain unavailable.
- Arbitrary clothing/furniture labels are supported for display. New writable schemas, category-specific validators, source verification and reversible native-field adapters still need agreement and implementation.
- Malformed JSON or unsupported versions show an error card, not an active control or a crash of the entire proposal list.

## Validation and handoff

The initial v2 increment passed 173 local tests, including target/score/ranking, draft persistence and rendered-card checks. The later individual-review increment adds its own integration coverage; see the PR for the latest total. Engine/app type checks and the application build also passed. These are code/fixture tests, not live native-field writes or independent golden accuracy.

Max's next integration step is to call the authenticated native-v2 or compatibility entrypoint from the actual engine worker, using the same source snapshots. The actual constructor → compatibility bridge → saved draft → individual-review path is covered by a database integration test, without Shopify mutations. The local Generate button still runs the existing three-field deterministic extractor; it does not generate the new title/description/barcode suggestions. A real engine batch and browser walkthrough remain to be tested after the producer is connected.

Official API references checked November 6, 2026:

- [ProductUpdateInput: title and descriptionHtml](https://shopify.dev/docs/api/admin-graphql/latest/input-objects/ProductUpdateInput)
- [ProductVariantsBulkInput: variant barcodes](https://shopify.dev/docs/api/admin-graphql/latest/input-objects/ProductVariantsBulkInput)
