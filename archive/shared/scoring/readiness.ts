import { KitchenEquipment } from "../schema/kitchen.js";
import { PPESafety } from "../schema/ppe.js";
import { BaseProduct } from "../schema/base.js";

export type ScorableProduct = KitchenEquipment | PPESafety | BaseProduct;

export interface ScoreBreakdownCategory {
  score: number;
  max: number;
  details: string[];
}

export interface ReadinessScoreResult {
  overall_score: number;
  badge: {
    tone: "critical" | "warning" | "success";
    label: string;
    color: "red" | "yellow" | "green";
  };
  breakdown: {
    certifications: ScoreBreakdownCategory;
    specs: ScoreBreakdownCategory;
    title: ScoreBreakdownCategory;
    description: ScoreBreakdownCategory;
  };
  missing_critical_specs: string[];
  recommendations: string[];
}

/**
 * Calculates the 0–100 Product Readiness Score for commercial equipment and PPE listings.
 * Formula: Certifications (30 pts) + Core Specs (30 pts) + GEO Title (20 pts) + Description/Alt (20 pts)
 */
export function calculateReadinessScore(product: ScorableProduct): ReadinessScoreResult {
  let certScore = 0;
  const certDetails: string[] = [];

  let specScore = 0;
  const specDetails: string[] = [];

  let titleScore = 0;
  const titleDetails: string[] = [];

  let descScore = 0;
  const descDetails: string[] = [];

  const missingSpecs: string[] = [];
  const recommendations: string[] = [];

  // =========================================================================
  // 1. CERTIFICATIONS EVALUATION (Max: 30 Points)
  // =========================================================================
  if ("vertical" in product && product.vertical === "KITCHEN_EQUIPMENT") {
    const kitchen = product as KitchenEquipment;

    // Sanitation certification (20 pts) - NSF-4, NSF-7, ETL-Sanitation, CSA
    const sanitationCerts = kitchen.sanitation_certifications?.value || [];
    if (sanitationCerts.length > 0) {
      certScore += 20;
      certDetails.push(`Sanitation certified: ${sanitationCerts.join(", ")} (+20 pts)`);
    } else {
      missingSpecs.push("Sanitation Certification (NSF/ETL-S)");
      recommendations.push("Verify and add NSF/ANSI sanitation standard to prevent health inspector red-tagging.");
    }

    // Electrical safety certification (10 pts) - UL, cULus, ETL, CE
    const safetyCerts = kitchen.electrical_safety_certifications?.value || [];
    if (safetyCerts.length > 0) {
      certScore += 10;
      certDetails.push(`Safety certified: ${safetyCerts.join(", ")} (+10 pts)`);
    } else if (kitchen.power_source?.value === "Manual") {
      // Manual equipment does not require electrical safety certification
      certScore += 10;
      certDetails.push("Manual equipment (No electrical certification required) (+10 pts)");
    } else {
      missingSpecs.push("Electrical/Gas Safety Certification (UL/ETL)");
      recommendations.push("Specify UL, ETL, or CSA safety certification for commercial insurance compliance.");
    }
  } else if ("vertical" in product && product.vertical === "PPE_SAFETY") {
    const ppe = product as PPESafety;

    // Primary ANSI/OSHA standard (20 pts)
    if (ppe.ansi_rating?.value || ppe.osha_compliant?.value) {
      certScore += 20;
      const standards = [
        ppe.ansi_rating?.value ? `ANSI: ${ppe.ansi_rating.value}` : null,
        ppe.osha_compliant?.value ? "OSHA Compliant" : null,
      ]
        .filter(Boolean)
        .join(" & ");
      certDetails.push(`Primary standard verified: ${standards} (+20 pts)`);
    } else {
      missingSpecs.push("ANSI / OSHA Standard Compliance");
      recommendations.push("List specific ANSI/ASTM ratings (e.g. ANSI Z87.1 or ANSI/ISEA 105) for B2B buyers.");
    }

    // Secondary European/Harmonized standard or Chemical rating (10 pts)
    const chemResistance = ppe.chemical_resistance?.value || [];
    if (ppe.en_standard?.value || chemResistance.length > 0) {
      certScore += 10;
      certDetails.push("Secondary standard / chemical resistance documented (+10 pts)");
    } else {
      recommendations.push("Document EN standard or chemical barrier ratings if applicable.");
    }
  } else {
    // Base product fallback
    recommendations.push("Assign specific vertical (Kitchen Equipment or PPE) to enable compliance audit.");
  }

  // =========================================================================
  // 2. CORE OPERATIONAL SPECS EVALUATION (Max: 30 Points)
  // =========================================================================
  if ("vertical" in product && product.vertical === "KITCHEN_EQUIPMENT") {
    const kitchen = product as KitchenEquipment;

    // 2A: Power Source Identified (10 pts)
    if (kitchen.power_source?.value) {
      specScore += 10;
      specDetails.push(`Power source: ${kitchen.power_source.value} (+10 pts)`);
    } else {
      missingSpecs.push("Power Source (Electric vs. Gas)");
      recommendations.push("Specify whether equipment is Electric, Natural Gas, or Liquid Propane.");
    }

    // 2B: Electrical Specs OR Gas BTU Rating (10 pts)
    const power = kitchen.power_source?.value;
    if (power === "Electric") {
      const hasVoltage = Boolean(kitchen.voltage?.value);
      const hasPhase = Boolean(kitchen.electrical_phase?.value);
      if (hasVoltage && hasPhase) {
        specScore += 10;
        specDetails.push(`Electrical specs: ${kitchen.voltage?.value} / ${kitchen.electrical_phase?.value} (+10 pts)`);
      } else if (hasVoltage || hasPhase) {
        specScore += 5;
        specDetails.push(`Partial electrical specs: ${kitchen.voltage?.value || "Missing voltage"} / ${kitchen.electrical_phase?.value || "Missing phase"} (+5 pts)`);
        missingSpecs.push(hasVoltage ? "Electrical Phase (1-Phase vs 3-Phase)" : "Operating Voltage");
      } else {
        missingSpecs.push("Operating Voltage & Electrical Phase");
        recommendations.push("List exact voltage and phase (e.g. 115V 1-Phase vs 208V 3-Phase) to prevent returns.");
      }
    } else if (power === "Natural Gas" || power === "Liquid Propane" || power === "Dual Fuel") {
      if (kitchen.gas_rating_btu?.value) {
        specScore += 10;
        specDetails.push(`Gas rating: ${kitchen.gas_rating_btu.value.toLocaleString()} BTU/hr (+10 pts)`);
      } else {
        missingSpecs.push("Gas BTU Rating");
        recommendations.push("Specify total BTU/hr output for commercial kitchen gas line calculations.");
      }
    } else if (power === "Manual") {
      specScore += 10;
      specDetails.push("Manual operation (No utility hookup required) (+10 pts)");
    }

    // 2C: Physical Dimensions & Dimensions/Plug (10 pts)
    const dims = kitchen.dimensions_wxdxh;
    const hasDimensions = dims && dims.width_in !== null && dims.depth_in !== null && dims.height_in !== null;
    if (hasDimensions) {
      specScore += 10;
      specDetails.push(`Dimensions verified: ${dims.width_in}"W x ${dims.depth_in}"D x ${dims.height_in}"H (+10 pts)`);
    } else if (kitchen.capacity_or_size) {
      specScore += 5;
      specDetails.push(`Capacity/size stated: ${kitchen.capacity_or_size} (+5 pts)`);
      missingSpecs.push("Exact Physical Footprint (WxDxH)");
    } else {
      missingSpecs.push("Physical Dimensions (WxDxH)");
      recommendations.push("Add exact exterior dimensions to help contractors verify kitchen layout clearance.");
    }
  } else if ("vertical" in product && product.vertical === "PPE_SAFETY") {
    const ppe = product as PPESafety;

    // 2A: Protection Category (10 pts)
    if (ppe.protection_type?.value) {
      specScore += 10;
      specDetails.push(`Protection category: ${ppe.protection_type.value} (+10 pts)`);
    } else {
      missingSpecs.push("Protection Type");
    }

    // 2B: Specific Performance Rating (10 pts)
    if (ppe.astm_cut_level?.value || ppe.ansi_rating?.value) {
      specScore += 10;
      specDetails.push(`Performance level specified: ${ppe.astm_cut_level?.value || ppe.ansi_rating?.value} (+10 pts)`);
    } else {
      missingSpecs.push("ASTM Cut / Impact Performance Level");
    }

    // 2C: Sizing / Dimensions (10 pts)
    if (product.capacity_or_size) {
      specScore += 10;
      specDetails.push(`Size specified: ${product.capacity_or_size} (+10 pts)`);
    } else {
      missingSpecs.push("Garment / Equipment Sizing");
    }
  }

  // =========================================================================
  // 3. GEO TITLE STRUCTURE (Max: 20 Points)
  // Formula: Brand + Model + Appliance Category + Primary Spec + Certification
  // =========================================================================
  const title = (product.clean_title || "").trim();
  const lowerTitle = title.toLowerCase();

  // 3A: Brand & Equipment Category in Title (10 pts)
  const hasBrand = product.brand ? lowerTitle.includes(product.brand.toLowerCase()) : false;
  const wordCount = title.split(/\s+/).length;
  if (hasBrand && wordCount >= 5) {
    titleScore += 10;
    titleDetails.push("Title contains verified brand and specific category (+10 pts)");
  } else if (wordCount >= 4) {
    titleScore += 5;
    titleDetails.push("Title has adequate length but may be missing brand prefix (+5 pts)");
    if (!hasBrand && product.brand) {
      recommendations.push(`Prefix title with brand name: '${product.brand}'.`);
    }
  } else {
    titleDetails.push("Title is cryptic or under 4 words (+0 pts)");
    missingSpecs.push("Descriptive Title");
    recommendations.push("Rewrite title following GEO format: [Brand] [Model] [Size] [Type] - [Power], [Cert].");
  }

  // 3B: Primary Operational Spec in Title (5 pts)
  const hasSpecInTitle =
    lowerTitle.includes("volt") ||
    lowerTitle.includes("115v") ||
    lowerTitle.includes("208v") ||
    lowerTitle.includes("gas") ||
    lowerTitle.includes("btu") ||
    lowerTitle.includes("electric") ||
    lowerTitle.includes("phase") ||
    lowerTitle.includes("cut");

  if (hasSpecInTitle) {
    titleScore += 5;
    titleDetails.push("Primary operational spec present in title (+5 pts)");
  } else {
    recommendations.push("Include primary power or performance spec in the product title.");
  }

  // 3C: Certification Mention in Title (5 pts)
  const hasCertInTitle =
    lowerTitle.includes("nsf") ||
    lowerTitle.includes("ansi") ||
    lowerTitle.includes("osha") ||
    lowerTitle.includes("ul") ||
    lowerTitle.includes("etl");

  if (hasCertInTitle) {
    titleScore += 5;
    titleDetails.push("Regulatory certification stated in title (+5 pts)");
  } else {
    recommendations.push("Include key certification (e.g. 'NSF-4 Certified') in title for instant AI citation.");
  }

  // =========================================================================
  // 4. SPEC PRESENTATION & ACCESSIBILITY (Max: 20 Points)
  // =========================================================================
  const desc = product.enriched_description_html || "";
  const hasStructuredTableOrList =
    desc.includes("<table") ||
    desc.includes("<ul") ||
    desc.includes("<ol") ||
    desc.includes("<li>") ||
    desc.includes("Specification");

  if (hasStructuredTableOrList) {
    descScore += 10;
    descDetails.push("Description contains formatted HTML spec table or bullet list (+10 pts)");
  } else if (desc.length > 50) {
    descScore += 5;
    descDetails.push("Description present but lacks structured HTML table (+5 pts)");
    recommendations.push("Format raw paragraph specs into a clean HTML specification table.");
  } else {
    missingSpecs.push("Structured Spec Table");
    recommendations.push("Provide complete technical specification details in description.");
  }

  // Alt text validation (10 pts)
  const alt = (product.image_alt_text || "").trim();
  const isGenericFilename = alt.endsWith(".jpg") || alt.endsWith(".png") || alt.endsWith(".jpeg");
  if (alt.length >= 15 && !isGenericFilename) {
    descScore += 10;
    descDetails.push(`Descriptive image alt text verified: "${alt.slice(0, 30)}..." (+10 pts)`);
  } else if (alt.length > 0 && !isGenericFilename) {
    descScore += 5;
    descDetails.push("Short image alt text present (+5 pts)");
    recommendations.push("Expand image alt text to describe product features for multimodal AI search.");
  } else {
    missingSpecs.push("Descriptive Image Alt Text");
    recommendations.push("Add descriptive alt text to all product imagery (avoid raw filenames).");
  }

  // =========================================================================
  // FINAL SCORE & BADGE CALCULATION
  // =========================================================================
  const overallScore = Math.min(100, Math.max(0, certScore + specScore + titleScore + descScore));

  let badgeTone: "critical" | "warning" | "success";
  let badgeLabel: string;
  let badgeColor: "red" | "yellow" | "green";

  if (overallScore >= 80) {
    badgeTone = "success";
    badgeLabel = "Agent-Ready";
    badgeColor = "green";
  } else if (overallScore >= 50) {
    badgeTone = "warning";
    badgeLabel = "Partially Structured";
    badgeColor = "yellow";
  } else {
    badgeTone = "critical";
    badgeLabel = "Non-Compliant / High Risk";
    badgeColor = "red";
  }

  return {
    overall_score: overallScore,
    badge: {
      tone: badgeTone,
      label: badgeLabel,
      color: badgeColor,
    },
    breakdown: {
      certifications: { score: certScore, max: 30, details: certDetails },
      specs: { score: specScore, max: 30, details: specDetails },
      title: { score: titleScore, max: 20, details: titleDetails },
      description: { score: descScore, max: 20, details: descDetails },
    },
    missing_critical_specs: missingSpecs,
    recommendations,
  };
}
