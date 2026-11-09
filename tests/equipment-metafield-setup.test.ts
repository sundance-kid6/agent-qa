import assert from "node:assert/strict";
import { test } from "node:test";
import { setupEquipmentMetafields } from "../app/services/catalog-review/metafield-setup.server";
import { generateMetafieldDefinitions } from "../engine/data/schema";

test("equipment setup resumes partial creation and leaves existing definitions alone", async () => {
  const shop = "equipment-setup.myshopify.com";
  const nodeEnv = process.env.NODE_ENV;
  const enabledShop = process.env.QA_EQUIPMENT_METAFIELD_SETUP_SHOP;
  process.env.NODE_ENV = "development";
  process.env.QA_EQUIPMENT_METAFIELD_SETUP_SHOP = shop;
  const expected = generateMetafieldDefinitions();
  const saved = new Map([
    [
      "voltage",
      {
        id: "existing",
        namespace: "agent_ready",
        key: "voltage",
        type: { name: "number_decimal" },
      },
    ],
  ]);
  let granted = false;
  let failKey = "wattage";
  const attempts: string[] = [];
  const admin = {
    async graphql(
      query: string,
      options: { variables: Record<string, unknown> },
    ) {
      if (query.includes("query EquipmentMetafieldSetup")) {
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { myshopifyDomain: shop },
              currentAppInstallation: {
                accessScopes: granted ? [{ handle: "write_products" }] : [],
              },
              metafieldDefinitions: {
                nodes: [...saved.values()],
                pageInfo: { hasNextPage: false },
              },
            },
          }),
        };
      }
      const field = options.variables.definition as (typeof expected)[number];
      assert.equal(field.ownerType, "PRODUCT");
      assert.equal(field.pin, false);
      assert.ok(
        !saved.has(field.key),
        "An existing field must never be recreated.",
      );
      attempts.push(field.key);
      if (field.key === failKey) throw new Error("Interrupted");
      const definition = {
        id: field.key,
        namespace: field.namespace,
        key: field.key,
        type: { name: field.type },
      };
      saved.set(field.key, definition);
      return {
        ok: true,
        json: async () => ({
          data: {
            metafieldDefinitionCreate: {
              createdDefinition: definition,
              userErrors: [],
            },
          },
        }),
      };
    },
  };
  try {
    assert.deepEqual(
      await setupEquipmentMetafields("other.myshopify.com", admin),
      { status: "disabled" },
    );
    assert.deepEqual(await setupEquipmentMetafields(shop, admin), {
      status: "permission_required",
    });
    assert.deepEqual(attempts, []);
    granted = true;
    await assert.rejects(
      () => setupEquipmentMetafields(shop, admin),
      /Interrupted/,
    );
    failKey = "";
    const resumed = await setupEquipmentMetafields(shop, admin);
    assert.equal(resumed.status, "complete");
    assert.equal(saved.size, expected.length);
    assert.equal(saved.get("voltage")?.id, "existing");
    granted = false;
    assert.deepEqual(await setupEquipmentMetafields(shop, admin), {
      status: "complete",
      created: [],
      existing: expected.length,
    });
    const voltage = saved.get("voltage")!;
    saved.set("voltage", {
      ...voltage,
      type: { name: "single_line_text_field" },
    });
    saved.delete("amperage");
    const attemptsBeforeConflict = attempts.length;
    assert.deepEqual(await setupEquipmentMetafields(shop, admin), {
      status: "conflict",
      conflicts: ["voltage"],
    });
    assert.equal(attempts.length, attemptsBeforeConflict);
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
    if (enabledShop === undefined)
      delete process.env.QA_EQUIPMENT_METAFIELD_SETUP_SHOP;
    else process.env.QA_EQUIPMENT_METAFIELD_SETUP_SHOP = enabledShop;
  }
});
