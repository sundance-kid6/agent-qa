# Individual engine proposal review

The version-two draft screen now supports saved individual approve, reject and return-to-draft decisions. No Shopify mutation, new permission, production deployment, native write adapter or billing change is included.

## Flow

The dashboard calls `reviewEngineDraft(session.shop, id, revision, intent, admin, sourceReviewed)`. Approval requires the reviewer to confirm they checked the **entire proposed change** against an authoritative source for the exact product/variant. A source excerpt and engine confidence are not sufficient proof of all proposed claims.

Approval rereads the source product and exact target, checks the current source fingerprint, variant ownership and expected field baseline, and applies the supported content validators. It saves `review_approved`, increments the revision and records an `engine_approve` audit event with the original proposal, current baseline, reviewer attestation and validation mode. Rejection and reset also save audit events; resetting invalidates the review decision.

`review_approved` is deliberately distinct from the existing technical writer's `approved` status. Individual review does not apply the value, unlock bulk approval, or authorize a native-field write. Every future write adapter must revalidate its own field and source, and implement conflict handling and undo.

## Supported review validators

| Target | Review checks |
| --- | --- |
| Product title | Current title baseline; plain text; internal 255-character bound; explicit full-change source review |
| Product description | Current `descriptionHtml` baseline; text and basic paragraph/emphasis/list tags without attributes; explicit full-change source review |
| Exact variant GTIN | Supported numeric length (8/12/13/14), nonzero value, valid check digit, exact bounded value in evidence, explicit source review and exact current barcode baseline |
| Registered technical metafield | `agent_ready` voltage, phase or BTU/hour mapping/type; canonical positive values; deterministic owner-specific support for store/variant evidence; current target type and baseline; explicit source review |
| Imported electrical rating | Amperage or wattage with a single labeled value and unit in the description, or one matching named variant option. Approval checks the exact source excerpt, owner, current type and baseline. |

Barcode reads use the current `barcodes(first:20)` connection. A variant with more than one barcode, or an incomplete barcode page, stays blocked until a set-aware proposal format is implemented. Values are strings so leading zeroes are preserved. GTIN format/check-digit validity does **not** prove GS1 allocation, manufacturer ownership or correctness for the product. Other identifier formats remain drafts in this increment.

Other category fields may still be displayed and rejected, but cannot be approved until their category validators are registered. Unsupported description markup must be revised upstream; arbitrary HTML sanitization and in-screen editing are not part of this slice.

## Scope and limitations

- The machine checks format, source snippets, ownership and current baselines. It does not independently verify every semantic claim in a rewritten title/description or fetch and authenticate manufacturer documents. Human source review remains explicit and recorded.
- Source and field reads are preflight snapshots, not an atomic lock on Shopify. Nothing is written, and future writeback must repeat its own checks.
- Tenant isolation, installation state, 30-day expiry, exact revision and locked-state checks are enforced server-side. The final transaction rechecks the installation and unchanged proposal/revision/status after the network checks.
- Confidence never bypasses any check. Existing bulk approval continues to exclude v2 engine proposals, including individually approved ones.
- The queued scan samples up to 10 products and generates drafts for voltage, phase, BTU/hour, amperage and wattage when the source supports a change. It reads the extra metafield baselines from Shopify. Individual approval rereads the exact target. The legacy review path still uses its original three fields.
- Validation uses disposable local databases and mocked Shopify reads. No claim is made about live native writes, independently measured factual accuracy, real merchant demand, or external AI shelf rank.

## API reference

Validation after integrating Max's Main commit `a95f445`: **209 local code tests passed**, including his engine tests and the new review/constructor-compatibility checks. Engine/app type checks and the application build passed. No live Shopify mutation or independent factual-accuracy evaluation was performed.

The [Shopify multi-barcode changelog](https://shopify.dev/changelog/posts/product-variant-barcode-is-being-replaced-by-barcodes) and [ProductVariantBarcode reference](https://shopify.dev/docs/api/admin-graphql/latest/objects/ProductVariantBarcode) were checked on November 6, 2026. The app targets 2026-10.
