// Preview-only state, not the engine contract or a store write payload.
export interface PreviewProposal {
  id: string; title: string; scope: "Product" | "Variant"; ownerLabel: string;
  field: string; before: string | null; suggested: string | null;
  source: { label: string; location: string; excerpt: string } | null;
}
export interface PreviewDecision {
  value: string | null; status: "pending" | "approved" | "skipped"; edited: boolean;
}
export type PreviewDecisions = Record<string, PreviewDecision>;
export function initialDecisions(proposals: PreviewProposal[]): PreviewDecisions {
  return Object.fromEntries(proposals.map(p => [p.id, { value: p.suggested, status: "pending", edited: false }]));
}
export function canApprove(proposal: PreviewProposal, decision: PreviewDecision) {
  return Boolean(proposal.source?.excerpt.trim() && decision.value?.trim());
}
export function changeDecision(state: PreviewDecisions, proposal: PreviewProposal,
  action: { type: "edit"; value: string } | { type: "approve" | "skip" }): PreviewDecisions {
  const current = state[proposal.id];
  if (!current) return state;
  if (action.type === "edit") {
    const value = action.value.trim() || null;
    return { ...state, [proposal.id]: { value, status: "pending", edited: value !== proposal.suggested } };
  }
  if (action.type === "approve" && !canApprove(proposal, current)) return state;
  return { ...state, [proposal.id]: { ...current, status: action.type === "approve" ? "approved" : "skipped" } };
}
