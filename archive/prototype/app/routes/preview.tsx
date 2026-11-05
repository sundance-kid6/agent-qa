import { useEffect, useRef, useState } from "react";
import { useLoaderData } from "react-router";
import { demoProposals } from "../fixtures/proposals";
import { canApprove, changeDecision, initialDecisions, type PreviewDecision, type PreviewProposal } from "../models/preview-review";
import { requireLocalPreview } from "../services/preview.server";
import "../styles/preview.css";

export function loader() {
  requireLocalPreview();
  return { proposals: demoProposals };
}
function ReviewDialog({ proposal, decision, onClose, onEdit, onApprove, onSkip }: {
  proposal: PreviewProposal; decision: PreviewDecision;
  onClose(): void; onEdit(value: string): void; onApprove(): void; onSkip(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(decision.value ?? "");
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="review-heading" aria-describedby="review-description">
    <span className="preview-label">{proposal.scope.toUpperCase()} FIELD · SAMPLE DATA</span>
    <h2 id="review-heading">{proposal.title}</h2>
    <p id="review-description">{proposal.field} for {proposal.ownerLabel}. Review decisions affect this preview only.</p>
    <div className="preview-diff">
      <section><h3>Current value</h3><p>{proposal.before ?? "Not provided"}</p></section>
      <section><h3>Suggested value</h3><p>{decision.value ?? "Unresolved"}</p>{decision.edited && <small>Edited locally</small>}</section>
    </div>
    <h3>Source evidence</h3>
    {proposal.source ? <div className="preview-evidence"><strong>{proposal.source.label}</strong><p>{proposal.source.location}</p><blockquote>{proposal.source.excerpt}</blockquote><small>Synthetic fixture, not a real manufacturer document.</small></div>
      : <p className="preview-notice">No source evidence supplied. This suggestion cannot be approved, including after a manual edit.</p>}
    {editing ? <form onSubmit={event => { event.preventDefault(); onEdit(draft); setEditing(false); }}>
      <label htmlFor="edited-value">Edit suggested value</label>
      <input id="edited-value" value={draft} onChange={event => setDraft(event.target.value)} maxLength={500} autoFocus />
      <p>Editing does not verify a fact. Check that your value is supported by the source.</p>
      <button type="submit">Save local edit</button>{" "}<button type="button" onClick={() => setEditing(false)}>Cancel edit</button>
    </form> : <div className="preview-actions">
      <button className="primary" disabled={!canApprove(proposal, decision) || decision.status === "approved"} onClick={onApprove}>Approve locally</button>
      <button onClick={() => { setDraft(decision.value ?? ""); setEditing(true); }}>Edit value</button>
      <button onClick={onSkip}>Skip locally</button>
    </div>}
    <p className="preview-muted">Nothing is sent to Shopify. An approval here is a sample review decision, not certification verification.</p>
    <button onClick={onClose}>Close review</button>
  </dialog>;
}

export default function Preview() {
  const { proposals } = useLoaderData<typeof loader>();
  const [decisions, setDecisions] = useState(() => initialDecisions(proposals));
  const [selected, select] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("");
  const proposal = proposals.find(p => p.id === selected);
  const approved = Object.values(decisions).filter(d => d.status === "approved").length;
  const skipped = Object.values(decisions).filter(d => d.status === "skipped").length;
  const visible = proposals.filter(p => filter === "all" || (filter === "evidence" ? !p.source : decisions[p.id].status === filter));
  const decide = (action: Parameters<typeof changeDecision>[2]) => {
    if (!proposal) return;
    setDecisions(current => changeDecision(current, proposal, action));
    setMessage(`${proposal.title}: ${action.type === "edit" ? "edit saved for review" : action.type === "approve" ? "approved locally" : "skipped locally"}. No store update made.`);
    if (action.type !== "edit") select(null);
  };
  return <main className="preview-shell">
    <header><span className="preview-label">LOCAL DEMO · SAMPLE DATA</span><h1>Catalog review</h1>
      <p>Review proposed specifications and their evidence before any store update.</p></header>
    <aside className="preview-notice">Synthetic products only. No store or AI engine is connected. Decisions stay in this page and reset on refresh.</aside>
    <div className="preview-summary" aria-label="Local review summary"><span><strong>{proposals.length - approved - skipped}</strong> pending</span><span><strong>{approved}</strong> approved locally</span><span><strong>{skipped}</strong> skipped locally</span></div>
    <p role="status" aria-live="polite">{message}</p>
    <section aria-labelledby="proposal-heading"><div className="preview-toolbar"><h2 id="proposal-heading">Sample approval queue</h2>
      <div><label htmlFor="status-filter">Show </label><select id="status-filter" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">All suggestions</option><option value="pending">Pending</option><option value="approved">Approved locally</option><option value="skipped">Skipped locally</option><option value="evidence">Missing evidence</option>
      </select></div></div>
      <table><thead><tr><th>Product</th><th>Scope</th><th>Field</th><th>Review status</th><th>Details</th></tr></thead>
        <tbody>{visible.map(p => <tr key={p.id}><td>{p.title}<small className="preview-subtitle">{p.ownerLabel}</small></td><td>{p.scope}</td><td>{p.field}</td>
          <td>{decisions[p.id].status === "approved" ? "Approved locally" : decisions[p.id].status === "skipped" ? "Skipped locally" : p.source ? "Pending review" : "Needs evidence"}{decisions[p.id].edited && <small className="preview-subtitle">Edited locally</small>}</td>
          <td><button onClick={() => select(p.id)}>Review <span className="sr-only">{p.title}</span></button></td></tr>)}</tbody></table>
      {!visible.length && <p>No suggestions match this filter.</p>}
    </section>
    {proposal && <ReviewDialog key={proposal.id} proposal={proposal} decision={decisions[proposal.id]} onClose={() => select(null)} onEdit={value => decide({ type: "edit", value })} onApprove={() => decide({ type: "approve" })} onSkip={() => decide({ type: "skip" })} />}
  </main>;
}
