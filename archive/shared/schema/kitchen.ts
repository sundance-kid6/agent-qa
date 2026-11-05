import { z } from "zod";
import { BaseProductSchema, EvidenceSchema } from "./base.js";

/**
 * Commercial Kitchen & Restaurant Equipment Sub-Schema.
 * Enforces hard constraints for food service appliances (refrigeration, ranges, fryers, dishwashers).
 */
export const KitchenEquipmentSchema = BaseProductSchema.extend({
  vertical: z.literal("KITCHEN_EQUIPMENT"),

  // Sanitation Certifications: Legally mandated by local health inspectors
  sanitation_certifications: EvidenceSchema(
    z.array(z.string()).describe("e.g. ['NSF-4', 'NSF-7', 'ETL-Sanitation', 'CSA-Sanitation']")
  ),

  // Electrical Safety Certifications: Required by Fire Marshals and electrical building codes
  electrical_safety_certifications: EvidenceSchema(
    z.array(z.string()).describe("e.g. ['UL', 'cULus', 'ETL', 'CE']")
  ),

  // Primary Power Source
  power_source: EvidenceSchema(
    z.enum(["Electric", "Natural Gas", "Liquid Propane", "Dual Fuel", "Manual"])
  ),

  // Electrical Hookup Specs (Electric appliances)
  voltage: EvidenceSchema(z.string().nullable().describe("e.g. '115V', '208V', '240V', '480V'")),
  electrical_phase: EvidenceSchema(z.enum(["1-Phase", "3-Phase"]).nullable()),
  plug_type_nema: EvidenceSchema(
    z.string().nullable().describe("NEMA plug configuration: e.g. 'NEMA 5-15P', 'NEMA 6-20P', 'Hardwired'")
  ),

  // Gas Hookup Specs (Gas appliances)
  gas_rating_btu: EvidenceSchema(z.number().int().nullable().describe("Total BTU/hr rating")),

  // Refrigeration Environmental Standard
  refrigerant_type: EvidenceSchema(
    z.string().nullable().describe("EPA refrigerant designation: e.g. 'R290 Hydrocarbon', 'R404A'")
  ),
});

export type KitchenEquipment = z.infer<typeof KitchenEquipmentSchema>;
