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
