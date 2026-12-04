# AgentProof privacy policy draft

Not published. The owning company must review this draft, supply its legal entity, support contact, policy URL and actual hosting/service providers before App Store submission.

## Purpose and data

AgentProof tests answers to store-policy questions and compares supported facts against the installed merchant's policy/settings data. The app stores the shop domain, app installation/session information required by Shopify, relevant refund/shipping/terms text, structured return rules, the versioned 15-question suite or merchant-authored policy questions, exact tool answers, verdicts, reviewer notes, run times, linked before/after test history, cooldown/retry metadata and alert/schedule preferences. When the merchant grants the optional read access, snapshots also include shipping profiles, zones, listed countries/provinces, methods, configured prices and conditions, carrier-provider types, and location IDs/names with active status and configured local-pickup estimates. The delivery reader does not query street addresses, phone numbers, customer/order data or inventory. Shopify's authentication session can include administrator identity fields and access/refresh tokens; these remain server-side and are not included in evidence exports.

This implementation does not request access to customer records or orders and does not create carts, orders, refunds or payments. Policy content and public answers may incidentally contain business contact details. Relevant policies, supported settings and configuration coverage are saved in run snapshots. Avoid placing personal or confidential customer information in review notes.

## Processing and providers

The app sends policy questions and two-letter country/language context to the installed store's Shopify Ask service. Raw policies are read from Shopify's authorized Admin API. When the separate AI policy-comparison feature is enabled for a specified store, the question, exact store answer and relevant captured policy/configuration evidence are sent to the configured provider, OpenAI or Google Gemini, for assessment. This can include non-public business configuration. Shipping and location access is requested only after merchant action and Shopify approval; no additional access is granted automatically.

When AI-assisted catalog review is enabled for a specific store, the app sends eligible product descriptions to the configured provider, OpenAI or Google Gemini, to extract technical specifications. Provider keys stay server-side. OpenAI requests set store to false. Use a paid provider project for merchant descriptions and review the provider's applicable data-processing terms before enabling it. The app saves supported source excerpts, proposed values and estimated request costs with the review. Provider-side retention is governed by that provider's terms.

This build does not send alert emails. Hosting/database provider details must be supplied before publication. Evidence exports are downloaded by the authenticated merchant; their subsequent handling is outside the app.

## Retention and deletion

The merchant can choose 7, 14 or 30 days of QA history retention. Expired completed/error runs and associated results/alerts are removed when the dashboard is read or the retention worker runs. A production deployment must keep this worker operational and verify deletion behaviour. Authentication-session retention follows the installed app's needs and Shopify's session lifecycle.

Uninstall stops testing and removes QA runs and alerts. Shopify's verified shop-redaction webhook removes remaining store configuration, app snapshots and sessions. Customer compliance requests are signature-verified; this app has no customer/order-ID-scoped data to export or erase and does not persist the incoming customer's request body. The owner must verify this remains true as features are added.

## Security and contact

Store access is authenticated with Shopify and data is isolated by the installed shop domain. Application secrets remain server-side. The owner must configure durable encrypted storage, production credentials, backups, incident handling and a support/deletion contact before release. Do not claim an external security certification or legal-compliance certification based solely on this implementation.

## Optional document testing (new disclosure, requires owner review before enabling)

When enabled for an authorized store, Document Tests accepts merchant-uploaded product PDFs, JPGs and PNGs. It stores the original file, filename, content hash, extracted page text and model/specification facts, source-review confirmation, questions, answer drafts, source quotes, automated comparisons and linked retest history. Replaced files are overwritten; earlier completed answers retain their original extracted source snapshot. These records are separate from Shopify Ask answers and do not change Shopify product data.

The merchant must confirm the right to process the file and that it contains no customer or payment information. This feature is for product documentation, not personal records. Readable PDF text is extracted on the server; PDF scans and images are sent to OpenAI for transcription. Relevant text, questions and draft answers are sent to OpenAI for answer generation and independent source comparison. Requests set `store: false`; this does not guarantee zero provider retention. The owner must review OpenAI's applicable processing and retention terms.

Document files and conversations have a fixed 30-day expiry from initial upload, including after replacement. Expired data is inaccessible and is physically removed when the document page or configured worker runs. Operate the worker regularly for timely removal. Delete removes the document and all its conversations from the application database immediately; uninstall and verified shop redaction also remove them. Hosting/database backups follow the operator's separately documented expiry and recovery policy. Daily usage counters contain only shop/day/counts and expire after 32 days. There is no hidden 30-day archive of merchant-deleted conversations.

Avoid uploading personal data. If a file accidentally contains personal data, remove the document and contact support. Customer-ID compliance webhook handlers cannot identify personal information inside arbitrary uploaded documents; do not describe this feature as guaranteeing that no personal information can ever be received. Publish the approved disclosure and confirm support/deletion procedures before opening document uploads to external merchants.

## Optional self-hosted product search (requires operator review)

When configured, the application indexes Shopify product and variant IDs, titles, variant titles, SKUs, vendors, product types and assigned category IDs/paths in a Typesense service operated or selected by the app owner. This is a derived product-search index; MongoDB remains the application database. Store separation is enforced by authenticated server-side queries against separate store/run collections. Typesense credentials remain server-side. No customer/order records, uploaded document contents, policy questions, AI responses or Shopify session credentials are sent to Typesense by this feature.

Only complete catalog snapshots are used for search. Product-change webhooks mark snapshots stale until the merchant rebuilds them. Older snapshots are pruned after a successful rebuild. Uninstall and verified shop redaction attempt remote-index deletion; service outages can delay physical removal, so the operator must retry failed cleanup and document search-service backups and retention. The approved public policy must identify the actual search host/provider and its terms; this draft does not imply a hosted subscription has been purchased or a production search host already exists.
