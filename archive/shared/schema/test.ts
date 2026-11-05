import { KitchenEquipmentSchema, PPESafetySchema } from "./index.js";

console.log("==================================================");
console.log("RUNNING SCHEMA VERIFICATION TESTS (TASK 2)");
console.log("==================================================");

// 1. Positive Test: Commercial Kitchen Equipment (Atosa Fryer)
const mockFryer = {
  vertical: "KITCHEN_EQUIPMENT",
  clean_title: "Atosa ATFS-40-NG 16\" Commercial Deep Fryer - 40 lb, 102,000 BTU Natural Gas, NSF-4 Certified",
  brand: "Atosa USA",
  model_number: "ATFS-40-NG",
  dimensions_wxdxh: {
    width_in: 15.6,
    depth_in: 30.1,
    height_in: 44.4,
  },
  capacity_or_size: "40 lb oil capacity",
  enriched_description_html: "<p>Commercial floor model gas fryer with 3 burners.</p>",
  image_alt_text: "Front view of Atosa ATFS-40-NG commercial natural gas deep fryer with 3 burners",
  readiness_score: 96,
  missing_critical_specs: [],
  confidence_score: 1.0,
  sanitation_certifications: {
    value: ["NSF-4", "ETL-Sanitation"],
    source: "PDF_SPEC_SHEET",
    quote: "Sanitation: Certified to NSF/ANSI Standard 4 for commercial cooking equipment",
  },
  electrical_safety_certifications: {
    value: ["cETLus"],
    source: "PDF_SPEC_SHEET",
    quote: "Conforms to ANSI STD Z83.11, Certified to CSA STD 1.8",
  },
  power_source: {
    value: "Natural Gas",
    source: "PRODUCT_TEXT",
    quote: "Ships configured for Natural Gas with 3/4\" NPT rear connection",
  },
  voltage: {
    value: null,
    source: "PRODUCT_TEXT",
    quote: "Gas unit; millivolt control system requires no electrical connection",
  },
  electrical_phase: {
    value: null,
    source: "PRODUCT_TEXT",
    quote: "None",
  },
  plug_type_nema: {
    value: null,
    source: "PRODUCT_TEXT",
    quote: "None",
  },
  gas_rating_btu: {
    value: 102000,
    source: "PDF_SPEC_SHEET",
    quote: "Total output: 102,000 BTU/hr across 3 heavy duty cast iron burners",
  },
  refrigerant_type: {
    value: null,
    source: "UNVERIFIED",
    quote: "N/A - Cooking equipment",
  },
  variants: [
    {
      sku: "ATFS-40-NG",
      title: "40 lb Capacity - Natural Gas",
      capacity: "40 lb",
    },
    {
      sku: "ATFS-50-NG",
      title: "50 lb Capacity - Natural Gas",
      capacity: "50 lb",
      dimensions_wxdxh: {
        width_in: 15.6,
        depth_in: 30.1,
        height_in: 44.4,
      },
    },
  ],
};

const fryerResult = KitchenEquipmentSchema.safeParse(mockFryer);
if (fryerResult.success) {
  console.log("✔ TEST 1 PASSED: KitchenEquipmentSchema parsed valid commercial fryer with evidence citations & variants.");
} else {
  console.error("❌ TEST 1 FAILED:", fryerResult.error.format());
  process.exit(1);
}

// 2. Positive Test: PPE Safety Gear (Russo Cut-Resistant Gloves)
const mockGlove = {
  vertical: "PPE_SAFETY",
  clean_title: "Russo Pro Cut Level A4 Nitrile Foam Work Gloves - ANSI Cut & Puncture Rated",
  brand: "Russo Safety",
  model_number: "RS-GLV-A4",
  dimensions_wxdxh: {
    width_in: null,
    depth_in: null,
    height_in: null,
  },
  capacity_or_size: "Size L",
  enriched_description_html: "<p>High dexterity cut-resistant work gloves with sandy nitrile palm coating.</p>",
  image_alt_text: "Pair of gray and black cut-resistant safety work gloves with high-grip nitrile palms",
  readiness_score: 92,
  missing_critical_specs: [],
  confidence_score: 0.98,
  ansi_rating: {
    value: "ANSI/ISEA 105-2016",
    source: "PDF_SPEC_SHEET",
    quote: "Meets ANSI/ISEA 105-2016 standards for cut and abrasion resistance",
  },
  astm_cut_level: {
    value: "A4",
    source: "PRODUCT_TEXT",
    quote: "Engineered HPPE liner delivers ASTM Level A4 cut protection (1,500 - 2,199 grams)",
  },
  osha_compliant: {
    value: true,
    source: "PRODUCT_TEXT",
    quote: "OSHA 1910.138 compliant for workplace hand protection",
  },
  chemical_resistance: {
    value: ["Oils", "Petroleum-based lubricants"],
    source: "PDF_SPEC_SHEET",
    quote: "Nitrile coating provides impermeable barrier against light oils and greases",
  },
  en_standard: {
    value: "EN 388:2016 (4X42D)",
    source: "PDF_SPEC_SHEET",
    quote: "EN 388 rating: Abrasion 4, Cut X, Tear 4, Puncture 2, ISO Cut D",
  },
  protection_type: {
    value: "Hand",
    source: "PRODUCT_TEXT",
    quote: "General industrial hand safety",
  },
};

const gloveResult = PPESafetySchema.safeParse(mockGlove);
if (gloveResult.success) {
  console.log("✔ TEST 2 PASSED: PPESafetySchema parsed valid PPE safety gear with OSHA/ANSI citations.");
} else {
  console.error("❌ TEST 2 FAILED:", gloveResult.error.format());
  process.exit(1);
}

// 3. Negative Test: Malformed Power Source & Missing Evidence Structure
const badPayload = {
  ...mockFryer,
  power_source: {
    value: "Nuclear Powered", // Invalid enum! Must be Electric, Natural Gas, Liquid Propane, Dual Fuel, or Manual
    source: "PRODUCT_TEXT",
    quote: "Made up quote",
  },
};

const badResult = KitchenEquipmentSchema.safeParse(badPayload);
if (!badResult.success) {
  console.log("✔ TEST 3 PASSED: KitchenEquipmentSchema correctly BLOCKED invalid power_source 'Nuclear Powered'.");
  console.log("  Zod Error caught as expected:", badResult.error.issues[0]?.message);
} else {
  console.error("❌ TEST 3 FAILED: Invalid power_source was accepted when it should have been rejected!");
  process.exit(1);
}

console.log("==================================================");
console.log("ALL TASK 2 SCHEMA TESTS PASSED SUCCESSFULLY! (3/3)");
console.log("==================================================");
