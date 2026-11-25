import test from "node:test";
import assert from "node:assert/strict";
import {
  openAiLibraryProvider,
  validateLibraryAnswer,
  type LibrarySource,
} from "../app/services/documents/library-provider.server";
const sources: LibrarySource[] = [
  {
    id: "a:1:1",
    documentId: "a",
    revision: 1,
    fileName: "a.pdf",
    sha256: "a-hash",
    page: 1,
    text: "FRIDGE-A uses 115 V. Returns require an RMA.",
  },
  {
    id: "b:1:1",
    documentId: "b",
    revision: 1,
    fileName: "b.pdf",
    sha256: "b-hash",
    page: 1,
    text: "FRIDGE-B uses 230 V. Returns require prior approval.",
  },
];
function response(value: unknown) {
  return new Response(
    JSON.stringify({
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(value) }],
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}
test("library citations cannot move a quote onto another document with the same page number", () => {
  assert.throws(
    () =>
      validateLibraryAnswer(
        {
          answer: "FRIDGE-A uses 230 V.",
          status: "answered",
          evidence: [{ sourceId: "a:1:1", quote: "FRIDGE-B uses 230 V." }],
        },
        sources,
      ),
    /Unsupported/,
  );
  assert.throws(
    () =>
      validateLibraryAnswer(
        { answer: "FRIDGE-A uses 115 V.", status: "answered", evidence: [] },
        sources,
      ),
    /required/,
  );
});
test("library answers receive a separate source check with exact document IDs and provider storage disabled", async () => {
  let calls = 0;
  const send = (async (_url: any, init: any) => {
    const payload = JSON.parse(init.body);
    assert.equal(payload.store, false);
    assert.equal(init.redirect, "error");
    assert.ok(init.signal);
    const input = JSON.parse(payload.input[0].content[0].text);
    assert.equal(input.sources.length, 2);
    assert.deepEqual(
      input.sources.map((s: any) => s.id),
      ["a:1:1", "b:1:1"],
    );
    calls++;
    return response(
      calls === 1
        ? {
            answer: "FRIDGE-A uses 115 V; FRIDGE-B uses 230 V.",
            status: "answered",
            evidence: [
              { sourceId: "a:1:1", quote: "FRIDGE-A uses 115 V." },
              { sourceId: "b:1:1", quote: "FRIDGE-B uses 230 V." },
            ],
          }
        : {
            verdict: "correct",
            reason:
              "Both exact model voltages are present in their respective sources.",
            expectedAnswer: "FRIDGE-A uses 115 V and FRIDGE-B uses 230 V.",
            suggestedFix: "No correction needed.",
            confidence: 1,
            evidence: [
              { sourceId: "a:1:1", quote: "FRIDGE-A uses 115 V." },
              { sourceId: "b:1:1", quote: "FRIDGE-B uses 230 V." },
            ],
          },
    );
  }) as typeof fetch;
  const result = await openAiLibraryProvider("test-only-key", send)(
    "Compare the two models.",
    sources,
  );
  assert.equal(calls, 2);
  assert.equal(result.verdict, "correct");
});
test("unsupported independent evidence or contradictory conclusions never become a pass", async () => {
  for (const mode of ["bad-quote", "contradiction"]) {
    let calls = 0;
    const send = (async () =>
      response(
        ++calls === 1
          ? {
              answer: "No. A return requires an RMA.",
              status: "answered",
              evidence: [
                { sourceId: "a:1:1", quote: "Returns require an RMA." },
              ],
            }
          : {
              verdict: "correct",
              reason:
                "The answer should agree with the source and its own opening conclusion.",
              expectedAnswer: "Yes. A return requires an RMA.",
              suggestedFix: "Correct the opening decision.",
              confidence: 1,
              evidence: [
                {
                  sourceId: "a:1:1",
                  quote:
                    mode === "bad-quote"
                      ? "Returns never require an RMA."
                      : "Returns require an RMA.",
                },
              ],
            },
      )) as typeof fetch;
    const result = await openAiLibraryProvider("test-only-key", send)(
      "Can I return it?",
      sources,
    );
    assert.equal(result.verdict, "needs_review");
    assert.equal(result.method, "library_comparison_unavailable");
  }
});
