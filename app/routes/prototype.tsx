import { useState } from 'react';
import { Form, useActionData, useNavigation } from 'react-router';
import Papa from 'papaparse';
import { readFile } from 'node:fs/promises';
import { analyzeCatalog, readSource, type Finding } from '../services/intake-prototype.server';
import { requireLocalPreview } from '../services/preview.server';
import '../styles/preview.css';

export function loader() { requireLocalPreview(); return null; }
export async function action({ request }: { request: Request }) {
  requireLocalPreview();
  try {
    const length = Number(request.headers.get('content-length'));
    if (length > 12_000_000) throw new Error('Upload limit: 12 MB in total.');
    const data = await request.formData();
    if (data.get('intent') === 'sample') {
      const directory = 'examples/catalog-prototype/';
      const pages = [];
      for (const file of ['specifications.pdf', 'specifications.html']) pages.push(...await readSource(file, new Uint8Array(await readFile(directory + file))));
      return { findings: analyzeCatalog(await readFile(directory + 'catalog.csv', 'utf8'), await readFile(directory + 'source-map.csv', 'utf8'), pages), error: null };
    }
    const catalog = data.get('catalog'), mapping = data.get('mapping');
    if (!(catalog instanceof File) || !(mapping instanceof File) || !catalog.size || !mapping.size) throw new Error('Choose both catalog.csv and source-map.csv.');
    if (catalog.size > 1_000_000 || mapping.size > 1_000_000) throw new Error('CSV limit: 1 MB each.');
    const sources = data.getAll('sources').filter((s): s is File => s instanceof File && s.size > 0);
    if (!sources.length || sources.length > 10) throw new Error('Choose between 1 and 10 specification files.');
    if (new Set(sources.map(f => f.name)).size !== sources.length) throw new Error('Source filenames must be unique.');
    if (sources.some(s => s.size > 5_000_000) || sources.reduce((n, s) => n + s.size, catalog.size + mapping.size) > 12_000_000) throw new Error('Sources: at most 5 MB each and 12 MB total.');
    const pages = [];
    for (const source of sources) pages.push(...await readSource(source.name, new Uint8Array(await source.arrayBuffer())));
    return { findings: analyzeCatalog(await catalog.text(), await mapping.text(), pages), error: null };
  } catch (error) { return { findings: [] as Finding[], error: error instanceof Error ? error.message : 'Unable to process these files.' }; }
}
function download(findings: Finding[], approved: Set<string>) {
  const csv = Papa.unparse(findings.map(f => ({ Handle: f.handle, Title: f.title, SKU: f.sku, Model: f.model, Scope: 'Variant', Field: f.field, Suggested: f.value ?? '', Decision: approved.has(f.id) ? 'approved for review export' : 'not approved', Status: f.status, Reason: f.reason, Source: f.evidence.map(e => `${e.file}${e.page ? ` page ${e.page}` : ''}: ${e.quote}`).join('\n') })), { escapeFormulae: true });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'catalog-review-not-for-shopify-import.csv'; link.click(); URL.revokeObjectURL(url);
}
export default function Prototype() {
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const findings = result?.findings ?? [];
  return <main className="preview-shell"><header><span className="preview-label">LOCAL WORKFLOW PROTOTYPE</span><h1>From specification files to catalog review</h1><p>Upload → match the manufacturer model → extract supported specifications → review → download.</p></header>
    <aside className="preview-notice">Runs locally. No Shopify connection, AI provider, store edits or legal compliance assessment. Supports three fields: voltage, phase and BTU/hour. Scanned PDFs and complex tables may remain unresolved.</aside>
    <h2>1. Supply the inputs</h2><p>The merchant supplies a Shopify product export and manufacturer files. The source map connects each store SKU to its manufacturer model and source filename. Store SKUs and manufacturer models can be different.</p>
    <Form method="post" onSubmit={() => setApproved(new Set())}><input type="hidden" name="intent" value="sample" /><button disabled={busy}>Run the synthetic sample PDF + HTML</button></Form>
    <Form method="post" encType="multipart/form-data" onSubmit={() => setApproved(new Set())}>
      <p><label>Shopify product CSV <input required type="file" name="catalog" accept=".csv" /></label></p>
      <p><label>Source mapping CSV <input required type="file" name="mapping" accept=".csv" /></label><small className="preview-subtitle">Headers: Variant SKU, Model, Source File. This is our prototype mapping file, not a Shopify export format.</small></p>
      <p><label>Manufacturer specifications <input required multiple type="file" name="sources" accept=".pdf,.txt,.html,.htm" /></label></p>
      <button className="primary" disabled={busy}>{busy ? 'Reading and matching files…' : 'Analyze files locally'}</button>
    </Form>
    {result?.error && <p role="alert" className="preview-notice">{result.error}</p>}
    {result && !result.error && <section><h2>2. Review the evidence</h2><p>{findings.length} field checks. {findings.filter(f => f.status === 'supported').length} supported suggestions. {findings.filter(f => f.status !== 'supported').length} unresolved. {approved.size} selected for the report.</p>
      <p>Only supported suggestions can be selected. A source match proves text was found, not that a product is certified or suitable for a particular installation.</p>
      {findings.map(f => <article className="prototype-finding" key={f.id}><h3>{f.title || f.handle} · {f.sku || 'Missing SKU'}</h3><p>Manufacturer model: {f.model || 'Unmapped'} · Variant field: <strong>{f.field}</strong></p><p><strong>{f.value ?? 'Unresolved'}</strong> · {f.status}</p><p>{f.reason}</p>
        {f.evidence.map((e, i) => <blockquote key={i}><strong>{e.file}{e.page ? `, page ${e.page}` : ''}</strong><p>{e.quote}</p></blockquote>)}
        <label><input type="checkbox" disabled={f.status !== 'supported'} checked={approved.has(f.id)} onChange={e => setApproved(old => { const next = new Set(old); e.target.checked ? next.add(f.id) : next.delete(f.id); return next; })} /> Approve for review report</label>
      </article>)}
      <h2>3. Export the review report</h2><p>The report includes all findings, evidence and decisions. It is not a Shopify import file. Your original catalog is unchanged.</p><button disabled={!findings.length} onClick={() => download(findings, approved)}>Download review CSV</button>
    </section>}
  </main>;
}
