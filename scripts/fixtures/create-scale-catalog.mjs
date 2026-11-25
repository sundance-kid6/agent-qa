import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
// Synthetic, deliberately similar products. Never import into a merchant store.
const output = resolve(process.argv[2] ?? "/tmp/agentready-scale-fixtures");
await mkdir(output, { recursive: true });
const types = [
  "Reach-In Refrigerators",
  "Reach-In Freezers",
  "Prep Tables",
  "Gas Ranges",
  "Convection Ovens",
  "Ice Machines",
  "Dishwashers",
  "Griddles",
  "Fryers",
  "Work Tables",
  "Food Mixers",
  "Food Slicers",
  "Display Cases",
  "Holding Cabinets",
  "Sinks",
];
const brands = [
  "Apex Test",
  "FrostLine Test",
  "CulinaryPro Test",
  "SteelWorks Test",
  "KitchenLab Test",
];
const headers = [
  "Handle",
  "Title",
  "Body (HTML)",
  "Vendor",
  "Type",
  "Tags",
  "Published",
  "Option1 Name",
  "Option1 Value",
  "Variant SKU",
  "Variant Grams",
  "Variant Inventory Policy",
  "Variant Fulfillment Service",
  "Variant Price",
  "Variant Requires Shipping",
  "Variant Taxable",
  "Status",
];
const csv = (value) => '"' + String(value).replaceAll('"', '""') + '"';
const rows = [headers];
const manifest = [];
for (let i = 1; i <= 10000; i++) {
  const n = String(i).padStart(5, "0"),
    type = types[(i - 1) % types.length],
    brand = brands[Math.floor((i - 1) / types.length) % brands.length];
  const voltage = i % 2 ? 115 : 230,
    capacity = 500 + (i % 5) * 100;
  const specs = type.includes("Refrigerator")
    ? `Temperature controller range: 33 F to 41 F. Voltage: ${voltage} V.`
    : type.includes("Freezer")
      ? `Temperature controller range: -10 F to 0 F. Voltage: ${voltage} V.`
      : type.includes("Table")
        ? `Load capacity: ${capacity} lbs. Dimensions: 30 x ${48 + (i % 3) * 12} inches.`
        : `Voltage: ${voltage} V. Electrical phase: single phase.`;
  const intentionallyMissing = i % 100 === 0;
  const text = `SYNTHETIC TEST PRODUCT - NOT FOR SALE. Model QA-${n}. ${intentionallyMissing ? "Specification intentionally omitted for missing-evidence testing." : specs} Unused standard products may be returned within 30 calendar days after delivery with an RMA. Approved non-defective returns have a 20% restocking fee. Buyer pays return shipping unless the supplier made an error. Custom-fabricated items are non-returnable.`;
  const title = `${brand} ${type} QA-${n}`;
  for (const [variant, extra] of [["Standard", 0]]) {
    rows.push([
      `qa-scale-${n}`,
      variant === "Standard" ? title : "",
      variant === "Standard" ? `<p>${text}</p>` : "",
      variant === "Standard" ? brand : "",
      variant === "Standard" ? type : "",
      variant === "Standard"
        ? `qa-scale, synthetic, ${type}, ${intentionallyMissing ? "missing-evidence" : "documented"}`
        : "",
      "FALSE",
      "Configuration",
      variant,
      `QA-${n}-${variant === "Standard" ? "S" : "E"}`,
      10000,
      "deny",
      "manual",
      (349 + (i % 100) * 25 + extra).toFixed(2),
      "TRUE",
      "FALSE",
      "draft",
    ]);
  }
  manifest.push({
    model: `QA-${n}`,
    title,
    type,
    brand,
    text,
    intentionallyMissing,
  });
}
await writeFile(
  resolve(output, "catalog-10000-products.csv"),
  rows.map((r) => r.map(csv).join(",")).join("\r\n") + "\r\n",
);
await writeFile(
  resolve(output, "catalog-manifest.json"),
  JSON.stringify(manifest),
);
console.log(
  JSON.stringify({
    output,
    products: manifest.length,
    variants: rows.length - 1,
    categories: types.length,
    brands: brands.length,
  }),
);
