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
  correct: "Supported match",
  wrong: "Confirmed mismatch",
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
  const [tab, setTab] = useState("dashboard"),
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
  const policyRuns = data.runs.filter((r) => r.trigger !== "product_demo");
  const run = policyRuns.find((r) => r.id === selected) ?? policyRuns[0],
    summary = parsed<ReturnTypeSummary | null>(run?.summaryJson ?? null, null);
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
          {tab !== "products" && (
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
        <p><Link to="/app/refund-policy-review">Review a refund policy draft</Link></p>
        <nav className="qa-tabs" aria-label="Agent QA views">
          {["dashboard", "products", "history", "settings", "plans"].map(
            (t) => (
              <button
                key={t}
                disabled={!clientReady}
                aria-current={tab === t ? "page" : undefined}
                onClick={() => setTab(t)}
              >
                {t[0].toUpperCase() + t.slice(1)}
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
                  <p>{p.runsPerMonth} six-question runs per month</p>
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
                      {r.results.length} answers · {r.trigger}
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
                  Status: {run.status}. {run.error}{" "}
                  {summary?.stable === false
                    ? "Settings changed during this run. Review both snapshots before grading."
                    : ""}
                </p>
                <p>
                  These checks cover available policy facts. Exact delivery,
                  shipping charges and pickup timing may require context we
                  cannot verify.
                </p>
                {run.results.map((r) => (
                  <details className="qa-result" key={r.id}>
                    <summary>
                      <span className={`qa-badge qa-${r.verdict}`}>
                        {labels[r.verdict] ?? r.verdict}
                      </span>{" "}
                      {r.question}
                    </summary>
                    <div className="qa-result-body">
                      <h4>Exact store answer</h4>
                      <p className="qa-answer">
                        {r.answer ?? "No answer was received."}
                      </p>
                      <h4>Why this result</h4>
                      <p>{r.explanation}</p>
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
                ))}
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
