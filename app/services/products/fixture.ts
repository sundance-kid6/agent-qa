import { z } from "zod";
import raw from "../../fixtures/product-demo.json";
const fact = z.object({
  handle: z.string(),
  title: z.string(),
  descriptionHtml: z.string(),
  vendor: z.string(),
  productType: z.string(),
  variants: z.array(
    z.object({
      sku: z.string(),
      barcode: z.string(),
      price: z.string(),
      options: z.record(z.string(), z.string()),
    }),
  ),
  metafields: z.record(z.string(), z.string()),
});
export const productFixture = {
  ...raw,
  products: z.array(fact).parse(raw.products),
};
