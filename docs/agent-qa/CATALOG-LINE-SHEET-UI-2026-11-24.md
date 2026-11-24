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


## Shared merchant workspace expansion

The same green, cream and white visual system now applies to the QA dashboard,
testing chat, history, preferences, document tests, catalog coverage scan,
review suggestions and refund-policy drafts. A shared navigation component links
the four primary workspaces. Scoped styles avoid changing unrelated Shopify UI.

Document tests use a searchable source sidebar and one selected document detail
at a time. Upload controls collapse when sources already exist. The action
status and AI-disabled notice remain visible outside collapsed controls.
Confirm-source, delete, replace, question and retest forms retain their original
server actions and source identifiers. Background polling is unchanged.

Review cards separate proposed values and supporting quotes visually; secondary
scope information and engine-reported scores are expandable. Approve/apply/undo
permissions and behavior are unchanged. Review counts use saved server data.

### Preview and validation

`node scripts/build-workspace-preview.mjs` generates the local multi-screen demo
at `/tmp/agent-qa-line-sheet-preview`. All example answers, scores, documents and
proposals in that demo are explicitly illustrative. The preview shares workspace
components, the actual document-library control and route styles. It does not
perform uploads, AI requests or Shopify changes. It is not an authenticated
end-to-end test of the application. The catalog preview remains at catalog.html.

The local browser review covered desktop (1365px) and mobile (390px) layouts,
document search and selection, navigation, and chat/history/preferences previews.
Document, review and chat previews had no page-level horizontal overflow at
390px. Authenticated Shopify walkthroughs and live upload/approval verification
are still required before release. No database migration or paid dependency was
introduced. The MongoDB and Typesense work remains separate.
