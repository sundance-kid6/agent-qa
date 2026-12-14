import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openAiDocumentProviders } from '../app/services/documents/provider.server';
import { documentModels, prepareExtraction, validateDocumentAnswer } from '../app/services/documents/contract';
const text = 'Table T1, 30 x 72 inches. Load capacity: 700 lbs. Table T2: 500 lbs. Table T3: price $349. Returns accepted within 14 days.';
const extraction = { pages: [{ page: 1, text, readable: true }], facts: [{ sku: 'T1', field: 'dimensions' as const, value: '30 x 72', unit: 'inches', page: 1, quote: 'Table T1, 30 x 72 inches.' }], warnings: [], models: [
  { sku: 'T1', page: 1, quote: 'Table T1, 30 x 72 inches.' },
  { sku: 'T2', page: 1, quote: 'Table T2: 500 lbs.' },
  { sku: 'T3', page: 1, quote: 'Table T3: price $349.' },
] };
const completed = (value: unknown) => Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }] });
test('inventory includes products without extracted attributes and rejects invented inventory', () => {
  const result = prepareExtraction(extraction, 1);
  assert.deepEqual(documentModels(result), ['T1', 'T2', 'T3']);
  const bad = structuredClone(extraction); bad.models.push({ sku: 'T4', page: 1, quote: 'Table T4: invented.' });
  assert.deepEqual(documentModels(prepareExtraction(bad, 1)), ['T1', 'T2', 'T3']);
});
test('whole document policy questions use full page text even without product facts', async () => {
  const record = { method: 'pdf_text' as const, model: 'test', extraction: { ...extraction, facts: [] } };
  let calls = 0;
  const result = await openAiDocumentProviders('fake', async (_url, options) => {
    const input = JSON.parse(JSON.parse(String(options?.body)).input[0].content[0].text);
    if (++calls === 1) {
      assert.equal(input.pages[0].text, text);
      return completed({ answer: 'Returns are accepted within 14 days.', status: 'answered', evidence: [{ page: 1, quote: 'Returns accepted within 14 days.' }] });
    }
    return completed({ verdict: 'correct', reason: 'The return period is explicitly stated in the document.', expectedAnswer: 'Returns are accepted within 14 days.', suggestedFix: 'No change needed.', confidence: .99, evidence: [{ sourceId: 'page-1', quote: 'Returns accepted within 14 days.' }] });
  }).answer('What is the return policy?', '', record);
  assert.equal(result.verdict, 'correct');
});
test('selected product receives page text for a capacity missing from extracted facts', async () => {
  let calls = 0;
  const result = await openAiDocumentProviders('fake', async (_url, options) => {
    const input = JSON.parse(JSON.parse(String(options?.body)).input[0].content[0].text);
    if (++calls === 1) {
      assert.equal(input.pages[0].text, text);
      return completed({ answer: 'The document lists a 700 lbs load capacity for T1.', status: 'answered', evidence: [{ page: 1, quote: 'Table T1, 30 x 72 inches. Load capacity: 700 lbs.' }] });
    }
    return completed({ verdict: 'correct', reason: 'T1 capacity is explicitly supported in the page text.', expectedAnswer: 'The listed load capacity is 700 lbs.', suggestedFix: 'No change needed.', confidence: .99, evidence: [{ sourceId: 'page-1', quote: 'Table T1, 30 x 72 inches. Load capacity: 700 lbs.' }] });
  }).answer('Does T1 support 700 lbs?', 'T1', { method: 'pdf_text', model: 'test', extraction });
  assert.equal(result.verdict, 'correct');
});
test('selected model can be present only in inventory; cross-model and fabricated evidence still fail', () => {
  assert.equal(validateDocumentAnswer({ answer: 'T2 has a listed capacity of 500 lbs.', status: 'answered', evidence: [{ page: 1, quote: 'Table T2: 500 lbs.' }] }, extraction, 'T2').status, 'answered');
  assert.throws(() => validateDocumentAnswer({ answer: 'T1 supports 500 lbs.', status: 'answered', evidence: [{ page: 1, quote: 'Table T2: 500 lbs.' }] }, extraction, 'T1'));
  assert.throws(() => validateDocumentAnswer({ answer: 'T1 supports 900 lbs.', status: 'answered', evidence: [{ page: 1, quote: 'Table T1: 900 lbs.' }] }, extraction, 'T1'));
});
