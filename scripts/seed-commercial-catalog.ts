/**
 * Commercial Restaurant Equipment Synthetic Catalog Generator
 * Generates realistic equipment data across commercial cooking, refrigeration,
 * warewashing, and food prep categories with accurate industry specifications.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";

export interface CommercialProduct {
  handle: string;
  title: string;
  vendor: string;
  productType: string;
  category: string;
  descriptionHtml: string;
  variants: Array<{
    sku: string;
    barcode: string;
    price: string;
    options: Record<string, string>;
  }>;
  metafields: {
    voltage?: string;
    electrical_phase?: string;
    amperage?: string;
    wattage?: string;
    nema_plug?: string;
    btu_per_hour?: string;
    gas_type?: string;
    dimensions?: string;
    clearance?: string;
    certification?: string;
  };
}

const VENDORS = ["Vulcan", "True Refrigeration", "Hobart", "Turbo Air", "Garland", "Frymaster"];

const BASE_EQUIPMENT: Array<{
  name: string;
  type: string;
  category: "Cooking" | "Refrigeration" | "Warewashing" | "Food Prep";
  specs: CommercialProduct["metafields"];
  priceBase: number;
}> = [
  {
    name: "Heavy Duty 6-Burner Commercial Gas Range with Standard Oven",
    type: "Gas Range",
    category: "Cooking",
    specs: {
      gas_type: "Natural Gas",
      btu_per_hour: "210,000 BTU/hr",
      clearance: "6 inches rear and sides",
      dimensions: '36"W x 34"D x 58"H',
      certification: "NSF, CSA Star, CSA Flame",
    },
    priceBase: 3450,
  },
  {
    name: "Solid Door Reach-In Commercial Refrigerator 49 Cu. Ft.",
    type: "Reach-In Refrigerator",
    category: "Refrigeration",
    specs: {
      voltage: "115V",
      electrical_phase: "1 Ph",
      amperage: "9.6 A",
      nema_plug: "NEMA 5-15P",
      dimensions: '54.1"W x 29.5"D x 78.4"H',
      certification: "NSF, cULus, ENERGY STAR",
    },
    priceBase: 4200,
  },
  {
    name: "Commercial Gas Floor Fryer 40-50 lb. Capacity",
    type: "Floor Fryer",
    category: "Cooking",
    specs: {
      gas_type: "Natural Gas",
      btu_per_hour: "120,000 BTU/hr",
      clearance: "6 inches clearance required",
      dimensions: '15.5"W x 30.2"D x 47.1"H',
      certification: "NSF, CSA",
    },
    priceBase: 1890,
  },
  {
    name: "Refrigerated Sandwich / Salad Prep Table 60-Inch 2-Door",
    type: "Prep Table",
    category: "Refrigeration",
    specs: {
      voltage: "115V",
      electrical_phase: "1 Ph",
      amperage: "6.5 A",
      nema_plug: "NEMA 5-15P",
      dimensions: '60.4"W x 30"D x 43"H',
      certification: "NSF-7, UL EPH",
    },
    priceBase: 2950,
  },
  {
    name: "Commercial Undercounter High-Temp Dishwasher with Built-In Booster",
    type: "Dishwasher",
    category: "Warewashing",
    specs: {
      voltage: "208/240V",
      electrical_phase: "1 or 3 Ph",
      amperage: "32.2 A",
      dimensions: '24"W x 25.5"D x 33.5"H',
      certification: "NSF, cULus, ENERGY STAR",
    },
    priceBase: 5800,
  },
  {
    name: "20-Quart Commercial Planetary Food Mixer with Guard",
    type: "Mixer",
    category: "Food Prep",
    specs: {
      voltage: "120V",
      electrical_phase: "1 Ph",
      amperage: "7.0 A",
      wattage: "800W (1/2 HP)",
      nema_plug: "NEMA 5-15P",
      dimensions: '21.5"W x 21.5"D x 34.5"H',
      certification: "NSF, UL",
    },
    priceBase: 3100,
  },
  {
    name: "Single Deck Electric Convection Oven 208V",
    type: "Convection Oven",
    category: "Cooking",
    specs: {
      voltage: "208V",
      electrical_phase: "3 Ph",
      amperage: "35 A",
      wattage: "12.5 kW",
      dimensions: '38"W x 39.2"D x 57"H',
      certification: "NSF, cULus",
    },
    priceBase: 6500,
  },
  {
    name: "12-Inch Heavy Duty Commercial Meat Slicer Gravity Feed",
    type: "Meat Slicer",
    category: "Food Prep",
    specs: {
      voltage: "120V",
      electrical_phase: "1 Ph",
      amperage: "4.0 A",
      wattage: "370W (1/2 HP)",
      nema_plug: "NEMA 5-15P",
      dimensions: '26.8"W x 20.9"D x 20.5"H',
      certification: "NSF, ETL-Sanitation",
    },
    priceBase: 2150,
  },
  {
    name: "Stainless Steel 3-Compartment Commercial Sink 16x20 Bowls",
    type: "Compartment Sink",
    category: "Warewashing",
    specs: {
      dimensions: '59"W x 25.5"D x 43.5"H',
      certification: "NSF",
    },
    priceBase: 950,
  },
  {
    name: "Modular Crescent Cuber Commercial Ice Machine 500 lb/day",
    type: "Ice Machine",
    category: "Refrigeration",
    specs: {
      voltage: "115V",
      electrical_phase: "1 Ph",
      amperage: "11.2 A",
      nema_plug: "NEMA 5-15P",
      dimensions: '30"W x 27.4"D x 21.7"H',
      certification: "NSF, cULus, AHRI Certified",
    },
    priceBase: 3890,
  },
];

export function generateCommercialCatalog(count = 50): CommercialProduct[] {
  const products: CommercialProduct[] = [];

  for (let i = 0; i < count; i++) {
    const template = BASE_EQUIPMENT[i % BASE_EQUIPMENT.length];
    const vendor = VENDORS[i % VENDORS.length];
    const modelNum = `${template.type.slice(0, 2).toUpperCase()}-${100 + i}`;
    const handle = `${vendor.toLowerCase().replace(/\s+/g, "-")}-${modelNum.toLowerCase()}`;
    const title = `${vendor} ${modelNum} ${template.name}`;
    const price = (template.priceBase + (i % 7) * 75).toFixed(2);

    products.push({
      handle,
      title,
      vendor,
      productType: template.type,
      category: template.category,
      descriptionHtml: `<p>Heavy duty commercial grade ${template.name.toLowerCase()} manufactured by ${vendor}. Designed for high-volume commercial kitchen use.</p>`,
      variants: [
        {
          sku: modelNum,
          barcode: `8472910${(1000 + i).toString()}`,
          price,
          options: { Title: "Standard" },
        },
        ...(template.specs.gas_type
          ? [
              {
                sku: `${modelNum}-LP`,
                barcode: `8472910${(2000 + i).toString()}`,
                price: (Number(price) + 120).toFixed(2),
                options: { Title: "Liquid Propane" },
              },
            ]
          : []),
      ],
      metafields: {
        ...template.specs,
      },
    });
  }

  return products;
}

// Generate the 50-product fixture file
const outputPath = resolve(process.cwd(), "fixtures/commercial-kitchen-catalog.json");
mkdirSync(dirname(outputPath), { recursive: true });
const catalog = {
  version: "commercial-kitchen-v1",
  generatedAt: new Date().toISOString(),
  count: 50,
  products: generateCommercialCatalog(50),
};
writeFileSync(outputPath, JSON.stringify(catalog, null, 2), "utf8");
console.log(`Generated ${catalog.count} commercial kitchen products to ${outputPath}`);
