export function scoreDescription(
  summary: { graded: number; total: number } | null,
  resultCount: number,
  status?: string,
) {
  if (summary && summary.graded > 0)
    return `${summary.graded} of ${summary.total} questions automatically graded`;
  if (status === "error" && resultCount > 0)
    return "This test stopped before completion. Review the test status and available answers.";
  if (resultCount > 0)
    return ["queued", "running"].includes(status ?? "")
      ? "Tests are in progress. No answers have been scored yet."
      : "Tests completed, but no answers could be scored. Review the missing information below.";
  if (["queued", "running"].includes(status ?? ""))
    return "Your test is in progress. Answers will appear as they arrive.";
  if (status)
    return "No answers were received. Review the test status and try again.";
  return "Run your first test to see results.";
}
