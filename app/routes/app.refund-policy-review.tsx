import { MerchantWorkspace, WorkspacePanel } from "../components/merchant-workspace";
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
} from "react-router";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { z } from "zod";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import {
  readRefundPolicy,
  saveRefundPolicyDecision,
} from "../services/qa/refund-policy-review.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const draft = await db.refundPolicyDraft.findUnique({
    where: { shop: session.shop },
  });
  const source = await readRefundPolicy(admin, session.shop).catch(() => null);
  const policiesUrl = `https://${session.shop}/admin/settings/legal`;
  return { draft, source, policiesUrl };
}

const decisionInput = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("save"),
    proposedText: z.string().trim().min(1).max(20000),
  }),
  z.object({ intent: z.literal("approve") }),
]);

export async function action({ request }: ActionFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const decision = decisionInput.safeParse(Object.fromEntries(form));
  if (!decision.success)
    return { error: "Enter policy text up to 20,000 characters." };
  const revision = form.get("revision");
  const sourceHash = form.get("sourceHash");
  if (typeof revision !== "string" || typeof sourceHash !== "string")
    return { error: "Reload the review page and try again." };
  try {
    const source = await readRefundPolicy(admin, session.shop);
    if (source.hash !== sourceHash)
      return {
        error: "The Shopify policy changed. Review the current version first.",
      };
    await saveRefundPolicyDecision(
      session.shop,
      revision,
      source,
      decision.data,
    );
    return {
      message:
        decision.data.intent === "save"
          ? "Draft saved."
          : "Draft approved for review.",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return {
      error:
        /^(Current refund policy|Open the AgentProof|This draft changed|The Shopify policy changed)/.test(
          message,
        )
          ? message
          : "Could not save the review decision. Please try again.",
    };
  }
}

export default function RefundPolicyReview() {
  const { draft, source, policiesUrl } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  const stale = Boolean(draft && source && draft.sourceHash !== source.hash);
  return (
    <s-page heading="AgentProof"><MerchantWorkspace active="review" title="A clearer policy starts here." description="Compare your current policy with a saved draft before making changes in Shopify.">
      <WorkspacePanel heading="Current Shopify policy">
        <p>
          <Link to="/app/agent-qa">Back to AgentProof</Link>
        </p>
        <p>
          Drafts and approvals are saved in AgentProof. Publishing remains in
          Shopify Admin.
        </p>
        {source ? (
          <details>
            <summary>View current policy source</summary>
            <pre>{source.body || "No refund policy found."}</pre>
          </details>
        ) : (
          <p role="alert">Current refund policy could not be verified.</p>
        )}
      </WorkspacePanel>
      <WorkspacePanel heading="Proposed refund policy">
        {result?.error && <p role="alert">{result.error}</p>}
        {result?.message && <p role="status">{result.message}</p>}
        {stale && (
          <p role="alert">
            Shopify's policy changed since this draft was saved. Review both
            versions before saving again.
          </p>
        )}
        {draft?.approvedAt && !stale && <p>Approved for review.</p>}
        {draft?.approvedAt && draft.originalBody != null && (
          <WorkspacePanel heading="Apply or restore in Shopify">
            <p>
              <a href={policiesUrl} target="_blank" rel="noreferrer">
                Open Shopify policy settings
              </a>
            </p>
            {source && !stale ? (
              <p>
                Open Written policies, then Return and refund policy. Compare
                the editor with the saved original before pasting and saving.
                Stop if the policy changed.
              </p>
            ) : (
              <p>
                The original policy no longer matches Shopify or could not be
                checked. Use the approved text below only as a reference.
              </p>
            )}
            <label htmlFor="approved-refund-text">Approved policy text</label>
            <textarea
              id="approved-refund-text"
              rows={6}
              readOnly
              value={draft.proposedText}
            />
            <p>
              Keep a copy of the original before publishing or replacing this
              draft. To restore it in Shopify, first confirm the current policy
              still matches what you published. If someone has edited it since,
              reconcile their changes before saving. If the original policy was
              automated, restore the automation setting in Shopify.
            </p>
            {draft.originalBody ? (
              <>
                <label htmlFor="original-refund-html">Original policy HTML</label>
                <textarea
                  id="original-refund-html"
                  rows={6}
                  readOnly
                  value={draft.originalBody}
                />
                <p>Use the Shopify editor's HTML view to restore formatting.</p>
              </>
            ) : (
              <p>The original policy was empty. Restore it by clearing the editor.</p>
            )}
          </WorkspacePanel>
        )}
        {draft?.approvedAt && draft.originalBody == null && (
          <p>Save and approve this draft again to capture the original policy.</p>
        )}
        {source && (
          <>
            <Form method="post" key={draft?.revision ?? "new"}>
              <input type="hidden" name="intent" value="save" />
              <input
                type="hidden"
                name="revision"
                value={draft?.revision ?? ""}
              />
              <input type="hidden" name="sourceHash" value={source.hash} />
              <label htmlFor="proposed-policy">Proposed policy text</label>
              <textarea
                id="proposed-policy"
                name="proposedText"
                rows={12}
                maxLength={20000}
                required
                defaultValue={draft?.proposedText ?? ""}
              />
              <button disabled={busy}>Save draft</button>
            </Form>
            {draft && !draft.approvedAt && !stale && (
              <Form method="post">
                <input type="hidden" name="intent" value="approve" />
                <input type="hidden" name="revision" value={draft.revision} />
                <input type="hidden" name="sourceHash" value={source.hash} />
                <button disabled={busy}>Approve saved draft for review</button>
              </Form>
            )}
          </>
        )}
      </WorkspacePanel>
    </MerchantWorkspace></s-page>
  );
}
