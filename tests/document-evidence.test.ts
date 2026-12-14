import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareExtraction, validateExtraction, validateDocumentAnswer } from '../app/services/documents/contract';

const text = 'Model A. Specs:   300,000 total BTU output, stainless steel\nfront and sides. Model B: 115 V.';
const fact = { sku: 'A', field: 'btu_per_hour', value: '300,000', unit: 'BTU', page: 1, quote: 'Specs: 300,000 total BTU output, stainless steel front and sides.' };
const extraction = { pages: [{ page: 1, text, readable: true }], facts: [fact], warnings: [] };

test('PDF whitespace differences resolve to the exact original source span', () => {
  const result = prepareExtraction(extraction, 1);
  assert.equal(result.facts[0].quote, 'Specs:   300,000 total BTU output, stainless steel\nfront and sides.');
  assert.equal(result.pages[0].text, text);
  assert.doesNotThrow(() => validateExtraction(result, 1));
  assert.equal(result.warnings.length, 0);
});

test('unsupported facts are omitted individually, never accepted or silently hidden', () => {
  const invalid = [
    { ...fact, value: '208', unit: 'V' },
    { ...fact, value: '300000' },
    { ...fact, unit: 'kW' },
    { ...fact, page: 2 },
    { ...fact, quote: 'Specs: 300,000 total BTU output, stainless steel front and sides!' },
  ];
  const result = prepareExtraction({ ...extraction, facts: [fact, ...invalid], warnings: Array(20).fill('Existing warning') }, 1);
  assert.equal(result.facts.length, 1);
  assert.equal(result.warnings.length, 20);
  assert.match(result.warnings[0], /5 extracted facts.*omitted/);
  assert.doesNotThrow(() => validateExtraction(result, 1));
});

test('unsupported facts are omitted but readable pages remain available; missing pages fail closed', () => {
  const result = prepareExtraction({ ...extraction, facts: [{ ...fact, value: '999' }] }, 1);
  assert.equal(result.facts.length, 0);
  assert.equal(result.pages[0].text, text);
  assert.match(result.warnings[0], /1 extracted facts.*omitted/);
  assert.throws(() => prepareExtraction(extraction, 2));
});

test('answer citations preserve source whitespace and still reject wrong pages and other models', () => {
  const reviewed = prepareExtraction(extraction, 1);
  const answer = { answer: 'Model A states 300,000 total BTU output.', status: 'answered', evidence: [{ page: 1, quote: fact.quote }] };
  assert.equal(validateDocumentAnswer(answer, reviewed, 'A').evidence[0].quote, reviewed.facts[0].quote);
  assert.throws(() => validateDocumentAnswer({ ...answer, evidence: [{ page: 1, quote: 'Model B: 115 V.' }] }, reviewed, 'A'));
  assert.throws(() => validateDocumentAnswer({ ...answer, evidence: [{ page: 2, quote: fact.quote }] }, reviewed, 'A'));
});
