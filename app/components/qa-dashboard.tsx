import {scoreDescription} from "../services/qa/score-description";
import { useEffect, useRef, useState } from "react";
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRevalidator,
} from "react-router";
import type { DashboardData } from "../services/qa/dashboard.server";
import type { action } from "../routes/app.agent-qa";
import type { DeliverySettings } from "../services/qa/delivery-settings";
import type { ReturnTypeSummary } from "../services/qa/ui-types";
import { compareQuestionRuns } from "../services/qa/phase-one";
import { qaRunProgress } from "../services/qa/run-progress";
import {
  effectiveVerdict,
  policyInformationNotice,
  friendlyDate,
  groupConversations,
  latestConversationResults,
  readJson,
  reviewCounts,
  runSummary,
  verdictLabels as labels,
} from "../services/qa/merchant-view";
import ProductExperiment from "./product-experiment";
import "./qa-dashboard.css";
import "./merchant-workspace.css";
import { WorkspaceNav } from "./merchant-workspace";
type Run = DashboardData["runs"][number];
type Result = Run["results"][number];
const finished = (run: Run) => ["complete", "error"].includes(run.status);
function Badge({ result }: { result: Result }) {
  const verdict = effectiveVerdict(result);
  return (
    <span className={`qa-badge qa-${verdict}`}>
      {result.reviewedAt && result.reviewedVerdict ? "Reviewed: " : ""}
      {labels[verdict] ?? "Review needed"}
    </span>
  );
}
function Retest({
  run,
  disabled,
  label = "Test again",
}: {
  run: Run;
  disabled: boolean;
  label?: string;
}) {
  return (
    <Form method="post">
      <input type="hidden" name="intent" value="retest" />
      <input type="hidden" name="runId" value={run.id} />
      <button disabled={disabled || !finished(run)}>{label}</button>
    </Form>
  );
}
function ResultCard({
  result: r,
  run,
  shop,
  disabled,
  chat = false,
}: {
  result: Result;
  run: Run;
  shop: string;
  disabled: boolean;
  chat?: boolean;
}) {
  const verdict = effectiveVerdict(r);
  const assessment = readJson<{
    assessment?: {
      expectedAnswer?: string;
      suggestedFix?: string;
      settingsUrl?: string;
      settingsLabel?: string;
      assessmentMethod?: string;
    };
  }>(r.rawJson, {}).assessment;
  const url = assessment?.settingsUrl?.startsWith(
    `https://admin.shopify.com/store/${shop.split(".")[0]}/settings/`,
  )
    ? assessment.settingsUrl
    : null;
  const evidence = readJson<{ source: string; quote: string }[]>(
    r.evidenceJson,
    [],
  );
  const policyNotice = policyInformationNotice(r.question, assessment?.expectedAnswer || r.answer || "");
  const problem =
    verdict === "truth_unavailable"
      ? "Your store does not provide a clear rule for this question."
      : verdict === "source_conflict"
        ? "Your store’s policies and settings disagree."
        : verdict === "endpoint_error"
          ? "The answer service could not complete this check. Try again later."
          : verdict === "skipped"
            ? "This question has not been tested."
            : verdict === "needs_review"
              ? "This answer needs a check against your store’s information."
              : verdict === "missing"
                ? "Your store did not answer this question."
                : verdict === "correct"
                  ? "The answer was marked as supported by your store’s information."
                  : verdict === "off_topic"
                    ? "The answer does not address the buyer’s question."
                    : "The answer was marked as inconsistent with your store’s information.";
  return (
    <article className={`qa-problem-card ${chat ? "qa-chat-message" : ""}`}>
      <div className="qa-row">
        <Badge result={r} />
        <small>
          {r.reviewedAt
            ? "Human reviewed"
            : assessment?.assessmentMethod === "ai_with_source_validation"
              ? "AI assessed with source checks"
              : "Automated check"}
        </small>
      </div>
      <p className="qa-notice"><strong>Source:</strong> This Shopify store’s saved policies and available settings. Uploaded documents are tested separately in Document tests.</p>
      <div className="qa-buyer-bubble">
        <h4>Buyer asked</h4>
        <p>{r.question}</p>
      </div>
      <div className="qa-store-bubble">
        <h4>Your store answered</h4>
        <p>{r.answer?.trim() || "No answer received."}</p>
      </div>
      <div className={`qa-outcome qa-${verdict}`}>
        <strong>{labels[verdict] ?? "Review needed"}</strong>
        <p>{r.reviewedAt && r.reviewNote ? r.reviewNote : problem}</p>
      </div>
      {verdict === "correct" && <p>Passed means the answer matches the checked information, not that the store’s policy is complete.</p>}
      {policyNotice && <div className="qa-recommendation"><p>{policyNotice}</p></div>}
      {verdict !== "correct" && (
        <div className="qa-recommendation">
          <h4>Recommended action</h4>
          <p>
            {verdict === "truth_unavailable"
              ? "Confirm the intended rule, add clear information in Shopify, then test again. Do not assume a default."
              : verdict === "endpoint_error" || verdict === "skipped"
                ? "Run the test again when the answer service is available. No store changes are needed for a service error."
                : verdict === "needs_review"
                  ? "Check the answer against the evidence. Save your review below, or correct inaccurate store information and test again."
                  : assessment?.suggestedFix?.replaceAll("captured", "saved") ||
                    "Check your store’s information, correct any inaccuracies and test again."}
          </p>
          <div className="qa-actions">
            {url && (
              <a
                className="qa-button qa-primary"
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                Open Shopify settings ↗
              </a>
            )}
            <Retest
              run={run}
              disabled={disabled}
              label={
                run.results.length === 1
                  ? "Test again"
                  : "Retest this question set"
              }
            />
          </div>
        </div>
      )}
      <details className="qa-evidence">
        <summary>View evidence and review</summary>
        {assessment?.expectedAnswer && (
          <>
            <h4>Expected answer based on saved store information</h4>
            <p className="qa-expected">{assessment.expectedAnswer}</p>
          </>
        )}
        {evidence.map((e, i) => (
          <blockquote key={i}>
            <p>{e.quote}</p>
            <small>{e.source}</small>
          </blockquote>
        ))}
        {!evidence.length && (
          <p>No supporting source was saved for this answer.</p>
        )}
        <Form
          method="post"
          className="qa-review"
          key={`${r.id}-${r.reviewedAt ?? "unreviewed"}`}
        >
          <input type="hidden" name="intent" value="review" />
          <input type="hidden" name="resultId" value={r.id} />
          <label>
            Your reviewed verdict
            <select
              name="verdict"
              defaultValue={r.reviewedVerdict ?? "needs_review"}
            >
              {Object.entries(labels)
                .filter(([v]) => !["endpoint_error", "skipped"].includes(v))
                .map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Why did you choose this result?
            <textarea
              name="note"
              defaultValue={r.reviewNote ?? ""}
              minLength={5}
              maxLength={1000}
              required
            />
          </label>
          <button disabled={disabled}>Save human review</button>
        </Form>
        {r.reviewedAt && (
          <p className="qa-notice">
            Review saved {friendlyDate(r.reviewedAt)}. Automated result:{" "}
            {labels[r.verdict] ?? r.verdict}. Your review does not change the
            store’s settings.
          </p>
        )}
        <details className="qa-advanced">
          <summary>Advanced evidence</summary>
          <p>Original automated result: {labels[r.verdict] ?? r.verdict}</p>
          <p>{r.explanation}</p>
          <pre>{JSON.stringify(readJson(r.rawJson, {}), null, 2)}</pre>
        </details>
      </details>
    </article>
  );
}
function SourceCoverage({ run, disabled }: { run?: Run; disabled: boolean }) {
  const delivery = readJson<{ delivery?: DeliverySettings }>(
    run?.truthJson,
    {},
  ).delivery;
  const needsAccess =
    delivery?.shipping.status === "not_authorized" ||
    delivery?.pickup.status === "not_authorized";
  return (
    <details className="qa-source-coverage">
      <summary>What information can this test check?</summary>
      <p>
        Policies and available return rules are read from Shopify. Shipping
        charges, arrival dates and pickup readiness may need additional order
        information.
      </p>
      <p>
        Shipping settings:{" "}
        {delivery?.shipping.status === "available"
          ? "Available"
          : delivery?.shipping.status === "not_authorized"
            ? "Permission needed"
            : "Not fully available"}
        .
      </p>
      <p>
        Pickup settings:{" "}
        {delivery?.pickup.status === "available"
          ? "Available"
          : delivery?.pickup.status === "not_authorized"
            ? "Permission needed"
            : "Not fully available"}
        .
      </p>
      {needsAccess && (
        <>
          <p>
            To check shipping and pickup configuration, you can approve optional
            read access. This does not let the app change those settings.
          </p>
          <Form method="post">
            <input type="hidden" name="intent" value="delivery_access" />
            <button disabled={disabled}>
              Review shipping and pickup permissions
            </button>
          </Form>
        </>
      )}
      <details className="qa-advanced">
        <summary>Advanced source details</summary>
        <pre>{JSON.stringify(delivery ?? {}, null, 2)}</pre>
      </details>
    </details>
  );
}
function RunEvidence({
  run,
  download,
}: {
  run: Run;
  download: (run: Run) => void;
}) {
  return (
    <details className="qa-advanced">
      <summary>Advanced test evidence</summary>
      <p>Test ID: {run.id}</p>
      <p>
        Original answers and automated results remain unchanged when a human
        review is saved.
      </p>
      <button onClick={() => download(run)}>Download evidence JSON</button>
      <pre>
        {JSON.stringify(
          {
            before: readJson(run.truthJson, {}),
            after: readJson(run.finalTruthJson, {}),
          },
          null,
          2,
        )}
      </pre>
    </details>
  );
}
function Comparison({ run, runs }: { run: Run; runs: Run[] }) {
  const parent = runs.find((r) => r.id === run.parentRunId);
  if (!run.parentRunId) return null;
  if (!parent)
    return (
      <p className="qa-date-divider">
        Retest · Earlier answers are outside the available history.
      </p>
    );
  const a = readJson<{ context?: { country: string; language: string } }>(
    parent.requestJson,
    {},
  ).context;
  const b = readJson<{ context?: { country: string; language: string } }>(
    run.requestJson,
    {},
  ).context;
  const changes =
    a && b
      ? compareQuestionRuns(
          { ...a, results: parent.results },
          { ...b, results: run.results },
        )
      : [];
  return (
    <section className="qa-before-after">
      <h4>Before and after</h4>
      <p>Same questions tested again. Store changes are not assumed.</p>
      {changes.length ? (
        changes.map((c, i) => (
          <article key={i}>
            <h4>{c.question}</h4>
            <div className="qa-comparison-columns">
              <div>
                <small>Before · {friendlyDate(parent.createdAt)}</small>
                <p>{c.beforeAnswer || "No answer received"}</p>
                <span className={`qa-badge qa-${c.beforeVerdict}`}>
                  {labels[c.beforeVerdict]}
                </span>
              </div>
              <div>
                <small>After · {friendlyDate(run.createdAt)}</small>
                <p>{c.afterAnswer || "No answer received"}</p>
                <span className={`qa-badge qa-${c.afterVerdict}`}>
                  {labels[c.afterVerdict]}
                </span>
              </div>
            </div>
            {c.change === "resolved" && (
              <p className="qa-notice">
                Previously failed. The new automated check passed.
              </p>
            )}
          </article>
        ))
      ) : (
        <p>
          A comparison will appear when matching answers and buyer settings are
          available.
        </p>
      )}
      <small>
        Comparison shows original automated results. Human reviews appear with
        each answer.
      </small>
    </section>
  );
}
export default function QADashboard() {
  const data = useLoaderData() as DashboardData,
    result = useActionData<typeof action>(),
    navigation = useNavigation(),
    revalidator = useRevalidator();
  const [clientReady, setClientReady] = useState(false),
    [tab, setTab] = useState("dashboard"),
    [selected, setSelected] = useState<string | null>(null),
    [newChat, setNewChat] = useState(false),
    [query, setQuery] = useState(""),
    [attentionOnly, setAttentionOnly] = useState(true),
    [showAll, setShowAll] = useState(false);
  const problemsRef = useRef<HTMLElement>(null);
  const messageHistoryRef = useRef<HTMLDivElement>(null);
  useEffect(() => setClientReady(true), []);
  const activeRun = data.runs.find((r) => ["queued", "running"].includes(r.status));
  const running = Boolean(activeRun);
  const progress = activeRun ? qaRunProgress(activeRun) : null;
  const disabled =
    !clientReady ||
    running ||
    navigation.state !== "idle" ||
    !data.billing.allowed;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (revalidator.state === "idle") revalidator.revalidate();
    }, 3000);
    return () => clearInterval(timer);
  }, [running, revalidator]);
  useEffect(() => {
    if (result && "runId" in result && result.runId) {
      setSelected(result.runId);
      setNewChat(false);
      setQuery("");
    }
  }, [result]);
  const policyRuns = data.runs.filter((r) => r.trigger !== "product_demo");
  const conversations = groupConversations(policyRuns);
  const selectedConversation =
    conversations.find((c) => c.runs.some((r) => r.id === selected)) ??
    conversations[0];
  const conversation = newChat ? undefined : selectedConversation;
  const run =
    tab === "ask"
      ? conversation?.latest
      : (policyRuns.find(
          (r) => r.id === selected && r.trigger !== "merchant_question",
        ) ??
        policyRuns.find((r) => r.trigger !== "merchant_question") ??
        policyRuns[0]);
  const conversationCounts = reviewCounts(
    latestConversationResults(conversation?.runs ?? []),
  );
  useEffect(() => {
    if (tab === "ask" && messageHistoryRef.current)
      messageHistoryRef.current.scrollTop =
        messageHistoryRef.current.scrollHeight;
  }, [
    tab,
    conversation?.id,
    conversation?.runs.length,
    conversation?.latest.results.length,
  ]);
  const counts = reviewCounts(run?.results ?? []);
  const summary = readJson<ReturnTypeSummary | null>(run?.summaryJson, null);
  const reviewed =
    run?.results.filter((r) => r.reviewedAt && r.reviewedVerdict).length ?? 0;
  const priority: Record<string, number> = {
    wrong: 0,
    source_conflict: 1,
    missing: 2,
    off_topic: 3,
    needs_review: 4,
    truth_unavailable: 5,
    endpoint_error: 6,
    skipped: 7,
    correct: 8,
  };
  const displayResults = [...(run?.results ?? [])]
    .filter((r) => !attentionOnly || effectiveVerdict(r) !== "correct")
    .sort(
      (a, b) =>
        (priority[effectiveVerdict(a)] ?? 9) -
        (priority[effectiveVerdict(b)] ?? 9),
    );
  function download(run: Run) {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            run,
            scope:
              "Saved policy test. Human reviews and original automated grades are separate.",
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `agent-qa-${run.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  function openConversation(id: string) {
    setSelected(id);
    setNewChat(false);
    setQuery("");
    setTab("ask");
  }
  function RunButton() {
    return (
      <div className="qa-actions">
        <Form method="post">
          <input type="hidden" name="intent" value="run" />
          <button className="qa-primary" disabled={disabled}>
            {progress ? `Testing ${progress.completed} of ${progress.total}…` : running ? "Test in progress…" : "Run all 15 automatic tests"}
          </button>
        </Form>
        {activeRun && (
          <Form method="post">
            <input type="hidden" name="intent" value="cancel" />
            <input type="hidden" name="runId" value={activeRun.id} />
            <button disabled={!clientReady || navigation.state !== "idle"}>
              Stop test
            </button>
          </Form>
        )}
      </div>
    );
  }
  function QuestionForm() {
    return (
      <Form method="post" className="qa-chat-composer">
        <input type="hidden" name="intent" value="ask_question" />
        {conversation && (
          <input
            type="hidden"
            name="conversationRunId"
            value={conversation.latest.id}
          />
        )}
        <label>
          Question topic
          <select name="topic" defaultValue="returns">
            <option value="returns">Returns and refunds</option>
            <option value="cancellation">Cancellation</option>
            <option value="shipping">Shipping</option>
            <option value="pickup">Pickup</option>
            <option value="international">International shipping</option>
            <option value="other">Other store policy</option>
          </select>
        </label>
        <div className="qa-composer-row">
          <label>
            Buyer question
            <textarea
              name="query"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              minLength={5}
              maxLength={1000}
              required
              placeholder="Ask what a shopper would ask…"
            />
          </label>
          <button className="qa-primary" disabled={disabled}>
            Ask my store
          </button>
        </div>
        <small>
          Saved automatically after sending. Ask about policies only. Leave out
          names, order numbers and private details. Each question is tested
          independently using the conversation’s saved country and language.
        </small>
      </Form>
    );
  }
  return (
    <s-page heading="AgentGEO">
      <div className="qa-shell" aria-busy={!clientReady}>
        <header className="qa-header">
          <div>
            <p className="qa-eyebrow">AGENTGEO</p>
            <h2>
              {tab === "ask"
                ? "Testing Chat"
                : "See what AI shoppers learn from your store"}
            </h2>
            <p>
              {tab === "ask"
                ? "Ask a buyer question, check the answer and keep retests together."
                : "Find unclear answers, review the evidence and fix your store’s information."}
            </p>
          </div>
          {tab === "dashboard" && <RunButton />}
        </header>
        <WorkspaceNav active="qa" />
        <nav className="qa-tabs" aria-label="AgentGEO views">
          {["dashboard", "ask", "history", "settings"].map((t) => (
            <button
              key={t}
              disabled={!clientReady}
              aria-current={tab === t ? "page" : undefined}
              onClick={() => {
                setTab(t);
                setAttentionOnly(true);
                setShowAll(false);
              }}
            >
              {t === "ask" ? "Testing Chat" : t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>
        {result?.error && (
          <p role="alert" className="qa-warning">
            {result.error}
          </p>
        )}
        {result?.message && (
          <p role="status" className="qa-notice">
            {result.message}
          </p>
        )}
        {activeRun && progress && (
          <section className="qa-run-progress" aria-label="Current policy test progress">
            <div role="status" aria-live="polite" aria-atomic="true">
              <strong>{progress.completed} of {progress.total} checks saved</strong>
              <p>{progress.message}</p>
            </div>
            <progress max={progress.total} value={progress.completed}
              aria-label="Policy test checks saved" />
            {activeRun.notBefore && <p>Retry scheduled after {friendlyDate(activeRun.notBefore)}.</p>}
            <p>You can leave this page and return. Use Stop test to keep saved answers and start again.</p>
            {tab !== "dashboard" && (
              <Form method="post">
                <input type="hidden" name="intent" value="cancel" />
                <input type="hidden" name="runId" value={activeRun.id} />
                <button disabled={!clientReady || navigation.state !== "idle"}>Stop test</button>
              </Form>
            )}
          </section>
        )}
        {!data.aiAssessmentEnabled && (
          <p className="qa-subtle-note">
            AI assessment is not enabled for this store. Supported facts are
            checked automatically; other answers need review.
          </p>
        )}
        {tab === "dashboard" && (
          <>
            <section className="qa-score-panel">
              <div className="qa-score">
                <h3>
                  Answer score{" "}
                  <span title="Calculated from the original automated grades only. Unknown and unreviewed answers are not passes.">
                    ⓘ
                  </span>
                </h3>
                <strong>
                  {summary?.score == null
                    ? "Not scored"
                    : `${summary.score}/100`}
                </strong>
                <p>
                  {scoreDescription(summary,run?.results.length??0,run?.status)}
                </p>
              </div>
              <div className="qa-score-details">
                <p>
                  <span className="qa-dot qa-wrong">!</span>
                  <strong>{counts.attention}</strong> answers need attention
                </p>
                <p>
                  <span className="qa-dot qa-source_conflict">!</span>
                  <strong>{counts.conflicts}</strong> policy conflicts
                </p>
                <p>
                  <span className="qa-dot qa-correct">✓</span>
                  <strong>{counts.passed}</strong> answers passed
                  {reviewed > 0 ? ` · ${reviewed} human reviewed` : ""}
                </p>
                <small>
                  Counts include saved human reviews. The score uses automated
                  grades only.
                </small>
              </div>
              <div className="qa-actions">
                <button
                  className="qa-primary"
                  disabled={!run || !counts.attention}
                  onClick={() => {
                    setAttentionOnly(true);
                    problemsRef.current?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Review problems
                </button>
                {run && <Retest run={run} disabled={disabled} />}
              </div>
            </section>
            {run && (
              <p className="qa-subtle-note">
                {friendlyDate(run.createdAt)} · {runSummary(run)} ·{" "}
                {run.results.filter((r) => r.answer?.trim()).length} store
                answers received
                {run.notBefore
                  ? ` · Resuming after ${friendlyDate(run.notBefore)}`
                  : ""}
                . {run.error}
              </p>
            )}
            <div className="qa-dashboard-tools">
              <button
                onClick={() => {
                  setNewChat(true);
                  setTab("ask");
                  setQuery("");
                }}
              >
                Ask a custom buyer question
              </button>
              <Link to="/app/catalog-scan">Product audit</Link>
              <Link to="/app/document-tests">Document tests</Link>
              <Link to="/app/refund-policy-review">Review policy drafts</Link>
              <button onClick={() => setTab("products")}>
                Product search experiment
              </button>
            </div>
            <SourceCoverage run={run} disabled={disabled} />
            <section ref={problemsRef} className="qa-problems">
              <div className="qa-row">
                <h3>
                  {attentionOnly
                    ? "Answers needing attention"
                    : "Latest test results"}
                </h3>
                <label>
                  <input
                    type="checkbox"
                    checked={attentionOnly}
                    onChange={(e) => setAttentionOnly(e.target.checked)}
                  />{" "}
                  Only show problems
                </label>
              </div>
              {!run ? (
                <div className="qa-empty">
                  <h3>Your first check starts here</h3>
                  <p>
                    Test 15 buyer questions against your store’s policies.
                    You’ll see the exact answers and which ones need attention.
                  </p>
                  <RunButton />
                </div>
              ) : !displayResults.length ? (
                <p>
                  {running
                    ? "Answers will appear here as the test runs."
                    : "No results match this filter."}
                </p>
              ) : (
                <div className="qa-problem-grid">
                  {displayResults.slice(0, showAll ? undefined : 6).map((r) => (
                    <ResultCard
                      key={r.id}
                      result={r}
                      run={run}
                      shop={data.settings.shop}
                      disabled={disabled}
                    />
                  ))}
                </div>
              )}
              {displayResults.length > 6 && (
                <button
                  className="qa-show-more"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll
                    ? "Show fewer results"
                    : `Show all ${displayResults.length} results`}
                </button>
              )}
            </section>
            {run && <RunEvidence run={run} download={download} />}
          </>
        )}
        {tab === "ask" && (
          <div className="qa-chat-layout">
            <aside className="qa-conversations">
              <h3>Conversations</h3>
              <button
                className="qa-new-chat"
                onClick={() => {
                  setNewChat(true);
                  setSelected(null);
                  setQuery("");
                }}
              >
                ＋ New test chat
              </button>
              <p className="qa-subtle-note">
                Saved within your history period. Showing the latest{" "}
                {policyRuns.length} tests.
              </p>
              <div className="qa-conversation-list">
                {conversations.map((c) => (
                  <button
                    key={c.id}
                    aria-pressed={conversation?.id === c.id}
                    onClick={() => {
                      setSelected(c.latest.id);
                      setNewChat(false);
                      setQuery("");
                    }}
                  >
                    <strong>{c.title}</strong>
                    <small>{friendlyDate(c.latest.createdAt)}</small>
                    <span>
                      {(() => {
                        const n = reviewCounts(
                          latestConversationResults(c.runs),
                        );
                        return `${n.passed} passed · ${n.attention} need attention`;
                      })()}
                    </span>
                  </button>
                ))}
              </div>
            </aside>
            <section className="qa-chat-thread">
              <header className="qa-thread-header">
                <h3>{conversation?.title ?? "New buyer question"}</h3>
                <small>
                  {conversation
                    ? `${conversation.runs.length} saved tests in this conversation`
                    : "Your conversation will be saved when you send a question."}
                </small>
                {conversation && (
                  <p className="qa-subtle-note">
                    {conversationCounts.passed} passed ·{" "}
                    {conversationCounts.attention} need attention across the
                    latest answer to each question.
                  </p>
                )}
              </header>
              <div className="qa-message-history" ref={messageHistoryRef}>
                {!conversation ? (
                  <div className="qa-empty">
                    <h3>What would a shopper ask?</h3>
                    <p>
                      Try a return, cancellation, shipping or pickup question.
                      Your store’s answer, the result and retests stay here.
                    </p>
                  </div>
                ) : (
                  conversation.runs.map((item) => (
                    <section key={item.id} className="qa-thread-run">
                      <p className="qa-date-divider">
                        {friendlyDate(item.createdAt)} ·{" "}
                        {item.parentRunId
                          ? "Retest"
                          : item.trigger === "merchant_question"
                            ? "Buyer question"
                            : "Automatic test"}{" "}
                        · {runSummary(item)}
                      </p>
                      {item.parentRunId && (
                        <Comparison run={item} runs={policyRuns} />
                      )}
                      {item.results.length > 1 ? (
                        <details className="qa-suite-results">
                          <summary>
                            {item.results.length} saved test results · Open to
                            review
                          </summary>
                          {item.results.map((r) => (
                            <ResultCard
                              key={r.id}
                              result={r}
                              run={item}
                              shop={data.settings.shop}
                              disabled={disabled}
                              chat
                            />
                          ))}
                        </details>
                      ) : (
                        item.results.map((r) => (
                          <ResultCard
                            key={r.id}
                            result={r}
                            run={item}
                            shop={data.settings.shop}
                            disabled={disabled}
                            chat
                          />
                        ))
                      )}
                      {!item.results.length && (
                        <p role="status">
                          {item.status === "error"
                            ? "The test did not finish. Check its saved evidence before retrying."
                            : "Waiting for your store’s answer…"}
                        </p>
                      )}
                      {item.error && <p className="qa-warning">{item.error}</p>}
                      {finished(item) && (
                        <div className="qa-actions">
                          <Retest
                            run={item}
                            disabled={disabled}
                            label={
                              item.results.length === 1
                                ? "Test again"
                                : "Retest these questions"
                            }
                          />
                          <small>
                            Retesting asks again; it does not change your store.
                          </small>
                        </div>
                      )}
                      <RunEvidence run={item} download={download} />
                    </section>
                  ))
                )}
              </div>
              {QuestionForm()}
            </section>
          </div>
        )}
        {tab === "history" && (
          <section className="qa-panel">
            <h3>Test history</h3>
            <p>
              Open a test to see its answers, reviews and linked retests.
              History is kept for {data.settings.retentionDays} days. Showing
              the latest {policyRuns.length} tests.
            </p>
            <div className="qa-history-list">
              {policyRuns.map((r) => (
                <button key={r.id} onClick={() => openConversation(r.id)}>
                  <strong>
                    {friendlyDate(r.createdAt)} · {runSummary(r)}
                  </strong>
                  <small>
                    {r.parentRunId
                      ? "Retest"
                      : r.trigger === "merchant_question"
                        ? (r.results[0]?.question ?? "Buyer question")
                        : "Automatic store check"}
                  </small>
                </button>
              ))}
            </div>
            {!policyRuns.length && <p>No saved tests yet.</p>}
          </section>
        )}
        {tab === "products" && (
          <>
            <button onClick={() => setTab("dashboard")}>← Dashboard</button>
            <ProductExperiment data={data} running={running} />
          </>
        )}
        {tab === "settings" && (
          <>
            <section className="qa-panel">
              <h3>Testing preferences</h3>
              <Form method="post" className="qa-form">
                <input type="hidden" name="intent" value="settings" />
                <label>
                  <input
                    type="checkbox"
                    name="scheduleEnabled"
                    defaultChecked={data.settings.scheduleEnabled}
                  />{" "}
                  Enable scheduled checks
                </label>
                <label>
                  Frequency
                  <select
                    name="intervalHours"
                    defaultValue={data.settings.intervalHours}
                  >
                    <option value="24">Daily</option>
                    <option value="168">Weekly</option>
                  </select>
                </label>
                <label>
                  Keep history for
                  <select
                    name="retentionDays"
                    defaultValue={data.settings.retentionDays}
                  >
                    {[7, 14, 30].map((n) => (
                      <option key={n} value={n}>
                        {n} days
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Buyer country code
                  <input
                    name="country"
                    defaultValue={data.settings.country}
                    maxLength={2}
                    required
                  />
                </label>
                <label>
                  Language code
                  <input
                    name="language"
                    defaultValue={data.settings.language}
                    maxLength={2}
                    required
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="alertsEnabled"
                    defaultChecked={data.settings.alertsEnabled}
                  />{" "}
                  Show new issues and settings changes in this dashboard
                </label>
                <button className="qa-primary">Save preferences</button>
              </Form>
              <p>
                {data.schedulerEnabled
                  ? "The server scheduler is enabled."
                  : "An external worker or the server scheduler still needs configuring."}{" "}
                Schedules run only while the hosted worker is operational.
                Alerts stay inside this app; no emails are sent. Raw answers and
                policy snapshots follow the selected retention period.
              </p>
            </section>
            <SourceCoverage run={run} disabled={disabled} />
            <details className="qa-panel">
              <summary>Plans and allowances</summary>
              <p>{data.billing.reason}</p>
              {data.plans.map((p) => (
                <p key={p.name}>
                  {p.name}: ${p.monthlyUSD}/month · {p.runsPerMonth} runs/month
                  (proposal)
                </p>
              ))}
              <p>
                No purchase or charge is enabled here. Paid access requires
                approved Shopify pricing.
              </p>
            </details>
            {data.alerts.length > 0 && (
              <section className="qa-panel">
                <h3>Notifications</h3>
                {data.alerts.map((a) => (
                  <div className="qa-alert" key={a.id}>
                    <p>{a.message}</p>
                    <Form method="post">
                      <input type="hidden" name="intent" value="dismiss" />
                      <input type="hidden" name="alertId" value={a.id} />
                      <button>Mark read</button>
                    </Form>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
        <footer className="qa-footer">
          Tests do not change store settings or create orders. Saved answers and
          reviews follow your history settings.
        </footer>
      </div>
    </s-page>
  );
}
