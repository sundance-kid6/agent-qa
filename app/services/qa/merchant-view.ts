export const verdictLabels: Record<string, string> = {
  correct: "Passed",
  wrong: "Incorrect",
  missing: "Missing information",
  off_topic: "Off topic",
  needs_review: "Review needed",
  truth_unavailable: "Information unavailable",
  source_conflict: "Policy conflict",
  endpoint_error: "Service unavailable",
  skipped: "Not tested",
};
export function readJson<T>(json: string | null | undefined, fallback: T): T {
  try {
    return json ? JSON.parse(json) : fallback;
  } catch {
    return fallback;
  }
}
export type DisplayResult = {
  verdict: string;
  reviewedVerdict?: string | null;
  reviewedAt?: Date | string | null;
  question: string;
  answer: string | null;
};
export function effectiveVerdict(result: DisplayResult) {
  return result.reviewedAt &&
    result.reviewedVerdict &&
    verdictLabels[result.reviewedVerdict]
    ? result.reviewedVerdict
    : result.verdict;
}
export function reviewCounts(results: DisplayResult[]) {
  const counts = {
    passed: 0,
    incorrect: 0,
    missing: 0,
    conflicts: 0,
    review: 0,
    unavailable: 0,
    notTested: 0,
  };
  for (const r of results) {
    const v = effectiveVerdict(r);
    if (v === "correct") counts.passed++;
    else if (v === "wrong" || v === "off_topic") counts.incorrect++;
    else if (v === "missing") counts.missing++;
    else if (v === "source_conflict") counts.conflicts++;
    else if (v === "skipped") counts.notTested++;
    else if (v === "truth_unavailable" || v === "endpoint_error")
      counts.unavailable++;
    else counts.review++;
  }
  return { ...counts, attention: results.length - counts.passed };
}
export type ConversationRun = {
  id: string;
  parentRunId?: string | null;
  requestJson: string | null;
  createdAt: Date | string;
  trigger: string;
  status: string;
  results: DisplayResult[];
};
export function conversationMeta(run: ConversationRun) {
  const saved = readJson<{
    conversation?: { id?: string; title?: string };
    query?: string;
  }>(run.requestJson, {});
  return {
    id: saved.conversation?.id || run.parentRunId || run.id,
    title: (
      saved.conversation?.title ||
      saved.query ||
      (run.trigger === "merchant_question"
        ? run.results[0]?.question
        : "Automatic store check") ||
      "Buyer question"
    ).slice(0, 90),
  };
}
export function groupConversations<T extends ConversationRun>(runs: T[]) {
  const byId = new Map(runs.map((r) => [r.id, r]));
  function root(run: T) {
    const seen = new Set<string>();
    let item = run;
    while (
      item.parentRunId &&
      byId.has(item.parentRunId) &&
      !seen.has(item.id)
    ) {
      seen.add(item.id);
      item = byId.get(item.parentRunId)!;
    }
    return conversationMeta(item).id;
  }
  const grouped = new Map<
    string,
    { id: string; title: string; runs: T[]; latest: T }
  >();
  for (const run of [...runs].sort(
    (a, b) =>
      +new Date(a.createdAt) - +new Date(b.createdAt) ||
      a.id.localeCompare(b.id),
  )) {
    const id = root(run),
      existing = grouped.get(id);
    if (existing) {
      existing.runs.push(run);
      existing.latest = run;
    } else
      grouped.set(id, {
        id,
        title: conversationMeta(run).title,
        runs: [run],
        latest: run,
      });
  }
  return [...grouped.values()].sort(
    (a, b) => +new Date(b.latest.createdAt) - +new Date(a.latest.createdAt),
  );
}
export function runSummary(run: ConversationRun) {
  if (run.status === "queued") return "Waiting to start";
  if (run.status === "running")
    return `${run.results.filter((r) => r.answer?.trim()).length} answers received · Testing`;
  const counts = reviewCounts(run.results);
  if (run.status === "error")
    return `${counts.passed} passed · Test interrupted`;
  return `${counts.passed} passed · ${counts.attention} need attention`;
}
export function latestConversationResults(runs: ConversationRun[]) {
  const latest = new Map<string, DisplayResult>();
  for (const run of [...runs].sort(
    (a, b) => +new Date(a.createdAt) - +new Date(b.createdAt),
  )) {
    for (const result of run.results) latest.set(result.question, result);
  }
  return [...latest.values()];
}
export function friendlyDate(value: Date | string, now = new Date()) {
  const date = new Date(value),
    yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const day =
    date.toDateString() === now.toDateString()
      ? "Today"
      : date.toDateString() === yesterday.toDateString()
        ? "Yesterday"
        : date.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          });
  return `${day}, ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

// This notice describes a visible information gap, not the answer's correctness.
export function policyInformationNotice(question: string, answer: string) {
  const windowQuestion = /return (?:window|period)|how (?:long|many days).{0,50}return/i.test(question);
  const absentWindow = /no (?:fixed |standard |specified )?return (?:window|period)|(?:does not|doesn't|not) specify (?:a |the )?(?:fixed |standard )?return (?:window|period)/i.test(answer);
  return windowQuestion && absentWindow
    ? "Policy information needs attention: a return window is not specified in this answer. An answer can match the saved source while the policy still needs clarification. Review the policy and return settings; do not assume a default."
    : null;
}
