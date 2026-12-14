# Full-catalog review scans

Review suggestions offers a first-50 preview and a full scan that follows Shopify cursors automatically. Each batch reads at most 50 products and attempts at most 10 AI product extractions. AI usage and estimated cost accumulate across batches; they are not a total-spend cap for an entire catalog. The existing provider failure and over-budget checks still stop further AI requests.

Pause is cooperative. A queued batch pauses immediately. A running batch completes, records its results and AI usage, then pauses before the next batch. Resume clears the pause request and continues from the saved cursor. A process crash during an external AI request is not an exactly-once delivery guarantee; interrupted runs still require the existing recovery flow.

The queue drains all eligible batches, yields between batches to other stores, and schedules a wakeup for Shopify throttling delays. Production startup also resumes already queued work without enabling scheduled policy tests. This worker runs inside the app process: a sleeping or stopped host cannot process jobs until it wakes, and this change does not add an external durable worker service.

Saved proposals load in pages of 50 using the indexed immutable target key. Counts cover the whole review, while sorting and filters cover the current page. New proposals can land on earlier pages during ingestion, so return to the first page after completion. Bulk approval is limited to the selected page's proposal IDs and retains source validation. Approval does not apply changes to Shopify.

Source samples remain capped at 50 products and saved unresolved examples at 200. Aggregate unresolved counts cover all processed batches. Proposals remain separate records, rather than an ever-growing array inside one MongoDB document. No database schema change is required.

Regression coverage includes a 1,050-product scan across 21 batches, automatic throttling wakeup, fairness between stores, in-flight pause accounting without replay on resume, page-scoped approval, and MongoDB pagination and pause/resume workflows. These are functional regression checks, not a production throughput or concurrency benchmark.
