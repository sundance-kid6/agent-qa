# AI-assisted catalog review

The queued catalog review now calls the existing AI extraction pipeline for
eligible products when the authenticated shop matches CATALOG_AI_SHOP and
the selected provider key is configured server-side. Set CATALOG_AI_PROVIDER
to openai to use OPENAI_API_KEY with gpt-5.6-terra, or gemini to use
GEMINI_API_KEY with gemini-3.1-flash-lite.

## Setup and verification

1. Configure OPENAI_API_KEY and CATALOG_AI_PROVIDER=openai, or GEMINI_API_KEY
   and CATALOG_AI_PROVIDER=gemini, from a paid API project in the hosting
   environment. Configure CATALOG_AI_SHOP with the approved development store's
   exact myshopify.com domain. The key stays server-side.
2. Deploy this change, open Review catalog suggestions and choose Restaurant
   equipment. Queue the AI-assisted draft scan.
3. Use a test product with a description such as "Electrical: 115 V, 1 phase."
   and an empty voltage metafield. Confirm the source explicitly applies to that
   product. Use an already approved test product or obtain authorization before
   changing store content.
4. Confirm the completed scan shows AI request counts and estimated cost.
   A matching draft identifies AI in its reason and retains the exact
   source excerpt. Individual source review and approval are still required.
5. Test an incorrect quote, a provider error and a later source edit. Unsupported
   AI output must not become an approved change. Existing technical checks
   continue if the provider fails.

## Scope and cost

- Supported fields are voltage, electrical phase, BTU/hour, amperage and wattage.
  This integration does not implement broader title, description, barcode or
  certification generation or the global AI Shelf Check.
- Each run sends at most ten product descriptions, sequentially. Empty, long,
  ambiguous, multi-variant or already-complete sources are skipped. The model
  receives the description and requested fields.
- Model output must agree with independent field, value and owner checks. The
  AI call is used to propose and corroborate extraction within the existing
  supported fields. Source-based checks can still produce separate drafts.
- Descriptions are capped at 12,000 characters for Gemini and 2,000 for OpenAI. Output is capped at
  1,500 tokens for Gemini and 800 for OpenAI.
  Requests time out after 30 seconds with no automatic provider retries.
- The cost display uses reported input and output usage, including thinking
  tokens. OpenAI output usage includes reasoning tokens. The Gemini model rates verified on November 17 are USD 0.25 per million input
  tokens and USD 1.50 per million output tokens. The OpenAI model rates are
  USD 2 per million input tokens and USD 12 per million output tokens.
- A product over the USD 0.02 target stops subsequent AI calls. Failed requests
  may incur provider charges that are absent from the completed-request estimate.
  Repeating an entire run can also repeat AI charges.
- Approval and writeback behavior stays governed by the existing adapters.
  Engine drafts are individually reviewed. They do not enable automatic writes.

Live provider authentication and hosted completion require deployment and a
configured paid provider key. Automated tests use fake model responses and an
isolated test database.

Sources

- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite

- https://developers.openai.com/api/docs/models/gpt-5.6-terra
- https://developers.openai.com/api/docs/guides/structured-outputs
