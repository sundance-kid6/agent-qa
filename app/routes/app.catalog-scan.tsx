import { MerchantWorkspace, WorkspacePanel, WorkspaceNotice } from "../components/merchant-workspace";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, Link, useActionData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { scanCatalog } from "../services/catalog-scan.server";
export async function loader({ request }: LoaderFunctionArgs) {
  await authenticate.admin(request);
  return null;
}
export async function action({ request }: ActionFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  try {
    return { report: await scanCatalog(admin, session.shop), error: null };
  } catch (error) {
    console.error(
      "Catalog coverage scan failed",
      error instanceof Error ? error.message : "Unknown error",
    );
    return {
      report: null,
      error:
        "The catalog check could not finish. Please retry or check product access.",
    };
  }
}
export default function CatalogScan() {
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  const report = result?.report;
  return (
    <s-page heading="Agent QA"><MerchantWorkspace active="catalog" title="Know what your catalog is missing." description="Check product data coverage and find the fields that need your attention.">
      <WorkspaceNotice heading="Read-only baseline">
        Checks field presence on up to 50 most recently updated products and 10
        variants per product. This is not an AI ranking or verified
        technical-specification score. No store data is changed.
      </WorkspaceNotice>
      <WorkspacePanel heading="Run a catalog check">
        <Form method="post">
          <button disabled={busy} type="submit">
            {busy ? "Checking products…" : "Check first 50 products"}
          </button>
        </Form>
        {busy && (
          <p role="status">
            Reading Shopify products and checking data coverage…
          </p>
        )}
        {result?.error && <p role="alert">{result.error}</p>}
        <p>
          <Link to="/app/catalog-review">
            Review evidence-backed suggestions
          </Link>{" "}
          · <Link to="/app/agent-qa">Policy and buyer question tests</Link> ·{" "}
          <Link to="/app">Browse catalog</Link>
        </p>
      </WorkspacePanel>
      {report && (
        <>
          <WorkspacePanel heading="Coverage results">
            <p>
              {report.products.length} products checked in{" "}
              {(report.durationMs / 1000).toFixed(1)} seconds. Data coverage:{" "}
              {report.coveragePercent === null
                ? "Not assessed"
                : `${report.coveragePercent}%`}
              .
            </p>
            <p>
              Checks: title, description, vendor, category, SKU and barcode
              presence. Barcode validity and technical facts are not verified.
            </p>
            {report.moreProducts && (
              <p>
                More products remain. This check covers the first page only;
                background scanning is not connected yet.
              </p>
            )}
            {!report.products.length ? (
              <p>
                No products were returned. Add development products before
                testing.
              </p>
            ) : (
              <table style={{ width: "100%", textAlign: "left" }}>
                <caption>Missing and unverified fields require review.</caption>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Coverage</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {report.products.map((p) => (
                    <tr key={p.productId}>
                      <td>{p.title}</td>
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
            )}
          </WorkspacePanel>
          <WorkspacePanel heading="First 10 issues to review">
            <p>
              These are missing-data checks, not generated fixes. Obtain facts
              from the merchant or an authoritative source.
            </p>
            {report.topIssues.length ? (
              <ol>
                {report.topIssues.map((i, n) => (
                  <li key={`${i.productId}-${i.field}-${n}`}>
                    <strong>
                      {i.title}: {i.field}
                    </strong>
                    . {i.recommendation}
                  </li>
                ))}
              </ol>
            ) : (
              <p>No presence issues in the checked sample.</p>
            )}
          </WorkspacePanel>
          <WorkspacePanel heading="Shopify request budget">
            {report.budget ? (
              <p>
                Requested cost:{" "}
                {report.budget.requestedQueryCost ?? "Unavailable"}. Actual
                cost: {report.budget.actualQueryCost ?? "Unavailable"}.
                Remaining: {report.budget.throttleStatus.currentlyAvailable}/
                {report.budget.throttleStatus.maximumAvailable}. Restore rate:{" "}
                {report.budget.throttleStatus.restoreRate} points/second.
              </p>
            ) : (
              <p>Shopify did not return request cost details.</p>
            )}
            <p>
              Generated improvements, approval, apply and undo are not connected
              to this baseline screen.
            </p>
          </WorkspacePanel>
        </>
      )}
    </MerchantWorkspace></s-page>
  );
}
export const headers: HeadersFunction = (args) => boundary.headers(args);
