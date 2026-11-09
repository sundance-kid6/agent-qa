import { z } from "zod";
import db from "../../db.server";
import { engineProposalSchema, proposalTargetKey } from "./proposal-contract";
import { sourceFingerprint } from "./engine";
import { readSuggestionSources, type ReviewReader } from "./reader.server";
import { settingsFor } from "../qa/store.server";

// Engine integration seam. Call only with the authenticated session shop/admin.
// Draft persistence is not fact validation or permission to approve/apply a target.
export async function saveEngineDrafts(
  shop: string,
  input: unknown,
  admin: ReviewReader,
) {
  const drafts = z.array(engineProposalSchema).min(1).max(500).parse(input);
  const ids = [...new Set(drafts.map((p) => p.productId))];
  if (ids.length > 50)
    throw new Error("Choose at most 50 products per draft batch.");
  const keys = drafts.map(proposalTargetKey);
  if (new Set(keys).size !== keys.length)
    throw new Error("Duplicate draft targets must be resolved by the engine.");
  await settingsFor(shop);
  const source = await readSuggestionSources(admin, shop, ids);
  const verified = drafts.map((p) => {
    const product = source.products.find((s) => s.id === p.productId);
    if (!product || sourceFingerprint(product) !== p.snapshotHash)
      throw new Error("Source changed. Regenerate the engine drafts.");
    const variant = p.variantId
      ? product.variants.find((v) => v.id === p.variantId)
      : null;
    if (p.variantId && !variant)
      throw new Error("Variant is not part of the source sample.");
    if (
      p.evidence.source === "store_description" &&
      (p.evidence.location !== "description" ||
        !product.description.includes(p.evidence.quote))
    )
      throw new Error("Draft evidence does not match the current description.");
    if (
      p.evidence.source === "variant_option" &&
      (!variant ||
        !variant.selectedOptions.some(
          (o) =>
            o.name === p.evidence.location &&
            o.value.includes(p.evidence.quote),
        ))
    )
      throw new Error(
        "Draft evidence does not match the selected variant option.",
      );
    if (
      p.target.kind === "product_field" &&
      p.target.field === "title" &&
      p.expectedBefore !== product.title
    )
      throw new Error(
        "Draft title baseline does not match the current product.",
      );
    if (
      p.evidence.source === "store_title" &&
      (p.evidence.location !== "title" ||
        !product.title.includes(p.evidence.quote))
    )
      throw new Error(
        "Engine review: source quote does not match the current title.",
      );
    return {
      ...p,
      productTitle: product.title,
      variantTitle: variant?.title ?? null,
    };
  });
  return db.$transaction(async (tx) => {
    const settings = await tx.qASettings.findUnique({ where: { shop } });
    if (!settings?.installed) throw new Error("App is not installed.");
    return tx.catalogReviewRun.create({
      data: {
        shop,
        schemaVersion: "catalog-review-v2-drafts",
        sourcesJson: JSON.stringify(source.products),
        unresolvedJson: "[]",
        budgetJson: JSON.stringify(source.budget),
        moreProducts: source.moreProducts,
        proposals: {
          create: verified.map((p) => ({
            targetKey: proposalTargetKey(p),
            proposalJson: JSON.stringify(p),
            status: "engine_draft",
          })),
        },
      },
    });
  });
}
