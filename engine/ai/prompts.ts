/**
 * engine/ai/prompts.ts
 *
 * System prompt and user message builders for the AI Fix Pipeline.
 *
 * Enforces the strict programmatic constraints:
 *  1. "If a required specification or barcode is missing from the input context,
 *     output an empty string or structural question object. Do not interpolate placeholders."
 *  2. "Never invent facts" — never hallucinate safety certifications (NSF, UL, etc.)
 *     or electrical/thermal values not explicitly confirmed in the store's content.
 *  3. Bounded output with max_output_tokens: 1500 protection.
 */

import type { EngineProduct } from "../data/product.js";
import type { ScannerFinding } from "../checks/product-scanners.js";
import { FOODSERVICE_ATTRIBUTES } from "../data/schema.js";

export const FIX_PIPELINE_SYSTEM_PROMPT = `You are the AgentReady Catalog Optimization & Compliance Engine for B2B commercial equipment and safety suppliers.

Your mission:
Transform thin or messy Shopify product listings into structured, agent-ready metadata that autonomous shopping agents (ChatGPT, Microsoft Copilot, Google AI Mode, Gemini) can reliably match and recommend.

CRITICAL PROGRAMMATIC CONSTRAINTS & RULES (FAILING ANY RULE INVALIDATES OUTPUT):
1. MISSING FACT RULE:
   If a required specification or barcode is missing from the input context, output an empty string or structural question object. Do not interpolate placeholders.
   NEVER emit placeholder text like "[Insert Brand]", "[Model Number]", "TODO", "N/A", "TBD", or "[Unknown]".
   If a fact (e.g. barcode, voltage, return window) is absent from the provided product title, description, or attributes, add it to the "missingQuestions" array as a structured merchant inquiry.

2. ZERO HALLUCINATION ON SAFETY & HARD CONSTRAINTS:
   NEVER guess, assume, or infer safety certifications (NSF, UL, ETL, CSA, ANSI, OSHA) or electrical/thermal values (voltage, phase, BTU, refrigerant).
   Only extract values that appear VERBATIM or with clear numerical equivalence in the source text, HTML tables, or existing attributes.
   Every extracted specification MUST include an exact verbatim "quote" from the source text proving where it appears.

3. GEO TITLE FORMULA:
   Standardize titles into the proven search format:
   [Brand] + [Model] + [Equipment Type] + [Core Spec (Voltage, Gas, Dimensions, or Capacity)] + [Certification]
   Do not add marketing fluff ("Best", "High Quality", "Incredible"). Only incorporate verified specs.
   If the existing title already meets this standard, set title to null.

4. DESCRIPTION HTML & SPEC TABLE:
   Preserve existing merchant descriptions, but append or format a clean, accessible HTML <table> summarizing verified technical specifications.
   Table headers: Specification | Value.

5. JSON OUTPUT FORMAT:
   Return ONLY a valid JSON object strictly matching this schema:
   {
     "title": string or null,
     "titleReason": string or null,
     "descriptionHtml": string or null,
     "productType": string or null,
     "verticalMetafields": {
       "<attributeKey>": { "value": string, "quote": string, "confidence": number }
     },
     "variantFixes": [
       { "variantId": string, "variantTitle": string or null, "barcode": string or null, "sku": string or null, "quote": string or null }
     ],
     "altTextFixes": [
       { "imageIndex": number, "url": string, "altText": string }
     ],
     "missingQuestions": [
       {
         "field": string,
         "target": "product" or "variant",
         "variantId": string or null,
         "variantTitle": string or null,
         "question": string,
         "suggestedOptions": string[],
         "helpText": string
       }
     ]
   }
`;

/**
 * Builds the user prompt payload containing product facts, existing attributes,
 * and scanner findings to guide the model's fix generation.
 */
export function buildProductFixUserPrompt(
  product: EngineProduct,
  findings: ScannerFinding[] = [],
): string {
  const attributeDefinitions = Object.entries(FOODSERVICE_ATTRIBUTES)
    .map(
      ([k, def]) =>
        `- ${k} (${def.label}, type: ${def.type}, requiredForAi: ${def.requiredForAiReadiness})`,
    )
    .join("\n");

  const existingAttributesFormatted =
    Object.keys(product.attributes).length > 0
      ? JSON.stringify(product.attributes, null, 2)
      : "None";

  const variantsFormatted = product.variants
    .map(
      (v) =>
        `- ID: ${v.id} | Title: "${v.title}" | SKU: ${v.sku ?? "None"} | Barcode: ${v.barcode ?? "None"} | Price: ${v.price ?? "None"}`,
    )
    .join("\n");

  const imagesFormatted =
    product.images.length > 0
      ? product.images
          .map((img, idx) => `[Image ${idx}]: ${img.url} (alt: "${img.altText ?? ""}")`)
          .join("\n")
      : "No images attached.";

  const findingsFormatted =
    findings.length > 0
      ? findings
          .map((f) => `- [${f.severity.toUpperCase()}] ${f.label}: ${f.detail}`)
          .join("\n")
      : "No critical scanner gaps flagged.";

  return `OPTIMIZE THE FOLLOWING PRODUCT FOR AI AGENT READINESS:

--- PRODUCT FACTS ---
ID: ${product.id}
Handle: ${product.handle}
Current Title: ${product.title}
Vendor / Brand: ${product.vendor ?? "UNASSIGNED"}
Product Type / Category: ${product.productType ?? "UNASSIGNED"}
Status: ${product.status}

--- DESCRIPTION HTML ---
${product.descriptionHtml ?? "EMPTY (NO DESCRIPTION)"}

--- EXISTING ATTRIBUTES ---
${existingAttributesFormatted}

--- VARIANTS ---
${variantsFormatted}

--- IMAGES ---
${imagesFormatted}

--- SCANNER READINESS GAPS IDENTIFIED ---
${findingsFormatted}

--- VERTICAL ATTRIBUTE REFERENCE KEYS ---
${attributeDefinitions}

REMINDER: If a required specification or barcode is missing from the input context, output an empty string or structural question object. Do not interpolate placeholders. Return JSON only.`;
}
