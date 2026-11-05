# Engine to app contract review

Status: proposal for Max's review, not an agreed interface. Prepared 2 November 2026 against origin/main commit `60275e7`. No shared engine files were changed.

## What already matches

Max's `shared/schema/base.ts` defines an Evidence wrapper with `value`, `source` and `quote`. `source` can be PRODUCT_TEXT, PDF_SPEC_SHEET or UNVERIFIED. Variant overrides can carry `variant_id`, `sku`, `title` and evidence-wrapped electrical fields.

The app can use this structure to display a field value beside its quoted evidence. It must not treat a PDF_SPEC_SHEET label or a nonempty quote as proof that verification passed.

## Items to agree before connecting

| Item | Current schema | Proposed agreement |
| --- | --- | --- |
| Product identity | Base output has brand/model but no Shopify product ID | The app supplies product ID and shop through trusted request/job context. Preserve the mapping outside model-generated content. |
| Variant identity | variant_id is optional or nullable | Missing or ambiguous variant mapping can be displayed for review, but must block automatic variant writeback. SKU/title alone are not a guaranteed unique match. |
| Source location | source category and quote | Add source document ID or URL and optional page/section, attached by the ingestion pipeline. Do not ask the model to invent URLs. |
| Verification outcome | source can be UNVERIFIED | Add an explicit verifier result and reasons. Distinguish finding a quote from proving its applicability to the exact model/variant. |
| Unknown values | Several fields nullable; power_source requires an enum | Allow missing/unknown facts consistently. Unknown never means delete an existing value. |
| Array facts | One evidence wrapper can contain several certifications | Decide whether evidence is per individual certification or whether one quote explicitly supports every member of the list. |
| Variant facts | capacity and dimensions do not have evidence wrappers | Agree which variant fields require provenance and how the UI handles unbacked values. |
| Existing values | Engine suggests new values | App reads current values separately from Shopify. Do not rely on the model for the original state or concurrency token. |
| Schema version | None in output | Version the transport envelope so the UI can reject unsupported formats clearly. |
| Scores | readiness_score is supplied | Label as a catalog completeness/readiness metric. Do not imply certification, legal compliance or guaranteed search visibility. |

## Example fragment for discussion

This illustrates an envelope around the existing evidence fields. It is NOT a complete KitchenEquipmentSchema payload. Keys under `source_documents` and `verification_results` are proposed additions.

```json
{
  "schema_version": "draft-0.1",
  "request_id": "demo-request-1",
  "product_id": "gid://shopify/Product/100",
  "product_fields": {
    "sanitation_certifications": {
      "value": ["NSF-7"],
      "source": "PDF_SPEC_SHEET",
      "quote": "Models DEMO-1 and DEMO-3: NSF-7."
    }
  },
  "variants": [
    {
      "variant_id": "gid://shopify/ProductVariant/101",
      "sku": "DEMO-1",
      "voltage": {
        "value": "115V",
        "source": "PDF_SPEC_SHEET",
        "quote": "DEMO-1: 115V."
      }
    },
    {
      "variant_id": "gid://shopify/ProductVariant/103",
      "sku": "DEMO-3",
      "voltage": {
        "value": "208V",
        "source": "PDF_SPEC_SHEET",
        "quote": "DEMO-3: 208V."
      }
    }
  ],
  "source_documents": [
    {
      "id": "synthetic-document-1",
      "label": "Synthetic fixture only",
      "url": null
    }
  ],
  "verification_results": [
    {
      "owner_id": "gid://shopify/ProductVariant/103",
      "field": "voltage",
      "source_document_id": "synthetic-document-1",
      "page": 2,
      "status": "matched",
      "reason": "Synthetic fixture explicitly links DEMO-3 to 208V."
    }
  ]
}
```

A full implementation must supply corresponding provenance for every reviewable fact. This shortened example deliberately illustrates only one verification record.

## UI behavior to validate once the contract is agreed

- Product-level evidence appears on the product, without being silently copied to unrelated variants.
- 115V and 208V stay attached to their respective trusted variant IDs.
- Missing page or URL is shown as unavailable, not guessed. Product text does not require a PDF page number.
- UNVERIFIED, unknown, conflicting or unmapped facts can be inspected but cannot automatically update the store.
- Edits return suggestions to pending review; a human edit does not automatically establish verification.
- Existing Shopify data remains unchanged when the engine abstains or fails.
- Unsupported schema versions and failed engine runs show a clear error, not a successful empty scan.
- Partial job results remain distinguishable from complete success.

## Separate CSV correction

The updated plan drops Matrixify syntax but currently lists `equipment_spec.voltage` alone. Shopify's documented native product CSV header is `product.metafields.equipment_spec.voltage`, or a display name followed by that expression in parentheses. The metafield definition/type must be configured appropriately. Variant metafields still need a separate route.

Reference: https://help.shopify.com/en/manual/products/import-export/using-csv

## Current app status

The local preview still uses provisional synthetic fixtures. It has not been connected to this envelope or Max's live engine. Approval remains local only. The development-store setup is separately waiting for accurate company details and completion of Partner registration.
