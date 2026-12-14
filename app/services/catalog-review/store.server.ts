import { engineReviewFields, type EngineReviewField } from "./contract";
import db from "../../db.server";
import { parseSavedProposal, proposalTargetKey } from "./proposal-contract";
import { adaptUnifiedSuggestion } from "./engine-adapter.server";
import { settingsFor } from "../qa/store.server";
import {
  buildSuggestions,
  buildSuggestionsForFields,
  sourceFingerprint,
  validateMerchantValue,
  fields,
  type Suggestion,
  type SourceProduct,
  type SpecField,
} from "./engine";
import { readSuggestionSources, type ReviewReader } from "./reader.server";
const key = (
  p: Pick<Suggestion<EngineReviewField>, "productId" | "variantId" | "field">,
) => `${p.productId}/${p.variantId ?? "product"}/${p.field}`;
export async function prepareReview(
  shop: string,
  admin: ReviewReader,
  format: "legacy" | "engine" = "legacy",
) {
  const source = await readSuggestionSources(
    admin,
    shop,
    undefined,
    format === "engine",
  );
  return prepareReviewFromSources(shop, source, format);
}
export function prepareReviewFromSources(
  shop: string,
  source: { products: SourceProduct[]; budget: unknown; moreProducts: boolean },
  format: "legacy" | "engine",
  aiQuotes?: ReadonlyMap<string, string>,
) {
  const result =
    format === "engine"
      ? buildSuggestionsForFields(
          source.products,
          Object.keys(engineReviewFields) as EngineReviewField[],
        )
      : buildSuggestions(source.products);
  const proposals = result.proposals.map((suggestion) => {
    if (format === "legacy") {
      return {
        targetKey: key(suggestion),
        proposalJson: JSON.stringify(suggestion),
        status: suggestion.eligible ? "pending" : "needs_review",
      };
    }

    // The extractor and saved drafts share the same in-process source snapshot.
    const aiQuote = suggestion.variantId === null
      ? aiQuotes?.get(`${suggestion.productId}/${suggestion.key}`)
      : undefined;
    const { proposal } = adaptUnifiedSuggestion({
      ...suggestion,
      field: suggestion.key,
      reason: aiQuote
        ? "AI proposed this value and the catalog check independently verified it. Confirm the evidence before approving."
        : suggestion.reason,
      evidence: {
        ...suggestion.evidence,
        quote: aiQuote ?? suggestion.evidence.quote,
        field:
          suggestion.evidence.source === "variant_option"
            ? suggestion.evidence.field.slice(
                `variants/${suggestion.variantId}/selectedOptions/`.length,
              )
            : suggestion.evidence.field,
        source:
          suggestion.evidence.source === "store_description"
            ? "description"
            : suggestion.evidence.source,
      },
    });
    return {
      targetKey: proposalTargetKey(proposal),
      proposalJson: JSON.stringify(proposal),
      status: "engine_draft",
    };
  });
  return {
    shop,
    ...(format === "engine"
      ? { schemaVersion: "catalog-review-v2-drafts" }
      : {}),
    sourcesJson: JSON.stringify(source.products),
    unresolvedJson: JSON.stringify(result.unresolved),
    budgetJson: JSON.stringify(source.budget),
    moreProducts: source.moreProducts,
    proposals: { create: proposals },
  };
}
export async function createReview(
  shop: string,
  admin: ReviewReader,
  format: "legacy" | "engine" = "legacy",
) {
  await settingsFor(shop);
  const data = await prepareReview(shop, admin, format);
  return db.$transaction(async (tx) => {
    const settings = await tx.qASettings.findUnique({ where: { shop } });
    if (!settings?.installed) throw new Error("App is not installed.");
    return tx.catalogReviewRun.create({ data });
  });
}
export const REVIEW_PAGE_SIZE = 50;
export async function loadReview(shop: string, runId?: string, page: { after?: string } = {}) {
  await db.catalogReviewRun.deleteMany({
    where: {
      shop,
      createdAt: { lt: new Date(Date.now() - 30 * 86400000) },
      proposals: {
        none: { status: { in: ["applying", "undoing", "write_uncertain"] } },
      },
    },
  });
  const run = await db.catalogReviewRun.findFirst({
    where: { shop, ...(runId ? { id: runId } : {}) },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { proposals: true } },
    },
  });
  if (!run) return null;
  const cursor = page.after ? await db.catalogProposal.findFirst({
    where: { id: page.after.slice(0, 150), runId: run.id },
    select: { targetKey: true },
  }) : null;
  if (page.after && !cursor) throw new Error("Review page cursor is not available for this review.");
  const [proposals, approved] = await Promise.all([
    db.catalogProposal.findMany({
      where: {
        runId: run.id,
        ...(cursor ? { targetKey: { gt: cursor.targetKey } } : {}),
      },
      take: REVIEW_PAGE_SIZE + 1,
      // This immutable key already has a compound unique index with runId.
      // Approval edits cannot move a proposal between pages.
      orderBy: { targetKey: "asc" },
      include: { events: { orderBy: { createdAt: "asc" } } },
    }),
    db.catalogProposal.count({
      where: { runId: run.id, status: { in: ["approved", "review_approved"] } },
    }),
  ]);
  const rows = proposals.slice(0, REVIEW_PAGE_SIZE);
  return {
    ...run,
    proposals: rows,
    proposalCounts: { total: run._count.proposals, approved },
    proposalPage: {
      after: page.after ?? null,
      hasNextPage: proposals.length > REVIEW_PAGE_SIZE,
      nextCursor: rows.at(-1)?.id ?? null,
    },
  };
}
export async function reviewProposal(
  shop: string,
  proposalId: string,
  revision: number,
  intent: "approve" | "reject" | "reset" | "edit",
  admin: ReviewReader,
  value?: string,
  attested = false,
) {
  const row = await db.catalogProposal.findFirst({
    where: { id: proposalId, run: { shop } },
  });
  if (!row) throw new Error("Proposal not found.");
  const parsed = parseSavedProposal(row.proposalJson);
  if (parsed.format !== "legacy")
    throw new Error(
      "Engine drafts are review-only. Their validation and write adapters are not connected.",
    );
  const original = parsed.detail;
  const current = await readSuggestionSources(admin, shop, [
    original.productId,
  ]);
  const stale =
    sourceFingerprint(current.products[0]) !== original.snapshotHash;
  return db.$transaction(async (tx) => {
    const settings = await tx.qASettings.findUnique({ where: { shop } });
    if (!settings?.installed) throw new Error("App is not installed.");
    const old = await tx.catalogProposal.findFirst({
      where: { id: proposalId, revision, run: { shop } },
    });
    if (!old)
      throw new Error("This proposal changed. Refresh before reviewing it.");
    if (
      !["pending", "approved", "rejected", "stale", "needs_review"].includes(
        old.status,
      )
    )
      throw new Error(
        "This proposal is locked after a write operation. Inspect its history before continuing.",
      );
    let next = JSON.parse(old.proposalJson) as Suggestion;
    let status = stale
      ? "stale"
      : intent === "approve"
        ? "approved"
        : intent === "reject"
          ? "rejected"
          : "pending";
    if (!stale) {
      if (
        intent === "approve" &&
        (!next.eligible || !["pending", "approved"].includes(old.status))
      )
        throw new Error(
          "Resolve the source or definition issue before approval.",
        );
      if (intent === "edit") {
        if (value === undefined)
          throw new Error("Enter the replacement value.");
        const normalized = validateMerchantValue(next.field, value);
        if (normalized !== next.proposedValue) {
          if (!attested)
            throw new Error(
              "A changed value needs your explicit confirmation as a merchant-supplied fact.",
            );
          next = {
            ...next,
            proposedValue: normalized,
            evidence: {
              source: "merchant",
              field: "review_form",
              quote: `Merchant supplied ${fields[next.field].label}: ${normalized}`,
            },
            reason:
              "Merchant-supplied value. Not independently verified; review before approval.",
          };
        }
      }
      if (!next.eligible) status = "needs_review";
    }
    const changed = await tx.catalogProposal.updateMany({
      where: { id: old.id, revision, run: { shop } },
      data: {
        proposalJson: JSON.stringify(next),
        status,
        revision: { increment: 1 },
      },
    });
    if (!changed.count)
      throw new Error("This proposal changed. Refresh before reviewing it.");
    await tx.catalogReviewEvent.create({
      data: {
        proposalId: old.id,
        action: stale ? "source_changed" : intent,
        beforeJson: JSON.stringify({
          status: old.status,
          proposal: JSON.parse(old.proposalJson),
        }),
        afterJson: JSON.stringify({ status, proposal: next }),
      },
    });
    return { status };
  });
}
export async function bulkApprove(
  shop: string,
  runId: string,
  admin: ReviewReader,
  proposalIds?: string[],
) {
  if (proposalIds && (!proposalIds.length || proposalIds.length > REVIEW_PAGE_SIZE))
    throw new Error("Select between 1 and 50 proposals on this page.");
  const run = await db.catalogReviewRun.findFirst({
    where: { id: runId, shop },
    select: { id: true, schemaVersion: true },
  });
  if (!run) throw new Error("Review run not found.");
  if (run.schemaVersion === "catalog-review-v2-drafts") return { approved: 0, stale: 0 };
  const proposals = await db.catalogProposal.findMany({
    where: { runId, status: "pending", ...(proposalIds ? { id: { in: proposalIds } } : {}) },
    // Legacy scans have at most 50 products and three fields. The route further
    // restricts approval to the IDs shown on the current page.
    take: proposalIds ? REVIEW_PAGE_SIZE : 150,
    orderBy: { targetKey: "asc" },
  });
  const candidates = proposals
    .filter(
      (p) =>
        p.status === "pending" &&
        parseSavedProposal(p.proposalJson).format === "legacy",
    )
    .map((row) => ({
      row,
      proposal: JSON.parse(row.proposalJson) as Suggestion,
    }))
    .filter(
      (p) => p.proposal.eligible && p.proposal.evidence.source !== "merchant",
    );
  if (!candidates.length) return { approved: 0, stale: 0 };
  const sources = await readSuggestionSources(admin, shop, [
    ...new Set(candidates.map((c) => c.proposal.productId)),
  ]);
  return db.$transaction(async (tx) => {
    const settings = await tx.qASettings.findUnique({ where: { shop } });
    if (!settings?.installed) throw new Error("App is not installed.");
    let approved = 0,
      stale = 0;
    for (const { row, proposal } of candidates) {
      const source = sources.products.find((p) => p.id === proposal.productId);
      const status =
        source && sourceFingerprint(source) === proposal.snapshotHash
          ? "approved"
          : "stale";
      const changed = await tx.catalogProposal.updateMany({
        where: { id: row.id, runId, revision: row.revision, status: "pending" },
        data: { status, revision: { increment: 1 } },
      });
      if (!changed.count)
        throw new Error("A proposal changed. Refresh before bulk approval.");
      await tx.catalogReviewEvent.create({
        data: {
          proposalId: row.id,
          action: status === "approved" ? "bulk_approve" : "source_changed",
          beforeJson: JSON.stringify({ status: row.status, proposal }),
          afterJson: JSON.stringify({ status, proposal }),
        },
      });
      status === "approved" ? approved++ : stale++;
    }
    return { approved, stale };
  });
}
export async function addMerchantFact(
  shop: string,
  runId: string,
  productId: string,
  variantId: string | null,
  field: SpecField,
  value: string,
  attested: boolean,
  admin: ReviewReader,
) {
  if (!attested)
    throw new Error(
      "Confirm that this is a verified specification supplied by you.",
    );
  const normalized = validateMerchantValue(field, value);
  const run = await db.catalogReviewRun.findFirst({
    where: { id: runId, shop },
  });
  if (!run) throw new Error("Review run not found.");
  const original = (JSON.parse(run.sourcesJson) as SourceProduct[]).find(
    (p) => p.id === productId,
  );
  if (!original) throw new Error("Product is not part of this scan.");
  const current = (await readSuggestionSources(admin, shop, [productId]))
    .products[0];
  if (sourceFingerprint(current) !== sourceFingerprint(original))
    throw new Error(
      "Source changed. Generate a new review before adding a fact.",
    );
  if (!variantId && (original.variants.length !== 1 || original.moreVariants))
    throw new Error(
      "Choose the exact variant; shared applicability has not been verified.",
    );
  const variant = variantId
    ? original.variants.find((v) => v.id === variantId)
    : null;
  if (variantId && !variant)
    throw new Error("Variant is not part of the source sample.");
  const definition = fields[field];
  const existing = (variant ? variant.metafields : original.metafields)[field];
  const proposal: Suggestion = {
    productId,
    productTitle: original.title,
    variantId,
    variantTitle: variant?.title ?? null,
    field,
    namespace: "agent_ready",
    key: definition.key,
    type: definition.type,
    expectedBefore: existing?.value ?? null,
    proposedValue: normalized,
    evidence: {
      source: "merchant",
      field: "missing_fact_form",
      quote: `Merchant supplied ${definition.label}: ${normalized}`,
    },
    snapshotHash: sourceFingerprint(original),
    eligible: !existing || existing.type === definition.type,
    reason:
      "Merchant-supplied value, not independently verified. Review individually.",
  };
  return db.$transaction(async (tx) => {
    const settings = await tx.qASettings.findUnique({ where: { shop } });
    if (!settings?.installed) throw new Error("App is not installed.");
    const created = await tx.catalogProposal.create({
      data: {
        runId,
        targetKey: key(proposal),
        proposalJson: JSON.stringify(proposal),
        status: proposal.eligible ? "pending" : "needs_review",
      },
    });
    await tx.catalogReviewEvent.create({
      data: {
        proposalId: created.id,
        action: "merchant_fact",
        beforeJson: "null",
        afterJson: JSON.stringify({ status: created.status, proposal }),
      },
    });
    return created;
  });
}
