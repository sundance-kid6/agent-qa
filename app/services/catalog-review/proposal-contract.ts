import { z } from "zod";
import { fields } from "./contract";
import type { Suggestion } from "./engine";

const text = z.string().trim().min(1);
const productId = z.string().regex(/^gid:\/\/shopify\/Product\/\d+$/);
const variantId = z.string().regex(/^gid:\/\/shopify\/ProductVariant\/\d+$/);
const targetSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("product_field"),
      field: z.enum(["title", "descriptionHtml"]),
    })
    .strict(),
  z
    .object({ kind: z.literal("variant_field"), field: z.literal("barcode") })
    .strict(),
  z
    .object({
      kind: z.literal("metafield"),
      owner: z.enum(["product", "variant"]),
      namespace: z
        .string()
        .regex(/^[a-z][a-z0-9_]{2,254}$/)
        .refine((v) => !["core", "shopify"].includes(v)),
      key: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
      type: z.enum([
        "single_line_text_field",
        "multi_line_text_field",
        "number_decimal",
        "number_integer",
        "boolean",
        "list.single_line_text_field",
      ]),
    })
    .strict(),
]);
const scores = {
  impact: z.enum(["high", "medium", "low"]).optional(),
  impactReason: text.max(1000).optional(),
  confidence: z.number().min(0).max(1).optional(),
  confidenceReason: text.max(1000).optional(),
};
// Presentation of a typed engine draft does not authorize approval or writeback.
export const engineProposalSchema = z
  .object({
    schemaVersion: z.literal("catalog-proposal-v2"),
    productId,
    productTitle: text.max(500),
    variantId: variantId.nullable(),
    variantTitle: text.max(500).nullable(),
    target: targetSchema,
    label: text.max(120),
    expectedBefore: z.string().max(50000).nullable(),
    proposedValue: text.max(50000),
    evidence: z
      .object({
        source: z.enum([
          "store_description",
          "store_title",
          "variant_option",
          "merchant",
          "manufacturer_document",
        ]),
        location: text.max(1000),
        quote: text.max(10000),
      })
      .strict(),
    snapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
    reason: text.max(2000),
    ...scores,
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.target.kind === "metafield") {
      const { type } = p.target;
      const valid =
        type === "number_integer"
          ? /^-?\d+$/.test(p.proposedValue) &&
            Number.isFinite(Number(p.proposedValue))
          : type === "number_decimal"
            ? /^-?\d+(?:\.\d+)?$/.test(p.proposedValue) &&
              Number.isFinite(Number(p.proposedValue))
            : type === "boolean"
              ? ["true", "false"].includes(p.proposedValue)
              : type === "single_line_text_field"
                ? !/[\r\n]/.test(p.proposedValue)
                : type === "list.single_line_text_field"
                  ? (() => {
                      try {
                        const values: unknown = JSON.parse(p.proposedValue);
                        return (
                          Array.isArray(values) &&
                          values.length > 0 &&
                          values.every(
                            (v) =>
                              typeof v === "string" &&
                              v.trim().length > 0 &&
                              !/[\r\n]/.test(v),
                          )
                        );
                      } catch {
                        return false;
                      }
                    })()
                  : true;
      if (!valid)
        ctx.addIssue({
          code: "custom",
          path: ["proposedValue"],
          message: "Value does not match the declared metafield type.",
        });
    }
    const variantTarget =
      p.target.kind === "variant_field" ||
      (p.target.kind === "metafield" && p.target.owner === "variant");
    if (variantTarget !== (p.variantId !== null))
      ctx.addIssue({
        code: "custom",
        path: ["variantId"],
        message:
          "Choose the exact target owner. Product fields cannot have a variant owner.",
      });
    if ((p.variantId === null) !== (p.variantTitle === null))
      ctx.addIssue({
        code: "custom",
        path: ["variantTitle"],
        message: "Variant identity and title must agree.",
      });
    if (p.impact !== undefined && !p.impactReason)
      ctx.addIssue({
        code: "custom",
        path: ["impactReason"],
        message: "Explain the reported impact.",
      });
    if (p.confidence !== undefined && !p.confidenceReason)
      ctx.addIssue({
        code: "custom",
        path: ["confidenceReason"],
        message: "Explain the reported confidence.",
      });
  });
export type EngineProposal = z.infer<typeof engineProposalSchema>;
const legacySchema = z
  .object({
    productId: text,
    productTitle: text,
    variantId: text.nullable(),
    variantTitle: z.string().nullable(),
    field: z.enum(["voltage", "phase", "btu"]),
    namespace: z.literal("agent_ready"),
    key: text,
    type: text,
    expectedBefore: z.string().nullable(),
    proposedValue: text,
    evidence: z.object({
      source: z.enum(["store_description", "variant_option", "merchant"]),
      field: text,
      quote: text,
    }),
    snapshotHash: text,
    eligible: z.boolean(),
    reason: text,
  })
  .refine(
    (p) => p.key === fields[p.field].key && p.type === fields[p.field].type,
  );
export type SavedProposal =
  | { format: "v2"; detail: EngineProposal }
  | { format: "legacy"; detail: Suggestion }
  | { format: "invalid" };
export function parseSavedProposal(json: string): SavedProposal {
  try {
    const raw: unknown = JSON.parse(json);
    if (typeof raw !== "object" || raw === null) return { format: "invalid" };
    if ("schemaVersion" in raw) {
      const p = engineProposalSchema.safeParse(raw);
      return p.success
        ? { format: "v2", detail: p.data }
        : { format: "invalid" };
    }
    const p = legacySchema.safeParse(raw);
    return p.success
      ? { format: "legacy", detail: p.data }
      : { format: "invalid" };
  } catch {
    return { format: "invalid" };
  }
}
export function proposalTargetKey(p: EngineProposal) {
  const t = p.target;
  return JSON.stringify([
    p.productId,
    p.variantId,
    t.kind,
    t.kind === "metafield" ? [t.owner, t.namespace, t.key] : t.field,
  ]);
}
export function targetLabel(p: EngineProposal) {
  const t = p.target;
  return t.kind === "metafield"
    ? `${t.owner === "variant" ? "Variant" : "Product"} metafield: ${t.namespace}.${t.key} (${t.type})`
    : `${t.kind === "product_field" ? "Product details" : "Variant details"}: ${t.field}`;
}
export function rankedProposalRows<
  T extends { id: string; proposalJson: string },
>(rows: readonly T[]) {
  const priority = { high: 3, medium: 2, low: 1 };
  return rows
    .map((row) => ({ row, proposal: parseSavedProposal(row.proposalJson) }))
    .sort((a, b) => {
      const aScore = a.proposal.format === "v2" ? a.proposal.detail : undefined;
      const bScore = b.proposal.format === "v2" ? b.proposal.detail : undefined;
      const impact =
        (bScore?.impact ? priority[bScore.impact] : 0) -
        (aScore?.impact ? priority[aScore.impact] : 0);
      const confidence =
        (bScore?.confidence ?? -1) - (aScore?.confidence ?? -1);
      return (
        impact ||
        confidence ||
        (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0)
      );
    });
}
