/**
 * engine/parsers/public-storefront.ts
 *
 * Dev 1 Engine Architecture · Unauthenticated Catalog & Policy Ingestion
 *
 * Ingests Shopify storefront data without requiring app installation, OAuth,
 * or GraphQL API access. Powers:
 *  1. Free 1-Page Pre-Install Audits (25 products + written policies)
 *  2. Consulting Sprint client onboarding (from public store URL)
 *  3. Storefront AI agent directive checks (agents.md & robots.txt)
 *
 * Standardizes all products directly into the canonical EngineProduct schema
 * with `source: "public_storefront"`.
 *
 * Rules:
 *  - Enforce SSRF protection (reject localhost, loopback, private RFC 1918 IPs).
 *  - Never cast barcodes/GTINs to numbers; preserve leading zeros as strings.
 *  - Handle password-protected, headless, and rate-limited stores gracefully.
 *  - Only plain TypeScript + Zod (no React, Prisma, or Shopify session imports).
 */

import {
  EngineProductSchema,
  type EngineProduct,
  type EngineVariant,
  type EngineImage,
} from "../data/product.js";

// ---------------------------------------------------------------------------
// Types & Interfaces
// ---------------------------------------------------------------------------

export type PublicPolicyType =
  | "REFUND_POLICY"
  | "SHIPPING_POLICY"
  | "TERMS_OF_SERVICE"
  | "PRIVACY_POLICY"
  | "LEGAL_NOTICE"
  | "SUBSCRIPTION_POLICY"
  | "CONTACT_INFORMATION";

export interface PublicPolicy {
  type: PublicPolicyType;
  title: string;
  body: string;
  bodyHtml?: string | null;
  url: string;
  updatedAt?: string | null;
}

export type PublicCatalogStatus =
  | "success"
  | "password_protected"
  | "headless_or_not_found"
  | "rate_limited"
  | "error";

export interface PublicCatalogResult {
  status: PublicCatalogStatus;
  products: EngineProduct[];
  totalFetched: number;
  hasMore: boolean;
  error?: string;
}

export interface PublicPoliciesResult {
  status: "success" | "unavailable" | "password_protected" | "error";
  policies: PublicPolicy[];
  error?: string;
}

export interface PublicAgentDirectives {
  agentsMd: {
    present: boolean;
    isDefaultTemplate: boolean;
    content: string | null;
  };
  robotsTxt: {
    present: boolean;
    allowsAiAgents: boolean;
    rawText: string | null;
  };
}

export interface PublicStoreAuditSnapshot {
  domain: string;
  timestamp: string;
  status: "success" | "password_protected" | "headless_or_not_found" | "error";
  catalog: PublicCatalogResult;
  policies: PublicPoliciesResult;
  directives: PublicAgentDirectives;
  error?: string;
}

export interface FetchOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface PublicCatalogOptions extends FetchOptions {
  limit?: number; // default: 25 (max: 250)
  page?: number;  // default: 1
}

export interface PublicSnapshotOptions extends FetchOptions {
  productLimit?: number; // default: 25
}

// ---------------------------------------------------------------------------
// SSRF Protection & Domain Normalization
// ---------------------------------------------------------------------------

/**
 * Normalizes user-supplied store URL or hostname into a clean FQDN domain string.
 * Strips protocols, userinfo, ports, paths, query strings, and trailing slashes.
 *
 * Example:
 *  "https://shop.myshopify.com/collections/all?page=1" -> "shop.myshopify.com"
 *  "store.example.com:443"                             -> "store.example.com"
 *  "user:pass@mystore.com/"                            -> "mystore.com"
 */
export function normalizeStoreDomain(input: string): string {
  if (!input || typeof input !== "string") return "";
  let s = input.trim();

  // Strip protocol if present
  s = s.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, "");

  // Strip userinfo (e.g. user:pass@)
  s = s.replace(/^[^@/]+@/, "");

  // Strip path, query string, hash
  s = s.replace(/[/?#].*$/, "");

  // Strip port (:443, :8080)
  s = s.replace(/:\d+$/, "");

  // Strip leading/trailing dots and slashes
  s = s.replace(/^[./]+|[./]+$/g, "");

  return s.toLowerCase();
}

/**
 * Validates whether a normalized domain is safe for public storefront HTTP requests.
 * Blocks SSRF attacks against:
 *  - localhost / loopback addresses (127.0.0.1, ::1)
 *  - Private IPv4 ranges (RFC 1918: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
 *  - Cloud metadata endpoints (169.254.169.254 / link-local 169.254.0.0/16)
 *  - Multicast / broadcast / reserved addresses
 *  - Internal non-routable TLDs (.local, .internal, .localhost, .lan, etc.)
 *  - Hostnames without public FQDN domain structure
 */
export function isSafePublicDomain(domain: string): boolean {
  if (!domain || typeof domain !== "string") return false;
  const d = domain.trim().toLowerCase();
  if (d.length === 0 || d.length > 253) return false;

  // Reject invalid characters (spaces, slashes, colons, control chars, wildcards)
  if (/[\s/:\\@%?#*]/.test(d)) return false;

  // Reject literal localhost and IPv6 loopback
  if (d === "localhost" || d === "::1" || d === "0.0.0.0") return false;

  // Reject internal / non-routable TLDs
  const internalTldPattern = /\.(local|localhost|internal|lan|localdomain|home|corp|test|example|invalid)$/i;
  if (internalTldPattern.test(d)) return false;

  // Single-label hostnames without a dot (e.g. "router", "metadata", "host")
  if (!d.includes(".")) return false;

  // Check if domain is an IPv4 literal
  const ipv4Pattern = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  const ipMatch = d.match(ipv4Pattern);
  if (ipMatch) {
    const [, o1, o2, o3, o4] = ipMatch.map(Number);
    if (o1 > 255 || o2 > 255 || o3 > 255 || o4 > 255) return false;

    // Loopback: 127.0.0.0/8
    if (o1 === 127) return false;
    // Current network / Zero: 0.0.0.0/8
    if (o1 === 0) return false;
    // RFC 1918 Private Class A: 10.0.0.0/8
    if (o1 === 10) return false;
    // RFC 1918 Private Class B: 172.16.0.0/12
    if (o1 === 172 && o2 >= 16 && o2 <= 31) return false;
    // RFC 1918 Private Class C: 192.168.0.0/16
    if (o1 === 192 && o2 === 168) return false;
    // Link-local / Cloud metadata: 169.254.0.0/16 (e.g. 169.254.169.254)
    if (o1 === 169 && o2 === 254) return false;
    // Carrier-grade NAT: 100.64.0.0/10
    if (o1 === 100 && o2 >= 64 && o2 <= 127) return false;
    // Multicast & Reserved: 224.0.0.0+
    if (o1 >= 224) return false;

    // Reject all raw IPv4 addresses for storefront ingestion — stores use FQDN hostnames
    return false;
  }

  // Enforce standard FQDN hostname syntax
  const fqdnPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  return fqdnPattern.test(d);
}

// ---------------------------------------------------------------------------
// Barcode, String, and HTML Cleaning Helpers
// ---------------------------------------------------------------------------

/**
 * Normalizes barcode / GTIN strings while strictly preserving leading zeros.
 * Returns null if empty, "0", or "null".
 */
export function cleanBarcode(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (s === "" || s === "0" || s.toLowerCase() === "null") return null;
  return s;
}

/**
 * Strips HTML tags, script/style blocks, and entities to extract plain text.
 * Mirrors the plainPolicy() implementation in app/services/returns-compare.ts.
 */
export function stripHtmlToText(html: string): string {
  if (!html || typeof html !== "string") return "";
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function trimOrNull(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const s = val.trim();
  return s.length > 0 ? s : null;
}

function normalizeImageUrl(src: unknown): string | null {
  if (typeof src !== "string") return null;
  let url = src.trim();
  if (!url) return null;
  if (url.startsWith("//")) {
    url = `https:${url}`;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Parsing: Public JSON -> EngineProduct[]
// ---------------------------------------------------------------------------

interface RawVariant {
  id?: number | string;
  title?: string;
  sku?: string | null;
  barcode?: string | null;
  price?: string | number | null;
  inventory_quantity?: number | null;
  [key: string]: unknown;
}

interface RawImage {
  id?: number | string;
  src?: string;
  alt?: string | null;
  [key: string]: unknown;
}

interface RawProduct {
  id?: number | string;
  title?: string;
  handle?: string;
  body_html?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  vendor?: string | null;
  product_type?: string | null;
  tags?: string[] | string;
  variants?: RawVariant[];
  images?: RawImage[];
  options?: Array<{ name?: string; values?: string[] }>;
  [key: string]: unknown;
}

/**
 * Pure parser: converts raw Shopify `/products.json` or `/products/{handle}.json`
 * payload into validated EngineProduct[] records.
 */
export function parsePublicProductsJson(jsonData: unknown): EngineProduct[] {
  if (!jsonData || typeof jsonData !== "object") return [];

  let rawList: RawProduct[] = [];
  if ("products" in jsonData && Array.isArray((jsonData as { products: unknown }).products)) {
    rawList = (jsonData as { products: RawProduct[] }).products;
  } else if ("product" in jsonData && typeof (jsonData as { product: unknown }).product === "object") {
    rawList = [(jsonData as { product: RawProduct }).product];
  } else if (Array.isArray(jsonData)) {
    rawList = jsonData as RawProduct[];
  }

  const results: EngineProduct[] = [];

  for (const raw of rawList) {
    if (!raw || typeof raw !== "object") continue;

    const handle = trimOrNull(raw.handle) ?? `product-${raw.id ?? Math.random().toString(36).slice(2, 8)}`;
    const id = raw.id ? `gid://shopify/Product/${raw.id}` : `public://product/${handle}`;
    const title = trimOrNull(raw.title) ?? handle;
    const descriptionHtml = trimOrNull(raw.body_html);
    const productType = trimOrNull(raw.product_type);
    const vendor = trimOrNull(raw.vendor);
    const status: "ACTIVE" | "DRAFT" = raw.published_at ? "ACTIVE" : "DRAFT";
    const updatedAt = trimOrNull(raw.updated_at);

    // Images
    const images: EngineImage[] = [];
    if (Array.isArray(raw.images)) {
      for (const img of raw.images) {
        const url = normalizeImageUrl(img?.src);
        if (url) {
          images.push({
            url,
            altText: trimOrNull(img?.alt),
          });
        }
      }
    }

    // Variants (must have >= 1)
    const rawVariants = Array.isArray(raw.variants) && raw.variants.length > 0 ? raw.variants : [{}];
    const variants: EngineVariant[] = rawVariants.map((v, idx) => {
      const varId = v.id ? `gid://shopify/ProductVariant/${v.id}` : `public://variant/${handle}/${idx}`;
      const varTitle = trimOrNull(v.title) ?? "Default Title";
      const sku = trimOrNull(v.sku);
      const barcode = cleanBarcode(v.barcode);
      const price = v.price !== undefined && v.price !== null ? String(v.price).trim() : null;
      const inventoryQuantity =
        typeof v.inventory_quantity === "number" && Number.isFinite(v.inventory_quantity)
          ? Math.floor(v.inventory_quantity)
          : null;

      return {
        id: varId,
        title: varTitle,
        sku,
        barcode,
        price,
        inventoryQuantity,
      };
    });

    // Attributes: extracted from tags (e.g. "specs:voltage=208V", "material:stainless")
    const attributes: Record<string, string> = {};

    let tagList: string[] = [];
    if (Array.isArray(raw.tags)) {
      tagList = raw.tags.map((t) => String(t).trim()).filter(Boolean);
    } else if (typeof raw.tags === "string") {
      tagList = raw.tags.split(",").map((t) => t.trim()).filter(Boolean);
    }

    for (const tag of tagList) {
      if (tag.includes("=")) {
        const eqIdx = tag.indexOf("=");
        let k = tag.slice(0, eqIdx).replace(/^specs:/i, "").trim();
        const v = tag.slice(eqIdx + 1).trim();
        if (k && v) attributes[k] = v;
      } else if (tag.includes(":")) {
        const colIdx = tag.indexOf(":");
        let k = tag.slice(0, colIdx).replace(/^specs:/i, "").trim();
        const v = tag.slice(colIdx + 1).trim();
        if (k && v) attributes[k] = v;
      }
    }

    // Capture standard single-value options into attributes
    if (Array.isArray(raw.options)) {
      for (const opt of raw.options) {
        if (opt?.name && Array.isArray(opt.values) && opt.values.length === 1) {
          const optVal = trimOrNull(opt.values[0]);
          if (optVal) {
            attributes[opt.name.toLowerCase()] = optVal;
          }
        }
      }
    }

    if (productType && !attributes["product_type"]) {
      attributes["product_type"] = productType;
    }
    if (vendor && !attributes["vendor"]) {
      attributes["vendor"] = vendor;
    }

    const validated = EngineProductSchema.safeParse({
      id,
      handle,
      title,
      descriptionHtml,
      productType,
      vendor,
      attributes,
      images,
      variants,
      status,
      updatedAt,
      source: "public_storefront",
    });

    if (validated.success) {
      results.push(validated.data);
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Parsing: Policies & Agent Directives
// ---------------------------------------------------------------------------

function normalizePolicyType(rawType: string): PublicPolicyType | null {
  const t = rawType.trim().toLowerCase().replace(/[-_\s]+/g, "_");
  if (t.includes("refund")) return "REFUND_POLICY";
  if (t.includes("shipping")) return "SHIPPING_POLICY";
  if (t.includes("terms")) return "TERMS_OF_SERVICE";
  if (t.includes("privacy")) return "PRIVACY_POLICY";
  if (t.includes("legal")) return "LEGAL_NOTICE";
  if (t.includes("subscription")) return "SUBSCRIPTION_POLICY";
  if (t.includes("contact")) return "CONTACT_INFORMATION";
  return null;
}

function defaultTitleForType(type: PublicPolicyType): string {
  switch (type) {
    case "REFUND_POLICY":
      return "Refund Policy";
    case "SHIPPING_POLICY":
      return "Shipping Policy";
    case "TERMS_OF_SERVICE":
      return "Terms of Service";
    case "PRIVACY_POLICY":
      return "Privacy Policy";
    case "LEGAL_NOTICE":
      return "Legal Notice";
    case "SUBSCRIPTION_POLICY":
      return "Subscription Policy";
    case "CONTACT_INFORMATION":
      return "Contact Information";
  }
}

function defaultHandleForType(type: PublicPolicyType): string {
  switch (type) {
    case "REFUND_POLICY":
      return "refund-policy";
    case "SHIPPING_POLICY":
      return "shipping-policy";
    case "TERMS_OF_SERVICE":
      return "terms-of-service";
    case "PRIVACY_POLICY":
      return "privacy-policy";
    case "LEGAL_NOTICE":
      return "legal-notice";
    case "SUBSCRIPTION_POLICY":
      return "subscription-policy";
    case "CONTACT_INFORMATION":
      return "contact-information";
  }
}

/**
 * Pure parser: extracts written policies from Shopify `/policies.json` or policy object.
 */
export function parsePublicPoliciesJson(jsonData: unknown, storeDomain = ""): PublicPolicy[] {
  if (!jsonData || typeof jsonData !== "object") return [];

  const policies: PublicPolicy[] = [];

  // Format A: { policies: [ { type: "REFUND_POLICY", body: "...", ... } ] }
  if ("policies" in jsonData && Array.isArray((jsonData as { policies: unknown }).policies)) {
    const list = (jsonData as { policies: unknown[] }).policies;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const rawType = String(rec.type ?? rec.handle ?? "");
      const policyType = normalizePolicyType(rawType);
      if (!policyType) continue;

      const rawBody = String(rec.body ?? rec.body_html ?? "").trim();
      if (!rawBody) continue;

      const plainBody = stripHtmlToText(rawBody);
      const title = trimOrNull(rec.title) ?? defaultTitleForType(policyType);
      const url =
        trimOrNull(rec.url) ??
        (storeDomain ? `https://${storeDomain}/policies/${defaultHandleForType(policyType)}` : "");
      const updatedAt = trimOrNull(rec.updated_at ?? rec.updatedAt);

      policies.push({
        type: policyType,
        title,
        body: plainBody,
        bodyHtml: rawBody.includes("<") ? rawBody : null,
        url,
        updatedAt,
      });
    }
    return policies;
  }

  // Format B: { refund_policy: { body: "..." }, shipping_policy: { ... }, ... }
  const knownKeys: Record<string, PublicPolicyType> = {
    refund_policy: "REFUND_POLICY",
    shipping_policy: "SHIPPING_POLICY",
    terms_of_service: "TERMS_OF_SERVICE",
    privacy_policy: "PRIVACY_POLICY",
    legal_notice: "LEGAL_NOTICE",
  };

  for (const [key, policyType] of Object.entries(knownKeys)) {
    if (key in jsonData && typeof (jsonData as Record<string, unknown>)[key] === "object") {
      const rec = (jsonData as Record<string, Record<string, unknown>>)[key];
      if (!rec) continue;
      const rawBody = String(rec.body ?? rec.body_html ?? "").trim();
      if (!rawBody) continue;

      const plainBody = stripHtmlToText(rawBody);
      const title = trimOrNull(rec.title) ?? defaultTitleForType(policyType);
      const url =
        trimOrNull(rec.url) ??
        (storeDomain ? `https://${storeDomain}/policies/${defaultHandleForType(policyType)}` : "");
      const updatedAt = trimOrNull(rec.updated_at ?? rec.updatedAt);

      policies.push({
        type: policyType,
        title,
        body: plainBody,
        bodyHtml: rawBody.includes("<") ? rawBody : null,
        url,
        updatedAt,
      });
    }
  }

  return policies;
}

/**
 * Pure parser: evaluates `agents.md` content and `robots.txt` directives for AI crawlers.
 */
export function parsePublicAgentDirectives(
  agentsMdText: string | null,
  robotsTxtText: string | null,
): PublicAgentDirectives {
  // 1. Evaluate agents.md
  let agentsMdResult = {
    present: false,
    isDefaultTemplate: false,
    content: null as string | null,
  };

  if (agentsMdText && agentsMdText.trim().length > 0) {
    const trimmed = agentsMdText.trim();
    // Default template signatures:
    const isDefault =
      trimmed.includes("This is a default Shopify agents.md file") ||
      trimmed.includes("AGENTS_MD_UNCONFIGURED") ||
      (trimmed.includes("This file provides guidance for AI agents") &&
        (trimmed.includes("[Store Name]") || trimmed.includes("[Insert ") || trimmed.includes("[Add ")));

    agentsMdResult = {
      present: true,
      isDefaultTemplate: isDefault,
      content: trimmed,
    };
  }

  // 2. Evaluate robots.txt
  let robotsTxtResult = {
    present: false,
    allowsAiAgents: true,
    rawText: null as string | null,
  };

  if (robotsTxtText && robotsTxtText.trim().length > 0) {
    const raw = robotsTxtText.trim();
    // Check if AI agents or all agents are explicitly blocked from the entire store (Disallow: /)
    const blocksAiBot =
      /(?:User-agent:\s*(?:GPTBot|ClaudeBot|PerplexityBot|CCBot|\*)\s*\n(?:[^\n]*\n)*?Disallow:\s*\/\s*(?:\n|$))/i.test(
        raw,
      );

    robotsTxtResult = {
      present: true,
      allowsAiAgents: !blocksAiBot,
      rawText: raw,
    };
  }

  return {
    agentsMd: agentsMdResult,
    robotsTxt: robotsTxtResult,
  };
}

// ---------------------------------------------------------------------------
// Network Fetchers (Unauthenticated Storefront Endpoints)
// ---------------------------------------------------------------------------

function isPasswordProtectedHtml(html: string): boolean {
  if (!html || typeof html !== "string") return false;
  return (
    /<form[^>]*action=["']\/password["']/i.test(html) ||
    /<input[^>]*type=["']password["'][^>]*name=["']password["']/i.test(html) ||
    /shopify-password-protection/i.test(html) ||
    /<title>[^<]*password[^<]*<\/title>/i.test(html)
  );
}

/**
 * Fetches and parses a public Shopify product catalog from `/products.json`.
 *
 * @param domain   Store domain (e.g. "store.example.com" or "example.myshopify.com")
 * @param options  Pagination limit (1..250, default 25), page (default 1), fetchFn, timeoutMs
 */
export async function fetchPublicCatalog(
  domain: string,
  options: PublicCatalogOptions = {},
): Promise<PublicCatalogResult> {
  const cleanDomain = normalizeStoreDomain(domain);
  if (!isSafePublicDomain(cleanDomain)) {
    return {
      status: "error",
      products: [],
      totalFetched: 0,
      hasMore: false,
      error: `SSRF protection: Domain "${domain}" is not a valid, safe public storefront domain.`,
    };
  }

  const limit = Math.min(Math.max(1, options.limit ?? 25), 250);
  const page = Math.max(1, options.page ?? 1);
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10000;

  const url = `https://${cleanDomain}/products.json?limit=${limit}&page=${page}`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetchFn(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json, text/html;q=0.9",
        "User-Agent": "Mozilla/5.0 (compatible; StoreAuditAgent/1.0; +https://shopify-qa-ai.internal)",
      },
      redirect: "follow",
    });

    clearTimeout(timeoutId);

    // Check for password protection redirect
    if (response.redirected && response.url.includes("/password")) {
      return {
        status: "password_protected",
        products: [],
        totalFetched: 0,
        hasMore: false,
        error: "Storefront is password-protected (redirected to /password).",
      };
    }

    if (response.status === 429) {
      return {
        status: "rate_limited",
        products: [],
        totalFetched: 0,
        hasMore: false,
        error: "Shopify rate limit exceeded (HTTP 429).",
      };
    }

    if (response.status === 404) {
      return {
        status: "headless_or_not_found",
        products: [],
        totalFetched: 0,
        hasMore: false,
        error: "Products JSON endpoint returned 404 Not Found (possibly headless storefront).",
      };
    }

    const contentType = response.headers.get("content-type") ?? "";
    const bodyText = await response.text();

    if (isPasswordProtectedHtml(bodyText)) {
      return {
        status: "password_protected",
        products: [],
        totalFetched: 0,
        hasMore: false,
        error: "Storefront is password-protected.",
      };
    }

    if (!response.ok) {
      return {
        status: "error",
        products: [],
        totalFetched: 0,
        hasMore: false,
        error: `HTTP ${response.status}: ${response.statusText}`,
      };
    }

    if (contentType.includes("text/html") && !bodyText.trim().startsWith("{")) {
      return {
        status: "headless_or_not_found",
        products: [],
        totalFetched: 0,
        hasMore: false,
        error: "Storefront returned HTML instead of JSON for /products.json.",
      };
    }

    const json = JSON.parse(bodyText);
    const products = parsePublicProductsJson(json);

    return {
      status: "success",
      products,
      totalFetched: products.length,
      hasMore: products.length === limit,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      status: "error",
      products: [],
      totalFetched: 0,
      hasMore: false,
      error: `Failed to fetch public catalog: ${errorMsg}`,
    };
  }
}

/**
 * Fetches written store policies from `/policies.json` with fallback to standard policy pages.
 */
export async function fetchPublicPolicies(
  domain: string,
  options: FetchOptions = {},
): Promise<PublicPoliciesResult> {
  const cleanDomain = normalizeStoreDomain(domain);
  if (!isSafePublicDomain(cleanDomain)) {
    return {
      status: "error",
      policies: [],
      error: `SSRF protection: Domain "${domain}" is not a valid, safe public storefront domain.`,
    };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8000;

  // 1. Attempt /policies.json
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetchFn(`https://${cleanDomain}/policies.json`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      redirect: "follow",
    });

    clearTimeout(timeoutId);

    if (response.redirected && response.url.includes("/password")) {
      return { status: "password_protected", policies: [], error: "Storefront is password-protected." };
    }

    if (response.ok) {
      const bodyText = await response.text();
      if (isPasswordProtectedHtml(bodyText)) {
        return { status: "password_protected", policies: [], error: "Storefront is password-protected." };
      }
      try {
        const json = JSON.parse(bodyText);
        const parsed = parsePublicPoliciesJson(json, cleanDomain);
        if (parsed.length > 0) {
          return { status: "success", policies: parsed };
        }
      } catch {
        // Fallback to HTML endpoints
      }
    }
  } catch {
    // Fallback to individual HTML pages
  }

  // 2. Fallback: query standard HTML policy endpoints
  const fallbackEndpoints: Array<{ handle: string; type: PublicPolicyType; title: string }> = [
    { handle: "refund-policy", type: "REFUND_POLICY", title: "Refund Policy" },
    { handle: "shipping-policy", type: "SHIPPING_POLICY", title: "Shipping Policy" },
    { handle: "terms-of-service", type: "TERMS_OF_SERVICE", title: "Terms of Service" },
    { handle: "privacy-policy", type: "PRIVACY_POLICY", title: "Privacy Policy" },
  ];

  const scrapedPolicies: PublicPolicy[] = [];

  await Promise.all(
    fallbackEndpoints.map(async ({ handle, type, title }) => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        const policyUrl = `https://${cleanDomain}/policies/${handle}`;
        const res = await fetchFn(policyUrl, {
          signal: controller.signal,
          headers: { Accept: "text/html" },
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const html = await res.text();
          if (!isPasswordProtectedHtml(html)) {
            // Extract body text inside standard policy containers
            const match =
              html.match(/<div[^>]*class=["'][^"']*(?:shopify-policy__body|rte)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ??
              html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);

            const rawHtml = match ? match[1] : html;
            const plain = stripHtmlToText(rawHtml);
            if (plain.length > 30) {
              scrapedPolicies.push({
                type,
                title,
                body: plain,
                bodyHtml: rawHtml,
                url: policyUrl,
              });
            }
          }
        }
      } catch {
        // Continue fallback attempts
      }
    }),
  );

  if (scrapedPolicies.length > 0) {
    return { status: "success", policies: scrapedPolicies };
  }

  return {
    status: "unavailable",
    policies: [],
    error: "No public store policies found via JSON or HTML fallback.",
  };
}

/**
 * Fetches storefront `agents.md` and `robots.txt` files to evaluate AI agent readiness.
 */
export async function fetchPublicAgentDirectives(
  domain: string,
  options: FetchOptions = {},
): Promise<PublicAgentDirectives> {
  const cleanDomain = normalizeStoreDomain(domain);
  if (!isSafePublicDomain(cleanDomain)) {
    return parsePublicAgentDirectives(null, null);
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 5000;

  let agentsMdText: string | null = null;
  let robotsTxtText: string | null = null;

  await Promise.all([
    // Fetch agents.md
    (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        const res = await fetchFn(`https://${cleanDomain}/agents.md`, {
          signal: controller.signal,
          headers: { Accept: "text/plain, text/markdown" },
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          agentsMdText = await res.text();
        }
      } catch {
        // Ignored, stays null
      }
    })(),

    // Fetch robots.txt
    (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        const res = await fetchFn(`https://${cleanDomain}/robots.txt`, {
          signal: controller.signal,
          headers: { Accept: "text/plain" },
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          robotsTxtText = await res.text();
        }
      } catch {
        // Ignored, stays null
      }
    })(),
  ]);

  return parsePublicAgentDirectives(agentsMdText, robotsTxtText);
}

/**
 * High-level entry point: fetches a comprehensive pre-install audit snapshot
 * containing products, written policies, and agent directives in a single call.
 */
export async function fetchPublicStoreAuditSnapshot(
  domainOrUrl: string,
  options: PublicSnapshotOptions = {},
): Promise<PublicStoreAuditSnapshot> {
  const domain = normalizeStoreDomain(domainOrUrl);
  const timestamp = new Date().toISOString();

  if (!isSafePublicDomain(domain)) {
    const errorMsg = `SSRF protection: "${domainOrUrl}" is not a safe public domain.`;
    return {
      domain,
      timestamp,
      status: "error",
      catalog: { status: "error", products: [], totalFetched: 0, hasMore: false, error: errorMsg },
      policies: { status: "error", policies: [], error: errorMsg },
      directives: {
        agentsMd: { present: false, isDefaultTemplate: false, content: null },
        robotsTxt: { present: false, allowsAiAgents: true, rawText: null },
      },
      error: errorMsg,
    };
  }

  const [catalog, policies, directives] = await Promise.all([
    fetchPublicCatalog(domain, {
      limit: options.productLimit ?? 25,
      fetchFn: options.fetchFn,
      timeoutMs: options.timeoutMs,
    }),
    fetchPublicPolicies(domain, {
      fetchFn: options.fetchFn,
      timeoutMs: options.timeoutMs,
    }),
    fetchPublicAgentDirectives(domain, {
      fetchFn: options.fetchFn,
      timeoutMs: options.timeoutMs,
    }),
  ]);

  let status: PublicStoreAuditSnapshot["status"] = "success";
  if (catalog.status === "password_protected") {
    status = "password_protected";
  } else if (catalog.status === "headless_or_not_found") {
    status = "headless_or_not_found";
  } else if (catalog.status === "error") {
    status = "error";
  }

  return {
    domain,
    timestamp,
    status,
    catalog,
    policies,
    directives,
    error: catalog.error ?? policies.error,
  };
}
