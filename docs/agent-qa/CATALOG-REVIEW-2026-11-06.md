# Evidence-backed catalog review, development slice

## Outcome

The existing registered development app now offers `/app/catalog-review`. It reads current Shopify sources, generates strictly bounded restaurant-equipment suggestions, and saves approve, reject, reset and edit decisions with an audit history. Approval does not apply changes to Shopify. No write scope, charge, product update, theme edit or metafield definition was introduced.

This is an incremental implementation of the scan → validate → owner review section of Sgopi's latest v4/HTML workflow. It is not the completed catalog improvement product.

## Current engine and evidence contract

- The reader loads at most 50 recently updated products and ten variants each, with current target metafields.
- The initial fields are voltage (`agent_ready.voltage`, number_decimal), electrical phase (`agent_ready.electrical_phase`, number_integer), and BTU per hour (`agent_ready.btu_per_hour`, number_decimal).
- The extractor is deterministic. It does not call an LLM, invent specifications or generate marketing copy. Broader AI improvements remain a separate engine increment.
- A description value can become a product-level suggestion only for a complete single-variant product without a conflicting relevant variant option.
- Named variant options produce variant-specific suggestions. Multi-variant description text is never assumed to apply to every variant. Ranges, conflicting alternatives and negated values remain unresolved. BTU alone is not treated as BTU per hour.
- A proposal retains product/variant identity, namespace/key/type, expected previous value, proposed value, exact evidence quote and location, source snapshot hash, eligibility and explanation.
- Existing metafield types that differ from the intended type block approval. Metafield definitions are not created in this slice.

## Review behavior

- Approve, reject and return-to-pending decisions survive refresh.
- Before each decision, the current source is reread. Changed product content or field assignments mark the proposal stale instead of approving it.
- Revision checks reject decisions submitted from an outdated browser form.
- Changing a proposed value requires explicit confirmation that it is a merchant-supplied, verified fact. Its evidence is relabelled merchant-supplied, and any approval is reset.
- Bulk review approval only includes pending, compatible, exact-source suggestions. Merchant-supplied values require individual review. This is a rule-based eligibility filter, not calibrated AI confidence.
- One optional form allows the merchant to supply a missing numeric fact for an exact product/variant. Unknown values can be skipped. Duplicate targets cannot silently overwrite existing proposals.
- Decisions have before/after audit events. Store isolation is enforced at reads and changes. Review runs and their dependent records normally expire after 30 days and are erased on uninstall/redaction. The later development apply/undo increment retains in-flight or uncertain operations for investigation; see CATALOG-WRITES-2026-11-06.md.

## Validation

143 tests passed, including the previous policy/product work and new extraction/review tests. New checks cover conflicting/ranged/negated facts, variant ownership, incomplete variant samples, existing type conflicts, unsupported edits, tenant isolation, stale sources and form revisions, audit persistence, bulk exclusions, duplicate targets, uninstall cleanup and reader failures. Engine/app type checks, build, SQLite schema validation and PostgreSQL schema validation passed.

Browser check inside restaurant-ppe-sandbox:

- The registered app loaded after a normal development process restart to regenerate its database client.
- A real read sampled 17 existing demo products.
- No qualifying equipment facts were present: zero proposals and 51 source gaps were saved. No values were fabricated to populate the interface.
- A full browser refresh retained the saved run and the missing-fact form.
- Approve/edit/reject/bulk behavior was verified using isolated synthetic fixtures in integration tests, not real equipment proposals in the browser.
- A local database backup was created before adding the new tables. It contains app sessions and must never be committed or shared.

Evidence: `outputs/catalog-review-2026-11-06/review-live.png` and `review-visible-results.txt` (local, ignored output). No claim is made about 50-product timing, independent golden acceptance accuracy, real merchant suitability or external AI shelf rank.

## Deployment and remaining work

The SQLite schema adds CatalogReviewRun, CatalogProposal and CatalogReviewEvent. PostgreSQL migration `202611060001_catalog_review` adds the same tables, relations and indexes. Regenerate Prisma Client, apply the appropriate reviewed migration and restart the app when deploying; no production deployment was performed here.

Next increments are the full vertical schema and evidence-backed AI improvements, impact-ranked proposals, appropriate equipment-fixture browser checks, scoped apply with stale-value verification, conflict-aware undo and audit, policy proposal lifecycle, durable catalog batches/resume, API pacing, before/after fixed-query evaluations and scale gates. The complete 200-product/20-policy golden acceptance gate is not satisfied by these unit/integration tests. Billing remains disabled; the draft QA prices still need alignment with v4 before any activation. Official global catalog/shelf access remains a separately verified v1.1 integration.

## Later development increment

The separate safe-apply/undo branch adds gated updates and rollback of existing technical fields only. See [CATALOG-WRITES-2026-11-06.md](CATALOG-WRITES-2026-11-06.md). This does not enable store writes, add missing fields, or complete the full v4 writeback scope. The validation counts above describe the earlier review increment.
