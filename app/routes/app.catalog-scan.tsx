import {
  MerchantWorkspace,
  WorkspacePanel,
  WorkspaceNotice,
} from "../components/merchant-workspace";
import {
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  useRevalidator,
  type ActionFunctionArgs,
  type HeadersFunction,
  type LoaderFunctionArgs,
} from "react-router";
import { useEffect } from "react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import {typesenseConfigured} from "../services/catalog-search/typesense.server";
import { queueRun, recoverInterrupted } from "../services/qa/store.server";
import { kickWorker } from "../services/qa/dashboard.server";
import { CATALOG_COVERAGE_TRIGGER } from "../services/catalog-coverage/contract";
import { billingState } from "../services/qa/billing.server";
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  await recoverInterrupted(new Date(), session.shop);
  const runs = await db.qARun.findMany({
    where: { shop: session.shop, trigger: CATALOG_COVERAGE_TRIGGER },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      status: true,
      createdAt: true,
      finishedAt: true,
      summaryJson: true,
      error: true,
    },
  });
  if (runs.some((r) => r.status === "queued")) kickWorker();
  const params = new URL(request.url).searchParams;
  const run = runs.find((r) => r.id === params.get("run")) ?? runs[0] ?? null;
  const after = (params.get("after") ?? "").slice(0, 150);
  const results = run
    ? await db.qACatalogCoverageResult.findMany({
        where: {
          shop: session.shop,
          runId: run.id,
          ...(after ? { productId: { gt: after } } : {}),
        },
        orderBy: { productId: "asc" },
        take: 51,
      })
    : [];
  return {
    typesenseEnabled:typesenseConfigured(),
    runs,
    run,
    summary: run?.summaryJson
      ? (JSON.parse(run.summaryJson) as {
          productsScanned: number;
          variantsScanned: number;
          presentChecks: number;
          totalChecks: number;
        })
      : null,
    results: results.slice(0, 50).map((r) => ({
      ...r,
      issues: JSON.parse(r.issuesJson) as { field: string; status: string }[],
    })),
    hasMore: results.length > 50,
    after,
  };
}
export async function action({ request }: ActionFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  try {
    const form = await request.formData();
    const intent = String(form.get("intent") ?? "start");
    if (intent === "cancel") {
      const id = String(form.get("runId") ?? "");
      await db.$transaction(async (tx) => {
        const changed = await tx.qARun.updateMany({
          where: {
            id,
            shop: session.shop,
            trigger: CATALOG_COVERAGE_TRIGGER,
            status: { in: ["queued", "running"] },
          },
          data: {
            status: "error",
            error: "Stopped by merchant. You may resume this read-only check.",
            finishedAt: new Date(),
            leaseToken: null,
            leaseUntil: null,
          },
        });
        if (changed.count)
          await tx.qASettings.updateMany({
            where: { shop: session.shop, activeRunId: id },
            data: { activeRunId: null },
          });
      });
      return { error: null };
    }
    if (!["start", "resume"].includes(intent))
      return { error: "Unknown scan action." };
    if (!(await billingState(admin)).allowed)
      return { error: "Catalog checks are not enabled for this plan." };
    const run = await queueRun(
      session.shop,
      CATALOG_COVERAGE_TRIGGER,
      intent === "resume" ? String(form.get("runId") ?? "") : undefined,
    );
    kickWorker();
    return redirect(`/app/catalog-scan?run=${encodeURIComponent(run.id)}`);
  } catch {
    return {
      error:
        "Could not queue the check. Another scan may be running; refresh and try again.",
    };
  }
}
export default function CatalogScan() {
  const { runs, run, summary, results, hasMore, after, typesenseEnabled } =
    useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation(),
    revalidator = useRevalidator();
  const active = !!run && ["queued", "running"].includes(run.status);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (revalidator.state === "idle") revalidator.revalidate();
    }, 3000);
    return () => clearInterval(timer);
  }, [active, revalidator]);
  const busy = navigation.state !== "idle";
  const score = summary?.totalChecks
    ? Math.round((summary.presentChecks / summary.totalChecks) * 100)
    : null;
  const query = (cursor?: string) =>
    `?${new URLSearchParams({ run: run!.id, ...(cursor ? { after: cursor } : {}) })}`;
  return (
    <s-page heading="AgentProof">
      <MerchantWorkspace
        active="catalog"
        title="A check that grows with your catalog."
        description="Scan product data in saved batches, review missing fields and resume interrupted work."
      >
        <WorkspaceNotice heading="Read-only catalog coverage">
          <p>
            Checks all returned products and every variant page. Large catalogs
            run in short background chunks with saved progress. No products are
            changed and no AI requests are made. This checks whether fields are
            present; it does not verify technical specifications or measure AI
            rankings.
          </p>
        </WorkspaceNotice>
        <WorkspacePanel heading="Run a catalog check">
          <p>{typesenseEnabled?"This also rebuilds Typesense product search. The new index is used only when the whole check completes.":"Typesense is waiting for service setup. Product search currently uses Shopify."}</p>
          <Form method="post">
            <button name="intent" value="start" disabled={busy || active}>
              Check the whole catalog
            </button>
          </Form>
          {actionData?.error && <p role="alert">{actionData.error}</p>}
          <p>
            <Link to="/app">Browse catalog</Link> ·{" "}
            <Link to="/app/catalog-review">Review suggestions</Link> ·{" "}
            <Link to="/app/agent-qa">Buyer question tests</Link>
          </p>
        </WorkspacePanel>
        {run && (
          <>
            <div
              className="workspace-stats"
              aria-label="Catalog check progress"
            >
              <div>
                <strong>
                  {summary?.productsScanned.toLocaleString() ?? 0}
                </strong>
                <span>Products checked</span>
              </div>
              <div>
                <strong>
                  {summary?.variantsScanned.toLocaleString() ?? 0}
                </strong>
                <span>Variants checked</span>
              </div>
              <div>
                <strong>{score === null ? "—" : `${score}%`}</strong>
                <span>Field presence coverage</span>
              </div>
            </div>
            <WorkspacePanel
              heading={
                active
                  ? "Checking your catalog…"
                  : run.status === "complete"
                    ? "Catalog check complete"
                    : "Catalog check paused"
              }
            >
              <p role="status">
                Status: {run.status}.{" "}
                {active
                  ? "Progress is saved after each batch. You can return to this page later."
                  : "Results below include completed products only."}
              </p>
              {run.error && <p>{run.error}</p>}
              <Form method="post">
                <input type="hidden" name="runId" value={run.id} />
                {active ? (
                  <button name="intent" value="cancel" disabled={busy}>
                    Stop check
                  </button>
                ) : run.status === "error" ? (
                  <button name="intent" value="resume" disabled={busy}>
                    Resume from saved progress
                  </button>
                ) : null}
              </Form>
              <p>
                Checks: title, description, vendor, Shopify category, SKU and
                barcode presence. Each product's SKU and barcode check covers
                all variant pages read during the scan. Changes made in Shopify
                while a check runs may appear in different batches.
              </p>
            </WorkspacePanel>
            <WorkspacePanel heading="Products to review">
              {results.length ? (
                <>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", textAlign: "left" }}>
                      <caption>Showing up to 50 saved product results.</caption>
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>Variants</th>
                          <th>Coverage</th>
                          <th>Review</th>
                        </tr>
                      </thead>
                      <tbody>
                        {results.map((p) => (
                          <tr key={p.id}>
                            <td>{p.title}</td>
                            <td>{p.variants}</td>
                            <td>{p.coveragePercent}%</td>
                            <td>
                              {p.issues
                                .map((i) => `${i.field}: ${i.status}`)
                                .join(", ") || "All six presence checks passed"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <nav aria-label="Catalog result pages">
                    {after && <Link to={query()}>First page</Link>}{" "}
                    {hasMore && (
                      <Link to={query(results.at(-1)!.productId)}>
                        Next 50 products →
                      </Link>
                    )}
                  </nav>
                </>
              ) : (
                <p>
                  {active
                    ? "Waiting for the first saved product batch."
                    : "No completed product results in this view."}
                </p>
              )}
            </WorkspacePanel>
          </>
        )}
        {runs.length > 1 && (
          <WorkspacePanel heading="Recent catalog checks">
            <ul>
              {runs.map((r) => (
                <li key={r.id}>
                  <Link to={`?run=${encodeURIComponent(r.id)}`}>
                    {new Date(r.createdAt).toLocaleString()} · {r.status}
                  </Link>
                </li>
              ))}
            </ul>
          </WorkspacePanel>
        )}
      </MerchantWorkspace>
    </s-page>
  );
}
export const headers: HeadersFunction = (args) => boundary.headers(args);
