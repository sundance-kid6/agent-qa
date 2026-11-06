import { useState } from "react";
import { Form, useNavigation } from "react-router";
import type { DashboardData } from "../services/qa/dashboard.server";
import type { ProductAnswer, ProductSummary } from "../services/products/types";
function parsed<T>(text: string | null, fallback: T): T {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
}
export default function ProductExperiment({
  data,
  running,
}: {
  data: DashboardData;
  running: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const navigation = useNavigation();
  const runs = data.runs.filter((r) => r.trigger === "product_demo"),
    run = runs.find((r) => r.id === selected) ?? runs[0];
  const summary = parsed<ProductSummary | null>(run?.summaryJson ?? null, null);
  function download() {
    if (!run) return;
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              scope:
                "Local development-store product matching. Not ChatGPT/global catalog visibility. Independent review pending.",
              run,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "product-experiment-" + run.id + ".json";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <section className="qa-panel">
        <div className="qa-row">
          <div>
            <h3>Product matching experiment</h3>
            <p>
              Test five fixed questions against ten original demo products, with
              source evidence and numeric validation.
            </p>
          </div>
          <Form method="post">
            <input type="hidden" name="intent" value="product_run" />
            <button
              className="qa-primary"
              disabled={
                !data.productDemo.enabled ||
                running ||
                navigation.state !== "idle" ||
                !data.billing.allowed
              }
            >
              {running ? "A test is in progress…" : "Run five product tests"}
            </button>
          </Form>
        </div>
        <p>{data.productDemo.reason}</p>
        <p>
          <strong>Development experiment:</strong> this uses the local model and
          source-backed checks. It does not measure Shopify search rank or
          ChatGPT recommendations, and makes no store edits.
        </p>
      </section>
      <div className="qa-metrics">
        <article>
          <span>Sample checks passed</span>
          <strong>
            {summary ? `${summary.passed}/${summary.total}` : "—"}
          </strong>
          <small>
            Author-labelled demo cases, not store-readiness accuracy
          </small>
        </article>
        <article>
          <span>Need review or failed</span>
          <strong>
            {summary ? summary.needsReview + summary.failed : "—"}
          </strong>
          <small>Changed source facts require review</small>
        </article>
        <article>
          <span>Unavailable or not sent</span>
          <strong>{summary ? summary.errors : "—"}</strong>
          <small>Execution errors never become passes</small>
        </article>
      </div>
      <section className="qa-panel">
        <h3>Saved product experiments</h3>
        {!runs.length ? (
          <p>No product tests have run in this app yet.</p>
        ) : (
          <div className="qa-run-list">
            {runs.map((r) => (
              <button
                key={r.id}
                aria-pressed={r.id === run?.id}
                onClick={() => setSelected(r.id)}
              >
                {new Date(r.createdAt).toLocaleString()} · {r.status} ·{" "}
                {r.results.length}/5 answers
              </button>
            ))}
          </div>
        )}
      </section>
      {run && (
        <section className="qa-panel">
          <div className="qa-row">
            <h3>Questions, matches and evidence</h3>
            <button onClick={download}>Download product evidence</button>
          </div>
          <p role="status">
            Status: {run.status}. {run.error}
          </p>
          {summary && (!summary.stable || !summary.fixtureCompatible) && (
            <p className="qa-warning">
              The live facts differ from the reference fixture or changed during
              the run. Review the snapshots before claiming passes.
            </p>
          )}
          <p>
            Each run reads the live catalog before and after testing. The
            reference expectations remain fixed. Raw model answers are saved
            separately from numeric-check decisions.
          </p>
          {run.results.map((r) => {
            const answer = parsed<ProductAnswer | null>(r.answer, null);
            return (
              <details className="qa-result" key={r.id}>
                <summary>
                  <span className={"qa-badge qa-" + r.verdict}>
                    {(
                      {
                        correct: "Sample check passed",
                        wrong: "Sample check failed",
                        needs_review: "Needs review",
                        endpoint_error: "Model unavailable",
                        skipped: "Not sent",
                      } as Record<string, string>
                    )[r.verdict] ?? r.verdict}
                  </span>{" "}
                  {r.question}
                </summary>
                <div className="qa-result-body">
                  <h4>Final selection</h4>
                  {answer ? (
                    <>
                      <p>{answer.explanation}</p>
                      {answer.matches.length ? (
                        <ul>
                          {answer.matches.map((m) => (
                            <li key={m.handle}>
                              <strong>{m.handle}</strong>
                              {Object.keys(m.variantOptions).length > 0 && (
                                <span>
                                  {" "}
                                  ·{" "}
                                  {Object.entries(m.variantOptions)
                                    .map(([k, v]) => `${k}: ${v}`)
                                    .join(", ")}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>
                          No product claimed. Answer status: {answer.status}.
                        </p>
                      )}
                    </>
                  ) : (
                    <p>No valid answer was received.</p>
                  )}
                  <h4>Check result</h4>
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
                    <summary>Raw model reply and numeric validation</summary>
                    <pre>{JSON.stringify(parsed(r.rawJson, {}), null, 2)}</pre>
                  </details>
                </div>
              </details>
            );
          })}
          <details>
            <summary>Captured product facts and API budget</summary>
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
  );
}
