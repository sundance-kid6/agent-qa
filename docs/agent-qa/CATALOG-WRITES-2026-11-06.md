# Development apply and undo: existing technical metafields

This increment connects the saved approval screen to a development-only Shopify write service. It does not grant new scopes, modify app registration, deploy Main, change actual store data, or activate billing. Integration tests use a disposable local database and simulated Shopify responses.

## Supported workflow

1. Scan and approve an evidence-backed proposal using the existing review flow.
2. Choose Apply separately. The server requires the exact approved revision, an installed app, a review less than 30 days old, a matching current source snapshot, the correct store and product/variant, a compatible target type, and current `write_products` permission.
3. Save the original field and operation intent before sending one `metafieldsSet` request with `compareDigest`. A concurrent change rejects the update rather than overwriting it.
4. Save a verified Shopify receipt and show Applied only on a valid success response. A definite Shopify user error becomes Write rejected. A timeout, partial response or malformed receipt becomes Write uncertain. Neither is automatically retried. If persistence fails after sending the request, Applying remains locked for investigation.
5. Undo reads the saved original and current field. It restores the original value only if the field still matches the successful write receipt, using another conditional write. A later merchant edit is preserved, including an edit made between the check and the mutation.

Approval, edit, reset and rejection cannot modify an in-flight or completed write proposal. A fresh review is required after a rejected write. Only the three existing allowlisted `agent_ready` fields are supported: voltage, electrical phase and BTU/hour. This does not silently map Finn's `specs.*` fixture fields into Shopify.

## Configuration and permission gates

The service is disabled unless all three conditions hold:

```text
NODE_ENV=development
QA_CATALOG_WRITES_ENABLED=1
QA_CATALOG_WRITE_SHOP=<one explicitly approved development store>
```

The checked-in example leaves the feature off and the shop empty. These flags never grant permission. The service also reads the installation's current scopes before apply and undo. The checked-in Shopify scopes remain `read_products,read_legal_policies`. A separately authorized installation update and live development-store test are still required. Production writes are deliberately blocked even if these flags are set.

## Important limits

- **New fields cannot be applied yet.** Shopify supports conditional creation through `metafieldsSet(compareDigest: null)`, but `metafieldsDelete` identifies fields by owner, namespace and key without a compare digest. This increment withholds creation because it cannot safely promise concurrent-edit protection when undo would require deletion. Never substitute a blind delete or an invalid empty numeric value.
- No metafield definition creation, full vertical schema, policy writeback, bulk apply, cross-run transaction, or automatic recovery of uncertain writes is implemented here.
- A source snapshot is checked immediately before apply; Shopify's atomic condition protects the target metafield value, not the whole product description. Source text can change after the check. A successful write does not certify the equipment specification.
- Completed history expires after 30 days, so undo is bounded by retained history. In-flight/uncertain operations are excluded from automatic expiry to preserve evidence. This investigation hold needs an operational retention policy before production release. Uninstall and shop erasure still delete the records.
- Uncertain operations are intentionally locked. Investigate the saved operation, current Shopify value and Shopify logs before any manual recovery. No UI action resets them into a retry. This is a remaining production recovery requirement.
- Unit/integration passes are not a real Shopify apply/undo test, merchant validation, independent golden accuracy, or evidence of improved external AI rankings.

## Validation

Local validation: **161 tests passed**, including 14 new write/undo integration tests. Engine and app type checks and the application build passed. No live Shopify write was sent.

The new integration suite exercises feature and production gates, tenant isolation, approval/revision checks, current scopes, source changes, exact variant ownership, field mapping, originals and receipts, apply/undo, concurrent edits at both checks, duplicate requests, timeouts, malformed receipts, locked review actions, uninstall state, expiry and investigation holds. Run `npm test`, `npm run typecheck`, and `npm run build` before review.

## Official API references

- [metafieldsSet: atomic compare-and-set](https://shopify.dev/docs/api/admin-graphql/latest/mutations/metafieldsSet)
- [MetafieldIdentifierInput: deletion identifiers](https://shopify.dev/docs/api/admin-graphql/latest/input-objects/MetafieldIdentifierInput)

These references were checked on November 6, 2026. The app targets the 2026-10 API.
