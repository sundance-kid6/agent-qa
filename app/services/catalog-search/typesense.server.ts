import { createHash } from "node:crypto";
import { z } from "zod";
export class TypesenseError extends Error {
  constructor() {
    super("Typesense search is unavailable.");
  }
}
export function typesenseConfigured() {
  return !!(process.env.TYPESENSE_URL && process.env.TYPESENSE_API_KEY);
}
export function shopIndexPrefix(shop: string) {
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop))
    throw new TypesenseError();
  return `ar_products_v1_${createHash("sha256").update(shop).digest("hex").slice(0, 32)}_`;
}
export function indexName(shop: string, runId: string) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(runId)) throw new TypesenseError();
  return shopIndexPrefix(shop) + runId.replace(/-/g, "");
}
function configuration() {
  try {
    const url = new URL(process.env.TYPESENSE_URL ?? "");
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      !process.env.TYPESENSE_API_KEY
    )
      throw Error();
    return { url, key: process.env.TYPESENSE_API_KEY };
  } catch {
    throw new TypesenseError();
  }
}
export async function typesenseRequest(
  path: string,
  init: RequestInit = {},
  send: typeof fetch = fetch,
  timeout = 4000,
) {
  const { url, key } = configuration();
  try {
    const response = await send(new URL(path, url), {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
      headers: {
        "X-TYPESENSE-API-KEY": key,
        "Content-Type": "application/json",
        ...init.headers,
      },
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (
        response.status === 409 &&
        init.method === "POST" &&
        path === "/collections"
      )
        return null;
      throw new TypesenseError();
    }
    const reader = response.body?.getReader();
    if (!reader) throw new TypesenseError();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2_000_000) throw new TypesenseError();
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return Buffer.concat(chunks).toString("utf8");
  } catch {
    throw new TypesenseError();
  }
}
export const indexSchema = (name: string) => ({
  name,
  fields: [
    { name: "product_id", type: "string", facet: true, sort: true },
    { name: "title", type: "string" },
    { name: "sku", type: "string" },
    { name: "variant_title", type: "string" },
    { name: "vendor", type: "string", facet: true },
    { name: "product_type", type: "string", facet: true },
    { name: "category_id", type: "string", facet: true },
    { name: "category_path", type: "string", facet: true },
    { name: "vendor_key", type: "string", facet: true },
    { name: "product_type_key", type: "string", facet: true },
    { name: "category_key", type: "string", facet: true },
  ],
  token_separators: ["-"],
  symbols_to_index: ["-"],
});
export async function ensureSearchIndex(
  shop: string,
  runId: string,
  send: typeof fetch = fetch,
) {
  await typesenseRequest(
    "/collections",
    {
      method: "POST",
      body: JSON.stringify(indexSchema(indexName(shop, runId))),
    },
    send,
    10000,
  );
}
export type IndexProduct = {
  id: string;
  title: string;
  vendor: string;
  productType?: string;
  category?: { id?: string; fullName?: string; name: string } | null;
};
export type IndexVariant = { id: string; sku: string | null; title?: string };
export function filterKey(value: string) {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}
export function indexRecords(
  product: IndexProduct,
  variants: IndexVariant[],
  includeParent = false,
) {
  const base = {
    product_id: product.id,
    title: product.title,
    vendor: product.vendor,
    product_type: product.productType ?? "",
    category_id: (product.category?.id ?? "").replace(
      "gid://shopify/TaxonomyCategory/",
      "",
    ),
    category_path: product.category?.fullName ?? product.category?.name ?? "",
  };
  Object.assign(base, {
    vendor_key: filterKey(base.vendor),
    product_type_key: filterKey(base.product_type),
    category_key: filterKey(base.category_id),
  });
  return [
    ...(includeParent
      ? [
          {
            ...base,
            id: createHash("sha256")
              .update(product.id + ":parent")
              .digest("hex"),
            sku: "",
            variant_title: "",
          },
        ]
      : []),
    ...variants.map((v) => ({
      ...base,
      id: createHash("sha256")
        .update(product.id + ":" + v.id)
        .digest("hex"),
      sku: v.sku ?? "",
      variant_title: v.title ?? "",
    })),
  ];
}
export async function importSearchRecords(
  shop: string,
  runId: string,
  records: ReturnType<typeof indexRecords>,
  send: typeof fetch = fetch,
) {
  if (!records.length) return;
  const raw = await typesenseRequest(
    `/collections/${indexName(shop, runId)}/documents/import?action=upsert`,
    {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: records.map((r) => JSON.stringify(r)).join("\n"),
    },
    send,
    10000,
  );
  try {
    const rows = raw!
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
    if (rows.length !== records.length || rows.some((r) => r.success !== true))
      throw Error();
  } catch {
    throw new TypesenseError();
  }
}
const hitSchema = z.object({
  document: z.object({
    product_id: z.string().regex(/^gid:\/\/shopify\/Product\/\d+$/),
    title: z.string().max(1024),
    vendor: z.string().max(1024),
  }),
});
const resultsSchema = z.object({
  found: z.number().nonnegative(),
  grouped_hits: z.array(z.object({ hits: z.array(hitSchema).max(1) })).max(25),
});
export function searchParameters(params: URLSearchParams, size = 25) {
  const after = params.get("after");
  const page = after ? Number(after.split(":").at(-1)) : 1;
  if (after && !/^ts:[a-zA-Z0-9_-]{1,64}:[0-9]+$/.test(after))
    throw new TypesenseError();
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
    throw new TypesenseError();
  const filters = [
    ["vendor_key", params.get("vendor")],
    ["product_type_key", params.get("category")],
    ["category_key", params.get("categoryId")],
  ]
    .filter(([, v]) => v?.trim())
    .map(([k, v]) => `${k}:=${filterKey(v!.trim().slice(0, 120))}`);
  return new URLSearchParams({
    q: (params.get("q") ?? "").trim().slice(0, 120) || "*",
    query_by: "sku,title,variant_title,vendor,product_type,category_path",
    query_by_weights: "8,4,2,1,1,1",
    num_typos: "0,2,2,1,1,1",
    enable_typos_for_numerical_tokens: "false",
    enable_typos_for_alpha_numerical_tokens: "false",
    drop_tokens_threshold: "0",
    prefix: "true,true,true,true,true,true",
    group_by: "product_id",
    group_limit: "1",
    sort_by: "_text_match:desc,product_id:asc",
    group_max_candidates: "100001",
    per_page: String(Math.max(1, Math.min(25, size))),
    page: String(page),
    include_fields: "product_id,title,vendor",
    highlight_fields: "none",
    ...(filters.length ? { filter_by: filters.join(" && ") } : {}),
  });
}
export async function searchProductIds(
  shop: string,
  runId: string,
  params: URLSearchParams,
  size = 25,
  send: typeof fetch = fetch,
) {
  if (params.get("after") && !params.get("after")!.startsWith(`ts:${runId}:`))
    throw new TypesenseError();
  const query = searchParameters(params, size);
  const raw = await typesenseRequest(
    `/collections/${indexName(shop, runId)}/documents/search?${query}`,
    {},
    send,
    1800,
  );
  try {
    const parsed = resultsSchema.parse(JSON.parse(raw!));
    const ids = parsed.grouped_hits
      .map((g) => g.hits[0]?.document.product_id)
      .filter((id): id is string => !!id);
    if (new Set(ids).size !== ids.length) throw Error();
    const page = Number(query.get("page")),
      perPage = Number(query.get("per_page"));
    return {
      ids,
      suggestions: parsed.grouped_hits.flatMap((g) =>
        g.hits.map((h) => ({
          id: h.document.product_id,
          title: h.document.title,
          vendor: h.document.vendor,
        })),
      ),
      hasNextPage: parsed.found > page * perPage,
      endCursor: `ts:${runId}:${page + 1}`,
    };
  } catch {
    throw new TypesenseError();
  }
}
export async function purgeSearchIndexes(
  shop: string,
  keep: string[] = [],
  send: typeof fetch = fetch,
) {
  if (!typesenseConfigured()) return;
  const prefix = shopIndexPrefix(shop);
  const rows = z
    .array(z.object({ name: z.string() }))
    .parse(JSON.parse((await typesenseRequest("/collections", {}, send))!));
  for (const row of rows) {
    if (row.name.startsWith(prefix) && !keep.includes(row.name))
      await typesenseRequest(
        `/collections/${encodeURIComponent(row.name)}`,
        { method: "DELETE" },
        send,
      );
  }
}
