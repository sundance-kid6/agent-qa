export const fields = {
  voltage: { label: "Voltage (V)", key: "voltage", type: "number_decimal" },
  phase: {
    label: "Electrical phase",
    key: "electrical_phase",
    type: "number_integer",
  },
  btu: {
    label: "Heat output (BTU/hr)",
    key: "btu_per_hour",
    type: "number_decimal",
  },
} as const;
export type SpecField = keyof typeof fields;

export const engineReviewFields = {
  ...fields,
  amperage: { label: "Amperage (A)", key: "amperage", type: "number_decimal" },
  wattage: { label: "Wattage (W)", key: "wattage", type: "number_decimal" },
} as const;
export type EngineReviewField = keyof typeof engineReviewFields;

export const CATALOG_BATCH_LIMIT = 50;
export const CATALOG_AI_PRODUCT_LIMIT = 10;
export const CATALOG_REVIEW_TRIGGER = "catalog_review";
export type CatalogReviewMode = "first_50" | "all";
export const CATALOG_REVIEW_MAX_SAVED_SOURCES = 50;
export const CATALOG_REVIEW_MAX_SAVED_UNRESOLVED = 200;
export const CATALOG_AI_MAX_COST_PER_PRODUCT_USD = 0.02;

export function parseCatalogReviewMode(
  requestJson: string | null | undefined,
): CatalogReviewMode {
  if (!requestJson) return "first_50";
  try {
    const parsed = JSON.parse(requestJson) as { mode?: unknown } | null;
    return parsed?.mode === "all" ? "all" : "first_50";
  } catch {
    return "first_50";
  }
}

export function catalogPauseRequested(requestJson: string | null | undefined) {
  try {
    return JSON.parse(requestJson ?? "null")?.pauseRequested === true;
  } catch {
    return false;
  }
}

export function estimateCatalogReviewAiUsage(
  mode: CatalogReviewMode,
  catalogProductCount: number | null,
  aiEnabled: boolean,
): {
  estimatedBatches: number | null;
  maxAiProducts: number | null;
  maxEstimatedCostUsd: number | null;
} {
  const knownCount =
    typeof catalogProductCount === "number" &&
    Number.isFinite(catalogProductCount) &&
    catalogProductCount > 0
      ? Math.floor(catalogProductCount)
      : null;
  const estimatedBatches =
    mode === "first_50"
      ? 1
      : knownCount
        ? Math.ceil(knownCount / CATALOG_BATCH_LIMIT)
        : null;
  if (!aiEnabled) {
    return {
      estimatedBatches,
      maxAiProducts: 0,
      maxEstimatedCostUsd: 0,
    };
  }
  if (mode === "first_50") {
    const maxAiProducts = knownCount
      ? Math.min(knownCount, CATALOG_AI_PRODUCT_LIMIT)
      : CATALOG_AI_PRODUCT_LIMIT;
    return {
      estimatedBatches: 1,
      maxAiProducts,
      maxEstimatedCostUsd: Number(
        (maxAiProducts * CATALOG_AI_MAX_COST_PER_PRODUCT_USD).toFixed(2),
      ),
    };
  }
  if (!knownCount || !estimatedBatches) {
    return {
      estimatedBatches: null,
      maxAiProducts: null,
      maxEstimatedCostUsd: null,
    };
  }
  const maxAiProducts = Math.min(
    knownCount,
    estimatedBatches * CATALOG_AI_PRODUCT_LIMIT,
  );
  return {
    estimatedBatches,
    maxAiProducts,
    maxEstimatedCostUsd: Number(
      (maxAiProducts * CATALOG_AI_MAX_COST_PER_PRODUCT_USD).toFixed(2),
    ),
  };
}
