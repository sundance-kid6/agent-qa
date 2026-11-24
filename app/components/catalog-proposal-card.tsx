import React from "react";
import {
  targetLabel,
  type EngineProposal,
} from "../services/catalog-review/proposal-contract";

export function ProposalScores({ proposal }: { proposal?: EngineProposal }) {
  return (
    <div>
      <p>
        <strong>Impact:</strong> {proposal?.impact ?? "Not assessed"}
        {proposal?.impactReason ? `: ${proposal.impactReason}` : ""}
      </p>
      <p>
        <strong>Engine confidence:</strong>{" "}
        {proposal?.confidence === undefined
          ? "Not supplied"
          : `${Math.round(proposal.confidence * 100)}%`}
        {proposal?.confidenceReason ? `: ${proposal.confidenceReason}` : ""}
      </p>
      {proposal?.confidence !== undefined && (
        <p>
          Reported by the engine, not calibrated acceptance accuracy or
          permission to bulk approve.
        </p>
      )}
    </div>
  );
}
export function EngineProposalCard({
  proposal,
  status,
  reviewControls,
}: {
  proposal: EngineProposal;
  status: string;
  reviewControls?: React.ReactNode;
}) {
  return (
    <article
      style={{
        border: "1px solid #ddd",
        borderRadius: 8,
        padding: 16,
        marginBottom: 16,
      }}
    >
      <h3>
        {proposal.productTitle}
        {proposal.variantTitle ? ` / ${proposal.variantTitle}` : ""}:{" "}
        {proposal.label}
      </h3>
      <p>
        <strong>Target:</strong> {targetLabel(proposal)}
      </p>
      <p>
        <strong>Reported before:</strong> {proposal.expectedBefore ?? "Not set"}
      </p>
      <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        <strong>Proposed:</strong> {proposal.proposedValue}
      </p>
      <p>
        <strong>Source ({proposal.evidence.source}):</strong> “
        {proposal.evidence.quote}” in {proposal.evidence.location}
      </p>
      <p>{proposal.reason}</p>
      <p>
        <strong>Status:</strong> {status}. This decision remains review-only. A
        saved individual approval is a human review decision, not a Shopify
        update. Field labels and reported scores do not authorize store updates.
      </p>
      <details>
        <summary>Review scope and reported scores</summary>
        <ProposalScores proposal={proposal} />
      <p>
        Individual review supports product titles, basic descriptions,
        source-backed GTINs and registered technical specifications. Other
        category fields remain drafts. Bulk approval, apply and undo are
        unavailable for this format. Document and merchant evidence require your
        source review.
      </p>
      </details>
      {reviewControls}
    </article>
  );
}
