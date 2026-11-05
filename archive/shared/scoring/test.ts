import { calculateReadinessScore } from "./readiness.js";
import { KitchenEquipment } from "../schema/kitchen.js";

console.log("==================================================");
console.log("RUNNING READINESS SCORER TESTS (TASK 3)");
console.log("==================================================");

// Case 1: Fully Enriched & Compliant Commercial Fryer (Target: 80-100 Green)
const compliantFryer: KitchenEquipment = {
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
  enriched_description_html: `
    <h3>Technical Specifications</h3>
    <table border="1">
      <tr><td>Sanitation</td><td>NSF-4 Certified</td></tr>
      <tr><td>Gas Type</td><td>Natural Gas (3/4" NPT)</td></tr>
      <tr><td>BTU Output</td><td>102,000 BTU/hr</td></tr>
      <tr><td>Dimensions</td><td>15.6" W x 30.1" D x 44.4" H</td></tr>
    </table>
  `,
  image_alt_text: "Front view of Atosa ATFS-40-NG commercial natural gas deep fryer with 3 burners",
  readiness_score: 0, // will be calculated
  missing_critical_specs: [],
  confidence_score: 1.0,
  sanitation_certifications: {
    value: ["NSF-4", "ETL-Sanitation"],
    source: "PDF_SPEC_SHEET",
    quote: "Certified to NSF/ANSI Standard 4",
  },
  electrical_safety_certifications: {
    value: ["cETLus"],
    source: "PDF_SPEC_SHEET",
    quote: "Conforms to ANSI STD Z83.11",
  },
  power_source: {
    value: "Natural Gas",
    source: "PRODUCT_TEXT",
    quote: "Natural Gas unit",
  },
  voltage: {
    value: null,
    source: "PRODUCT_TEXT",
    quote: "N/A",
  },
  electrical_phase: {
    value: null,
    source: "PRODUCT_TEXT",
    quote: "N/A",
  },
  plug_type_nema: {
    value: null,
    source: "PRODUCT_TEXT",
    quote: "N/A",
  },
  gas_rating_btu: {
    value: 102000,
    source: "PDF_SPEC_SHEET",
    quote: "102,000 BTU total",
  },
  refrigerant_type: {
    value: null,
    source: "UNVERIFIED",
    quote: "N/A",
  },
};

const result1 = calculateReadinessScore(compliantFryer);
console.log(`\nCase 1 (Compliant Product): Score = ${result1.overall_score}/100 | Badge: [${result1.badge.color.toUpperCase()}] ${result1.badge.label}`);
console.log("  Breakdown:", {
  certs: `${result1.breakdown.certifications.score}/${result1.breakdown.certifications.max}`,
  specs: `${result1.breakdown.specs.score}/${result1.breakdown.specs.max}`,
  title: `${result1.breakdown.title.score}/${result1.breakdown.title.max}`,
  desc: `${result1.breakdown.description.score}/${result1.breakdown.description.max}`,
});

if (result1.overall_score >= 80 && result1.badge.color === "green") {
  console.log("✔ TEST 1 PASSED: Fully compliant product received Green Agent-Ready badge.");
} else {
  console.error("❌ TEST 1 FAILED: Expected score >= 80, got", result1.overall_score);
  process.exit(1);
}

// Case 2: Messy / Broken Product Listing (Target: < 50 Red)
// Typical of stores like Uncle Wiener's: Cryptic title, Chinese standard, missing NSF, no dimensions, no alt text
const messyProduct: KitchenEquipment = {
  vertical: "KITCHEN_EQUIPMENT",
  clean_title: "DXEG400", // Cryptic model number only!
  brand: null,
  model_number: "DXEG400",
  dimensions_wxdxh: {
    width_in: null,
    depth_in: null,
    height_in: null,
  },
  capacity_or_size: null,
  enriched_description_html: "Commercial dishwasher stainless steel. Good condition. Cheap wholesale price.",
  image_alt_text: "DXEG400.jpg", // Raw filename!
  readiness_score: 0,
  missing_critical_specs: [],
  confidence_score: 0.3,
  sanitation_certifications: {
    value: [], // Missing NSF!
    source: "UNVERIFIED",
    quote: "Chinese standard GB14934 only",
  },
  electrical_safety_certifications: {
    value: [], // Missing UL/ETL!
    source: "UNVERIFIED",
    quote: "None",
  },
  power_source: {
    value: "Electric",
    source: "PRODUCT_TEXT",
    quote: "Electric",
  },
  voltage: {
    value: null, // Missing voltage!
    source: "UNVERIFIED",
    quote: "",
  },
  electrical_phase: {
    value: null, // Missing phase!
    source: "UNVERIFIED",
    quote: "",
  },
  plug_type_nema: {
    value: null,
    source: "UNVERIFIED",
    quote: "",
  },
  gas_rating_btu: {
    value: null,
    source: "UNVERIFIED",
    quote: "",
  },
  refrigerant_type: {
    value: null,
    source: "UNVERIFIED",
    quote: "",
  },
};

const result2 = calculateReadinessScore(messyProduct);
console.log(`\nCase 2 (Messy Raw Product): Score = ${result2.overall_score}/100 | Badge: [${result2.badge.color.toUpperCase()}] ${result2.badge.label}`);
console.log("  Missing critical specs flagged:", result2.missing_critical_specs);
console.log("  Recommendations generated:", result2.recommendations.length);

if (result2.overall_score < 50 && result2.badge.color === "red") {
  console.log("✔ TEST 2 PASSED: Messy non-compliant product received Red High Risk badge.");
} else {
  console.error("❌ TEST 2 FAILED: Expected score < 50, got", result2.overall_score);
  process.exit(1);
}

// Case 3: Partial Product Listing (Target: 50-79 Yellow)
const partialProduct: KitchenEquipment = {
  ...compliantFryer,
  clean_title: "Commercial Fryer 40 lb", // Missing brand & certifications in title
  sanitation_certifications: {
    value: [], // Missing NSF
    source: "UNVERIFIED",
    quote: "",
  },
};

const result3 = calculateReadinessScore(partialProduct);
console.log(`\nCase 3 (Partial Product): Score = ${result3.overall_score}/100 | Badge: [${result3.badge.color.toUpperCase()}] ${result3.badge.label}`);

if (result3.overall_score >= 50 && result3.overall_score < 80 && result3.badge.color === "yellow") {
  console.log("✔ TEST 3 PASSED: Partial product correctly scored in Yellow (Partially Structured) range.");
} else {
  console.error("❌ TEST 3 FAILED: Expected score 50-79, got", result3.overall_score);
  process.exit(1);
}

console.log("\n==================================================");
console.log("ALL TASK 3 READINESS SCORER TESTS PASSED! (3/3)");
console.log("==================================================");
