import { z } from "zod";
import {
  CREATE_METAFIELD_DEFINITION_MUTATION,
  generateMetafieldDefinitions,
} from "../../../engine/data/schema";
import type { ReviewReader } from "./reader.server";

const definitionSchema = z.object({
  id: z.string(),
  namespace: z.string(),
  key: z.string(),
  type: z.object({ name: z.string() }),
});
const installationSchema = z.object({
  shop: z.object({ myshopifyDomain: z.string() }),
  currentAppInstallation: z.object({
    accessScopes: z.array(z.object({ handle: z.string() })),
  }),
  metafieldDefinitions: z.object({
    nodes: z.array(definitionSchema),
    pageInfo: z.object({ hasNextPage: z.boolean() }),
  }),
});
const resultSchema = z.object({
  metafieldDefinitionCreate: z.object({
    createdDefinition: definitionSchema.nullable(),
    userErrors: z.array(z.unknown()),
  }),
});

const readDefinitions = `#graphql
  query EquipmentMetafieldSetup {
    shop { myshopifyDomain }
    currentAppInstallation { accessScopes { handle } }
    metafieldDefinitions(first: 250, ownerType: PRODUCT, namespace: "agent_ready") {
      nodes { id namespace key type { name } }
      pageInfo { hasNextPage }
    }
  }
`;

export async function setupEquipmentMetafields(
  shop: string,
  admin: ReviewReader,
) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.QA_EQUIPMENT_METAFIELD_SETUP_SHOP !== shop
  )
    return { status: "disabled" as const };

  const response = await admin.graphql(readDefinitions, { variables: {} });
  const body = z
    .object({
      data: installationSchema,
      errors: z.array(z.unknown()).optional(),
    })
    .safeParse(await response.json());

  if (
    !response.ok ||
    !body.success ||
    body.data.errors?.length ||
    body.data.data.shop.myshopifyDomain !== shop ||
    body.data.data.metafieldDefinitions.pageInfo.hasNextPage
  ) {
    throw new Error("Shopify equipment definitions could not be verified.");
  }

  const { currentAppInstallation, metafieldDefinitions } = body.data.data;
  const expected = generateMetafieldDefinitions();
  const existing = new Map(
    metafieldDefinitions.nodes.map((field) => [field.key, field]),
  );
  const conflicts = expected
    .filter((field) => {
      const match = existing.get(field.key);
      return (
        match &&
        (match.type.name !== field.type || match.namespace !== field.namespace)
      );
    })
    .map((field) => field.key);
  if (conflicts.length) return { status: "conflict" as const, conflicts };

  const missing = expected.filter((field) => !existing.has(field.key));
  if (!missing.length)
    return {
      status: "complete" as const,
      created: [],
      existing: expected.length,
    };
  if (
    !currentAppInstallation.accessScopes.some(
      ({ handle }) => handle === "write_products",
    )
  )
    return { status: "permission_required" as const };

  const created: string[] = [];
  for (const field of missing) {
    // Keep the merchant's pinned field layout intact. The next auth can
    // re-read definitions before retrying a partially completed setup.
    const response = await admin.graphql(CREATE_METAFIELD_DEFINITION_MUTATION, {
      variables: { definition: { ...field, pin: false } },
      tries: 1,
    });
    const body = z
      .object({
        data: resultSchema,
        errors: z.array(z.unknown()).optional(),
      })
      .safeParse(await response.json());
    const receipt = body.success
      ? body.data.data.metafieldDefinitionCreate
      : null;
    const saved = receipt?.createdDefinition;
    if (
      !response.ok ||
      !body.success ||
      body.data.errors?.length ||
      receipt?.userErrors.length ||
      saved?.namespace !== field.namespace ||
      saved.key !== field.key ||
      saved.type.name !== field.type
    ) {
      throw new Error("Shopify did not verify equipment definition creation.");
    }
    created.push(field.key);
  }

  return {
    status: "complete" as const,
    created,
    existing: expected.length - created.length,
  };
}
