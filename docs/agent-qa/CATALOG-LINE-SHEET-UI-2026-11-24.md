# Catalog line-sheet interface

The product catalog at `/app` now uses a line-sheet layout inspired by the supplied wholesale reference: product image, vendor, title, status, existing product type, price and expandable variant/SKU/price rows.

## Data and behavior

- Reads authenticated Shopify data with existing product read access. No database migration or new service.
- Search matches title and SKU prefixes; model identifiers are searchable when present in those fields. It does not search document text or metafields.
- Brand/vendor and category/product-type filters are submitted to Shopify, rather than filtering only the visible page. Category here means Shopify product type, not the taxonomy category or an AI-generated classification.
- 25 products per page, cursor-based Next and First page navigation. Search/filter submission starts again at the first page.
- Up to ten variants per product, with an explicit notice if more exist. The full product opens in Shopify.
- Prices use the store currency. Missing images, prices, vendor, product type and SKUs have honest empty states. No sample product data appears in the authenticated app.
- This view does not run a QA check, write product changes, create categories, place orders or measure rankings.
- Responsive layout stacks controls and product cards on narrow screens; variant tables scroll independently if necessary.

## Verification

- 417 automated tests passed, including literal search escaping, cursor propagation, currency display, unsafe image rejection, HTML escaping and transport errors.
- Type checking and production build passed.
- Desktop browser preview verified expanding variant rows. This preview is labelled sample data, not a hosted Shopify walkthrough.
- Hosted installation, Shopify search semantics with real merchant data and mobile browser walkthrough still require verification after deployment.

## Remaining separate work

MongoDB migration, Typesense, typeahead, hierarchical category browsing, full variant pagination, multi-document retrieval and large-catalog performance certification are not implemented by this UI change.

The preview helper `node --import tsx scripts/preview-line-sheet.ts` writes a static sample to `/tmp/agent-qa-line-sheet-preview/index.html`. It shares the actual product-card component and stylesheet. Its header is illustrative and its search is not connected to Shopify.
