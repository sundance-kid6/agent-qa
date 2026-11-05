import { readFileSync, writeFileSync } from "node:fs";
const path = process.argv[2];
if (!path)
  throw new Error(
    "Supply a JSON export containing run or runs, plus independentReview { reviewer, reviewedAt, heldOut: true }.",
  );
const data = JSON.parse(readFileSync(path, "utf8")),
  runs = data.runs ?? (data.run ? [data.run] : []),
  seen = new Set<string>();
const rows = runs
  .flatMap((run: any) =>
    (run.results ?? [])
      .filter((r: any) => r.reviewedVerdict && r.reviewNote?.trim().length >= 5)
      .map((r: any) => ({
        key: run.id + ":" + r.questionId,
        automated: r.verdict,
        reviewed: r.reviewedVerdict,
        note: r.reviewNote,
        match: r.verdict === r.reviewedVerdict,
      })),
  )
  .filter((r: any) => {
    if (seen.has(r.key)) return false;
    seen.add(r.key);
    return true;
  });
const agreement = rows.length
  ? rows.filter((r: any) => r.match).length / rows.length
  : null;
const independent =
  !!data.independentReview?.reviewer &&
  !!data.independentReview?.reviewedAt &&
  data.independentReview?.heldOut === true;
const report = {
  label:
    "Agreement with supplied reviewer labels, not a universal accuracy guarantee.",
  reviewDeclaration: independent
    ? "Independent held-out review declared in supplied file."
    : "Independent held-out review not declared.",
  reviewedCases: rows.length,
  agreement: agreement === null ? null : Math.round(agreement * 10000) / 100,
  falseWrongFlags: rows.filter(
    (r: any) => r.automated === "wrong" && r.reviewed !== "wrong",
  ).length,
  gatePassed:
    independent && rows.length >= 50 && agreement !== null && agreement >= 0.9,
  rows,
};
if (process.argv[3])
  writeFileSync(process.argv[3], JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, rows: undefined }, null, 2));
if (!report.gatePassed) process.exitCode = 2;
