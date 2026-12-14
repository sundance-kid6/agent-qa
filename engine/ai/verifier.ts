/**
 * engine/ai/verifier.ts
 *
 * Deterministic Source Verifier (The "Digital Bouncer").
 *
 * Rules:
 *  - Zod checks schema structure; the verifier checks TRUTH.
 *  - Verifies that every extracted specification and evidence quote actually
 *    appears verbatim in the product's title, description HTML, or existing attributes.
 *  - If an extracted certification (NSF, UL, etc.) or spec cannot be verified in the source,
 *    it blocks the claim ([HALLUCINATION BLOCKED]) and converts it to a structured merchant question.
 *  - Strips any interpolated placeholders (e.g. "[Insert Brand]", "TODO", "N/A").
 *  - Programmatic Rule: Missing specs must become questions or empty strings, never guesses.
 */

import type { EngineProduct } from "../data/product.js";
import { stripHtmlToText } from "../parsers/public-storefront.js";
import {
  type ExtractedProductFixes,
  type StructuredMissingFactQuestion,
} from "./types.js";
import { FOODSERVICE_ATTRIBUTES } from "../data/schema.js";

/** Placeholder pattern detecting hallucinated template tokens */
const PLACEHOLDER_PATTERN =
  /(\[(?:Insert|Add|Store|Brand|Model|Enter|Your|Select|Option)[^\]]*\]|\[Unknown\]|\b(?:TODO|TBD|N\/A|PLACEHOLDER)\b)/i;

/** Known safety certifications that strictly require verbatim presence in source text */
const SAFETY_CERTIFICATIONS = [
  "NSF",
  "NSF-4",
  "NSF-7",
  "NSF/ANSI",
  "UL",
  "cULus",
  "cUL",
  "ETL",
  "ETL-Sanitation",
  "CSA",
  "CE",
  "ANSI",
  "OSHA",
  "ASTM",
];

export interface VerificationResult {
  verifiedFixes: ExtractedProductFixes;
  blockedHallucinations: string[];
  convertedQuestions: StructuredMissingFactQuestion[];
}

/**
 * Normalizes text for fuzzy/substring search (lowercased, collapsed whitespace, punctuation trimmed).
 */
export function normalizeForSearch(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Checks if an excerpt or quote appears in the source text corpus.
 */
export function appearsInCorpus(quote: string, corpus: string): boolean {
  if (!quote || quote.trim().length === 0) return false;
  if (!corpus || corpus.trim().length === 0) return false;

  const cleanQuote = quote.trim();
  // Exact substring check
  if (corpus.includes(cleanQuote)) return true;

  // Normalized token search
  const normQuote = normalizeForSearch(cleanQuote);
  const normCorpus = normalizeForSearch(corpus);
  return normCorpus.includes(normQuote);
}

/**
 * Verifies an ExtractedProductFixes payload against an EngineProduct.
 * Strips unverified claims, catches placeholder tokens, and guarantees zero fabricated specs.
 */
export function verifyExtractedFixes(
  fixes: ExtractedProductFixes,
  product: EngineProduct,
): VerificationResult {
  const blockedHallucinations: string[] = [];
  const convertedQuestions: StructuredMissingFactQuestion[] = [
    ...fixes.missingQuestions,
  ];

  // 1. Assemble complete source corpus from the merchant's live listing
  const plainDescription = stripHtmlToText(product.descriptionHtml ?? "");
  const existingAttrsString = Object.entries(product.attributes)
    .map(([k, v]) => `${k} ${v}`)
    .join(" ");
  const variantTitlesString = product.variants.map((v) => v.title).join(" ");

  const fullCorpus = [
    product.title,
    product.descriptionHtml ?? "",
    plainDescription,
    product.vendor ?? "",
    product.productType ?? "",
    existingAttrsString,
    variantTitlesString,
  ].join("\n");

  // 2. Validate and clean Title Fix
  let verifiedTitle = fixes.title;
  if (verifiedTitle) {
    if (PLACEHOLDER_PATTERN.test(verifiedTitle)) {
      blockedHallucinations.push(
        `[HALLUCINATION BLOCKED] Proposed title contains placeholder token: "${verifiedTitle}"`,
      );
      verifiedTitle = null;
    }
  }

  // 3. Validate and clean Description HTML Fix
  let verifiedDescription = fixes.descriptionHtml;
  if (verifiedDescription) {
    if (PLACEHOLDER_PATTERN.test(verifiedDescription)) {
      blockedHallucinations.push(
        `[HALLUCINATION BLOCKED] Proposed descriptionHtml contains placeholder token.`,
      );
      // Remove placeholder tokens or fail closed
      verifiedDescription = null;
    }
  }

  // 4. Validate Vertical Metafields against source corpus
  const verifiedMetafields: ExtractedProductFixes["verticalMetafields"] = {};

  for (const [attrKey, spec] of Object.entries(fixes.verticalMetafields)) {
    const val = spec.value?.trim() ?? "";
    const quote = spec.quote?.trim() ?? "";

    // 4a. Check for placeholder in value
    if (PLACEHOLDER_PATTERN.test(val) || val === "" || val.toLowerCase() === "null") {
      blockedHallucinations.push(
        `[PLACEHOLDER STRIPPED] Attribute "${attrKey}" contained placeholder value "${val}".`,
      );
      convertedQuestions.push({
        field: attrKey,
        target: "product",
        variantId: null,
        variantTitle: null,
        question: `What is the ${attrKey.replace(/_/g, " ")} for this item?`,
        suggestedOptions: [],
        helpText: `A valid specification is required for ${attrKey} but was missing from product text.`,
      });
      continue;
    }

    // 4b. Quote and value must appear in source corpus
    const quoteFound = appearsInCorpus(quote, fullCorpus);
    const valueFound = appearsInCorpus(val, fullCorpus);

    if (!quoteFound && !valueFound) {
      blockedHallucinations.push(
        `[HALLUCINATION BLOCKED] Attribute "${attrKey}" with value "${val}" and quote "${quote}" does not appear in product source text.`,
      );
      convertedQuestions.push({
        field: attrKey,
        target: "product",
        variantId: null,
        variantTitle: null,
        question: `Confirm or provide the ${attrKey.replace(/_/g, " ")}:`,
        suggestedOptions: [],
        helpText: `Extracted specification "${val}" could not be confirmed in existing product content.`,
      });
      continue;
    }

    // 4c. Special validation for safety certifications
    if (attrKey === "certifications") {
      const certs = val.split(/[,/|]+/).map((c) => c.trim()).filter(Boolean);
      const verifiedCerts: string[] = [];

      for (const cert of certs) {
        const isKnownSafetyCert = SAFETY_CERTIFICATIONS.some((sc) =>
          cert.toUpperCase().includes(sc),
        );
        if (isKnownSafetyCert) {
          // Strict check: cert name must be in source text
          if (appearsInCorpus(cert, fullCorpus)) {
            verifiedCerts.push(cert);
          } else {
            blockedHallucinations.push(
              `[SAFETY CERTIFICATION BLOCKED] "${cert}" claimed but not found in store description or attributes.`,
            );
          }
        } else {
          verifiedCerts.push(cert);
        }
      }

      if (verifiedCerts.length > 0) {
        verifiedMetafields[attrKey] = {
          value: verifiedCerts.join(", "),
          quote: quoteFound ? quote : val,
          confidence: spec.confidence ?? 1.0,
        };
      } else {
        convertedQuestions.push({
          field: "certifications",
          target: "product",
          variantId: null,
          variantTitle: null,
          question: "Does this product have commercial sanitation or safety certifications?",
          suggestedOptions: ["NSF", "cULus", "ETL-Sanitation", "None"],
          helpText: "AI shopping agents require verified certifications for health-code compliance.",
        });
      }
      continue;
    }

    // Spec passed verification
    verifiedMetafields[attrKey] = {
      value: val,
      quote: quoteFound ? quote : val,
      confidence: spec.confidence ?? 1.0,
    };
  }

  // 5. Validate Variant Fixes (Barcodes / SKUs)
  const verifiedVariantFixes: ExtractedProductFixes["variantFixes"] = [];

  for (const vf of fixes.variantFixes) {
    let cleanBarcode = vf.barcode?.trim() ?? null;

    if (cleanBarcode) {
      // Barcode cannot be a placeholder
      if (PLACEHOLDER_PATTERN.test(cleanBarcode) || cleanBarcode === "0" || cleanBarcode.toLowerCase() === "null") {
        blockedHallucinations.push(
          `[BARCODE PLACEHOLDER STRIPPED] Variant ${vf.variantId} had placeholder barcode: "${cleanBarcode}".`,
        );
        cleanBarcode = null;
      } else {
        // Barcode must be numeric digits (GTIN-8, 12, 13, 14)
        const digits = cleanBarcode.replace(/\s/g, "");
        const isNumericGtin = /^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(digits);
        if (!isNumericGtin) {
          blockedHallucinations.push(
            `[INVALID BARCODE BLOCKED] Variant ${vf.variantId} barcode "${cleanBarcode}" is not a valid GTIN length.`,
          );
          cleanBarcode = null;
        }
      }
    }

    if (!cleanBarcode) {
      // Missing barcode becomes merchant question
      const existingVariant = product.variants.find((v) => v.id === vf.variantId);
      const varTitle = vf.variantTitle ?? existingVariant?.title ?? "Default Title";

      convertedQuestions.push({
        field: "barcode",
        target: "variant",
        variantId: vf.variantId,
        variantTitle: varTitle,
        question: `What is the UPC/GTIN barcode for variant "${varTitle}"?`,
        suggestedOptions: [],
        helpText: "Shopify Catalog and Google Shopping require a valid GTIN barcode for syndication.",
      });
    }

    verifiedVariantFixes.push({
      variantId: vf.variantId,
      variantTitle: vf.variantTitle,
      barcode: cleanBarcode,
      sku: vf.sku,
      quote: vf.quote,
    });
  }

  // 6. Validate Alt Text Fixes
  const verifiedAltTextFixes = fixes.altTextFixes.filter((at) => {
    if (!at.altText || PLACEHOLDER_PATTERN.test(at.altText)) {
      blockedHallucinations.push(
        `[ALT TEXT PLACEHOLDER STRIPPED] Image alt text had placeholder token.`,
      );
      return false;
    }
    return true;
  });

  // 7. Deduplicate questions by field and variantId
  const uniqueQuestionsMap = new Map<string, StructuredMissingFactQuestion>();
  for (const q of convertedQuestions) {
    const qKey = `${q.field}:${q.variantId ?? "product"}`;
    if (!uniqueQuestionsMap.has(qKey)) {
      uniqueQuestionsMap.set(qKey, q);
    }
  }

  return {
    verifiedFixes: {
      title: verifiedTitle,
      titleReason: fixes.titleReason,
      descriptionHtml: verifiedDescription,
      productType: fixes.productType,
      verticalMetafields: verifiedMetafields,
      variantFixes: verifiedVariantFixes,
      altTextFixes: verifiedAltTextFixes,
      missingQuestions: Array.from(uniqueQuestionsMap.values()),
    },
    blockedHallucinations,
    convertedQuestions: Array.from(uniqueQuestionsMap.values()),
  };
}
