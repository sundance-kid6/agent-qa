import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateUpload,
  validateExtraction,
  validateDocumentAnswer,
} from "../app/services/documents/contract";
const pages = [
  {
    page: 1,
    text: "Model R-115. Voltage: 115 V. Phase: 1. Depth: 30.125 inches.",
    readable: true,
  },
];
const extraction = {
  pages,
  facts: [
    {
      sku: "R-115",
      field: "voltage",
      value: "115",
      unit: "V",
      page: 1,
      quote: "Voltage: 115 V",
    },
  ],
  warnings: [],
};
test("document uploads require matching signatures, bounded size and supported file types", () => {
  assert.equal(
    validateUpload("spec.pdf", "application/pdf", Buffer.from("%PDF-1.7\n"))
      .mimeType,
    "application/pdf",
  );
  assert.throws(() =>
    validateUpload("spec.pdf", "application/pdf", Buffer.from("<script>")),
  );
  assert.throws(() =>
    validateUpload("../x.svg", "image/svg+xml", Buffer.from("<svg>")),
  );
  assert.throws(() =>
    validateUpload(
      "spec.pdf",
      "application/pdf",
      Buffer.alloc(5 * 1024 * 1024 + 1),
    ),
  );
});
test("extracted facts must have verbatim page quotes and all physical pages must be accounted for", () => {
  assert.deepEqual(validateExtraction(extraction, 1).facts, extraction.facts);
  assert.throws(() =>
    validateExtraction(
      {
        ...extraction,
        facts: [{ ...extraction.facts[0], quote: "Voltage: 208 V" }],
      },
      1,
    ),
  );
  assert.throws(() => validateExtraction(extraction, 2));
  assert.throws(() =>
    validateExtraction({ ...extraction, pages: [pages[0], pages[0]] }, 2),
  );
});
test("document answers require real evidence for the selected SKU and cannot silently pass absent sources", () => {
  const answer = {
    answer: "The voltage is 115 V.",
    status: "answered",
    evidence: [{ page: 1, quote: "Voltage: 115 V" }],
  };
  assert.equal(
    validateDocumentAnswer(answer, extraction, "R-115").status,
    "answered",
  );
  assert.throws(() =>
    validateDocumentAnswer(
      { ...answer, evidence: [{ page: 2, quote: "Voltage: 208 V" }] },
      extraction,
      "R-115",
    ),
  );
  assert.throws(() => validateDocumentAnswer(answer, extraction, "OTHER-SKU"));
  assert.throws(() =>
    validateDocumentAnswer({ ...answer, evidence: [] }, extraction, "R-115"),
  );
  assert.equal(
    validateDocumentAnswer(
      {
        answer: "Not stated in the supplied document.",
        status: "insufficient_evidence",
        evidence: [],
      },
      extraction,
      "R-115",
    ).status,
    "insufficient_evidence",
  );
});
