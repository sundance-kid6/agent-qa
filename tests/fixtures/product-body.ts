import fixture from "../../app/fixtures/product-demo.json";
export const response = (body: unknown) => ({
  ok: true,
  json: async () => body,
});
export function body(shop = "demo.myshopify.com") {
  return {
    data: {
      shop: { myshopifyDomain: shop },
      products: {
        nodes: fixture.products.map((p, i) => ({
          id: "gid://shopify/Product/" + i,
          handle: p.handle,
          title: p.title,
          descriptionHtml: p.descriptionHtml,
          vendor: p.vendor,
          productType: p.productType,
          status: "ACTIVE",
          publishedAt: "2026-11-01",
          variants: {
            nodes: p.variants.map((v, j) => ({
              id: "gid://shopify/ProductVariant/" + j,
              price: v.price,
              sku: v.sku,
              barcode: v.barcode,
              selectedOptions: Object.entries(v.options).map(
                ([name, value]) => ({ name, value }),
              ),
            })),
            pageInfo: { hasNextPage: false },
          },
          metafields: {
            nodes: Object.entries(p.metafields).map(([key, value]) => ({
              namespace: key.split(".")[0],
              key: key.split(".")[1],
              value,
            })),
            pageInfo: { hasNextPage: false },
          },
        })),
        pageInfo: { hasNextPage: false },
      },
    },
    extensions: {
      cost: {
        requestedQueryCost: 500,
        actualQueryCost: 32,
        throttleStatus: {
          currentlyAvailable: 968,
          restoreRate: 100,
          maximumAvailable: 1000,
        },
      },
    },
  };
}
