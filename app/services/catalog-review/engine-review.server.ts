import { z } from "zod";
import db from "../../db.server";
import { engineReviewFields } from "./contract";
import {
  buildSuggestionsForFields,
  sourceFingerprint,
  validateMerchantValue,
} from "./engine";
import { parseSavedProposal, type EngineProposal } from "./proposal-contract";
import { readSuggestionSources, type ReviewReader } from "./reader.server";

function validGtin(value: string) {
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value) || /^0+$/.test(value))
    return false;
  const digits = [...value].map(Number);
  const check = digits.pop();
  const total = digits
    .reverse()
    .reduce((sum, digit, i) => sum + digit * (i % 2 === 0 ? 3 : 1), 0);
  return check === (10 - (total % 10)) % 10;
}
function validateNativeContent(p: EngineProposal) {
  if (p.target.kind === "product_field") {
    if (
      p.target.field === "title" &&
      (p.proposedValue.length > 255 ||
        /[<>\u0000-\u001f]/.test(p.proposedValue))
    )
      throw new Error(
        "Engine review: title must be plain text, at most 255 characters.",
      );
    // This first review adapter supports text/basic tags without attributes only.
    if (
      p.target.field === "descriptionHtml" &&
      /[<>]/.test(
        p.proposedValue.replace(
          /<\/?(?:p|strong|em|ul|ol|li)>|<br\s*\/?>/gi,
          "",
        ),
      )
    )
      throw new Error(
        "Engine review: unsupported description markup. Use basic text, paragraphs, emphasis or lists without attributes.",
      );
  }
  if (p.target.kind === "variant_field") {
    if (!validGtin(p.proposedValue))
      throw new Error(
        "Engine review: this barcode adapter requires a valid GTIN check digit and supported GTIN length.",
      );
    const escaped = p.proposedValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      !new RegExp(`(?<![0-9A-Za-z])${escaped}(?![0-9A-Za-z])`).test(
        p.evidence.quote,
      )
    )
      throw new Error(
        "Engine review: the exact proposed GTIN must appear in the supplied source evidence.",
      );
  }
}
async function approvalChecks(
  shop: string,
  p: EngineProposal,
  admin: ReviewReader,
) {
  const product = (await readSuggestionSources(admin, shop, [p.productId]))
    .products[0];
  if (sourceFingerprint(product) !== p.snapshotHash)
    throw new Error("Source changed. Regenerate the draft before approval.");
  const variant = p.variantId
    ? product.variants.find((v) => v.id === p.variantId)
    : null;
  if (p.variantId && !variant)
    throw new Error(
      "Engine review: variant owner is outside the source sample.",
    );
  if (
    p.evidence.source === "store_description" &&
    (p.evidence.location !== "description" ||
      !product.description.includes(p.evidence.quote))
  )
    throw new Error(
      "Engine review: source quote no longer matches the description.",
    );
  if (
    p.evidence.source === "variant_option" &&
    (!variant ||
      !variant.selectedOptions.some(
        (o) =>
          o.name === p.evidence.location && o.value.includes(p.evidence.quote),
      ))
  )
    throw new Error(
      "Engine review: source quote no longer matches the variant option.",
    );
  if (
    p.evidence.source === "store_title" &&
    (p.evidence.location !== "title" ||
      !product.title.includes(p.evidence.quote))
  )
    throw new Error(
      "Engine review: source quote does not match the current title.",
    );
  validateNativeContent(p);
  const t = p.target;
  if (t.kind === "metafield") {
    const registered = Object.entries(engineReviewFields).find(
      ([, f]) =>
        t.namespace === "agent_ready" && t.key === f.key && t.type === f.type,
    );
    if (!registered)
      throw new Error(
        "Engine review: this metafield has no registered category validator. Keep it as a draft.",
      );
    const field = registered[0] as keyof typeof engineReviewFields;
    if (validateMerchantValue(field, p.proposedValue) !== p.proposedValue)
      throw new Error("Engine review: specification value is not canonical.");
    if (
      (field === "amperage" || field === "wattage") &&
      !["store_description", "variant_option"].includes(p.evidence.source)
    )
      throw new Error(
        "Engine review: electrical ratings require a store description or exact variant option.",
      );
    if (
      ["store_description", "variant_option"].includes(p.evidence.source) &&
      !buildSuggestionsForFields([product], [field]).proposals.some(
        (s) =>
          s.field === field &&
          s.variantId === p.variantId &&
          s.proposedValue === p.proposedValue &&
          ((field !== "amperage" && field !== "wattage") ||
            s.evidence.quote === p.evidence.quote),
      )
    )
      throw new Error(
        "Engine review: proposed specification is not supported by the selected source and owner.",
      );
  }
  const ownerType = p.variantId ? "ProductVariant" : "Product";
  const selection =
    t.kind === "metafield"
      ? "target:metafield(namespace:$namespace,key:$key){value type}"
      : t.kind === "product_field"
        ? t.field
        : "barcodes(first:20){nodes{value type} pageInfo{hasNextPage}}";
  const response = await admin.graphql(
    `query EngineReviewTarget($id:ID!${t.kind === "metafield" ? ",$namespace:String!,$key:String!" : ""}){shop{myshopifyDomain} node(id:$id){id __typename ... on ${ownerType}{${p.variantId ? "product{id}" : ""} ${selection}}}}`,
    {
      variables: {
        id: p.variantId ?? p.productId,
        ...(t.kind === "metafield"
          ? { namespace: t.namespace, key: t.key }
          : {}),
      },
    },
  );
  if (!response.ok)
    throw new Error("Engine review: current target could not be read.");
  const raw = z
    .object({
      errors: z.array(z.unknown()).optional(),
      data: z.object({
        shop: z.object({ myshopifyDomain: z.string() }),
        node: z
          .object({
            id: z.string(),
            __typename: z.string(),
            product: z.object({ id: z.string() }).optional(),
          })
          .passthrough(),
      }),
      extensions: z.object({ cost: z.unknown().optional() }).optional(),
    })
    .parse(await response.json());
  if (raw.errors?.length)
    throw new Error("Engine review: target response is incomplete.");
  if (raw.data.shop.myshopifyDomain !== shop)
    throw new Error("Engine review: target belongs to another store.");
  const node = raw.data.node;
  if (
    node.id !== (p.variantId ?? p.productId) ||
    node.__typename !== ownerType ||
    (p.variantId && node.product?.id !== p.productId)
  )
    throw new Error(
      "Engine review: target owner does not match this product or variant.",
    );
  let before: string | null;
  let barcodeSet: unknown = undefined;
  if (t.kind === "metafield") {
    const meta = z
      .object({ value: z.string(), type: z.string() })
      .nullable()
      .parse(node.target);
    if (meta && meta.type !== t.type)
      throw new Error(
        "Engine review: existing metafield type does not match the proposal.",
      );
    before = meta?.value ?? null;
  } else if (t.kind === "product_field")
    before = z.string().parse(node[t.field]);
  else {
    const bars = z
      .object({
        nodes: z
          .array(z.object({ value: z.string(), type: z.string().nullable() }))
          .max(20),
        pageInfo: z.object({ hasNextPage: z.boolean() }),
      })
      .parse(node.barcodes);
    if (bars.pageInfo.hasNextPage || bars.nodes.length > 1)
      throw new Error(
        "Engine review: multiple barcodes need a set-aware contract before approval.",
      );
    barcodeSet = bars.nodes;
    before = bars.nodes[0]?.value ?? null;
  }
  if (before !== p.expectedBefore)
    throw new Error(
      "Engine review: the current field baseline changed. Regenerate the draft.",
    );
  if (before === p.proposedValue)
    throw new Error("Engine review: the field already has the proposed value.");
  return {
    attested: true,
    mode: "individual-human-review-with-source-and-baseline-checks",
    before,
    barcodeSet,
    targetBudget: raw.extensions?.cost ?? null,
  };
}

export async function reviewEngineDraft(
  shop: string,
  id: string,
  revision: number,
  intent: "approve" | "reject" | "reset",
  admin: ReviewReader,
  attested = false,
) {
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !["approve", "reject", "reset"].includes(intent)
  )
    throw new Error("Engine review: invalid decision or revision.");
  const row = await db.catalogProposal.findFirst({
    where: { id, run: { shop } },
    include: { run: true },
  });
  if (!row) throw new Error("Proposal not found.");
  if (row.revision !== revision)
    throw new Error("This proposal changed. Refresh before reviewing it.");
  const parsed = parseSavedProposal(row.proposalJson);
  if (parsed.format !== "v2")
    throw new Error("Engine review: this action requires a version-two draft.");
  if (
    !["engine_draft", "review_approved", "review_rejected"].includes(row.status)
  )
    throw new Error(
      "Engine review: this proposal is locked or has an unsupported status.",
    );
  const settings = await db.qASettings.findUnique({ where: { shop } });
  if (!settings?.installed) throw new Error("App is not installed.");
  if (row.run.createdAt.getTime() < Date.now() - 30 * 86400000)
    throw new Error("Review expired. Generate a fresh draft.");
  let validation: unknown = null;
  if (intent === "approve") {
    if (row.status !== "engine_draft")
      throw new Error(
        "Engine review: return this decision to draft before a new approval.",
      );
    if (!attested)
      throw new Error(
        "Confirm you reviewed the entire proposed change against an authoritative source for this exact product or variant.",
      );
    validation = await approvalChecks(shop, parsed.detail, admin);
  }
  const status =
    intent === "approve"
      ? "review_approved"
      : intent === "reject"
        ? "review_rejected"
        : "engine_draft";
  return db.$transaction(async (tx) => {
    const installed = await tx.qASettings.findUnique({ where: { shop } });
    if (!installed?.installed) throw new Error("App is not installed.");
    const changed = await tx.catalogProposal.updateMany({
      where: {
        id,
        revision,
        status: row.status,
        proposalJson: row.proposalJson,
        run: { shop },
      },
      data: { status, revision: { increment: 1 } },
    });
    if (changed.count !== 1)
      throw new Error("This proposal changed. Refresh before reviewing it.");
    await tx.catalogReviewEvent.create({
      data: {
        proposalId: id,
        action: `engine_${intent}`,
        beforeJson: JSON.stringify({
          status: row.status,
          proposal: parsed.detail,
        }),
        afterJson: JSON.stringify({
          status,
          proposal: parsed.detail,
          validation,
        }),
      },
    });
    return { status };
  });
}
