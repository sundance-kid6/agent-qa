import Papa from 'papaparse';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export interface SourcePage { file: string; page: number | null; text: string }
export interface Finding {
  id: string; handle: string; title: string; sku: string; model: string;
  field: string; value: string | null; status: 'supported' | 'missing' | 'conflict' | 'unmapped';
  reason: string; evidence: { file: string; page: number | null; quote: string }[];
}
const FIELDS = ['voltage', 'electrical_phase', 'btu_per_hour'] as const;
function rows(csv: string, required: string[]) {
  const result = Papa.parse<Record<string, string>>(csv, { delimiter: ',', header: true, skipEmptyLines: 'greedy', transformHeader: h => h.replace(/^\uFEFF/, '').trim() });
  if (result.errors.length) throw new Error(`Invalid CSV: ${result.errors[0].message}`);
  for (const header of required) if (!result.meta.fields?.includes(header)) throw new Error(`Missing CSV header: ${header}`);
  if (result.data.length > 500) throw new Error('Prototype limit: 500 CSV rows.');
  return result.data;
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function hasModel(text: string, model: string) {
  return new RegExp(`(^|[^A-Za-z0-9_-])${escape(model)}(?=$|[^A-Za-z0-9_-])`, 'i').test(text);
}
export function analyzeCatalog(catalogCsv: string, mappingCsv: string, pages: SourcePage[]): Finding[] {
  const catalog = rows(catalogCsv, ['Handle', 'Title', 'Variant SKU']);
  const mappings = rows(mappingCsv, ['Variant SKU', 'Model', 'Source File']);
  const findings: Finding[] = [];
  const counts = new Map<string, number>();
  for (const row of catalog) if (row['Variant SKU']?.trim()) counts.set(row['Variant SKU'].trim(), (counts.get(row['Variant SKU'].trim()) ?? 0) + 1);
  let title = '';
  for (const [index, row] of catalog.entries()) {
    if (row.Title?.trim()) title = row.Title.trim();
    const sku = row['Variant SKU']?.trim() ?? '';
    // Shopify exports may contain image-only continuation rows.
    if (!sku && !row.Title?.trim()) continue;
    const mapping = mappings.filter(m => m['Variant SKU']?.trim() === sku);
    const map = mapping.length === 1 ? mapping[0] : undefined;
    const model = map?.Model?.trim() ?? '';
    const file = map?.['Source File']?.trim() ?? '';
    const selected = pages.filter(p => p.file === file);
    const identityIssue = !sku ? 'Missing SKU; cannot establish variant identity.' : counts.get(sku)! > 1 ? 'Duplicate SKU; resolve variant mapping.' : !map || !model || !file ? 'Supply exactly one SKU-to-manufacturer-model source mapping.' : !selected.length ? 'Mapped source file was not supplied.' : null;
    // Direct rows remain the default. A labelled electrical section may inherit
    // identity only when every explicit model heading on the page agrees.
    const lines = selected.flatMap(p => p.text.split(/\r?\n/).filter(line => hasModel(line, model)).map(quote => ({ file: p.file, page: p.page, quote: quote.trim() })));
    const scopedElectrical = selected.flatMap(p => {
      const headings = [...p.text.matchAll(/^\s*Model\s*:\s*(\S+)\s*$/gmi)];
      if (!headings.length || headings.some(h => h[1].toLowerCase() !== model.toLowerCase())) return [];
      // Do not carry facts across another heading or out of the electrical section.
      const section = p.text.match(/^ELECTRICAL DATA\s*\n([\s\S]*?)(?=^[A-Z][A-Z /()]+DATA\s*$|^OPTIONAL ACCESSORIES|^STANDARD FEATURES|$(?![\s\S]))/m);
      if (!section) return [];
      return section[1].split(/\r?\n/).filter(line => /^\s*(?:Voltage|Phase)\b/i.test(line)).map(line => ({ file: p.file, page: p.page, quote: `${headings[0][0].trim()}\nELECTRICAL DATA\n${line.trim()}` }));
    });
    for (const field of FIELDS) {
      const base = { id: `${index}:${field}`, handle: row.Handle ?? '', title, sku, model, field };
      if (identityIssue) { findings.push({ ...base, value: null, status: 'unmapped', reason: identityIssue, evidence: [] }); continue; }
      const candidates: { value: string; evidence: Finding['evidence'][number] }[] = [];
      for (const evidence of [...lines, ...scopedElectrical]) {
        const page = selected.find(p => p.file === evidence.file && p.page === evidence.page);
        if (page && /V\s*\/\s*Hz\s*\/\s*Ph/i.test(page.text) && field !== 'btu_per_hour') {
          for (const tuple of evidence.quote.matchAll(/\b(\d{2,3}(?:[-–/]\d{2,3})*)\s*\/\s*(?:50|60)\s*\/\s*([13])\b/g)) {
            candidates.push({ value: field === 'voltage' ? `${tuple[1]}V` : `${tuple[2]}-Phase`, evidence });
          }
        }
        // A Voltage-labelled tuple supports its voltage component. Phase is
        // withheld unless its units are explicitly supplied by the source.
        if (field === 'voltage' && scopedElectrical.includes(evidence)) {
          for (const tuple of evidence.quote.matchAll(/^Voltage\s+(\d{2,3}(?:[-–/]\d{2,3})*)\s*\/\s*(?:50|60)\s*\/\s*[13]\b/gmi)) candidates.push({ value: `${tuple[1]}V`, evidence });
        }
        const pattern = field === 'voltage' ? /\b(\d{2,3}(?:\s*[-–/]\s*\d{2,3})?)\s*(?:VAC|VOLTS?|V)\b/gi : field === 'electrical_phase' ? /\b([13])\s*[- ]?\s*(?:PHASE|PH)\b/gi : /\b(\d[\d,]*)\s*BTU(?:\s*\/\s*(?:HR|HOUR))?\b/gi;
        for (const match of evidence.quote.matchAll(pattern)) candidates.push({ value: field === 'voltage' ? `${match[1].replace(/\s/g, '')}V` : field === 'electrical_phase' ? `${match[1]}-Phase` : match[1].replace(/,/g, ''), evidence });
      }
      const values = [...new Set(candidates.map(c => c.value))];
      const ambiguousRange = field === 'voltage' && values.some(v => /[-–/]/.test(v));
      const uncertain = candidates.some(c => /\b(?:not|except|optional|option|either|may|incorrect|unsure)\b/i.test(c.evidence.quote));
      const mixedModels = candidates.some(c => mappings.some(m => m['Source File']?.trim() === file && m.Model?.trim() && m.Model.trim().toLowerCase() !== model.toLowerCase() && hasModel(c.evidence.quote, m.Model.trim())));
      const conflict = values.length > 1 || ambiguousRange || uncertain || mixedModels;
      findings.push({ ...base, value: values.length === 1 && !conflict ? values[0] : null,
        status: conflict ? 'conflict' : values.length ? 'supported' : 'missing',
        reason: conflict ? 'Multiple values, mixed models, a range or uncertain wording; human review required.' : values.length ? 'Value is linked to the exact mapped model by a direct row or an explicit single-model electrical section. Check applicability before approval.' : 'No supported value linked to the exact mapped model. No value inferred.',
        evidence: candidates.map(c => c.evidence).filter((e, i, a) => a.findIndex(x => x.file === e.file && x.page === e.page && x.quote === e.quote) === i) });
    }
  }
  return findings;
}

export async function readSource(file: string, bytes: Uint8Array): Promise<SourcePage[]> {
  if (/\.pdf$/i.test(file)) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const fonts = join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'standard_fonts') + '/';
    const task = getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: fonts });
    try {
      const document = await task.promise;
      if (document.numPages > 20) throw new Error('Prototype limit: 20 pages per PDF.');
      const pages: SourcePage[] = [];
      for (let n = 1; n <= document.numPages; n++) {
        const page = await document.getPage(n);
        const content = await page.getTextContent();
        // PDF drawing order may list an entire column before the next. Rebuild
        // horizontal rows from coordinates before matching a model to its data.
        const rows: { y: number; items: { x: number; text: string }[] }[] = [];
        for (const item of content.items) if ('str' in item && item.str.trim()) {
          const y = item.transform[5], x = item.transform[4];
          let row = rows.find(r => Math.abs(r.y - y) < 2);
          if (!row) { row = { y, items: [] }; rows.push(row); }
          row.items.push({ x, text: item.str });
        }
        const text = rows.sort((a, b) => b.y - a.y).map(r => r.items.sort((a, b) => a.x - b.x).map(i => i.text).join(' ')).join('\n');
        pages.push({ file, page: n, text });
      }
      if (!pages.some(p => p.text.trim())) throw new Error(`${file}: no readable text. Scanned PDFs need OCR, which this prototype does not provide.`);
      return pages;
    } finally { await task.destroy(); }
  }
  if (!/\.(txt|html?)$/i.test(file)) throw new Error('Use PDF, TXT or HTML source files.');
  let text = new TextDecoder().decode(bytes);
  if (/\.html?$/i.test(file)) text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<\/(?:tr|p|div|li|h[1-6])>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return [{ file, page: null, text }];
}
