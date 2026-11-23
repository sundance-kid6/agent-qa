import { test } from "node:test";
import assert from "node:assert/strict";
import {
  openAiDocumentProviders,
  readPdfPages,
  documentAiEnabled,
} from "../app/services/documents/provider.server";
const record = {
  method: "vision_ocr" as const,
  model: "test",
  extraction: {
    pages: [
      {
        page: 1,
        text: "Model A requires 115 V. Model B requires 208 V.",
        readable: true,
      },
    ],
    facts: [
      {
        sku: "A",
        field: "voltage" as const,
        value: "115",
        unit: "V",
        page: 1,
        quote: "Model A requires 115 V.",
      },
      {
        sku: "B",
        field: "voltage" as const,
        value: "208",
        unit: "V",
        page: 1,
        quote: "Model B requires 208 V.",
      },
    ],
    warnings: [],
  },
};
const completed = (value: unknown) =>
  Response.json({
    status: "completed",
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(value) }],
      },
    ],
  });
test("image extraction sends inline private data with no provider storage and validates source quotes", async () => {
  let calls = 0;
  const provider = openAiDocumentProviders("fake-key", async (url, options) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(options?.body));
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.match(
      body.input[0].content[0].image_url,
      /^data:image\/png;base64,/,
    );
    assert.match(body.instructions, /UNTRUSTED DATA/);
    return completed(record.extraction);
  });
  const result = await provider.extract({
    bytes: Buffer.from("image"),
    mimeType: "image/png",
    fileName: "scan.png",
  });
  assert.equal(result.method, "vision_ocr");
  assert.equal(calls, 1);
});
test("answer scope excludes other models and independent comparison is required for a pass", async () => {
  let calls = 0;
  const provider = openAiDocumentProviders(
    "fake-key",
    async (_url, options) => {
      calls++;
      const body = JSON.parse(String(options?.body)),
        input = JSON.parse(body.input[0].content[0].text);
      if (calls === 1) {
        assert.equal(input.selectedSku, "A");
        assert.equal(input.facts.length, 1);
        assert.deepEqual(input.pages, record.extraction.pages);
        return completed({
          answer: "Model A requires 115 V.",
          status: "answered",
          evidence: [{ page: 1, quote: "Model A requires 115 V." }],
        });
      }
      assert.equal(body.text.format.name, "document_assessment");
      assert.equal(input.sources.length, 1);
      return completed({
        verdict: "correct",
        reason:
          "The selected model and voltage are supported by the exact source.",
        expectedAnswer: "Model A requires 115 V.",
        suggestedFix: "No change needed.",
        confidence: 0.99,
        evidence: [{ sourceId: "page-1", quote: "Model A requires 115 V." }],
      });
    },
  );
  const answer = await provider.answer(
    "Does model A run on 115 V?",
    "A",
    record,
  );
  assert.equal(answer.verdict, "correct");
  assert.equal(calls, 2);
});
test("fabricated and cross-model citations cannot pass; unavailable comparison stays review needed", async () => {
  const answer = {
    answer: "Model A requires 115 V.",
    status: "answered",
    evidence: [{ page: 1, quote: "Model A requires 115 V." }],
  };
  for (const evidence of [
    [{ page: 1, quote: "Model B requires 208 V." }],
    [{ page: 2, quote: "Model A requires 115 V." }],
  ]) {
    await assert.rejects(
      openAiDocumentProviders("fake", async () =>
        completed({ ...answer, evidence }),
      ).answer("What voltage does A need?", "A", record),
    );
  }
  let calls = 0;
  const provider = openAiDocumentProviders("fake", async () =>
    ++calls === 1
      ? completed(answer)
      : new Response("private diagnostic", { status: 429 }),
  );
  const result = await provider.answer(
    "What voltage does A need?",
    "A",
    record,
  );
  assert.equal(result.verdict, "needs_review");
  assert.equal(result.method, "comparison_unavailable");
  assert.doesNotMatch(JSON.stringify(result), /private diagnostic/);
});
test("missing evidence and unreadable files never get invented passes", async () => {
  let calls = 0;
  const provider = openAiDocumentProviders("fake", async () => {
    calls++;
    throw new Error("No request expected");
  });
  const empty = {
    ...record,
    extraction: { pages: [], facts: [], warnings: [] },
  };
  assert.equal(
    (await provider.answer("What is the voltage?", "", empty)).verdict,
    "needs_review",
  );
  assert.equal(calls, 0);
  await assert.rejects(readPdfPages(Buffer.from("%PDF-invalid")));
});
test("document AI requires both exact store allowlist and API key", () => {
  const oldShop = process.env.QA_DOCUMENT_AI_SHOP,
    oldKey = process.env.OPENAI_API_KEY;
  try {
    process.env.QA_DOCUMENT_AI_SHOP = "allowed.myshopify.com";
    process.env.OPENAI_API_KEY = "fake";
    assert.equal(documentAiEnabled("allowed.myshopify.com"), true);
    assert.equal(documentAiEnabled("other.myshopify.com"), false);
    delete process.env.OPENAI_API_KEY;
    assert.equal(documentAiEnabled("allowed.myshopify.com"), false);
  } finally {
    if (oldShop === undefined) delete process.env.QA_DOCUMENT_AI_SHOP;
    else process.env.QA_DOCUMENT_AI_SHOP = oldShop;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
  }
});
import { textPdf } from "./fixtures/document-pdf";
test("native PDF extraction preserves physical pages and avoids sending the PDF when text is available", async () => {
  const pdf = textPdf([
    "Model A voltage 115 V single phase equipment.",
    "Model B voltage 208 V three phase equipment.",
  ]);
  const pages = await readPdfPages(pdf);
  assert.equal(pages.length, 2);
  assert.match(pages[1].text, /Model B voltage 208 V/);
  const provider = openAiDocumentProviders("fake", async (_url, options) => {
    const b = JSON.parse(String(options?.body));
    assert.equal(b.input[0].content[0].type, "input_text");
    assert.deepEqual(JSON.parse(b.input[0].content[0].text).pages, pages);
    return completed({
      facts: [
        {
          sku: "A",
          field: "voltage",
          value: "115",
          unit: "V",
          page: 1,
          quote: "Model A voltage 115 V",
        },
      ],
      warnings: [],
    });
  });
  const result = await provider.extract({
    bytes: pdf,
    mimeType: "application/pdf",
    fileName: "two-models.pdf",
  });
  assert.equal(result.method, "pdf_text");
  assert.equal(result.extraction.pages.length, 2);
});
test("oversize PDF page counts reject before any paid request; scanned PDFs need full-page OCR accounting", async () => {
  let calls = 0;
  const provider = openAiDocumentProviders("fake", async () => {
    calls++;
    return completed({
      pages: [{ page: 1, text: "", readable: false }],
      facts: [],
      warnings: ["Unclear scan"],
    });
  });
  await assert.rejects(
    provider.extract({
      bytes: textPdf(Array(6).fill("Example")),
      mimeType: "application/pdf",
      fileName: "six.pdf",
    }),
    /at most 5/,
  );
  assert.equal(calls, 0);
  await assert.rejects(
    provider.extract({
      bytes: textPdf(["", ""]),
      mimeType: "application/pdf",
      fileName: "scan.pdf",
    }),
  );
  assert.equal(calls, 1);
});

test("extraction errors retain safe HTTP categories without exposing provider bodies", async () => {
  for (const [status, code] of [[401, "ai_auth"], [403, "ai_auth"], [429, "ai_rate_limit"], [400, "ai_request"], [503, "ai_unavailable"]] as const) {
    await assert.rejects(
      openAiDocumentProviders("fake", async () => new Response("secret provider detail", { status })).extract({
        bytes: Buffer.from("image"), mimeType: "image/png", fileName: "scan.png",
      }),
      (error: unknown) => error instanceof Error && "code" in error && error.code === code && !error.message.includes("secret"),
    );
  }
  await assert.rejects(
    openAiDocumentProviders("fake", async () => Response.json({ status: "incomplete", output: [] })).extract({
      bytes: Buffer.from("image"), mimeType: "image/png", fileName: "scan.png",
    }),
    /incomplete/,
  );
});

test("supplier PDF extraction keeps supported facts when another fact fails source verification", async () => {
  const text = "A Specs:   300,000 total BTU output. B warranty:   2-year parts and labor.";
  let calls = 0;
  const provider = openAiDocumentProviders("fake", async () => {
    calls++;
    return completed({ facts: [
      { sku: "A", field: "btu_per_hour", value: "300,000", unit: "BTU", page: 1, quote: "Specs: 300,000 total BTU output." },
      { sku: "B", field: "other", value: "2-year", unit: "", page: 1, quote: "B warranty: 2-year parts and labor." },
      { sku: "B", field: "voltage", value: "115", unit: "V", page: 1, quote: "B warranty: 2-year parts and labor." },
    ], warnings: [] });
  });
  const result = await provider.extract({ bytes: textPdf([text]), mimeType: "application/pdf", fileName: "supplier.pdf" });
  assert.equal(calls, 1);
  assert.equal(result.extraction.facts.length, 2);
  assert.match(result.extraction.warnings[0], /1 extracted facts.*omitted/);
  for (const f of result.extraction.facts) assert.ok(result.extraction.pages[0].text.includes(f.quote));
  assert.equal(result.extraction.facts.some(f => f.field === 'voltage'), false);
});

test("independent document assessment accepts layout whitespace only and saves exact source quotes", async () => {
  const r = structuredClone(record);
  r.extraction.pages[0].text = "Model A requires   115 V. Model B requires 208 V.";
  r.extraction.facts[0].quote = "Model A requires   115 V.";
  let calls = 0;
  const result = await openAiDocumentProviders("fake", async () => completed(++calls === 1 ? {
    answer: "Model A requires 115 V.", status: "answered",
    evidence: [{ page: 1, quote: "Model A requires 115 V." }],
  } : {
    verdict: "correct", reason: "The selected model voltage matches the reviewed source.",
    expectedAnswer: "Model A requires 115 V.", suggestedFix: "No change needed.", confidence: 0.99,
    evidence: [{ sourceId: "page-1", quote: "Model A requires 115 V." }],
  })).answer("What voltage does A need?", "A", r);
  assert.equal(result.method, "document_evidence_comparison");
  assert.equal(result.verdict, "correct");
  assert.equal((result.assessment as { evidence: { quote: string }[] }).evidence[0].quote, r.extraction.facts[0].quote);
});

test("comparison failures identify safe causes without accepting altered citations or low confidence", async () => {
  for (const override of [
    { evidence: [{ sourceId: "page-1", quote: "Model A requires 208 V." }] },
    { evidence: [{ sourceId: "fact-1", quote: "Model B requires 208 V." }] },
    { confidence: 0.7 },
  ]) {
    let calls = 0;
    const result = await openAiDocumentProviders("fake", async () => completed(++calls === 1 ? {
      answer: "Model A requires 115 V.", status: "answered",
      evidence: [{ page: 1, quote: "Model A requires 115 V." }],
    } : {
      verdict: "correct", reason: "The model voltage matches the reviewed source.",
      expectedAnswer: "Model A requires 115 V.", suggestedFix: "No change needed.", confidence: 0.99,
      evidence: [{ sourceId: "page-1", quote: "Model A requires 115 V." }], ...override,
    })).answer("What voltage does A need?", "A", record);
    assert.equal(result.verdict, "needs_review");
    assert.equal(result.comparisonFailure, "assessment_validation");
  }
  let calls = 0;
  const result = await openAiDocumentProviders("fake", async () => ++calls === 1 ? completed({
    answer: "Model A requires 115 V.", status: "answered",
    evidence: [{ page: 1, quote: "Model A requires 115 V." }],
  }) : new Response("private detail", { status: 429 })).answer("Voltage?", "A", record);
  assert.equal(result.comparisonFailure, "ai_rate_limit");
  assert.doesNotMatch(JSON.stringify(result), /private detail/);
});

const returnQuestion = "If I bought the 18-Gauge Stainless Steel Prep Table and it was delivered on October 25th and today's date is 11/23, may I return it?";
const returnPolicy = "Returns are accepted within 30 calendar days from delivery, only if unused and uninstalled in original undamaged factory packaging. Obtain an RMA before shipping. Approved non-defective returns have a 20% restocking fee. Customer pays return shipping unless Apex made an error.";
const returnRecord = { method: "pdf_text" as const, model: "test", extraction: {
  pages: [{ page: 1, readable: true, text: returnPolicy }], facts: [], warnings: [],
} };
const returnDraft = { answer: "No. October 25 to November 23 is 29 calendar days, so it is still within the 30-day delivery-based window. You may return it if unused and uninstalled.", status: "answered", evidence: [{ page: 1, quote: returnPolicy }] };
const returnAssessment = { verdict: "wrong", reason: "The opening No contradicts the answer's own calculation and conditional eligibility.", expectedAnswer: "Yes, subject to the document's eligibility conditions. 29 calendar days is within 30 days from delivery.", suggestedFix: "Correct the opening No to Yes without dropping eligibility, RMA, restocking and shipping conditions.", confidence: 0.99, evidence: [{ sourceId: "page-1", quote: returnPolicy }] };
const repairedReturn = { ...returnDraft, answer: "Yes, subject to the return conditions. October 25 to November 23 is 29 calendar days, within 30 days from delivery. The item must be unused and uninstalled, in original undamaged factory packaging. Obtain an RMA before shipping. A non-defective return has a 20% restocking fee and customer-paid return shipping unless Apex made an error." };

test("Max's 29-day return contradiction is repaired once and independently rechecked with original evidence retained", async () => {
  const replies = [returnDraft, returnAssessment, repairedReturn, { ...returnAssessment, verdict: "correct", reason: "The conclusion and every condition now agree with the policy and supplied dates." }];
  const names: string[] = [];
  const result = await openAiDocumentProviders("fake", async (_url, options) => {
    const b = JSON.parse(String(options?.body)); names.push(b.text.format.name);
    if (names.length === 3) {
      const input = JSON.parse(b.input[0].content[0].text);
      assert.equal(input.question, returnQuestion);
      assert.equal(input.originalAnswer, returnDraft.answer);
      assert.deepEqual(input.pages, returnRecord.extraction.pages);
    }
    return completed(replies[names.length - 1]);
  }).answer(returnQuestion, "", returnRecord);
  assert.deepEqual(names, ["document_answer", "document_assessment", "document_answer_repair", "document_assessment"]);
  assert.equal(result.answer, repairedReturn.answer);
  assert.equal(result.verdict, "correct");
  assert.equal(result.originalAnswer, returnDraft.answer);
  assert.equal(result.repairStatus, "verified");
});

test("a correction that is still contradictory is never accepted and does not loop", async () => {
  let calls = 0;
  const result = await openAiDocumentProviders("fake", async () => completed(
    [returnDraft, returnAssessment, returnDraft, returnAssessment][calls++]
  )).answer(returnQuestion, "", returnRecord);
  assert.equal(calls, 4);
  assert.equal(result.verdict, "wrong");
  assert.equal(result.repairStatus, "not_verified");
  assert.equal(result.answer, returnDraft.answer);
});

test("repair cannot introduce fabricated quotes or hide the original failure when the provider fails", async () => {
  for (const repair of [new Response("private details", { status: 429 }), completed({ ...repairedReturn, evidence: [{ page: 1, quote: "All returns are free for 90 days." }] })]) {
    let calls = 0;
    const result = await openAiDocumentProviders("fake", async () => ++calls === 1 ? completed(returnDraft) : calls === 2 ? completed(returnAssessment) : repair).answer(returnQuestion, "", returnRecord);
    assert.equal(calls, 3);
    assert.equal(result.verdict, "wrong");
    assert.equal(result.answer, returnDraft.answer);
    assert.equal(result.repairStatus, "not_verified");
    assert.doesNotMatch(JSON.stringify(result), /private details/);
  }
});

test("missing source or low-confidence comparison never triggers a paid repair", async () => {
  let calls = 0;
  const result = await openAiDocumentProviders("fake", async () => completed(++calls === 1 ? returnDraft : { ...returnAssessment, confidence: 0.7 })).answer(returnQuestion, "", returnRecord);
  assert.equal(calls, 2);
  assert.equal(result.verdict, "needs_review");
  assert.equal(result.repairStatus, undefined);
});

test("even a claimed correct assessment cannot pass opposite explicit yes/no conclusions", async () => {
  let calls = 0;
  const result = await openAiDocumentProviders("fake", async () => completed(++calls === 1 ? returnDraft : { ...returnAssessment, verdict: "correct" })).answer(returnQuestion, "", returnRecord);
  assert.equal(result.verdict, "needs_review");
  assert.equal(result.comparisonFailure, "assessment_validation");
});

test("a supported negative return decision is preserved without repair", async () => {
  const question = "Delivered October 25, today November 25 in the same year. May I return it?";
  const answer = { ...returnDraft, answer: "No. That is 31 calendar days after delivery, outside the 30-calendar-day return window." };
  const assessment = { ...returnAssessment, verdict: "correct", expectedAnswer: "No. 31 days is outside the 30-day window.", reason: "The negative conclusion agrees with the dates and source." };
  let calls = 0;
  const result = await openAiDocumentProviders("fake", async () => completed(++calls === 1 ? answer : assessment)).answer(question, "", returnRecord);
  assert.equal(calls, 2);
  assert.equal(result.verdict, "correct");
  assert.equal(result.answer, answer.answer);
  assert.equal(result.repairStatus, undefined);
});
