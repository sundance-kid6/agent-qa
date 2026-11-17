# Agent QA privacy policy draft

Not published. The owning company must review this draft, supply its legal entity, support contact, policy URL and actual hosting/service providers before App Store submission.

## Purpose and data

Agent QA tests answers to store-policy questions and compares supported facts against the installed merchant's policy/settings data. The app stores the shop domain, app installation/session information required by Shopify, relevant refund/shipping/terms text, structured return rules, the six fixed buyer questions, exact tool answers, verdicts, reviewer notes, run times and alert/schedule preferences. Shopify's authentication session can include administrator identity fields and access/refresh tokens; these remain server-side and are not included in evidence exports.

This implementation does not request access to customer records or orders and does not create carts, orders, refunds or payments. Policy content and public answers may incidentally contain business contact details. Only relevant written policies are saved in run snapshots. Avoid placing personal or confidential customer information in review notes.

## Processing and providers

The app sends policy questions and two-letter country/language context to the installed store's Shopify Ask service. Raw policies are read from Shopify's authorized Admin API. Policy checks do not send those policies to the optional catalog extraction provider.

When AI-assisted catalog review is enabled for a specific store, the app sends eligible product descriptions to the configured provider, OpenAI or Google Gemini, to extract technical specifications. Provider keys stay server-side. OpenAI requests set store to false. Use a paid provider project for merchant descriptions and review the provider's applicable data-processing terms before enabling it. The app saves supported source excerpts, proposed values and estimated request costs with the review. Provider-side retention is governed by that provider's terms.

This build does not send alert emails. Hosting/database provider details must be supplied before publication. Evidence exports are downloaded by the authenticated merchant; their subsequent handling is outside the app.

## Retention and deletion

The merchant can choose 7, 14 or 30 days of QA history retention. Expired completed/error runs and associated results/alerts are removed when the dashboard is read or the retention worker runs. A production deployment must keep this worker operational and verify deletion behaviour. Authentication-session retention follows the installed app's needs and Shopify's session lifecycle.

Uninstall stops testing and removes QA runs and alerts. Shopify's verified shop-redaction webhook removes remaining store configuration, app snapshots and sessions. Customer compliance requests are signature-verified; this app has no customer/order-ID-scoped data to export or erase and does not persist the incoming customer's request body. The owner must verify this remains true as features are added.

## Security and contact

Store access is authenticated with Shopify and data is isolated by the installed shop domain. Application secrets remain server-side. The owner must configure durable encrypted storage, production credentials, backups, incident handling and a support/deletion contact before release. Do not claim an external security certification or legal-compliance certification based solely on this implementation.
