import { z } from "zod";
import {
  UnifiedSuggestionSchema,
  FOODSERVICE_ATTRIBUTES,
} from "../../../engine/data/schema";
import { engineProposalSchema, type EngineProposal } from "./proposal-contract";
import { saveEngineDrafts } from "./drafts.server";
import type { ReviewReader } from "./reader.server";

// A bridge for Max's current constructor output, not a write or approval adapter.
// Never rebind an old engine snapshot to a new Shopify snapshot automatically.
export function adaptUnifiedSuggestion(input: unknown): {
  proposal: EngineProposal;
  warnings: string[];
} {
  const raw = z.record(z.string(), z.unknown()).parse(input);
  const p = UnifiedSuggestionSchema.parse(raw);
  let target: EngineProposal["target"];
  if (p.namespace === "core") {
    if (p.field !== p.key)
      throw new Error("Engine adapter: native field and key disagree.");
    if (p.field === "title" || p.field === "descriptionHtml")
      target = { kind: "product_field", field: p.field };
    else if (p.field === "barcode")
      target = { kind: "variant_field", field: "barcode" };
    else
      throw new Error(
        "Engine adapter: unsupported native field. Keep it outside this review batch.",
      );
  } else if (p.namespace === "agent_ready") {
    target = {
      kind: "metafield",
      owner: p.variantId ? "variant" : "product",
      namespace: p.namespace,
      key: p.key,
      type: p.type as Extract<
        EngineProposal["target"],
        { kind: "metafield" }
      >["type"],
    };
  } else throw new Error("Engine adapter: unsupported namespace.");
  const source =
    p.evidence.source === "description"
      ? "store_description"
      : p.evidence.source === "title"
        ? "store_title"
        : p.evidence.source === "specification_sheet"
          ? "manufacturer_document"
          : p.evidence.source === "merchant" ||
              p.evidence.source === "variant_option"
            ? p.evidence.source
            : null;
  if (!source)
    throw new Error(
      "Engine adapter: inferred facts or unqualified metafield evidence cannot be imported. Supply an explicit supported source.",
    );
  const warnings: string[] = [];
  const scores: Record<string, unknown> = {};
  for (const name of ["impact", "confidence"] as const) {
    const reason = raw[`${name}Reason`];
    if (
      raw[name] !== undefined &&
      typeof reason === "string" &&
      reason.trim()
    ) {
      scores[name] = raw[name];
      scores[`${name}Reason`] = reason;
    } else if (raw[name] !== undefined)
      warnings.push(
        `${name} was omitted: the engine supplied no explicit rationale. Constructor defaults are not calibrated evidence.`,
      );
  }
  const proposal = engineProposalSchema.parse({
    schemaVersion: "catalog-proposal-v2",
    productId: p.productId,
    productTitle: p.productTitle,
    variantId: p.variantId,
    variantTitle: p.variantTitle,
    target,
    label:
      target.kind === "metafield"
        ? (FOODSERVICE_ATTRIBUTES[p.key]?.label ?? p.key)
        : target.field === "descriptionHtml"
          ? "Product description"
          : target.field === "barcode"
            ? "Variant barcode"
            : "Product title",
    expectedBefore: p.expectedBefore,
    proposedValue: p.proposedValue,
    snapshotHash: p.snapshotHash,
    reason: p.reason,
    evidence: {
      source,
      location:
        source === "store_title"
          ? "title"
          : source === "store_description"
            ? "description"
            : p.evidence.field,
      quote: p.evidence.quote,
    },
    ...scores,
  });
  return { proposal, warnings };
}

export async function saveUnifiedEngineDrafts(
  shop: string,
  input: unknown,
  admin: ReviewReader,
) {
  const rows = z.array(z.unknown()).min(1).max(500).parse(input);
  const adapted = rows.map(adaptUnifiedSuggestion);
  const run = await saveEngineDrafts(
    shop,
    adapted.map((p) => p.proposal),
    admin,
  );
  return {
    run,
    warnings: adapted.flatMap((p, index) =>
      p.warnings.map((message) => ({ index, message })),
    ),
  };
}
