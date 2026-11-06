import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
import raw from "../app/fixtures/equipment-option2.proposed.json";
import {
  askProductModel,
  MODEL_DEFAULT,
} from "../app/services/products/model.server";
import type { ProductFact } from "../app/services/products/types";
// Expected matches and proposed metafields are deliberately excluded from model input.
const products: ProductFact[] = raw.products.map((p) => ({
  handle: p.sku.toLowerCase(),
  title: p.title,
  descriptionHtml: p.sourceText,
  vendor: "",
  productType: "",
  variants: [{ sku: p.sku, barcode: "", price: "", options: {} }],
  metafields: {},
}));
const fingerprint = createHash("sha256")
  .update(
    JSON.stringify({
      products,
      questions: raw.questions.map((q) => q.query),
      model: MODEL_DEFAULT,
    }),
  )
  .digest("hex");
const directory = resolve(
  process.argv[2] ?? "outputs/equipment-dataset-2026-11-06/baseline",
);
await mkdir(directory, { recursive: true });
const file = join(directory, "run.json");
type Result = {
  questionId: string;
  question: string;
  transport: "answered" | "error";
  answer: unknown;
  raw: unknown;
  elapsedMs: number;
  error?: string;
};
let results: Result[] = [];
try {
  const existing = JSON.parse(await readFile(file, "utf8"));
  if (existing.inputHash !== fingerprint)
    throw new Error("Input changed; choose a new output directory.");
  results = existing.results;
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
}
const save = () =>
  writeFile(
    file,
    JSON.stringify(
      {
        scope: "local_pdf_claims_baseline",
        datasetStatus: raw.status,
        inputHash: fingerprint,
        model: MODEL_DEFAULT,
        questionCount: raw.questions.length,
        completed: results.filter((r) => r.transport === "answered").length,
        errors: results.filter((r) => r.transport === "error").length,
        accuracy: null,
        gradingStatus: "blocked_until_source_and_expected_match_review",
        storeWrites: 0,
        results,
      },
      null,
      2,
    ),
  );
process.env.QA_PRODUCT_DEMO_ENABLED = "1";
for (const q of raw.questions) {
  if (results.some((r) => r.questionId === q.qid)) continue;
  const start = Date.now();
  try {
    const response = await askProductModel(q.query, products);
    results.push({
      questionId: q.qid,
      question: q.query,
      transport: "answered",
      ...response,
    });
    await save();
    console.log(
      `${q.qid}: answered (${Math.round(response.elapsedMs / 1000)}s), proposed expectations not used for grading`,
    );
  } catch (error) {
    results.push({
      questionId: q.qid,
      question: q.query,
      transport: "error",
      answer: null,
      raw: null,
      elapsedMs: Date.now() - start,
      error: error instanceof Error ? error.message : "Inference failed",
    });
    await save();
    console.log(`${q.qid}: inference error; stopping to preserve evidence`);
    process.exitCode = 1;
    break;
  }
}
await save();
console.log(
  `Saved ${results.length}/${raw.questions.length} records. Accuracy withheld pending dataset review.`,
);
