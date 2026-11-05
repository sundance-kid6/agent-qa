import { z } from "zod";
import { BaseProductSchema, EvidenceSchema } from "./base.js";

/**
 * PPE & Workplace Safety Gear Sub-Schema.
 * Enforces compliance standards for B2B industrial safety (eyewear, gloves, respiratory, headgear).
 */
export const PPESafetySchema = BaseProductSchema.extend({
  vertical: z.literal("PPE_SAFETY"),

  // ANSI Standard (e.g. ANSI Z87.1 for eye protection, ANSI Z89.1 for hard hats, ANSI/ISEA 105 for cut)
  ansi_rating: EvidenceSchema(
    z.string().nullable().describe("e.g. 'ANSI Z87.1 +U6', 'ANSI Z89.1 Type 1 Class E'")
  ),

  // ASTM Cut Resistance Level (Gloves)
  astm_cut_level: EvidenceSchema(
    z.string().nullable().describe("Cut resistance scale: 'A1' through 'A9'")
  ),

  // OSHA Standard Compliance
  osha_compliant: EvidenceSchema(z.boolean().nullable()),

  // Chemical Resistance Ratings
  chemical_resistance: EvidenceSchema(
    z.array(z.string()).describe("List of verified resistant chemicals: e.g. ['Acetone', 'Sulfuric Acid']")
  ),

  // European Harmonized Standard
  en_standard: EvidenceSchema(
    z.string().nullable().describe("e.g. 'EN 388 (4X43D)', 'EN 166'")
  ),

  // PPE Body Protection Category
  protection_type: EvidenceSchema(
    z.enum(["Eye", "Respiratory", "Hand", "Head", "Foot", "Body", "Fall Protection", "Hearing", "Other"]).nullable()
  ),
});

export type PPESafety = z.infer<typeof PPESafetySchema>;
