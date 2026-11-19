# Private document tests

Built as a separate area in Agent QA. This is an addition to policy QA, not a replacement for the store's own policies or Shopify Ask answers.

## Merchant workflow

1. Open **Document tests** in the installed app.
2. Upload a PDF, JPG or PNG and confirm processing consent. Use only authorized product documents without customer/payment information.
3. Wait for extraction. Readable PDFs use native page text. Scanned PDFs and pictures use OpenAI transcription.
4. Download the private original and open **Page text and extracted facts**. Check every page, model, value, unit and quote. Confirm the source only after review. For an incorrect extraction, upload a clearer replacement; no unsupported value should be approved.
5. Select the exact model and type a buyer question. The app generates a document answer, then separately checks that answer against reviewed source quotes.
6. Read the answer, quote, source check, expected answer and recommended action. Unavailable or unsupported evidence stays review needed. A quote proves source correspondence, not real-world correctness or certification.
7. Replace the source in the same conversation when needed, review it again and use **Test the same question again**. The earlier answer and original evidence remain saved beside the new answer. No causal improvement or external ranking is inferred.
8. Delete removes the file and its conversations. Otherwise expiry is 30 days from first upload.

```mermaid
flowchart TD
  A[Merchant uploads product PDF or image] --> B[Check type, size and PDF page count]
  B --> C[Extract native PDF text or AI transcription]
  C --> D[Validate literal values and page quotes]
  D --> E[Merchant checks original and confirms source]
  E --> F[Choose model and ask buyer question]
  F --> G[Generate document answer with quotes]
  G --> H[Independent AI source comparison]
  H --> I[Save answer, evidence and review-needed or supported result]
  I --> J[Replace source, review and retest in same thread]
  J --> F
```

## Bounds

- 5 MB/file, 5 physical PDF pages, 20,000 extracted characters total, 8,000 per page, 100 extracted facts.
- 5 active documents/store, 5 uploads per UTC day, 50 questions per UTC day, 100 questions per document.
- Daily upload quota includes replacements and is retained when a document is deleted.
- One question per document runs at a time. Serializable transactions protect quota reservations.
- Worker claims use leases. Interrupted requests fail closed and require explicit retry, avoiding automatic duplicate paid requests.
- Exact store allowlist; no public upload endpoint, no external document URL fetching, no cross-store access.
- No Shopify writes, theme changes, automatic certification verification or real ChatGPT ranking measurement.
- No Word/Excel/video input in this increment. Full catalogs larger than 5 pages must be split into reviewed excerpts.
- AI checks are fallible. A live OCR/answer benchmark and merchant review remain required before launch claims.

## Deployment

1. Review and merge the PR. Apply additive PostgreSQL migration `202611190001_document_tests` using the existing production migration process before running the new code. Development tests use an isolated SQLite database.
2. Keep secrets server-side. Securely configure `OPENAI_API_KEY`; the adapter reuses the model selected by the existing OpenAI integration.
3. Set `QA_DOCUMENT_AI_SHOP` to one authorized test store's exact `myshopify.com` domain. Leave it empty until privacy text and processing consent are approved. This enables paid API calls for that store only. It does not enable policy AI or Shopify write access.
4. Keep `POST /internal/qa/worker` running with the existing worker authorization header. It purges expired documents and resumes queued work for the allowlisted store. Opening Document Tests also starts queued work. Free hosting can sleep; background completion needs an operating worker.
5. No additional Shopify scopes are required for document tests. Reopen the installed app and use the new navigation link.
6. Run a clear text PDF, scanned PDF, image, multi-model table and missing/ambiguous value through the complete flow. Check decimal constraints and model association against independently reviewed expected results. Then replace a source and verify old/new evidence, refresh persistence, deletion and expiry.

## Validation performed locally

Automated checks cover native two-page PDFs, six-page rejection before a paid call, incomplete scanned-page rejection, private inline image requests, model-scoped generation, independent comparison, fabricated and cross-model quotes, unavailable comparison, review gating, quotas, tenant isolation, retention, source replacement, explicit retests, interrupted jobs, deletion and uninstall races. Provider responses are injected fixtures; no paid calls or live OCR accuracy claims are made by these checks.

The production build and type checks are part of verification. Hosted installation, live provider quality/cost, production database migration and published privacy text are separate deployment gates. This feature is not an App Store release or proof that merchants will pay.
