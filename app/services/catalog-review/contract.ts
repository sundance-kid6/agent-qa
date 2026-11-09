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

export const CATALOG_REVIEW_TRIGGER = "catalog_review";
