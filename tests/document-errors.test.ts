import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { DocumentProcessingError, documentFailure } from '../app/services/documents/errors';
import { DocumentInputError } from '../app/services/documents/contract';

test('document errors distinguish failures without exposing upstream details', () => {
  const cases = [
    [new DocumentProcessingError('ai_auth', 401), 'ai_auth'],
    [new DocumentProcessingError('ai_rate_limit', 429), 'ai_rate_limit'],
    [new DocumentProcessingError('pdf_read'), 'pdf_read'],
    [new DOMException('private request data', 'TimeoutError'), 'ai_timeout'],
    [new z.ZodError([]), 'ai_format'],
    [new DocumentInputError('A specification does not match its source page and value.'), 'source_validation'],
    [new Error('secret key and private document text'), 'processing_failed'],
  ] as const;
  for (const [error, code] of cases) {
    const result = documentFailure(error);
    assert.equal(result.code, code);
    assert.ok(result.message.length > 20);
    assert.doesNotMatch(JSON.stringify(result), /secret key|private request|private document/);
  }
});

test('only known file limit messages are exposed', () => {
  assert.match(documentFailure(new DocumentInputError('Choose a PDF with at most 5 pages.')).message, /5 pages/);
  assert.doesNotMatch(documentFailure(new DocumentInputError('private source quote')).message, /private source/);
});
