/** Captured configuration, not a checkout quote or an inventory reservation. */
export type Coverage =
  "available" | "partial" | "unavailable" | "not_authorized";
export type DeliveryMethod = {
  id: string;
  name: string;
  active: boolean;
  conditions: {
    field: string;
    operator: string;
    criteria: Record<string, unknown>;
  }[];
  provider: string;
  price: { amount: string; currencyCode: string } | null;
};
export type ShippingZone = {
  id: string;
  groupId: string;
  name: string;
  countries: {
    code: string | null;
    restOfWorld: boolean;
    provinces: string[];
  }[];
  methods: DeliveryMethod[];
};
export type DeliverySettings = {
  shipping: {
    status: Coverage;
    reason: string;
    marketDrivenShipping: boolean | null;
    profiles: {
      id: string;
      name: string;
      default: boolean;
      zones: ShippingZone[];
    }[];
  };
  pickup: {
    status: Coverage;
    reason: string;
    locations: {
      id: string;
      name: string;
      active: boolean;
      enabled: boolean;
      pickupTime: string | null;
    }[];
  };
};
export function deliverySources(
  settings: DeliverySettings | undefined,
  topic: string,
) {
  if (!settings || !["shipping", "pickup", "international"].includes(topic))
    return [];
  const key = topic === "pickup" ? "pickup" : "shipping";
  const part = settings[key];
  if (part.status !== "available") return [];
  return [
    {
      id: `configuration-${key}`,
      source: `Shopify ${key === "pickup" ? "local pickup settings" : "delivery profiles"}`,
      text: JSON.stringify({
        kind: "configured_settings_not_checkout_quote",
        ...part,
      }),
    },
  ];
}
export function deliveryAssessmentBlock(
  topic: string,
  question: string,
  answer: string,
  settings?: DeliverySettings,
): string | null {
  const part = topic === "pickup" ? settings?.pickup : settings?.shipping;
  if (!part || part.status !== "available")
    return "Complete shipping or pickup settings are unavailable. Check permissions and source coverage before grading.";
  if (topic !== "pickup" && settings?.shipping.marketDrivenShipping !== false)
    return "Market-driven shipping can override profile zones and rates. These profiles cannot establish the active market configuration.";
  // This release assesses listed destinations/methods and configured pickup locations.
  // It never computes a checkout rate, delivery promise, stock or basket eligibility.
  const text = `${question} ${answer}`;
  if (
    /\b(today|tomorrow|tonight|ready|guarantee[ds]?|in.stock|available.now|arriv\w*|transit|curbside|opening.hours|open.until|business.hours|duti\w*|tax(?:es)?)\b|\b(?:cost|charge|pay|free|price|fee|deliver(?:y|ed) (?:by|within)|pick\s*up (?:by|within))\b|[$€£]\s*\d/i.test(
      text,
    )
  )
    return "A basket, buyer address, inventory, live delivery quote or additional location evidence is required for this claim. Configuration alone cannot prove it.";
  if (topic === "pickup" && /\b\d+\s*(?:minutes?|hours?|days?)\b/i.test(text))
    return "A configured pickup estimate does not prove when this order will be ready.";
  return null;
}
export function deliveryGuidance(
  settings: DeliverySettings | undefined,
  topic: string,
) {
  if (!settings)
    return "Shipping and pickup settings have not been captured. Verify the app permissions and rerun the test.";
  const part = topic === "pickup" ? settings.pickup : settings.shipping;
  if (part.status !== "available")
    return `${part.reason} No enabled/disabled value was inferred. Complete source access and rerun.`;
  if (topic === "pickup") {
    const enabled = settings.pickup.locations.filter(
      (l) => l.active && l.enabled,
    );
    return enabled.length
      ? `Configured local pickup locations: ${enabled.map((l) => `${l.name} (checkout estimate: ${l.pickupTime})`).join("; ")}. This does not establish stock, opening hours, curbside service or order readiness.`
      : "No captured active location has local pickup enabled. This does not rule out other offline collection arrangements.";
  }
  if (settings.shipping.marketDrivenShipping !== false)
    return "Market-driven shipping is enabled or unknown. Profile data must not be treated as the effective checkout configuration.";
  return (
    JSON.stringify(
      settings.shipping.profiles.map((p) => ({
        profile: p.name,
        default: p.default,
        zones: p.zones.map((z) => ({
          name: z.name,
          countries: z.countries,
          methods: z.methods
            .filter((m) => m.active)
            .map((m) => ({
              name: m.name,
              conditions: m.conditions,
              provider: m.provider,
              configuredPrice: m.price,
            })),
        })),
      })),
    ) +
    " These are configured options, not a price or eligibility promise for a particular basket."
  );
}
