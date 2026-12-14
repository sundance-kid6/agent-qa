import { z } from "zod";
import type { TruthAdmin } from "../returns-truth.server";
import type {
  DeliverySettings,
  ShippingZone,
  DeliveryMethod,
} from "./delivery-settings";
const page = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});
const scopeSchema = z.object({
  data: z.object({
    currentAppInstallation: z.object({
      accessScopes: z.array(z.object({ handle: z.string() })),
    }),
  }),
});
const profileSchema = z.object({
  id: z.string(),
  name: z.string(),
  default: z.boolean(),
  profileLocationGroups: z.array(
    z.object({ locationGroup: z.object({ id: z.string() }) }),
  ),
});
const profilesSchema = z.object({
  data: z.object({
    shop: z.object({
      features: z.object({ marketDrivenShipping: z.boolean() }),
    }),
    deliveryProfiles: z.object({
      nodes: z.array(profileSchema),
      pageInfo: page,
    }),
  }),
});
const condition = z.object({
  field: z.string(),
  operator: z.string(),
  conditionCriteria: z.record(z.string(), z.unknown()),
});
const method = z.object({
  id: z.string(),
  name: z.string(),
  active: z.boolean(),
  methodConditions: z.array(condition),
  rateProvider: z.object({
    __typename: z.string(),
    price: z
      .object({
        amount: z.string().regex(/^\d+(?:\.\d+)?$/),
        currencyCode: z.string(),
      })
      .optional(),
  }),
});
const zone = z.object({
  zone: z.object({
    id: z.string(),
    name: z.string(),
    countries: z.array(
      z.object({
        code: z.object({
          countryCode: z.string().nullable(),
          restOfWorld: z.boolean(),
        }),
        provinces: z.array(z.object({ code: z.string() })),
      }),
    ),
  }),
  methodDefinitions: z.object({ nodes: z.array(method), pageInfo: page }),
});
const zonesSchema = z.object({
  data: z.object({
    deliveryProfile: z.object({
      profileLocationGroups: z.array(
        z.object({
          locationGroup: z.object({ id: z.string() }),
          locationGroupZones: z.object({
            nodes: z.array(zone),
            pageInfo: page,
          }),
        }),
      ),
    }),
  }),
});
const pickupSchema = z.object({
  data: z.object({
    locations: z.object({
      nodes: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          isActive: z.boolean(),
          localPickupSettingsV2: z
            .object({ pickupTime: z.string() })
            .nullable(),
        }),
      ),
      pageInfo: page,
    }),
  }),
});
export const DELIVERY_SCOPES_QUERY = `#graphql
query AgentQADeliveryScopes { currentAppInstallation { accessScopes { handle } } }`;
const qstring = (s: string | null) => (s === null ? "null" : JSON.stringify(s));
export const shippingProfilesQuery = (cursor: string | null) => `#graphql
query AgentQAShippingProfiles { shop { features { marketDrivenShipping } } deliveryProfiles(first:20, after:${qstring(cursor)}) { nodes { id name default profileLocationGroups { locationGroup { id } } } pageInfo { hasNextPage endCursor } } }`;
export const shippingZoneQuery = (
  profile: string,
  group: string,
  zoneCursor: string | null,
  methodCursor: string | null,
) => `#graphql
query AgentQAShippingZone { deliveryProfile(id:${qstring(profile)}) { profileLocationGroups(locationGroupId:${qstring(group)}) { locationGroup { id } locationGroupZones(first:1, after:${qstring(zoneCursor)}) { nodes { zone { id name countries { code { countryCode restOfWorld } provinces { code } } } methodDefinitions(first:50, after:${qstring(methodCursor)}) { nodes { id name active methodConditions { field operator conditionCriteria { __typename ... on MoneyV2 { amount currencyCode } ... on Weight { value unit } } } rateProvider { __typename ... on DeliveryRateDefinition { price { amount currencyCode } } } } pageInfo { hasNextPage endCursor } } } pageInfo { hasNextPage endCursor } } } } }`;
export const pickupQuery = (cursor: string | null) => `#graphql
query AgentQAPickupLocations { locations(first:50,includeInactive:true,includeLegacy:true,after:${qstring(cursor)}) { nodes { id name isActive localPickupSettingsV2 { pickupTime } } pageInfo { hasNextPage endCursor } } }`;
function next(p: z.infer<typeof page>, seen: Set<string>) {
  if (!p.hasNextPage) return null;
  if (!p.endCursor || seen.has(p.endCursor))
    throw Error("Incomplete pagination");
  seen.add(p.endCursor);
  return p.endCursor;
}
export async function readDeliverySettings(
  admin: TruthAdmin,
  options: { maxQueries?: number; pause?: (ms: number) => Promise<void> } = {},
): Promise<DeliverySettings> {
  const truth: DeliverySettings = {
    shipping: {
      status: "unavailable",
      reason:
        "Shipping configuration could not be read. Verify read_shipping permission and API support.",
      marketDrivenShipping: null,
      profiles: [],
    },
    pickup: {
      status: "unavailable",
      reason:
        "Pickup configuration could not be read. Verify read_locations permission and API support.",
      locations: [],
    },
  };
  let queries = 0;
  const max = Math.min(100, Math.max(1, options.maxQueries ?? 50));
  let lastBudget:
    | {
        maximumAvailable: number;
        currentlyAvailable: number;
        restoreRate: number;
      }
    | undefined;
  async function read(q: string) {
    if (lastBudget) {
      const reserve = Math.min(500, lastBudget.maximumAvailable * 0.25);
      const deficit = Math.max(0, reserve - lastBudget.currentlyAvailable);
      if (deficit) {
        if (lastBudget.restoreRate <= 0) throw Error("Budget cannot restore");
        const wait = Math.ceil((1000 * deficit) / lastBudget.restoreRate);
        if (wait > 10_000) throw Error("Budget cooldown exceeds bounded read");
        await (
          options.pause ??
          ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
        )(wait);
        lastBudget.currentlyAvailable += (wait / 1000) * lastBudget.restoreRate;
      }
    }
    if (++queries > max) throw Error("Query budget");
    const r = await admin.graphql(q);
    if (!r.ok) throw Error("Read failed");
    const b = await r.json();
    const cost = z
      .object({
        extensions: z.object({
          cost: z.object({
            requestedQueryCost: z
              .number()
              .nonnegative()
              .finite()
              .nullable()
              .optional(),
            actualQueryCost: z
              .number()
              .nonnegative()
              .finite()
              .nullable()
              .optional(),
            throttleStatus: z.object({
              maximumAvailable: z.number().positive().finite(),
              currentlyAvailable: z.number().nonnegative().finite(),
              restoreRate: z.number().nonnegative().finite(),
            }),
          }),
        }),
      })
      .safeParse(b);
    if (cost.success) {
      lastBudget = cost.data.extensions.cost.throttleStatus;
      console.info("Agent QA delivery request budget", {
        operation: q.match(/query (\w+)/)?.[1] ?? "delivery_read",
        ...cost.data.extensions.cost,
      });
    }
    if (
      b &&
      typeof b === "object" &&
      "errors" in b &&
      Array.isArray(b.errors) &&
      b.errors.length
    )
      throw Error("Read failed");
    return b;
  }
  let scopes: Set<string>;
  try {
    scopes = new Set(
      scopeSchema
        .parse(await read(DELIVERY_SCOPES_QUERY))
        .data.currentAppInstallation.accessScopes.map((s) => s.handle),
    );
  } catch {
    return truth;
  }
  if (!scopes.has("read_shipping") && !scopes.has("write_shipping"))
    truth.shipping = {
      ...truth.shipping,
      status: "not_authorized",
      reason:
        "Shipping settings need read_shipping access. The app has not requested or granted additional permissions.",
    };
  else
    try {
      let cursor: string | null = null;
      const seen = new Set<string>();
      do {
        const d = profilesSchema.parse(
          await read(shippingProfilesQuery(cursor)),
        ).data;
        if (
          truth.shipping.marketDrivenShipping !== null &&
          truth.shipping.marketDrivenShipping !==
            d.shop.features.marketDrivenShipping
        )
          throw Error("Configuration changed");
        truth.shipping.marketDrivenShipping =
          d.shop.features.marketDrivenShipping;
        for (const p of d.deliveryProfiles.nodes) {
          if (truth.shipping.profiles.some((x) => x.id === p.id))
            throw Error("Profile repeated");
          const saved = {
            id: p.id,
            name: p.name,
            default: p.default,
            zones: [] as ShippingZone[],
          };
          truth.shipping.profiles.push(saved);
          for (const group of p.profileLocationGroups) {
            let zc: string | null = null;
            const zs = new Set<string>();
            do {
              let mc: string | null = null;
              const ms = new Set<string>();
              let savedZone: ShippingZone | undefined;
              let zp: z.infer<typeof page> = {
                hasNextPage: false,
                endCursor: null,
              };
              do {
                const g = zonesSchema.parse(
                  await read(
                    shippingZoneQuery(p.id, group.locationGroup.id, zc, mc),
                  ),
                ).data.deliveryProfile.profileLocationGroups;
                if (
                  g.length !== 1 ||
                  g[0].locationGroup.id !== group.locationGroup.id
                )
                  throw Error("Location group changed");
                const connection = g[0].locationGroupZones;
                zp = connection.pageInfo;
                if (connection.nodes.length > 1)
                  throw Error("Unexpected zone page");
                const n = connection.nodes[0];
                if (!n) {
                  if (zp.hasNextPage || mc !== null)
                    throw Error("Zone disappeared");
                  break;
                }
                if (!savedZone) {
                  savedZone = {
                    id: n.zone.id,
                    groupId: group.locationGroup.id,
                    name: n.zone.name,
                    countries: n.zone.countries.map((c) => ({
                      code: c.code.countryCode,
                      restOfWorld: c.code.restOfWorld,
                      provinces: c.provinces.map((p) => p.code).sort(),
                    })),
                    methods: [],
                  };
                  if (
                    saved.zones.some(
                      (z) =>
                        z.id === savedZone!.id &&
                        z.groupId === savedZone!.groupId,
                    )
                  )
                    throw Error("Zone repeated");
                  saved.zones.push(savedZone);
                } else if (
                  savedZone.id !== n.zone.id ||
                  savedZone.name !== n.zone.name ||
                  JSON.stringify(savedZone.countries) !==
                    JSON.stringify(
                      n.zone.countries.map((c) => ({
                        code: c.code.countryCode,
                        restOfWorld: c.code.restOfWorld,
                        provinces: c.provinces.map((p) => p.code).sort(),
                      })),
                    )
                )
                  throw Error("Zone changed");
                for (const m of n.methodDefinitions.nodes) {
                  if (savedZone.methods.some((x) => x.id === m.id))
                    throw Error("Method repeated");
                  const mapped: DeliveryMethod = {
                    id: m.id,
                    name: m.name,
                    active: m.active,
                    conditions: m.methodConditions.map((c) => ({
                      field: c.field,
                      operator: c.operator,
                      criteria: c.conditionCriteria,
                    })),
                    provider: m.rateProvider.__typename,
                    price: m.rateProvider.price ?? null,
                  };
                  savedZone.methods.push(mapped);
                }
                mc = next(n.methodDefinitions.pageInfo, ms);
              } while (mc !== null);
              zc = next(zp, zs);
            } while (zc !== null);
          }
        }
        cursor = next(d.deliveryProfiles.pageInfo, seen);
      } while (cursor !== null);
      truth.shipping.status = "available";
      truth.shipping.reason =
        "Captured delivery profile configuration. Product, market, address, conditions and live carrier quotes still determine checkout.";
    } catch {
      truth.shipping.status = truth.shipping.profiles.length
        ? "partial"
        : "unavailable";
      truth.shipping.reason =
        "Shipping settings were denied, changed, exceeded the bounded read budget or were incomplete. Partial data is not a complete source.";
    }
  if (!scopes.has("read_locations") && !scopes.has("write_locations"))
    truth.pickup = {
      ...truth.pickup,
      status: "not_authorized",
      reason:
        "Pickup location settings need read_locations access. No additional permission has been requested or granted.",
    };
  else
    try {
      let cursor: string | null = null;
      const seen = new Set<string>();
      do {
        const d = pickupSchema.parse(await read(pickupQuery(cursor))).data
          .locations;
        for (const l of d.nodes) {
          if (truth.pickup.locations.some((x) => x.id === l.id))
            throw Error("Location repeated");
          truth.pickup.locations.push({
            id: l.id,
            name: l.name,
            active: l.isActive,
            enabled: l.localPickupSettingsV2 !== null,
            pickupTime: l.localPickupSettingsV2?.pickupTime ?? null,
          });
        }
        cursor = next(d.pageInfo, seen);
      } while (cursor !== null);
      truth.pickup.status = "available";
      truth.pickup.reason =
        "Captured configured pickup settings, not stock, hours or a ready-for-collection promise.";
    } catch {
      truth.pickup.status = truth.pickup.locations.length
        ? "partial"
        : "unavailable";
    }
  // Canonical ordering keeps snapshot comparisons independent of connection order.
  truth.shipping.profiles.sort((a, b) => a.id.localeCompare(b.id));
  for (const p of truth.shipping.profiles) {
    p.zones.sort((a, b) => (a.groupId + a.id).localeCompare(b.groupId + b.id));
    for (const z of p.zones) {
      z.countries.sort((a, b) => (a.code ?? "").localeCompare(b.code ?? ""));
      z.methods.sort((a, b) => a.id.localeCompare(b.id));
    }
  }
  truth.pickup.locations.sort((a, b) => a.id.localeCompare(b.id));
  return truth;
}
