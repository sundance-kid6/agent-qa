import type { DeliverySettings } from "../services/qa/delivery-settings";
import { compareQuestionRuns } from "../services/qa/phase-one";
import ProductExperiment from "./product-experiment";
import { useEffect, useState } from "react";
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
import type { ReturnTypeSummary } from "../services/qa/ui-types";
import "./qa-dashboard.css";
function parsed<T>(json: string | null, fallback: T): T {
  try {
    return json ? JSON.parse(json) : fallback;
  } catch {
    return fallback;
  }
}
const labels: Record<string, string> = {
  correct: "Correct",
  wrong: "Wrong",
  missing: "Missing answer",
  off_topic: "Off topic",
  needs_review: "Needs review",
  truth_unavailable: "Evidence unavailable",
  source_conflict: "Sources disagree",
  endpoint_error: "Endpoint unavailable",
  skipped: "Not sent",
};
export default function QADashboard() {
  const data = useLoaderData() as DashboardData,
    result = useActionData<typeof action>(),
    navigation = useNavigation(),
    revalidator = useRevalidator();
  const [clientReady, setClientReady] = useState(false);
  useEffect(() => setClientReady(true), []);
  const [tab, setTab] = useState("ask"),
    [selected, setSelected] = useState<string | null>(null);
  const running = data.runs.some((r) =>
    ["queued", "running"].includes(r.status),
  );
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (revalidator.state === "idle") revalidator.revalidate();
    }, 3000);
    return () => clearInterval(timer);
  }, [running, revalidator]);
  useEffect(() => {
    if (result && "runId" in result && result.runId) setSelected(result.runId);
  }, [result]);
  const policyRuns = data.runs.filter(
    (r) =>
      r.trigger !== "product_demo" &&
      (tab === "ask" || tab === "history" || r.trigger !== "merchant_question"),
  );
  const run = policyRuns.find((r) => r.id === selected) ?? policyRuns[0],
    summary = parsed<ReturnTypeSummary | null>(run?.summaryJson ?? null, null);
  const parent = data.runs.find((r) => r.id === run?.parentRunId);
  const contextFor = (r: typeof run | undefined) =>
    parsed<{ context?: { country: string; language: string } }>(
      r?.requestJson ?? null,
      {},
    ).context;
  const oldContext = contextFor(parent),
    newContext = contextFor(run);
  const comparison =
    parent && run && oldContext && newContext
      ? compareQuestionRuns(
          { ...oldContext, results: parent.results },
          { ...newContext, results: run.results },
        )
      : [];
  const delivery = parsed<{ delivery?: DeliverySettings }>(
    run?.truthJson ?? null,
    {},
  ).delivery;
  const actualAnswers =
    run?.results.filter((r) => Boolean(r.answer?.trim())).length ?? 0;
  const reviewed = run?.results.filter((r) => r.reviewedVerdict).length ?? 0;
  function download() {
    if (!run) return;
    const blob = new Blob(
        [
          JSON.stringify(
            {
              run,
              scope:
                "Saved policy-only test. Scores cover supported facts only.",
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `agent-qa-${run.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <s-page heading="Agent QA">
      <div className="qa-shell" aria-busy={!clientReady}>
        <header className="qa-header">
          <div>
            <p className="qa-eyebrow">
              {tab === "products"
                ? "PRODUCT MATCHING EXPERIMENT"
                : "POLICY ANSWER MONITOR"}
            </p>
            <h2>See what your store tells AI shoppers</h2>
            <p>
              Ask buyer questions, compare available facts and review the
              evidence.
            </p>
          </div>
          {tab !== "products" && tab !== "ask" && (
            <Form method="post">
              <input type="hidden" name="intent" value="run" />
              <button
                className="qa-primary"
                disabled={
                  running ||
                  navigation.state !== "idle" ||
                  !data.billing.allowed
                }
              >
                {running ? "Test in progress…" : "Run QA check"}
              </button>
            </Form>
          )}
        </header>
        {!clientReady && <p role="status">Loading dashboard controls…</p>}
        <p>
          <Link to="/app/catalog-scan">
            Catalog data check: first 50 products
          </Link>
        </p>
        <p>
          <Link to="/app/refund-policy-review">
            Review a refund policy draft
          </Link>
        </p>
        <nav className="qa-tabs" aria-label="Agent QA views">
          {["dashboard", "ask", "products", "history", "settings", "plans"].map(
            (t) => (
              <button
                key={t}
                disabled={!clientReady}
                aria-current={tab === t ? "page" : undefined}
                onClick={() => setTab(t)}
              >
                {t === "ask" ? "Testing chat" : t[0].toUpperCase() + t.slice(1)}
              </button>
            ),
          )}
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
        {tab === "ask" && (
          <section className="qa-panel">
            <h3>Test what your store tells a shopper</h3>
            <ol className="qa-steps">
              <li>Run tests or ask a question</li>
              <li>Compare the answer with store evidence</li>
              <li>Fix settings and test again</li>
            </ol>
            <Form method="post">
              <input type="hidden" name="intent" value="run" />
              <button
                className="qa-primary"
                disabled={
                  running ||
                  navigation.state !== "idle" ||
                  !data.billing.allowed
                }
              >
                Run all 15 automatic tests
              </button>
            </Form>
            <p>Or type your own buyer question below.</p>
            <p>
              Test one question against your own store. See the exact answer
              with available policy evidence. This is a merchant testing tool,
              not a customer-facing shop chatbot.
            </p>
            <Form method="post" className="qa-form">
              <input type="hidden" name="intent" value="ask_question" />
              <label>
                Topic
                <select name="topic" defaultValue="returns">
                  <option value="returns">Returns and refunds</option>
                  <option value="cancellation">Cancellation</option>
                  <option value="shipping">Shipping</option>
                  <option value="pickup">Pickup</option>
                  <option value="international">International shipping</option>
                  <option value="other">Other store policy</option>
                </select>
              </label>
              <label>
                Buyer question
                <textarea
                  name="query"
                  minLength={5}
                  maxLength={1000}
                  required
                  placeholder="Can I return this item after opening the packaging?"
                />
              </label>
              <p>
                Ask about store policies only. Do not include names, contact
                details, order numbers or other private information.
              </p>
              <button
                className="qa-primary"
                disabled={
                  !clientReady ||
                  running ||
                  navigation.state !== "idle" ||
                  !data.billing.allowed
                }
              >
                {running ? "Check in progress…" : "Ask my store"}
              </button>
            </Form>
            <p>
              The question is sent to your store’s Shopify answer service.
              {data.aiAssessmentEnabled
                ? "AI comparison uses captured store evidence. Ambiguous or unsupported claims stay flagged for review."
                : "AI comparison is not enabled for this store. Supported facts use bounded checks; other answers require review."}{" "}
              This test does not create orders or change your store.
            </p>
          </section>
        )}
        {tab === "products" ? (
          <ProductExperiment data={data} running={running} />
        ) : tab === "plans" ? (
          <section className="qa-panel">
            <h3>Proposed plans for review</h3>
            <p>{data.billing.reason}</p>
            <div className="qa-metrics">
              {data.plans.map((p) => (
                <article key={p.name}>
                  <h4>{p.name}</h4>
                  <strong>${p.monthlyUSD}/month</strong>
                  <p>{p.runsPerMonth} QA runs per month (proposed allowance)</p>
                </article>
              ))}
            </div>
            <p>
              No purchase or charge is enabled here. Final limits, pricing and
              paid feature access require approved Shopify App Pricing
              configuration.
            </p>
          </section>
        ) : tab === "settings" ? (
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
              Schedules run only while the hosted worker is operational. Alerts
              stay inside this app; no emails are sent. Raw answers and policy
              snapshots follow the selected retention period.
            </p>
          </section>
        ) : (
          <>
            {tab === "dashboard" && (
              <>
                <div className="qa-metrics">
                  <article>
                    <span>Supported-fact score</span>
                    <strong>
                      {summary?.score === null || !summary
                        ? "—"
                        : `${summary.score}%`}
                    </strong>
                    <small>
                      {summary
                        ? `${summary.graded} of ${summary.total} questions graded`
                        : "No completed run yet"}
                    </small>
                  </article>
                  <article>
                    <span>Evidence coverage</span>
                    <strong>{summary ? `${summary.coverage}%` : "—"}</strong>
                    <small>Unknowns are never counted as passes</small>
                  </article>
                  <article>
                    <span>Human reviews</span>
                    <strong>{reviewed}</strong>
                    <small>Saved separately from automated checks</small>
                  </article>
                </div>
                {data.alerts.length > 0 && (
                  <section className="qa-panel">
                    <h3>New issues and changes</h3>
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
            <section className="qa-panel">
              <h3>Saved runs</h3>
              {!policyRuns.length ? (
                <p>
                  Start a check to save its questions, exact answers, evidence
                  and results here.
                </p>
              ) : (
                <div className="qa-run-list">
                  {policyRuns.map((r) => (
                    <button
                      key={r.id}
                      aria-pressed={run?.id === r.id}
                      onClick={() => setSelected(r.id)}
                    >
                      {new Date(r.createdAt).toLocaleString()} · {r.status} ·{" "}
                      {
                        r.results.filter((x) => Boolean(x.answer?.trim()))
                          .length
                      }{" "}
                      answers / {r.results.length} saved results ·{" "}
                      {r.trigger === "merchant_question"
                        ? "Buyer question"
                        : r.trigger}
                    </button>
                  ))}
                </div>
              )}
            </section>
            {run && (
              <section className="qa-panel">
                <div className="qa-row">
                  <h3>Run details</h3>
                  <button onClick={download}>Download evidence JSON</button>
                </div>
                <p>
                  Status:{" "}
                  {run.status === "queued" && run.notBefore
                    ? "Waiting for Shopify cooldown"
                    : run.status}
                  . {run.error}{" "}
                  {run.notBefore
                    ? `Next attempt after ${new Date(run.notBefore).toLocaleString()}. `
                    : ""}
                  {actualAnswers} actual answers received.{" "}
                  {run.results.filter((r) => r.transport === "skipped").length}{" "}
                  not sent.{" "}
                  {
                    run.results.filter((r) => r.verdict === "endpoint_error")
                      .length
                  }{" "}
                  service errors.
                  {summary?.stable === false
                    ? "Settings changed during this run. Review both snapshots before grading."
                    : ""}
                </p>
                <p>
                  These checks cover available policy facts. Exact delivery,
                  shipping charges and pickup timing may require context we
                  cannot verify.
                </p>
                <section className="qa-source-coverage">
                  <h4>Shipping and pickup source coverage</h4>
                  <p>
                    <strong>
                      Shipping:{" "}
                      {delivery?.shipping.status?.replaceAll("_", " ") ??
                        "not captured"}
                      .
                    </strong>{" "}
                    {delivery?.shipping.reason ??
                      "Run a new test to capture delivery settings when the app has permission."}
                  </p>
                  <p>
                    <strong>
                      Pickup:{" "}
                      {delivery?.pickup.status?.replaceAll("_", " ") ??
                        "not captured"}
                      .
                    </strong>{" "}
                    {delivery?.pickup.reason ??
                      "No enabled or disabled pickup value has been inferred."}
                  </p>
                  {(delivery?.shipping.status === "not_authorized" ||
                    delivery?.pickup.status === "not_authorized") && (
                    <>
                      <p>
                        Checking this configuration needs optional read access
                        to shipping and location settings. Shopify will ask you
                        to approve or decline. This does not grant permission to
                        change those settings.
                      </p>
                      <Form method="post">
                        <input
                          type="hidden"
                          name="intent"
                          value="delivery_access"
                        />
                        <button
                          disabled={running || navigation.state !== "idle"}
                        >
                          Review optional shipping and pickup access
                        </button>
                      </Form>
                    </>
                  )}
                  {delivery?.pickup.status === "available" && (
                    <p>
                      {
                        delivery.pickup.locations.filter(
                          (l) => l.active && l.enabled,
                        ).length
                      }{" "}
                      active locations have pickup enabled. Configured estimates
                      do not confirm stock, hours or order readiness.
                    </p>
                  )}
                </section>
                {comparison.length > 0 && (
                  <section className="qa-before-after">
                    <h3>Before and after</h3>
                    <p>
                      Same questions and buyer context. Before:{" "}
                      {new Date(parent!.createdAt).toLocaleString()}. After:{" "}
                      {new Date(run.createdAt).toLocaleString()}.
                    </p>
                    {comparison.map((c) => (
                      <article key={c.question}>
                        <h4>{c.question}</h4>
                        <div className="qa-comparison-columns">
                          <div>
                            <strong>
                              Before:{" "}
                              {labels[c.beforeVerdict] ?? c.beforeVerdict}
                            </strong>
                            <p>{c.beforeAnswer ?? "No answer"}</p>
                          </div>
                          <div>
                            <strong>
                              After: {labels[c.afterVerdict] ?? c.afterVerdict}
                            </strong>
                            <p>{c.afterAnswer ?? "No answer"}</p>
                          </div>
                        </div>
                        <p>
                          {c.change === "resolved"
                            ? "Previously failed; now supported by the captured evidence."
                            : c.change === "regressed"
                              ? "This answer now needs attention."
                              : "Result: " + c.change}
                        </p>
                      </article>
                    ))}
                  </section>
                )}
                {run.parentRunId && !comparison.length && (
                  <p>
                    Before/after comparison is unavailable until matching
                    questions and context are saved. Older history may have
                    expired.
                  </p>
                )}
                {run.results.map((r) => {
                  const assessment = parsed<{
                    assessment?: {
                      expectedAnswer?: string;
                      suggestedFix?: string;
                      settingsUrl?: string;
                      settingsLabel?: string;
                      assessmentMethod?: string;
                      confidence?: number;
                    };
                  }>(r.rawJson, {}).assessment;
                  const safeSettingsUrl = assessment?.settingsUrl?.startsWith(
                    `https://admin.shopify.com/store/${data.settings.shop.split(".")[0]}/settings/`,
                  )
                    ? assessment.settingsUrl
                    : null;
                  return (
                    <details
                      className="qa-result"
                      key={r.id}
                      open={
                        tab === "ask" &&
                        (run.results.length === 1 ||
                          [
                            "wrong",
                            "missing",
                            "off_topic",
                            "source_conflict",
                          ].includes(r.verdict))
                      }
                    >
                      <summary>
                        <span className={`qa-badge qa-${r.verdict}`}>
                          {labels[r.verdict] ?? r.verdict}
                        </span>{" "}
                        {r.question}
                      </summary>
                      <div className="qa-result-body">
                        <h4>Shopper asked</h4>
                        <p>{r.question}</p>
                        <h4>Exact store answer</h4>
                        <p className="qa-answer">
                          {r.answer ?? "No answer was received."}
                        </p>
                        <h4>Our QA result</h4>
                        <p>
                          <strong>{labels[r.verdict] ?? r.verdict}</strong>
                          {assessment?.assessmentMethod ===
                          "ai_with_source_validation"
                            ? " · AI assessment with checked source quotes"
                            : " · Bounded evidence check or review required"}
                        </p>
                        {assessment?.expectedAnswer && (
                          <>
                            <h4>Expected answer from captured settings</h4>
                            <p className="qa-expected">
                              {assessment.expectedAnswer}
                            </p>
                          </>
                        )}
                        <h4>Why this result</h4>
                        <p>{r.explanation}</p>
                        {assessment?.suggestedFix && (
                          <>
                            <h4>What needs to change</h4>
                            <p>{assessment.suggestedFix}</p>
                          </>
                        )}
                        {safeSettingsUrl && (
                          <a
                            className="qa-settings-link"
                            href={safeSettingsUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {assessment?.settingsLabel ??
                              "Open Shopify settings"}
                          </a>
                        )}
                        <h4>Source evidence</h4>
                        {parsed<{ source: string; quote: string }[]>(
                          r.evidenceJson,
                          [],
                        ).map((e, i) => (
                          <blockquote key={i}>
                            <p>{e.quote}</p>
                            <small>{e.source}</small>
                          </blockquote>
                        ))}
                        <details>
                          <summary>Inspect raw response</summary>
                          <pre>
                            {JSON.stringify(parsed(r.rawJson, {}), null, 2)}
                          </pre>
                        </details>
                        <Form method="post" className="qa-review">
                          <input type="hidden" name="intent" value="review" />
                          <input type="hidden" name="resultId" value={r.id} />
                          <label>
                            Your reviewed verdict
                            <select
                              name="verdict"
                              defaultValue={r.reviewedVerdict ?? "needs_review"}
                            >
                              {Object.entries(labels)
                                .filter(
                                  ([v]) =>
                                    !["endpoint_error", "skipped"].includes(v),
                                )
                                .map(([v, label]) => (
                                  <option key={v} value={v}>
                                    {label}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label>
                            Evidence-based review note
                            <textarea
                              name="note"
                              defaultValue={r.reviewNote ?? ""}
                              minLength={5}
                              maxLength={1000}
                              required
                            />
                          </label>
                          <button>Save human review</button>
                        </Form>
                        {r.reviewedAt && (
                          <p>
                            Reviewed {new Date(r.reviewedAt).toLocaleString()}.
                            Original automated result retained.
                          </p>
                        )}
                      </div>
                    </details>
                  );
                })}
                {["complete", "error"].includes(run.status) && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="retest" />
                    <input type="hidden" name="runId" value={run.id} />
                    <button
                      className="qa-primary"
                      disabled={
                        running ||
                        navigation.state !== "idle" ||
                        !data.billing.allowed
                      }
                    >
                      Test again with the same questions
                    </button>
                    <p>
                      Make changes manually in Shopify first. This creates a new
                      saved test and keeps the previous answers.
                    </p>
                  </Form>
                )}
                <details>
                  <summary>Settings captured before this run</summary>
                  <pre>
                    {JSON.stringify(
                      {
                        before: parsed(run.truthJson, {}),
                        after: parsed(run.finalTruthJson, {}),
                      },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </section>
            )}
          </>
        )}
        <footer className="qa-footer">
          Read-only development testing. No product edits, carts, orders,
          payments or ranking measurements. Development preview:{" "}
          {data.billing.name}.
        </footer>
      </div>
    </s-page>
  );
}
