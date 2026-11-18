import { test } from "node:test";
import assert from "node:assert/strict";
import {
  requestDeliveryReadAccess,
  DELIVERY_READ_SCOPES,
} from "../app/services/qa/delivery-access.server";
test("only missing declared delivery read scopes can be requested", async () => {
  let requested: string[] = [];
  const result = await requestDeliveryReadAccess({
    query: async () => ({
      granted: ["read_products", "read_shipping"],
      required: ["read_products"],
      optional: [...DELIVERY_READ_SCOPES],
    }),
    request: async (s) => {
      requested = s;
    },
  });
  assert.deepEqual(requested, ["read_locations"]);
  assert.equal(result.ready, true);
});
test("undeclared access stays blocked and existing grants never trigger new consent", async () => {
  let calls = 0;
  const request = async () => {
    calls++;
  };
  assert.equal(
    (
      await requestDeliveryReadAccess({
        query: async () => ({ granted: [], required: [], optional: [] }),
        request,
      })
    ).ready,
    false,
  );
  assert.equal(
    (
      await requestDeliveryReadAccess({
        query: async () => ({
          granted: ["write_shipping", "read_locations"],
          required: [],
          optional: [],
        }),
        request,
      })
    ).ready,
    true,
  );
  assert.equal(calls, 0);
});
test("Shopify consent redirects propagate rather than being swallowed", async () => {
  const redirect = new Response(null, {
    status: 302,
    headers: { Location: "https://admin.shopify.com/consent" },
  });
  await assert.rejects(
    () =>
      requestDeliveryReadAccess({
        query: async () => ({
          granted: [],
          required: [],
          optional: [...DELIVERY_READ_SCOPES],
        }),
        request: async () => {
          throw redirect;
        },
      }),
    (e) => e === redirect,
  );
});
