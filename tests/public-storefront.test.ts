/**
 * tests/public-storefront.test.ts
 *
 * Dev 1 Unit & Edge Case Tests for Public Storefront Ingestion:
 *  - SSRF protection & domain sanitization
 *  - Barcode / GTIN string preservation (leading zeros)
 *  - Parsing public /products.json into canonical EngineProduct records
 *  - Written policy extraction and HTML stripping
 *  - Agent directive audit (agents.md & robots.txt)
 *  - Edge case detection (password protection, headless 404, rate limits)
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { EngineProductSchema } from "../engine/data/product.js";
import {
  normalizeStoreDomain,
  isSafePublicDomain,
  cleanBarcode,
  stripHtmlToText,
  parsePublicProductsJson,
  parsePublicPoliciesJson,
  parsePublicAgentDirectives,
  fetchPublicCatalog,
  fetchPublicPolicies,
  fetchPublicAgentDirectives,
  fetchPublicStoreAuditSnapshot,
} from "../engine/parsers/index.js";

// ---------------------------------------------------------------------------
// 1. Domain Normalization & SSRF Protection
// ---------------------------------------------------------------------------

test("normalizeStoreDomain: correctly strips protocols, ports, userinfo, and paths", () => {
  assert.equal(
    normalizeStoreDomain("https://shop.myshopify.com/collections/all?page=1"),
    "shop.myshopify.com",
  );
  assert.equal(
    normalizeStoreDomain("http://user:pass@store.example.com:8080/products/item#anchor"),
    "store.example.com",
  );
  assert.equal(normalizeStoreDomain("  my-store.com/  "), "my-store.com");
  assert.equal(normalizeStoreDomain("HTTPS://UPPERCASE-STORE.COM"), "uppercase-store.com");
  assert.equal(normalizeStoreDomain(""), "");
});

test("isSafePublicDomain: blocks SSRF vectors (localhost, private IPs, metadata, invalid domains)", () => {
  // Loopback & Localhost
  assert.equal(isSafePublicDomain("localhost"), false);
  assert.equal(isSafePublicDomain("127.0.0.1"), false);
  assert.equal(isSafePublicDomain("::1"), false);
  assert.equal(isSafePublicDomain("0.0.0.0"), false);

  // Private RFC 1918 IPs
  assert.equal(isSafePublicDomain("10.0.0.1"), false);
  assert.equal(isSafePublicDomain("10.254.1.1"), false);
  assert.equal(isSafePublicDomain("172.16.0.1"), false);
  assert.equal(isSafePublicDomain("172.31.255.255"), false);
  assert.equal(isSafePublicDomain("192.168.1.1"), false);
  assert.equal(isSafePublicDomain("192.168.0.254"), false);

  // Cloud metadata endpoint (AWS / GCP / Azure)
  assert.equal(isSafePublicDomain("169.254.169.254"), false);
  assert.equal(isSafePublicDomain("169.254.1.1"), false);

  // Internal & Non-routable TLDs
  assert.equal(isSafePublicDomain("store.local"), false);
  assert.equal(isSafePublicDomain("dev.localhost"), false);
  assert.equal(isSafePublicDomain("backend.internal"), false);
  assert.equal(isSafePublicDomain("router.lan"), false);
  assert.equal(isSafePublicDomain("test-store.corp"), false);

  // Single-word hostnames (no dot)
  assert.equal(isSafePublicDomain("internal-server"), false);
  assert.equal(isSafePublicDomain("metadata"), false);

  // Injection / malformed characters
  assert.equal(isSafePublicDomain("store.com/evil"), false);
  assert.equal(isSafePublicDomain("store.com:443"), false);
  assert.equal(isSafePublicDomain("store.com;rm -rf"), false);
  assert.equal(isSafePublicDomain("user@store.com"), false);
  assert.equal(isSafePublicDomain(""), false);

  // Legitimate public storefront domains
  assert.equal(isSafePublicDomain("quick-e-mart.myshopify.com"), true);
  assert.equal(isSafePublicDomain("chef-depot.com"), true);
  assert.equal(isSafePublicDomain("equipment.supplies.co.uk"), true);
  assert.equal(isSafePublicDomain("sub-domain.store-front123.org"), true);
});

// ---------------------------------------------------------------------------
// 2. Barcode & GTIN Preservation
// ---------------------------------------------------------------------------

test("cleanBarcode: strictly preserves leading zeros as strings and rejects empty/zero", () => {
  // Leading zeros must NOT be stripped (never parse as number!)
  assert.equal(cleanBarcode("012345678905"), "012345678905");
  assert.equal(cleanBarcode("009876543210"), "009876543210");
  assert.equal(cleanBarcode("  045612378901  "), "045612378901");
  assert.equal(cleanBarcode("889012345678"), "889012345678");

  // Empty, zero, null literals must return null
  assert.equal(cleanBarcode(""), null);
  assert.equal(cleanBarcode("0"), null);
  assert.equal(cleanBarcode("null"), null);
  assert.equal(cleanBarcode("NULL"), null);
  assert.equal(cleanBarcode(null), null);
  assert.equal(cleanBarcode(undefined), null);
});

// ---------------------------------------------------------------------------
// 3. HTML Stripping
// ---------------------------------------------------------------------------

test("stripHtmlToText: removes markup, scripts, and entities cleanly", () => {
  const html = `
    <div>
      <script>alert("evil")</script>
      <h1>Return Policy</h1>
      <p>Items may be returned within <strong>30 days</strong> of delivery.&nbsp;Conditions apply.</p>
    </div>
  `;
  const text = stripHtmlToText(html);
  assert.equal(
    text,
    "Return Policy Items may be returned within 30 days of delivery. Conditions apply.",
  );
});

// ---------------------------------------------------------------------------
// 4. Products JSON Parsing -> Canonical EngineProduct
// ---------------------------------------------------------------------------

const MOCK_PRODUCTS_JSON = {
  products: [
    {
      id: 8812345678,
      title: "Atosa ATFS-40-NG 40 lb. Natural Gas Floor Fryer",
      handle: "atosa-atfs-40-ng-floor-fryer",
      body_html: "<p>Heavy-duty commercial deep fryer with 102,000 BTU output.</p>",
      published_at: "2026-01-15T12:00:00Z",
      created_at: "2026-01-10T10:00:00Z",
      updated_at: "2026-02-01T15:30:00Z",
      vendor: "Atosa USA",
      product_type: "Commercial Deep Fryers",
      tags: ["commercial", "specs:btu=102000", "specs:gas_type=Natural Gas", "voltage:115V"],
      variants: [
        {
          id: 44123456789,
          title: "Standard / Natural Gas",
          price: "1899.00",
          sku: "ATFS-40-NG",
          barcode: "012345678905", // Has leading zero!
          inventory_quantity: 12,
        },
      ],
      images: [
        {
          id: 111222333,
          src: "//cdn.shopify.com/s/files/1/0001/fryer.jpg",
          alt: "Atosa ATFS-40-NG Floor Fryer Front View",
        },
      ],
    },
    {
      id: 8812345679,
      title: "True T-49-HC Reach-In Refrigerator",
      handle: "true-t-49-hc-refrigerator",
      body_html: "<p>Solid two-door commercial refrigerator.</p>",
      published_at: null, // Draft / unpublished
      updated_at: "2026-02-05T09:00:00Z",
      vendor: "True Manufacturing",
      product_type: "Commercial Refrigeration",
      tags: "refrigerant:R290, specs:doors=2",
      variants: [
        {
          id: 44123456790,
          title: "Solid Door",
          price: "3499.00",
          sku: "T-49-HC",
          barcode: "", // Empty barcode -> null
          inventory_quantity: 4,
        },
        {
          id: 44123456791,
          title: "Glass Door",
          price: "3999.00",
          sku: "T-49G-HC",
          barcode: "098765432101",
          inventory_quantity: 2,
        },
      ],
      images: [],
    },
  ],
};

test("parsePublicProductsJson: maps raw JSON into schema-valid EngineProduct[]", () => {
  const products = parsePublicProductsJson(MOCK_PRODUCTS_JSON);
  assert.equal(products.length, 2);

  // First product checks
  const p1 = products[0];
  assert.equal(p1.id, "gid://shopify/Product/8812345678");
  assert.equal(p1.handle, "atosa-atfs-40-ng-floor-fryer");
  assert.equal(p1.title, "Atosa ATFS-40-NG 40 lb. Natural Gas Floor Fryer");
  assert.equal(p1.status, "ACTIVE");
  assert.equal(p1.source, "public_storefront");
  assert.equal(p1.vendor, "Atosa USA");
  assert.equal(p1.productType, "Commercial Deep Fryers");

  // Barcode leading zero preservation
  assert.equal(p1.variants.length, 1);
  assert.equal(p1.variants[0].id, "gid://shopify/ProductVariant/44123456789");
  assert.equal(p1.variants[0].barcode, "012345678905");
  assert.equal(p1.variants[0].sku, "ATFS-40-NG");
  assert.equal(p1.variants[0].price, "1899.00");
  assert.equal(p1.variants[0].inventoryQuantity, 12);

  // Image protocol prefixing and alt text
  assert.equal(p1.images.length, 1);
  assert.equal(p1.images[0].url, "https://cdn.shopify.com/s/files/1/0001/fryer.jpg");
  assert.equal(p1.images[0].altText, "Atosa ATFS-40-NG Floor Fryer Front View");

  // Structured attributes from tags
  assert.equal(p1.attributes["btu"], "102000");
  assert.equal(p1.attributes["gas_type"], "Natural Gas");
  assert.equal(p1.attributes["voltage"], "115V");
  assert.equal(p1.attributes["product_type"], "Commercial Deep Fryers");

  // Second product checks (draft status, multi-variant)
  const p2 = products[1];
  assert.equal(p2.status, "DRAFT");
  assert.equal(p2.variants.length, 2);
  assert.equal(p2.variants[0].barcode, null);
  assert.equal(p2.variants[1].barcode, "098765432101");
  assert.equal(p2.attributes["refrigerant"], "R290");
  assert.equal(p2.attributes["doors"], "2");

  // Strict EngineProductSchema validation on all produced records
  for (const p of products) {
    assert.doesNotThrow(() => EngineProductSchema.parse(p));
  }
});

test("parsePublicProductsJson: handles malformed and edge-case inputs gracefully", () => {
  // Empty or invalid inputs
  assert.deepEqual(parsePublicProductsJson(null), []);
  assert.deepEqual(parsePublicProductsJson({}), []);
  assert.deepEqual(parsePublicProductsJson({ products: [] }), []);

  // Product with zero variants synthesizes a valid fallback variant
  const noVariantsJson = {
    products: [
      {
        id: 999,
        title: "Bare Product",
        handle: "bare-product",
        variants: [],
      },
    ],
  };
  const parsed = parsePublicProductsJson(noVariantsJson);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].variants.length, 1);
  assert.equal(parsed[0].variants[0].title, "Default Title");
  assert.equal(parsed[0].source, "public_storefront");
  assert.doesNotThrow(() => EngineProductSchema.parse(parsed[0]));
});

// ---------------------------------------------------------------------------
// 5. Policy Parsing
// ---------------------------------------------------------------------------

const MOCK_POLICIES_JSON = {
  policies: [
    {
      type: "REFUND_POLICY",
      title: "Refund Policy",
      body: "<p>Items may be returned within 30 days of delivery in original packaging.</p>",
      url: "https://shop.example.com/policies/refund-policy",
      updated_at: "2026-01-01T00:00:00Z",
    },
    {
      type: "SHIPPING_POLICY",
      title: "Shipping Policy",
      body: "We offer freight delivery across continental United States.",
      url: "https://shop.example.com/policies/shipping-policy",
    },
  ],
};

test("parsePublicPoliciesJson: correctly parses written policies and cleans HTML", () => {
  const policies = parsePublicPoliciesJson(MOCK_POLICIES_JSON, "shop.example.com");
  assert.equal(policies.length, 2);

  const refund = policies.find((p) => p.type === "REFUND_POLICY")!;
  assert.ok(refund);
  assert.equal(refund.title, "Refund Policy");
  assert.equal(refund.body, "Items may be returned within 30 days of delivery in original packaging.");
  assert.ok(refund.bodyHtml?.includes("<p>"));
  assert.equal(refund.url, "https://shop.example.com/policies/refund-policy");

  const shipping = policies.find((p) => p.type === "SHIPPING_POLICY")!;
  assert.ok(shipping);
  assert.equal(shipping.body, "We offer freight delivery across continental United States.");
});

test("parsePublicPoliciesJson: handles object format with refund_policy key", () => {
  const objectFormat = {
    refund_policy: {
      title: "30-Day Guarantee",
      body: "Full refund within 30 days.",
    },
    terms_of_service: {
      body: "Terms and conditions apply.",
    },
  };

  const policies = parsePublicPoliciesJson(objectFormat, "store.myshopify.com");
  assert.equal(policies.length, 2);
  assert.ok(policies.some((p) => p.type === "REFUND_POLICY" && p.body === "Full refund within 30 days."));
  assert.ok(policies.some((p) => p.type === "TERMS_OF_SERVICE"));
});

// ---------------------------------------------------------------------------
// 6. Agent Directives Parsing (agents.md & robots.txt)
// ---------------------------------------------------------------------------

test("parsePublicAgentDirectives: detects unconfigured template agents.md", () => {
  const defaultTemplate = `# Agents.md
This is a default Shopify agents.md file provided to assist AI assistants.
Store name: [Store Name]
`;
  const directives = parsePublicAgentDirectives(defaultTemplate, null);
  assert.equal(directives.agentsMd.present, true);
  assert.equal(directives.agentsMd.isDefaultTemplate, true);
  assert.ok(directives.agentsMd.content?.includes("default Shopify agents.md"));
});

test("parsePublicAgentDirectives: recognizes customized agents.md", () => {
  const customized = `# Chef Depot AI Directives
We are a commercial kitchen supply merchant. All dimensions are in inches.
Customer service email: support@chefdepot.com.
`;
  const directives = parsePublicAgentDirectives(customized, null);
  assert.equal(directives.agentsMd.present, true);
  assert.equal(directives.agentsMd.isDefaultTemplate, false);
});

test("parsePublicAgentDirectives: detects robots.txt crawler blockage", () => {
  const blockingRobots = `
User-agent: GPTBot
Disallow: /

User-agent: Googlebot
Allow: /
`;
  const directives = parsePublicAgentDirectives(null, blockingRobots);
  assert.equal(directives.robotsTxt.present, true);
  assert.equal(directives.robotsTxt.allowsAiAgents, false);

  const permissiveRobots = `
User-agent: *
Disallow: /admin
Disallow: /cart
`;
  const permissiveDirectives = parsePublicAgentDirectives(null, permissiveRobots);
  assert.equal(permissiveDirectives.robotsTxt.present, true);
  assert.equal(permissiveDirectives.robotsTxt.allowsAiAgents, true);
});

// ---------------------------------------------------------------------------
// 7. Network Fetchers with Mock fetchFn
// ---------------------------------------------------------------------------

test("fetchPublicCatalog: fetches and converts catalog successfully", async () => {
  const mockFetch: typeof fetch = async (url) => {
    assert.ok(String(url).includes("products.json?limit=25&page=1"));
    return new Response(JSON.stringify(MOCK_PRODUCTS_JSON), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const result = await fetchPublicCatalog("chef-depot.myshopify.com", {
    fetchFn: mockFetch,
  });

  assert.equal(result.status, "success");
  assert.equal(result.products.length, 2);
  assert.equal(result.totalFetched, 2);
  assert.equal(result.hasMore, false);
});

test("fetchPublicCatalog: detects password-protected storefronts", async () => {
  // Scenario A: 302 redirect to /password
  const redirectFetch: typeof fetch = async () => {
    const res = new Response("", { status: 200 });
    Object.defineProperty(res, "redirected", { value: true });
    Object.defineProperty(res, "url", { value: "https://store.myshopify.com/password" });
    return res;
  };

  const resA = await fetchPublicCatalog("store.myshopify.com", { fetchFn: redirectFetch });
  assert.equal(resA.status, "password_protected");

  // Scenario B: HTML password entry form
  const htmlPasswordFetch: typeof fetch = async () => {
    return new Response(
      `<html><body><form action="/password" method="post"><input type="password" name="password"></form></body></html>`,
      { status: 200, headers: { "Content-Type": "text/html" } },
    );
  };

  const resB = await fetchPublicCatalog("store.myshopify.com", { fetchFn: htmlPasswordFetch });
  assert.equal(resB.status, "password_protected");
});

test("fetchPublicCatalog: detects headless 404 and rate limit 429", async () => {
  // 404 headless
  const notFoundFetch: typeof fetch = async () => {
    return new Response("Not Found", { status: 404 });
  };
  const res404 = await fetchPublicCatalog("headless-store.com", { fetchFn: notFoundFetch });
  assert.equal(res404.status, "headless_or_not_found");

  // 429 rate limit
  const rateLimitFetch: typeof fetch = async () => {
    return new Response("Too Many Requests", { status: 429 });
  };
  const res429 = await fetchPublicCatalog("popular-store.com", { fetchFn: rateLimitFetch });
  assert.equal(res429.status, "rate_limited");
});

test("fetchPublicCatalog: blocks SSRF domain before network call", async () => {
  let called = false;
  const mockFetch: typeof fetch = async () => {
    called = true;
    return new Response("{}");
  };

  const res = await fetchPublicCatalog("http://169.254.169.254/latest/meta-data", {
    fetchFn: mockFetch,
  });

  assert.equal(called, false);
  assert.equal(res.status, "error");
  assert.ok(res.error?.includes("SSRF protection"));
});

test("fetchPublicStoreAuditSnapshot: integrates catalog, policies, and directives", async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/products.json")) {
      return new Response(JSON.stringify(MOCK_PRODUCTS_JSON), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/policies.json")) {
      return new Response(JSON.stringify(MOCK_POLICIES_JSON), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/agents.md")) {
      return new Response("# Store AI Guidelines\nCustomized store guidelines.", {
        status: 200,
      });
    }
    if (url.includes("/robots.txt")) {
      return new Response("User-agent: *\nDisallow: /cart", {
        status: 200,
      });
    }
    return new Response("Not found", { status: 404 });
  };

  const snapshot = await fetchPublicStoreAuditSnapshot("chef-depot.myshopify.com", {
    fetchFn: mockFetch,
  });

  assert.equal(snapshot.domain, "chef-depot.myshopify.com");
  assert.equal(snapshot.status, "success");
  assert.equal(snapshot.catalog.products.length, 2);
  assert.equal(snapshot.policies.policies.length, 2);
  assert.equal(snapshot.directives.agentsMd.present, true);
  assert.equal(snapshot.directives.agentsMd.isDefaultTemplate, false);
  assert.equal(snapshot.directives.robotsTxt.allowsAiAgents, true);
});
