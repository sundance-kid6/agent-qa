import type { PreviewProposal } from "../models/preview-review";
// Synthetic fixtures, not manufacturer facts or an agreed engine contract.
export const demoProposals: PreviewProposal[] = [
  { id: "demo-1", title: "Sample electric oven", scope: "Product", ownerLabel: "Demo oven / all variants", field: "Voltage", before: null, suggested: "208–240 V", source: { label: "Synthetic oven specification", location: "Demo page 1, electrical supply", excerpt: "Supply: 208–240 V." } },
  { id: "demo-2", title: "Sample refrigerator / three-door", scope: "Variant", ownerLabel: "Three-door variant only", field: "Capacity", before: null, suggested: null, source: null },
  { id: "demo-3", title: "Sample safety glasses", scope: "Product", ownerLabel: "Demo glasses / all variants", field: "Certification", before: null, suggested: null, source: null },
];
