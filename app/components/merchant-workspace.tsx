import React, { useState, type ReactNode } from "react";

import { Link } from "react-router";

export type WorkspaceView = "qa" | "catalog" | "documents" | "review";
const views = [
  { id: "qa", href: "/app/agent-qa", label: "QA dashboard" },
  { id: "catalog", href: "/app", label: "Product catalog" },
  { id: "documents", href: "/app/document-tests", label: "Document tests" },
  { id: "review", href: "/app/catalog-review", label: "Review suggestions" },
];
export function WorkspaceNav({ active }: { active: WorkspaceView }) {
  return <nav className="workspace-nav" aria-label="Store workspace">{views.map(view =>
    <Link key={view.id} to={view.href} aria-current={view.id === active ? "page" : undefined}>{view.label}</Link>
  )}</nav>;
}
export function MerchantWorkspace({ active, title, description, children }: {
  active: WorkspaceView; title: string; description: string; children: ReactNode;
}) {
  return <main className={`merchant-workspace workspace-${active}`}>
    <header className="workspace-header"><div><p className="workspace-eyebrow">AGENTPROOF / STORE WORKSPACE</p>
      <h1>{title}</h1><p>{description}</p></div>
      <Link className="workspace-help" to="/app/agent-qa">Back to overview ↗</Link>
    </header>
    <WorkspaceNav active={active} />{children}
    <footer className="workspace-footer">Your store. Your decisions. Check the source before approving a change.</footer>
  </main>;
}
export function WorkspacePanel({ heading, children, className = "" }: { heading: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`workspace-panel ${className}`}><h2>{heading}</h2>{children}</section>;
}
export function WorkspaceNotice({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return <aside className="workspace-notice"><h2>{heading}</h2><div>{children}</div></aside>;
}

export function DocumentLibrary({ documents, activeId, onSelect }: {
  documents: { id: string; fileName: string; status: string; questions: unknown[] }[];
  activeId?: string; onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const matches = documents.filter(d => d.fileName.toLowerCase().includes(search.toLowerCase()));
  return <aside className="workspace-library" aria-label="Document library">
    <h2>Your documents</h2>
    <label htmlFor="document-search">Find a document</label>
    <input id="document-search" type="search" placeholder="Search file names…" value={search} onChange={event => setSearch(event.target.value)} />
    <div className="workspace-library-list">{matches.map(d => <button key={d.id} type="button" aria-pressed={activeId === d.id} onClick={() => onSelect(d.id)}>
      <span>{d.fileName}</span><small>{d.status} · {d.questions.length} questions</small>
    </button>)}</div>
    {!matches.length && <p>{documents.length ? "No files match this search." : "Your uploaded sources will appear here."}</p>}
    <p>Each document has its own questions and evidence.</p>
  </aside>;
}
