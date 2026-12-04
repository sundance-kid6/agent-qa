import { MerchantWorkspace, WorkspacePanel, WorkspaceNotice } from "../components/merchant-workspace";
import db from "../db.server";
import { kickWorker } from "../services/qa/dashboard.server";
import { queueRun, recoverInterrupted } from "../services/qa/store.server";
import { useEffect, useState } from "react";
import {
  EngineProposalCard,
  ProposalScores,
} from "../components/catalog-proposal-card";
import { reviewEngineDraft } from "../services/catalog-review/engine-review.server";
import { catalogAiEnabled } from "../services/catalog-review/ai-drafts.server";
import { rankedProposalRows } from "../services/catalog-review/proposal-contract";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRevalidator,
} from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { z } from "zod";
import { authenticate } from "../shopify.server";
import {
  createReview,
  loadReview,
  reviewProposal,
  bulkApprove,
  addMerchantFact,
} from "../services/catalog-review/store.server";
import {
  CATALOG_AI_MAX_COST_PER_PRODUCT_USD,
  CATALOG_BATCH_LIMIT,
  CATALOG_AI_PRODUCT_LIMIT,
  CATALOG_REVIEW_TRIGGER,
  catalogPauseRequested,
  estimateCatalogReviewAiUsage,
  engineReviewFields,
  type EngineReviewField,
  fields,
  parseCatalogReviewMode,
  type SpecField,
} from "../services/catalog-review/contract";
import { CATALOG_COVERAGE_TRIGGER } from "../services/catalog-coverage/contract";
import { pauseCatalogReview } from "../services/catalog-review/worker.server";
import type {
  SourceProduct,
  Unresolved,
} from "../services/catalog-review/engine";
import {
  applyProposal,
  undoProposal,
  catalogWritesEnabled,
} from "../services/catalog-review/write.server";
const progressSchema = z.object({
  reviewId: z.string().optional(),
  mode: z.enum(["first_50", "all"]).optional(),
  productsScanned: z.number().int().nonnegative(),
  batchesCompleted: z.number().int().nonnegative().optional(),
  drafts: z.number().int().nonnegative().optional(),
  unresolved: z.number().int().nonnegative().optional(),
  moreProducts: z.boolean().optional(),
  ai: z.object({
    attempted: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    supportedDrafts: z.number().int().nonnegative(),
    estimatedCostUsd: z.number().nonnegative(),
    failed: z.boolean(),
    overBudget: z.boolean(),
  }).optional(),
});
const coverageSummarySchema = z.object({
  productsScanned: z.number().int().positive(),
});
const fieldSchema = z.enum(["voltage", "phase", "btu"]);
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  try {
    await recoverInterrupted(new Date(), session.shop);
    const [job, coverageRun, run] = await Promise.all([
      db.qARun.findFirst({
        where: { shop: session.shop, trigger: CATALOG_REVIEW_TRIGGER },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          error: true,
          summaryJson: true,
          requestJson: true,
          discoveryJson: true,
          notBefore: true,
        },
      }),
      db.qARun.findFirst({
        where: {
          shop: session.shop,
          trigger: CATALOG_COVERAGE_TRIGGER,
          status: "complete",
        },
        orderBy: { createdAt: "desc" },
        select: { summaryJson: true },
      }),
      loadReview(session.shop, params.get("review") ?? undefined, { after: params.get("after") ?? undefined }),
    ]);
    if (
      job?.status === "queued" &&
      (!job.notBefore || job.notBefore <= new Date())
    ) {
      kickWorker();
    }
    const progress = progressSchema.safeParse(
      JSON.parse(job?.summaryJson ?? "null"),
    ).data;
    const coverage = coverageSummarySchema.safeParse(
      JSON.parse(coverageRun?.summaryJson ?? "null"),
    ).data;
    return {
      job: job
        ? {
            id: job.id,
            status: job.status,
            error: job.error,
            mode: progress?.mode ?? parseCatalogReviewMode(job.requestJson),
            pauseRequested: catalogPauseRequested(job.requestJson),
            productsScanned: progress?.productsScanned ?? 0,
            batchesCompleted: progress?.batchesCompleted ?? 0,
            drafts: progress?.drafts ?? 0,
            unresolved: progress?.unresolved ?? 0,
            moreProducts: progress?.moreProducts ?? false,
            reviewId: progress?.reviewId ?? null,
            canResume: Boolean(job.discoveryJson),
            ai: progress?.ai,
          }
        : null,
      catalogProductCount: coverage?.productsScanned ?? null,
      run,
      loadError: null,
      writesEnabled: catalogWritesEnabled(session.shop),
      aiEnabled: catalogAiEnabled(session.shop),
    };
  } catch {
    return {
      job: null,
      catalogProductCount: null,
      run: null,
      writesEnabled: false,
      aiEnabled: false,
      loadError:
        "Saved reviews could not be loaded. Please refresh or check the development database migration.",
    };
  }
}
export async function action({ request }: ActionFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  try {
    const intent = z
      .enum([
        "engine_approve",
        "engine_reject",
        "engine_reset",
        "apply",
        "undo",
        "generate",
        "generate_engine",
        "generate_engine_all",
        "pause_engine",
        "resume_engine",
        "approve",
        "reject",
        "reset",
        "edit",
        "bulk",
        "owner_fact",
      ])
      .parse(form.get("intent"));
    if (
      intent === "engine_approve" ||
      intent === "engine_reject" ||
      intent === "engine_reset"
    ) {
      const decision =
        intent === "engine_approve"
          ? "approve"
          : intent === "engine_reject"
            ? "reject"
            : "reset";
      const result = await reviewEngineDraft(
        session.shop,
        z.string().min(1).max(100).parse(form.get("proposalId")),
        z.coerce.number().int().min(0).parse(form.get("revision")),
        decision,
        admin,
        form.get("sourceReviewed") === "yes",
      );
      return {
        message: `Individual review decision saved: ${result.status}. Nothing was applied to Shopify.`,
        error: null,
      };
    }
    if (intent === "apply" || intent === "undo") {
      const result = await (intent === "apply" ? applyProposal : undoProposal)(
        session.shop,
        z.string().min(1).max(100).parse(form.get("proposalId")),
        z.coerce.number().int().min(0).parse(form.get("revision")),
        admin,
      );
      return {
        message:
          result.status === "applied"
            ? "Approved value applied to Shopify. Original value saved for undo."
            : result.status === "undone"
              ? "Original Shopify value restored."
              : result.status.endsWith("rejected")
                ? "Shopify rejected the update. No success was recorded. Inspect the history before a fresh review."
                : "The Shopify outcome could not be verified. This proposal is locked. Inspect the saved operation and Shopify before any further update.",
        error: null,
      };
    }
    if (intent === "pause_engine") {
      const id = z.string().uuid().parse(form.get("runId"));
      const paused = await pauseCatalogReview(session.shop, id);
      return {
        message: paused.paused
          ? "Pause requested. Any current batch finishes and saves its results and AI usage before stopping."
          : "No active scan was paused.",
        error: null,
      };
    }
    if (intent === "resume_engine") {
      const id = z.string().uuid().parse(form.get("runId"));
      await queueRun(session.shop, CATALOG_REVIEW_TRIGGER, id);
      kickWorker();
      return {
        message: "Catalog scan queued to resume from the last saved batch.",
        error: null,
      };
    }
    if (
      intent === "generate" ||
      intent === "generate_engine" ||
      intent === "generate_engine_all"
    ) {
      if (form.get("vertical") !== "restaurant_equipment")
        throw new Error(
          "Choose the restaurant-equipment category before generating suggestions.",
        );
      const engine =
        intent === "generate_engine" || intent === "generate_engine_all";
      if (engine) {
        const mode = intent === "generate_engine_all" ? "all" : "first_50";
        await queueRun(session.shop, CATALOG_REVIEW_TRIGGER, undefined, {
          mode,
        });
        kickWorker();
        return {
          message:
            mode === "all"
              ? "Full-catalog scan queued. Batches of 50 products will continue automatically; pause anytime to manage cost."
              : "First-50 product scan queued. Drafts will appear when the batch finishes.",
          error: null,
        };
      } else {
        await createReview(session.shop, admin);
        return {
          message: "Review generated from current Shopify fields.",
          error: null,
        };
      }
    }
    if (intent === "bulk") {
      const result = await bulkApprove(
        session.shop,
        z.string().min(1).max(100).parse(form.get("runId")),
        admin,
        z.array(z.string().uuid()).min(1).max(50).parse(form.getAll("bulkProposalId")),
      );
      return {
        message: `${result.approved} source-supported proposals approved for review; ${result.stale} marked stale. Nothing was applied to Shopify.`,
        error: null,
      };
    }
    if (intent === "owner_fact") {
      const target = z
        .string()
        .min(1)
        .max(400)
        .parse(form.get("target"))
        .split("|");
      if (target.length !== 2)
        throw new Error("Choose the exact product or variant.");
      await addMerchantFact(
        session.shop,
        z.string().min(1).max(100).parse(form.get("runId")),
        target[0],
        target[1] || null,
        fieldSchema.parse(form.get("field")),
        z.string().min(1).max(30).parse(form.get("value")),
        form.get("attested") === "yes",
        admin,
      );
      return {
        message:
          "Merchant-supplied fact saved as a pending proposal for individual review. Nothing was applied to Shopify.",
        error: null,
      };
    }
    const result = await reviewProposal(
      session.shop,
      z.string().min(1).max(100).parse(form.get("proposalId")),
      z.coerce.number().int().min(0).parse(form.get("revision")),
      intent,
      admin,
      typeof form.get("value") === "string"
        ? String(form.get("value"))
        : undefined,
      form.get("attested") === "yes",
    );
    return {
      message:
        result.status === "stale"
          ? "The Shopify source changed. Generate a fresh review; approval was blocked."
          : `Decision saved: ${result.status}. Nothing was applied to Shopify.`,
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safe =
      /^(Catalog scan cannot be resumed|Another scan|Engine review|Engine drafts|Catalog writes|Shopify |Only approved|Only applied|Original Shopify|Creating a new field|Review expired|Write outcome|Proposal target|A changed value|Confirm that|Enter a positive|Electrical phase|Source changed|Choose the|This proposal changed|Resolve the source|Product is not|Variant is not|App is not|Review run not|Proposal not)/.test(
        message,
      );
    return {
      message: null,
      error: safe
        ? message
        : "The review action could not finish. Check the inputs, refresh and retry. A duplicate fact must be edited in its existing proposal.",
    };
  }
}
const label = (field: EngineReviewField) => engineReviewFields[field].label;
export default function CatalogReview() {
  const { job, catalogProductCount, run, loadError, writesEnabled, aiEnabled } =
    useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  const { revalidate, state } = useRevalidator();
  const scanRunning = job?.status === "queued" || job?.status === "running";
  useEffect(() => {
    if (!scanRunning) return;
    const timer = setInterval(() => {
      if (state === "idle") void revalidate();
    }, 3000);
    return () => clearInterval(timer);
  }, [scanRunning, state, revalidate]);
  const first50Estimate = estimateCatalogReviewAiUsage(
    "first_50",
    catalogProductCount,
    aiEnabled,
  );
  const allEstimate = estimateCatalogReviewAiUsage(
    "all",
    catalogProductCount,
    aiEnabled,
  );
  const unresolved = run
    ? (JSON.parse(run.unresolvedJson) as Unresolved<EngineReviewField>[])
    : [];
  const sources = run ? (JSON.parse(run.sourcesJson) as SourceProduct[]) : [];
  const [showAll, setShowAll] = useState(false);
  const [confidenceFilter, setConfidenceFilter] = useState("all");
  const ranked = rankedProposalRows(run?.proposals ?? []);
  const filtered = ranked.filter(
    (p) =>
      confidenceFilter === "all" ||
      (p.proposal.format === "v2" &&
        (p.proposal.detail.confidence ?? -1) >= 0.9),
  );
  const visible = showAll ? filtered : filtered.slice(0, 10);
  const proposals = ranked.flatMap(({ row, proposal }) =>
    proposal.format === "legacy" ? [{ ...row, detail: proposal.detail }] : [],
  );
  const eligible = proposals.filter(
    (p) =>
      p.status === "pending" &&
      p.detail.eligible &&
      p.detail.evidence.source !== "merchant",
  ).length;
  return (
    <s-page heading="AgentProof"><MerchantWorkspace active="review" title="Turn findings into better information." description="Review proposed changes, compare the source and decide what belongs in your store.">
      <div className="workspace-stats" aria-label="Saved review summary">
        <div><strong>{run?.proposalCounts.total ?? 0}</strong><span>Saved proposals</span></div>
        <div><strong>{unresolved.length}</strong><span>Source gaps</span></div>
        <div><strong>{run?.proposalCounts.approved ?? 0}</strong><span>Approved for review</span></div>
      </div>
      <WorkspaceNotice heading="Review first. Apply separately.">
        Approval saves a decision only. Applying is a separate action for an
        existing field, with its original value saved for undo. New field
        creation is blocked.
        {writesEnabled
          ? " Development writes are configured; Shopify write permission is checked before each action."
          : " Store writes are disabled. Shopify permissions have not been expanded."}
        Undo is available for 30 days and will not overwrite a later merchant
        change.
      </WorkspaceNotice>
      {loadError && <p role="alert">{loadError}</p>}
      <WorkspacePanel heading="Generate evidence-backed suggestions">
        <p>
          Both scans check voltage, electrical phase and heat output. Values
          come only from explicit store descriptions or named variant options.
          It does not verify certifications or the full vertical schema.
        </p>
        <Form method="post">
          <label htmlFor="review-vertical">Category </label>
          <select id="review-vertical" name="vertical" required defaultValue="">
            <option value="" disabled>
              Choose a category
            </option>
            <option value="restaurant_equipment">Restaurant equipment</option>
          </select>{" "}
          <button
            name="intent"
            value="generate_engine"
            disabled={busy || scanRunning}
          >
            Scan first 50 products
          </button>{" "}
          <button
            name="intent"
            value="generate_engine_all"
            disabled={busy || scanRunning}
          >
            Scan all products
          </button>{" "}
          <button name="intent" value="generate" disabled={busy || scanRunning}>
            Quick legacy review (first 50, no AI)
          </button>
          <p>
            <strong>Scan first 50 products</strong> runs one{" "}
            {CATALOG_BATCH_LIMIT}-product batch.{" "}
            <strong>Scan all products</strong> automatically continues in{" "}
            {CATALOG_BATCH_LIMIT}-product batches across your catalog and
            includes amperage and wattage for individual review. You can pause
            and resume between batches. Pause lets the current batch finish so
            paid requests are saved and are not repeated on resume.
          </p>
          <p>
            {aiEnabled ? (
              <>
                Estimated AI usage: up to {CATALOG_AI_PRODUCT_LIMIT} eligible
                products per {CATALOG_BATCH_LIMIT}-product batch (max $
                {CATALOG_AI_MAX_COST_PER_PRODUCT_USD.toFixed(2)}/product; up to $
                {(first50Estimate.maxEstimatedCostUsd ?? 0).toFixed(2)} for
                first 50
                {allEstimate.estimatedBatches !== null &&
                allEstimate.maxAiProducts !== null &&
                allEstimate.maxEstimatedCostUsd !== null
                  ? `; ~${allEstimate.estimatedBatches} batches, up to ${allEstimate.maxAiProducts} AI checks and $${allEstimate.maxEstimatedCostUsd.toFixed(2)} max across ${catalogProductCount?.toLocaleString()} products`
                  : " when scanning all products; run a Catalog coverage check first for a catalog-wide estimate"}
                ). Drafts require independent source checks and individual
                approval.
              </>
            ) : (
              "Estimated AI usage: $0.00 (AI description checks are disabled for this store; deterministic spec extraction runs at no AI cost)."
            )}
          </p>
        </Form>
        <p>
          <Link to="/app/catalog-scan">Catalog coverage check</Link> ·{" "}
          <Link to="/app/agent-qa">Policy and buyer tests</Link>
        </p>
        {busy && (
          <p role="status">
            Reading current sources and saving review changes…
          </p>
        )}
        {job && (
          <p role="status">
            Latest queued scan ({job.mode === "all" ? "All products" : "First 50 products"}):{" "}
            {job.status}. {job.productsScanned.toLocaleString()}
            {job.mode === "all" && catalogProductCount !== null
              ? ` of ~${catalogProductCount.toLocaleString()}`
              : ""}{" "}
            products checked across {job.batchesCompleted}{" "}
            {job.batchesCompleted === 1 ? "batch" : "batches"} ({job.drafts}{" "}
            drafts saved). {job.error}
          </p>
        )}
        {job && (job.ai || aiEnabled) && (
          <p role="status">
            AI usage so far: {job.ai?.completed ?? 0} of{" "}
            {job.ai?.attempted ?? 0} product requests completed,{" "}
            {job.ai?.supportedDrafts ?? 0} drafts independently verified.
            Estimated cost: ${(job.ai?.estimatedCostUsd ?? 0).toFixed(6)}.
            {job.ai?.failed &&
              " AI stopped after a request failed. Deterministic catalog checks continue."}
            {job.ai?.overBudget &&
              " AI stopped after a product exceeded the cost target."}
          </p>
        )}
        {(scanRunning || job?.status === "paused") && (
          job?.mode === "all" && catalogProductCount === null ? (
            scanRunning ? (
              <progress aria-label="Products checked in full-catalog scan" />
            ) : null
          ) : (
            <progress
              aria-label="Products checked toward the scan target"
              max={
                job?.mode === "all" && catalogProductCount !== null
                  ? Math.max(catalogProductCount, job.productsScanned)
                  : CATALOG_BATCH_LIMIT
              }
              value={
                job?.mode === "all" && catalogProductCount !== null
                  ? job.productsScanned
                  : Math.min(job?.productsScanned ?? 0, CATALOG_BATCH_LIMIT)
              }
            />
          )
        )}
        {job && (scanRunning || ((job.status === "paused" || job.status === "error") && job.canResume)) && (
          <Form method="post">
            <input type="hidden" name="runId" value={job.id} />
            {scanRunning ? (
              <button name="intent" value="pause_engine" disabled={busy || job.pauseRequested}>
                {job.pauseRequested ? "Pausing after current batch…" : "Pause scan"}
              </button>
            ) : (
              <button name="intent" value="resume_engine" disabled={busy}>
                Resume scan
              </button>
            )}
          </Form>
        )}
        {result?.message && <p role="status">{result.message}</p>}
        {result?.error && <p role="alert">{result.error}</p>}
      </WorkspacePanel>
      {run && (
        <>
          <WorkspacePanel heading="Saved review">
            <p>
              {job && job.reviewId === run.id && job.productsScanned > sources.length
                ? `${job.productsScanned.toLocaleString()} products scanned across ${job.batchesCompleted} batches`
                : `${sources.length} products sampled`}
              . {run.proposalCounts.total} proposals.{" "}
              {run.proposalCounts.approved} approved for review.{" "}
              {unresolved.length} source gaps. Saved{" "}
              {new Date(run.createdAt).toLocaleString()}.
            </p>
            <p>
              At most ten variants per product. More products:{" "}
              {run.moreProducts ? "yes; not assessed" : "no"}. Source gaps
              describe the original scan and remain in its history after you
              supply a fact.
              {job &&
                job.reviewId === run.id &&
                job.productsScanned > sources.length &&
                ` Missing-fact selector below includes the first ${sources.length} sampled products.`}
            </p>
            <p>
              Bulk approval includes only pending proposals with exact source
              evidence and a compatible existing field type. Merchant-supplied
              edits need individual review. This is not a calibrated confidence
              score.
            </p>
            <Form method="post">
              <input type="hidden" name="intent" value="bulk" />
              <input type="hidden" name="runId" value={run.id} />
              {proposals.filter(p => p.status === "pending" && p.detail.eligible && p.detail.evidence.source !== "merchant").map(p => (
                <input key={p.id} type="hidden" name="bulkProposalId" value={p.id} />
              ))}
              <button disabled={busy || eligible === 0}>
                Approve {eligible} source-supported proposals on this page
              </button>
            </Form>
          </WorkspacePanel>
          <WorkspacePanel heading="Suggested changes">
            <p>
              Showing {visible.length} of {filtered.length} matching proposals on this page
              ({run.proposalCounts.total} saved in total). Each page loads at most 50 proposals.
              Reported impact first, then engine confidence within this page. Older proposals
              have no impact or confidence estimate.
            </p>
            <nav aria-label="Review proposal pages">
              {run.proposalPage.after && <Link to={`?review=${encodeURIComponent(run.id)}`}>First page</Link>}{" "}
              {run.proposalPage.hasNextPage && run.proposalPage.nextCursor && (
                <Link to={`?review=${encodeURIComponent(run.id)}&after=${encodeURIComponent(run.proposalPage.nextCursor)}`}>Next 50 proposals →</Link>
              )}
            </nav>
            {scanRunning && <p>New proposals may appear while the scan runs. Return to the first page after completion for the final review.</p>}
            <label htmlFor="confidence-filter">Filter this page </label>
            <select
              id="confidence-filter"
              value={confidenceFilter}
              onChange={(e) => {
                setConfidenceFilter(e.target.value);
                setShowAll(false);
              }}
            >
              <option value="all">All proposals</option>
              <option value="high">
                Engine confidence at least 90% (display only)
              </option>
            </select>{" "}
            {filtered.length > 10 && (
              <button type="button" onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show top 10" : `Show all ${filtered.length}`}
              </button>
            )}
            <p>
              The display filter does not change bulk-approval eligibility.
              Engine drafts stay review-only, including high-confidence drafts.
            </p>
            {!ranked.length && (
              <p>
                No unambiguous technical specifications were found. No values
                were invented. You may skip the missing-fact form.
              </p>
            )}
            {visible.map(({ row, proposal }) => {
              if (proposal.format === "invalid")
                return (
                  <p key={row.id} role="alert">
                    This saved proposal has an unsupported or invalid format. It
                    cannot be approved or applied.
                  </p>
                );
              if (proposal.format === "v2") {
                const t = proposal.detail.target;
                const supported =
                  t.kind !== "metafield" ||
                  Object.values(engineReviewFields).some(
                    (f) =>
                      t.namespace === "agent_ready" &&
                      t.key === f.key &&
                      t.type === f.type,
                  );
                const editable = [
                  "engine_draft",
                  "review_approved",
                  "review_rejected",
                ].includes(row.status);
                return (
                  <EngineProposalCard
                    key={row.id}
                    proposal={proposal.detail}
                    status={row.status}
                    reviewControls={
                      <>
                        {!supported && (
                          <p>
                            This category field has no registered validator. It
                            can be rejected or kept as a draft.
                          </p>
                        )}
                        <Form method="post">
                          <input
                            type="hidden"
                            name="proposalId"
                            value={row.id}
                          />
                          <input
                            type="hidden"
                            name="revision"
                            value={row.revision}
                          />
                          <p>
                            <label>
                              <input
                                type="checkbox"
                                name="sourceReviewed"
                                value="yes"
                              />{" "}
                              I reviewed the entire proposed change against an
                              authoritative source for this exact product or
                              variant, including any barcode. The displayed
                              quote and confidence alone are not proof.
                            </label>
                          </p>
                          <button
                            name="intent"
                            value="engine_approve"
                            disabled={
                              busy ||
                              !supported ||
                              row.status !== "engine_draft"
                            }
                          >
                            Approve individual review
                          </button>{" "}
                          <button
                            name="intent"
                            value="engine_reject"
                            disabled={busy || !editable}
                          >
                            Reject draft
                          </button>{" "}
                          <button
                            name="intent"
                            value="engine_reset"
                            disabled={
                              busy || !editable || row.status === "engine_draft"
                            }
                          >
                            Return to draft
                          </button>
                        </Form>
                        <details>
                          <summary>
                            Review history ({row.events.length})
                          </summary>
                          {row.events.length ? (
                            <ol>
                              {row.events.map((e) => (
                                <li key={e.id}>
                                  {e.action} ·{" "}
                                  {new Date(e.createdAt).toLocaleString()}
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p>No decisions yet.</p>
                          )}
                        </details>
                      </>
                    }
                  />
                );
              }
              const p = { ...row, detail: proposal.detail };
              return (
                <article
                  key={p.id}
                  style={{
                    border: "1px solid #ddd",
                    borderRadius: 8,
                    padding: 16,
                    marginBottom: 16,
                  }}
                >
                  <h3>
                    {p.detail.productTitle}
                    {p.detail.variantTitle ? ` / ${p.detail.variantTitle}` : ""}
                    : {label(p.detail.field)}
                  </h3>
                  <p>
                    Target: {p.detail.variantId ? "Variant" : "Product"} ·{" "}
                    {p.detail.namespace}.{p.detail.key} · {p.detail.type}
                  </p>
                  <p>
                    <strong>Before:</strong>{" "}
                    {p.detail.expectedBefore ?? "Not set"} →{" "}
                    <strong>Proposed:</strong> {p.detail.proposedValue}
                  </p>
                  <p>
                    <strong>Evidence ({p.detail.evidence.source}):</strong> “
                    {p.detail.evidence.quote}” in {p.detail.evidence.field}
                  </p>
                  <p>
                    {p.detail.reason} <strong>Status: {p.status}</strong>
                  </p>
                  <ProposalScores />
                  <Form method="post">
                    <input type="hidden" name="proposalId" value={p.id} />
                    <input type="hidden" name="revision" value={p.revision} />
                    <button
                      name="intent"
                      value="approve"
                      disabled={
                        busy || !p.detail.eligible || p.status !== "pending"
                      }
                    >
                      Approve for review
                    </button>{" "}
                    <button
                      name="intent"
                      value="reject"
                      disabled={
                        busy ||
                        ![
                          "pending",
                          "approved",
                          "rejected",
                          "stale",
                          "needs_review",
                        ].includes(p.status)
                      }
                    >
                      Reject
                    </button>{" "}
                    <button
                      name="intent"
                      value="reset"
                      disabled={
                        busy ||
                        ![
                          "pending",
                          "approved",
                          "rejected",
                          "stale",
                          "needs_review",
                        ].includes(p.status)
                      }
                    >
                      Return to pending
                    </button>
                  </Form>
                  <Form method="post">
                    <input type="hidden" name="proposalId" value={p.id} />
                    <input type="hidden" name="revision" value={p.revision} />
                    <button
                      name="intent"
                      value="apply"
                      disabled={
                        busy ||
                        !writesEnabled ||
                        p.status !== "approved" ||
                        p.detail.expectedBefore === null
                      }
                    >
                      Apply approved value to Shopify
                    </button>{" "}
                    <button
                      name="intent"
                      value="undo"
                      disabled={
                        busy || !writesEnabled || p.status !== "applied"
                      }
                    >
                      Undo Shopify update
                    </button>
                  </Form>
                  {p.detail.expectedBefore === null && (
                    <p>
                      New field: saved for review only. Safe undo of field
                      creation is not supported yet.
                    </p>
                  )}
                  {["applying", "undoing", "write_uncertain"].includes(
                    p.status,
                  ) && (
                    <p role="alert">
                      This operation needs investigation before any retry. Check
                      Shopify and the saved history.
                    </p>
                  )}
                  <details>
                    <summary>Edit proposed value</summary>
                    <Form method="post">
                      <input type="hidden" name="intent" value="edit" />
                      <input type="hidden" name="proposalId" value={p.id} />
                      <input type="hidden" name="revision" value={p.revision} />
                      <label htmlFor={`value-${p.id}`}>
                        Value (numeric, without units){" "}
                      </label>
                      <input
                        id={`value-${p.id}`}
                        name="value"
                        defaultValue={p.detail.proposedValue}
                        maxLength={30}
                        required
                      />
                      <p>
                        <label>
                          <input type="checkbox" name="attested" value="yes" />{" "}
                          I confirm a changed value is a specification I
                          supplied and verified for this exact product or
                          variant.
                        </label>
                      </p>
                      <button
                        disabled={
                          busy ||
                          ![
                            "pending",
                            "approved",
                            "rejected",
                            "stale",
                            "needs_review",
                          ].includes(p.status)
                        }
                      >
                        Save edit for review
                      </button>
                    </Form>
                  </details>
                  <details>
                    <summary>Decision history ({p.events.length})</summary>
                    {p.events.length ? (
                      <ol>
                        {p.events.map((e) => (
                          <li key={e.id}>
                            {e.action} ·{" "}
                            {new Date(e.createdAt).toLocaleString()}
                            {(e.action.startsWith("apply_") ||
                              e.action.startsWith("undo_")) && (
                              <details>
                                <summary>Saved Shopify operation</summary>
                                <pre
                                  style={{
                                    whiteSpace: "pre-wrap",
                                    overflowWrap: "anywhere",
                                  }}
                                >
                                  {JSON.stringify(
                                    {
                                      before: JSON.parse(e.beforeJson),
                                      after: JSON.parse(e.afterJson),
                                    },
                                    null,
                                    2,
                                  )}
                                </pre>
                              </details>
                            )}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p>No decisions yet.</p>
                    )}
                  </details>
                </article>
              );
            })}
          </WorkspacePanel>
          <WorkspacePanel heading="Missing facts (optional)">
            <p>
              Skip this form when you do not know a value. Supply a fact only
              from a source you have verified. It will be labelled
              merchant-supplied, not independently verified by the app.
            </p>
            <details>
              <summary>
                Review original source gaps ({unresolved.length})
              </summary>
              <ul>
                {unresolved.slice(0, 10).map((u, i) => (
                  <li key={i}>
                    {u.title}: {label(u.field)}. {u.reason}
                  </li>
                ))}
              </ul>
              {unresolved.length > 10 && (
                <p>Showing the first ten original gaps.</p>
              )}
            </details>
            {!!sources.length && (
              <Form method="post">
                <input type="hidden" name="intent" value="owner_fact" />
                <input type="hidden" name="runId" value={run.id} />
                <p>
                  <label htmlFor="fact-target">Product or exact variant </label>
                  <select
                    id="fact-target"
                    name="target"
                    required
                    defaultValue=""
                  >
                    <option value="" disabled>
                      Choose a target
                    </option>
                    {sources.flatMap((s) => [
                      ...(s.variants.length === 1 && !s.moreVariants
                        ? [
                            <option key={s.id} value={`${s.id}|`}>
                              {s.title} (product)
                            </option>,
                          ]
                        : []),
                      ...s.variants.map((v) => (
                        <option key={v.id} value={`${s.id}|${v.id}`}>
                          {s.title} / {v.title}
                        </option>
                      )),
                    ])}
                  </select>
                </p>
                <p>
                  <label htmlFor="fact-field">Specification </label>
                  <select id="fact-field" name="field">
                    {(Object.keys(fields) as SpecField[]).map((f) => (
                      <option key={f} value={f}>
                        {label(f)}
                      </option>
                    ))}
                  </select>
                </p>
                <p>
                  <label htmlFor="fact-value">Verified numeric value </label>
                  <input id="fact-value" name="value" required maxLength={30} />
                </p>
                <p>
                  <label>
                    <input
                      name="attested"
                      value="yes"
                      type="checkbox"
                      required
                    />{" "}
                    I verified this fact for the selected product or variant.
                  </label>
                </p>
                <button disabled={busy}>Save merchant fact for review</button>
              </Form>
            )}
          </WorkspacePanel>
        </>
      )}
    </MerchantWorkspace></s-page>
  );
}
export const headers: HeadersFunction = (args) => boundary.headers(args);
