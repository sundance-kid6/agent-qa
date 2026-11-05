import type { Finding } from './intake-prototype.server';

export interface ReviewAssessment {
  correctness: 'not checked' | 'correct' | 'needs correction';
  variantMatch: 'not checked' | 'correct' | 'incorrect';
  minutes: string;
  notes: string;
}
export const blankAssessment = (): ReviewAssessment => ({ correctness: 'not checked', variantMatch: 'not checked', minutes: '', notes: '' });
export function validationRows(findings: Finding[], assessments: Record<string, ReviewAssessment>) {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) groups.set(f.id.split(':')[0], [...(groups.get(f.id.split(':')[0]) ?? []), f]);
  return [...groups].map(([key, fields]) => {
    const first = fields[0], review = assessments[key] ?? blankAssessment();
    return {
      SKU: first.sku, Model: first.model, Product: first.title,
      'Supported fields': fields.filter(f => f.status === 'supported').length,
      'Conflicting fields': fields.filter(f => f.status === 'conflict').length,
      'Missing fields': fields.filter(f => f.status === 'missing').length,
      'Unmapped fields': fields.filter(f => f.status === 'unmapped').length,
      'Human accuracy check': review.correctness, 'Variant match check': review.variantMatch,
      'Review minutes': review.minutes.trim() && Number.isFinite(Number(review.minutes)) && Number(review.minutes) >= 0 ? Number(review.minutes) : '',
      Notes: review.notes,
      Evidence: fields.flatMap(f => f.evidence.map(e => `${f.field}: ${e.file}${e.page ? ` page ${e.page}` : ''}: ${e.quote}`)).join('\n'),
      'Competitor comparison': 'Not tested',
    };
  });
}
