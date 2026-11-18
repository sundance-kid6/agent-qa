import { readDeliverySettings } from "./qa/delivery-settings.server";
import type { DeliverySettings } from "./qa/delivery-settings";
import { z } from "zod";
export const POLICY_QUERY = `#graphql
query AgentQAPolicyTruth {
  shop { myshopifyDomain shopPolicies { id type body updatedAt url } }
}`;
export const RULES_QUERY = `#graphql
query AgentQAReturnRules {
  returnPolicyProfiles(first: 50) {
    nodes { id default updatedAt returnRules { canAcceptReturns returnWindowDays returnWindowStartingFrom extendWindowToBusinessDay } }
    pageInfo { hasNextPage }
  }
}`;
export interface TruthAdmin {
  graphql(query: string): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}
const policiesSchema = z.object({
  data: z.object({
    shop: z.object({
      myshopifyDomain: z.string(),
      shopPolicies: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          body: z.string(),
          updatedAt: z.string(),
          url: z.string(),
        }),
      ),
    }),
  }),
});
const ruleSchema = z.object({
  id: z.string(),
  default: z.boolean(),
  updatedAt: z.string().nullable(),
  returnRules: z
    .object({
      canAcceptReturns: z.boolean(),
      returnWindowDays: z.number().int().nullable(),
      returnWindowStartingFrom: z.string().nullable(),
      extendWindowToBusinessDay: z.boolean().nullable(),
    })
    .nullable(),
});
const rulesSchema = z.object({
  data: z.object({
    returnPolicyProfiles: z.object({
      nodes: z.array(ruleSchema),
      pageInfo: z.object({ hasNextPage: z.boolean() }),
    }),
  }),
});
export interface ReturnsTruth {
  capturedAt: string;
  source: "admin_api" | "synthetic_fixture" | "manual_admin_observation";
  shop: string | null;
  policy: {
    status: "available" | "missing" | "unavailable";
    body: string | null;
    url: string | null;
  };
  rules: {
    status: "available" | "unavailable" | "disabled" | "ambiguous";
    profiles: z.infer<typeof ruleSchema>[];
    hasNextPage: boolean | null;
  };
  policies?: { type: string; body: string; url: string; updatedAt: string }[];
  delivery?: DeliverySettings;
  issues: string[];
}
async function payload(admin: TruthAdmin, query: string) {
  const response = await admin.graphql(query);
  if (!response.ok) throw new Error("Shopify request failed.");
  const body = await response.json();
  if (
    body &&
    typeof body === "object" &&
    "errors" in body &&
    Array.isArray(body.errors) &&
    body.errors.length
  )
    throw new Error(
      "Shopify denied or could not resolve the requested fields.",
    );
  return body;
}
export async function readReturnsTruth(
  admin: TruthAdmin,
  options: { includeDelivery?: boolean } = {},
): Promise<ReturnsTruth> {
  const truth: ReturnsTruth = {
    capturedAt: new Date().toISOString(),
    source: "admin_api",
    shop: null,
    policy: { status: "unavailable", body: null, url: null },
    rules: { status: "unavailable", profiles: [], hasNextPage: null },
    issues: [],
  };
  // Separate requests preserve an explicitly unavailable field, never fabricate defaults.
  try {
    const data = policiesSchema.parse(await payload(admin, POLICY_QUERY)).data
      .shop;
    truth.shop = data.myshopifyDomain;
    truth.policies = data.shopPolicies
      .filter((p) =>
        ["REFUND_POLICY", "SHIPPING_POLICY", "TERMS_OF_SERVICE"].includes(
          p.type,
        ),
      )
      .map(({ type, body, url, updatedAt }) => ({
        type,
        body,
        url,
        updatedAt,
      }));
    const policies = data.shopPolicies.filter(
      (p) => p.type === "REFUND_POLICY",
    );
    if (policies.length > 1)
      throw new Error("Multiple refund policies require review.");
    const policy = policies[0];
    truth.policy = policy?.body.trim()
      ? { status: "available", body: policy.body, url: policy.url }
      : { status: "missing", body: null, url: policy?.url ?? null };
  } catch {
    truth.issues.push(
      "Written refund policy unavailable. Verify installation and read_legal_policies permission.",
    );
  }
  try {
    const data = rulesSchema.parse(await payload(admin, RULES_QUERY)).data
      .returnPolicyProfiles;
    const defaults = data.nodes.filter((p) => p.default);
    const status =
      data.pageInfo.hasNextPage ||
      data.nodes.length !== 1 ||
      defaults.length !== 1
        ? "ambiguous"
        : defaults[0].returnRules === null
          ? "disabled"
          : "available";
    truth.rules = {
      status,
      profiles: data.nodes,
      hasNextPage: data.pageInfo.hasNextPage,
    };
    if (status === "ambiguous")
      truth.issues.push(
        "Multiple, missing or truncated profiles. Market/product applicability is not resolved.",
      );
    if (status === "disabled")
      truth.issues.push(
        "Structured default rules are disabled. Do not infer a return window.",
      );
  } catch {
    truth.issues.push(
      "Structured return rules unavailable. Verify read_legal_policies permission and the API schema.",
    );
  }
  if (options.includeDelivery)
    truth.delivery = await readDeliverySettings(admin);
  return truth;
}
