# MongoDB cutover and handover

Status: implementation prepared for review. Production remains on its existing
SQL database until an operator completes and verifies this runbook. Do not change
Render's DATABASE_URL before preparing the MongoDB client and copying the data.
No production database has been created or migrated by this change.

## What this change does

- Adds a MongoDB Prisma v6 schema for all 14 current application models, retaining
  Shopify session IDs, shop-domain keys and existing UUIDs as MongoDB string `_id`s.
- Preserves sessions, documents and original file bytes, questions, source
  snapshots, answers, reviews, settings, proposals and review history.
- Retains compound uniqueness and shop/document/run indexes. Cascades are
  performed by Prisma; raw external database writes do not have SQL foreign keys.
- Corrects new-record defaults used by null filters: the QA run slot, queue delay
  and unread alerts. MongoDB distinguishes absent fields from explicit null.
- Uses MongoDB transactions without SQL-only isolation options.
- Adds a read-only copy preflight and an explicitly confirmed copy, with batch
  reads, stable IDs, per-record digest verification and resumable identical rows.
  Original documents use batches of two to avoid loading 100 PDFs into memory.
  Source database data is never modified by the copy script.
- Adds MongoDB CI alongside existing SQL CI. No new paid service or dependency.

MongoDB stores structured records in collections, not SQL tables or CSV files.
This compatibility phase preserves existing JSON snapshot strings for historical
answer evidence. It does not yet normalize document pages, facts and products into
separate searchable collections, add Typesense, expand upload limits, or implement
multi-document retrieval. Those require a separate indexed-ingestion change;
switching database providers alone does not make 100 documents or 10,000 products
supported. The current upload limits still apply.

## Ownership and access

Rakshitha will create/connect MongoDB and update Render. The existing PostgreSQL
connection and Render service are controlled by their operator (historically
Max). Obtain access to both without sharing passwords in chat or documents.
Keep connection values in a private terminal environment or the hosting secret
settings. Never commit .env files or include session data in screenshots.

## 1. Prepare MongoDB

1. Use an approved MongoDB project, with a dedicated empty database named
   `agent_qa_prod`. Do not use another application's database. A free tier is
   capacity-limited; this implementation makes no unlimited-storage claim.
2. Create a database user scoped to this application database, rather than an
   administrator of the entire cluster. Use a strong private password.
3. Configure network access for the migration computer and Render service. Use
   the host's outbound addresses; do not open all IPs as a shortcut.
4. Obtain the application's connection URI, including `/agent_qa_prod` and TLS.
   Hosted Atlas configures a replica set. A self-managed MongoDB must have a
   replica set; this application requires transactions.
5. Set MONGODB_DATABASE_URL privately on the migration computer. The scripts
   below assume it points to this dedicated database.

## 2. Prepare code and indexes before downtime

Check out the approved MongoDB branch/commit and run `npm ci`. Keep the existing
production DATABASE_URL unchanged at this stage.

```sh
npm run db:mongo:prepare-copy
DATABASE_URL="$MONGODB_DATABASE_URL" npm run db:validate:mongo
DATABASE_URL="$MONGODB_DATABASE_URL" npm run db:push:mongo
```

Set SOURCE_DATABASE_URL privately to the existing PostgreSQL URL before preparing
copy clients. The first command generates independent PostgreSQL and MongoDB copy
clients in node_modules. It does not replace the application's normal client.
For a disposable SQLite source only, pass `--source=sqlite` to prepare-copy.

`db push` creates the MongoDB collections and indexes. Do not run the SQL
migration command against MongoDB. Do not add `--accept-data-loss` to bypass an
unexpected warning; investigate it instead.

Run the read-only preflight:

```sh
npm run db:mongo:copy
```

It reports counts without printing rows, credentials or uploaded documents. It
will reject target records that differ from or do not exist in the source. A
successful preflight is not a backup or a completed migration.

## 3. Freeze, back up and copy

1. Schedule a short maintenance window for beta testers.
2. Let active QA, document and catalog jobs finish. Stop web traffic, schedulers,
   timers and worker processes that can write to either database. Disabling only
   the UI does not stop background jobs. The source must stay frozen until the
   new app is verified, otherwise a count check can miss an in-place source edit.
3. Make a fresh operator-managed PostgreSQL backup/snapshot and verify that it
   can be restored. Record the current Render deploy, build/start commands and
   database setting securely.
4. Run the confirmed copy:

```sh
npm run db:mongo:copy -- --write --source-frozen --confirm-target=agent_qa_prod
```

The copy preserves the original IDs. Verify source/target counts and the reported
per-record checks for every collection, including empty collections. If interrupted,
leave both sides frozen and rerun. Identical target records are skipped; changed
records cause a stop instead of an overwrite. A partially copied target must not
serve application traffic. Never delete the source as part of this procedure.

## 4. Update Render and deploy

While traffic remains stopped:

- Set DATABASE_URL to the MongoDB URI in Render's private Environment settings.
- Set the build command to:
  `npm ci && npm run db:generate:mongo && npm run build`
- Use `npm start` as the start command. Remove any existing SQL migration step
  from the pre-deploy/start command. If using a pre-deploy schema step, use
  `npm run db:push:mongo` after reviewing the index plan.
- Ensure every worker uses the same code version, MongoDB-generated client and
  DATABASE_URL. Do not leave an old SQL worker running.
- Deploy the reviewed commit and wait for a healthy service. No Shopify app
  registration/scopes change is needed solely for the database change.

The code supports either provider according to the generated client. There is
no automatic database switch based only on the URL. A SQL-generated Prisma client
cannot use MongoDB. Keep the generation command aligned with the runtime URL.

## 5. Verify before restoring traffic

Using the installed Shopify beta store:

1. Confirm login/session handling works and saved history, settings, documents,
   original file downloads and proposal counts match the frozen source.
2. Run a policy question and confirm it queues, finishes and appears in history.
3. Upload a harmless sample PDF, extract, confirm the source, ask a question and
   retest it. Check the cited source and delete the disposable upload afterward.
4. Verify a saved review can be read. Use a disposable review to verify approval
   and undo only where explicitly permitted; do not alter a real product as a
   connectivity check.
5. Verify shop isolation and the deletion/retention worker. Resume the scheduler
   only after these checks pass. Monitor for database/transaction errors.
6. Restore beta traffic and keep the SQL backup for the agreed rollback window.

## Rollback

Before MongoDB has received new application writes, restore the recorded SQL URL,
SQL client generation (`npm run db:generate:production`) and previous deployment
commands, then redeploy the known working commit. Keep the failed target for
investigation.

After MongoDB has received new writes, switching back to the old SQL database
would lose that new history. Freeze traffic and reconcile/copy those changes with
the operator before rolling back. This script is one-way and does not provide
an automatic reverse migration. Never run both databases as active writers.

## Validation and references

Local tests use an isolated single-member MongoDB replica set, not production.
The Mongo suite covers real session/BigInt storage, run claiming, transactions,
compound uniqueness, cascading deletion, document workflow and a disposable
SQLite-to-Mongo copy with bytes/dates/IDs, preflight, restart and conflict checks.
The PostgreSQL copy client shares the production schema, but copying the actual
hosted PostgreSQL data must still be rehearsed and verified by the operator.

- [Prisma v6 MongoDB connector](https://www.prisma.io/docs/orm/v6/overview/databases/mongodb)
- [Prisma v6 transactions](https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions)
