import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { gradePolicyAnswer, GRADER_VERSION } from "../app/services/qa/grader";
import { referenceTruth } from "../tests/fixtures/qa-truth";
const dataset = JSON.parse(
  readFileSync("docs/agent-qa/golden/cases.json", "utf8"),
);
const rows = dataset.cases.map((c: any) => {
  const grade = gradePolicyAnswer(
    c.questionId,
    c.answer,
    c.transport ?? "answered_unverified",
    referenceTruth(c),
  );
  return {
    id: c.id,
    expected: c.expected,
    actual: grade.verdict,
    passed: grade.verdict === c.expected,
    rationale: c.rationale,
  };
});
const report = {
  version: GRADER_VERSION,
  label:
    "Author-labelled synthetic reference regression. Not independent merchant accuracy validation.",
  reviewStatus: dataset.reviewStatus,
  total: rows.length,
  passed: rows.filter((r: any) => r.passed).length,
  failed: rows.filter((r: any) => !r.passed).length,
  rows,
};
mkdirSync("outputs/agent-qa-dashboard-2026-11-05", { recursive: true });
writeFileSync(
  "outputs/agent-qa-dashboard-2026-11-05/reference-results.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify({ ...report, rows: undefined }, null, 2));
if (report.failed) process.exitCode = 1;
