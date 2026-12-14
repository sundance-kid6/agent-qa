import { randomUUID } from "node:crypto";
import { z } from "zod";
import db from "../../db.server";
import { fields, type SpecField } from "./contract";
import {
  sourceFingerprint,
  validateMerchantValue,
  type Suggestion,
} from "./engine";
import { readSuggestionSources, type ReviewReader } from "./reader.server";

// Deliberately a development-only gate. Enabling production writes is separate work.
export function catalogWritesEnabled(shop: string) {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.QA_CATALOG_WRITES_ENABLED === "1" &&
    process.env.QA_CATALOG_WRITE_SHOP === shop
  );
}
const metafield = z.object({
  id: z.string().startsWith("gid://shopify/Metafield/"),
  namespace: z.string(),
  key: z.string(),
  type: z.string(),
  value: z.string(),
  compareDigest: z.string().min(1),
});
type Metafield = z.infer<typeof metafield>;
const receiptSchema = z.object({
  operationId: z.string(),
  before: metafield,
  written: metafield,
});
const selection = "id namespace key type value compareDigest";
const targetQuery = `query CatalogWriteTarget($id:ID!,$namespace:String!,$key:String!){
  shop{myshopifyDomain} currentAppInstallation{accessScopes{handle}}
  node(id:$id){id __typename
    ... on Product{metafield(namespace:$namespace,key:$key){${selection}}}
    ... on ProductVariant{product{id} metafield(namespace:$namespace,key:$key){${selection}}}
  }
}`;
function validProposal(p: Suggestion) {
  const field = Object.hasOwn(fields, p.field)
    ? fields[p.field as SpecField]
    : null;
  if (
    !field ||
    p.namespace !== "agent_ready" ||
    p.key !== field.key ||
    p.type !== field.type ||
    !/^gid:\/\/shopify\/Product\/\d+$/.test(p.productId) ||
    (p.variantId !== null &&
      !/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(p.variantId)) ||
    !p.eligible ||
    validateMerchantValue(p.field, p.proposedValue) !== p.proposedValue
  )
    throw new Error("Proposal target or value is invalid.");
}
async function readTarget(shop: string, p: Suggestion, admin: ReviewReader) {
  const response = await admin.graphql(targetQuery, {
    variables: {
      id: p.variantId ?? p.productId,
      namespace: p.namespace,
      key: p.key,
    },
  });
  if (!response.ok) throw new Error("Shopify target could not be read.");
  const body = z
    .object({
      errors: z.array(z.unknown()).optional(),
      data: z.object({
        shop: z.object({ myshopifyDomain: z.string() }),
        currentAppInstallation: z.object({
          accessScopes: z.array(z.object({ handle: z.string() })),
        }),
        node: z.object({
          id: z.string(),
          __typename: z.enum(["Product", "ProductVariant"]),
          product: z.object({ id: z.string() }).optional(),
          metafield: metafield.nullable(),
        }),
      }),
    })
    .parse(await response.json());
  if (body.errors?.length)
    throw new Error("Shopify target response is incomplete.");
  const { data } = body;
  if (data.shop.myshopifyDomain !== shop)
    throw new Error("Target belongs to a different store.");
  if (
    !data.currentAppInstallation.accessScopes.some(
      (s) => s.handle === "write_products",
    )
  )
    throw new Error(
      "Shopify write_products permission has not been granted. Store permissions were not changed.",
    );
  const node = data.node;
  if (
    node.id !== (p.variantId ?? p.productId) ||
    node.__typename !== (p.variantId ? "ProductVariant" : "Product") ||
    (p.variantId && node.product?.id !== p.productId)
  )
    throw new Error("Proposal target does not match Shopify.");
  if (
    node.metafield &&
    (node.metafield.namespace !== p.namespace ||
      node.metafield.key !== p.key ||
      node.metafield.type !== p.type)
  )
    throw new Error("Shopify field definition changed. Generate a new review.");
  return node.metafield;
}
async function load(
  shop: string,
  id: string,
  revision: number,
  status: string,
) {
  if (!catalogWritesEnabled(shop))
    throw new Error(
      "Catalog writes are disabled. This build only permits explicitly enabled development-store writes.",
    );
  const row = await db.catalogProposal.findFirst({
    where: { id, run: { shop } },
    include: { run: true },
  });
  if (!row) throw new Error("Proposal not found.");
  if (row.revision !== revision)
    throw new Error("This proposal changed. Refresh before continuing.");
  if (row.status !== status)
    throw new Error(`Only ${status} proposals can use this action.`);
  if (row.run.createdAt.getTime() < Date.now() - 30 * 86400000)
    throw new Error("Review expired. Generate a fresh review.");
  const settings = await db.qASettings.findUnique({ where: { shop } });
  if (!settings?.installed) throw new Error("App is not installed.");
  const proposal = JSON.parse(row.proposalJson) as Suggestion;
  validProposal(proposal);
  return { row, proposal };
}
async function start(
  shop: string,
  id: string,
  revision: number,
  status: string,
  action: "apply" | "undo",
  before: Metafield,
  value: string,
) {
  const operationId = randomUUID();
  await db.$transaction(async (tx) => {
    const settings = await tx.qASettings.findUnique({ where: { shop } });
    if (!settings?.installed) throw new Error("App is not installed.");
    const changed = await tx.catalogProposal.updateMany({
      where: { id, revision, status, run: { shop } },
      data: {
        status: action === "apply" ? "applying" : "undoing",
        revision: { increment: 1 },
      },
    });
    if (changed.count !== 1)
      throw new Error("This proposal changed. Refresh before continuing.");
    await tx.catalogReviewEvent.create({
      data: {
        proposalId: id,
        action: `${action}_started`,
        beforeJson: JSON.stringify(before),
        afterJson: JSON.stringify({
          operationId,
          value,
          compareDigest: before.compareDigest,
        }),
      },
    });
  });
  return operationId;
}
function normalizeDecimalReceipt(value: string) {
  return value.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}
async function execute(
  shop: string,
  id: string,
  revision: number,
  p: Suggestion,
  action: "apply" | "undo",
  before: Metafield,
  value: string,
  admin: ReviewReader,
) {
  const operationId = await start(
    shop,
    id,
    revision,
    action === "apply" ? "approved" : "applied",
    action,
    before,
    value,
  );
  let status = "write_uncertain",
    detail: unknown = {
      operationId,
      reason:
        "No verified Shopify result. Inspect the saved operation before any retry.",
    };
  try {
    // Exactly one CAS write, never an automatic retry. Audit intent is durable first.
    const response = await admin.graphql(
      `mutation CatalogSetMetafield($metafields:[MetafieldsSetInput!]!){metafieldsSet(metafields:$metafields){metafields{${selection}} userErrors{field message code}}}`,
      {
        tries: 1,
        variables: {
          metafields: [
            {
              ownerId: p.variantId ?? p.productId,
              namespace: p.namespace,
              key: p.key,
              type: p.type,
              value,
              compareDigest: before.compareDigest,
            },
          ],
        },
      },
    );
    if (!response.ok) throw new Error("Unverified transport result");
    const body = z
      .object({
        errors: z.array(z.unknown()).optional(),
        data: z.object({
          metafieldsSet: z.object({
            metafields: z.array(metafield).nullable(),
            userErrors: z.array(
              z.object({
                message: z.string(),
                code: z.string().nullable().optional(),
              }),
            ),
          }),
        }),
      })
      .parse(await response.json());
    if (body.errors?.length) throw new Error("Unverified GraphQL result");
    const result = body.data.metafieldsSet;
    if (result.userErrors.length && !result.metafields?.length) {
      status = action === "apply" ? "write_rejected" : "undo_rejected";
      detail = { operationId, errors: result.userErrors };
    } else {
      const written = result.metafields?.[0];
      if (
        result.userErrors.length ||
        result.metafields?.length !== 1 ||
        !written ||
        written.id !== before.id ||
        written.namespace !== p.namespace ||
        written.key !== p.key ||
        written.type !== p.type ||
        (written.type === "number_decimal"
          ? normalizeDecimalReceipt(written.value) !== normalizeDecimalReceipt(value)
          : written.value !== value)
      )
        throw new Error("Unverified write receipt");
      status = action === "apply" ? "applied" : "undone";
      detail = { operationId, before, written };
    }
  } catch {
    // The server may have accepted a request whose response was lost. Keep locked.
  }
  await db.$transaction(async (tx) => {
    const changed = await tx.catalogProposal.updateMany({
      where: {
        id,
        revision: revision + 1,
        status: action === "apply" ? "applying" : "undoing",
        run: { shop },
      },
      data: { status, revision: { increment: 1 } },
    });
    if (changed.count !== 1)
      throw new Error(
        "Write outcome needs investigation. Do not retry the Shopify operation.",
      );
    await tx.catalogReviewEvent.create({
      data: {
        proposalId: id,
        action: `${action}_${status === "applied" || status === "undone" ? "success" : status.endsWith("rejected") ? "rejected" : "uncertain"}`,
        beforeJson: JSON.stringify(before),
        afterJson: JSON.stringify(detail),
      },
    });
  });
  return { status };
}
export async function applyProposal(
  shop: string,
  id: string,
  revision: number,
  admin: ReviewReader,
) {
  const { proposal: p } = await load(shop, id, revision, "approved");
  const current = (await readSuggestionSources(admin, shop, [p.productId]))
    .products[0];
  if (sourceFingerprint(current) !== p.snapshotHash)
    throw new Error("Source changed. Generate a new review before applying.");
  const before = await readTarget(shop, p, admin);
  // metafieldsDelete has no compareDigest input. Do not promise race-safe deletion.
  if (!before)
    throw new Error(
      "Creating a new field is blocked until safe undo of field creation is supported.",
    );
  if (before.value !== p.expectedBefore)
    throw new Error("Shopify field changed. Generate a new review.");
  if (before.value === p.proposedValue)
    throw new Error("Shopify already has this value. No update is needed.");
  return execute(
    shop,
    id,
    revision,
    p,
    "apply",
    before,
    p.proposedValue,
    admin,
  );
}
export async function undoProposal(
  shop: string,
  id: string,
  revision: number,
  admin: ReviewReader,
) {
  const { proposal: p } = await load(shop, id, revision, "applied");
  const event = await db.catalogReviewEvent.findFirst({
    where: { proposalId: id, action: "apply_success" },
    orderBy: { createdAt: "desc" },
  });
  if (!event)
    throw new Error("Original Shopify value is unavailable. Undo is blocked.");
  const receipt = receiptSchema.parse(JSON.parse(event.afterJson));
  const current = await readTarget(shop, p, admin);
  if (
    !current ||
    current.id !== receipt.written.id ||
    current.compareDigest !== receipt.written.compareDigest ||
    current.value !== receipt.written.value
  )
    throw new Error(
      "Shopify field changed after apply. Undo will not overwrite the later change.",
    );
  return execute(
    shop,
    id,
    revision,
    p,
    "undo",
    current,
    receipt.before.value,
    admin,
  );
}
