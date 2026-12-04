import { useEffect } from "react";
import {
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  useRevalidator,
  type LoaderFunctionArgs,
  type ActionFunctionArgs,
} from "react-router";
import { authenticate } from "../shopify.server";
import {
  MerchantWorkspace,
  WorkspacePanel,
  WorkspaceNotice,
} from "../components/merchant-workspace";
import { documentAiEnabled } from "../services/documents/provider.server";
import { DocumentInputError } from "../services/documents/contract";
import {
  libraryDashboard,
  queueLibraryQuestion,
} from "../services/documents/library.server";
import {
  kickDocumentWorker,
  purgeDocuments,
} from "../services/documents/store.server";
import { boundedDocumentForm } from "../services/documents/upload.server";
import type { LibrarySource } from "../services/documents/library-provider.server";
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  await purgeDocuments();
  kickDocumentWorker(session.shop);
  const after = new URL(request.url).searchParams.get("after")?.slice(0, 100);
  return {
    ...(await libraryDashboard(session.shop, after)),
    enabled: documentAiEnabled(session.shop),
    after,
  };
}
export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  try {
    if (!documentAiEnabled(session.shop))
      throw new DocumentInputError(
        "Document AI is not enabled for this store yet.",
      );
    const form = await boundedDocumentForm(request);
    await queueLibraryQuestion(
      session.shop,
      String(form.get("question") ?? ""),
      String(form.get("parentId") ?? "") || undefined,
    );
    kickDocumentWorker(session.shop);
    return redirect("/app/library-tests");
  } catch (error) {
    return {
      error:
        error instanceof DocumentInputError
          ? error.message
          : "The library question could not be saved.",
    };
  }
}
export default function LibraryTests() {
  const { questions, readySources, hasMore, enabled, after } =
    useLoaderData<typeof loader>();
  const result = useActionData<typeof action>(),
    navigation = useNavigation(),
    revalidator = useRevalidator();
  const pending = questions.some((q) =>
    ["queued", "running"].includes(q.status),
  );
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      if (revalidator.state === "idle") revalidator.revalidate();
    }, 3000);
    return () => clearInterval(timer);
  }, [pending, revalidator]);
  const busy = navigation.state !== "idle";
  return (
    <s-page heading="AgentProof">
      <MerchantWorkspace
        active="documents"
        title="Ask across your source library."
        description="Find evidence across reviewed documents, with every quote tied to its document and page."
      >
        <WorkspaceNotice heading="Choose the right knowledge source">
          <p>
            This searches your reviewed uploaded documents, separately from
            Shopify’s live policies. Product and supplier names help narrow the
            evidence. Large libraries use selected passages; those answers
            remain drafts for review.
          </p>
        </WorkspaceNotice>
        <div className="workspace-stats">
          <div>
            <strong>{readySources}</strong>
            <span>Reviewed sources available</span>
          </div>
          <div>
            <strong>{questions.length}</strong>
            <span>Questions in this view</span>
          </div>
          <div>
            <strong>{pending ? "Working" : "Ready"}</strong>
            <span>Library question status</span>
          </div>
        </div>
        <WorkspacePanel heading="Ask your reviewed sources">
          <p>
            <Link to="/app/document-tests">Upload and review documents</Link> ·
            Questions use the reviewed source versions available when you ask.
          </p>
          {!enabled && (
            <p role="status">
              An administrator must enable document AI for this store before
              testing.
            </p>
          )}
          <Form method="post">
            <label htmlFor="library-question">Buyer question</label>
            <textarea
              id="library-question"
              name="question"
              minLength={5}
              maxLength={1000}
              rows={3}
              required
              placeholder="Compare the documented voltage of QA-00001 and QA-00101…"
            />
            <p>
              <button disabled={!enabled || !readySources || pending || busy}>
                Ask reviewed library
              </button>
            </p>
          </Form>
          <p>
            The daily question allowance is shared with single-document tests.
            Original source files are not parsed again for each question.
          </p>
          {result?.error && <p role="alert">{result.error}</p>}
        </WorkspacePanel>
        <WorkspacePanel heading="Questions and source checks">
          {!questions.length ? (
            <p>
              Your first library question and its cited evidence will appear
              here.
            </p>
          ) : (
            questions.map((q) => {
              const r = q.resultJson ? JSON.parse(q.resultJson) : null;
              const sources = (r?.sources ?? []) as LibrarySource[];
              return (
                <article className="workspace-question" key={q.id}>
                  <h3>
                    {q.parentId ? "Retest: " : ""}
                    {q.question}
                  </h3>
                  <p>
                    {new Date(q.createdAt).toLocaleString()} · {q.status}
                  </p>
                  {r && (
                    <>
                      <p>
                        <strong>
                          {r.verdict === "correct"
                            ? "Document answer"
                            : "Draft answer"}
                          :
                        </strong>{" "}
                        {r.answer ?? r.error}
                      </p>
                      <p>
                        <strong>Source check:</strong>{" "}
                        {r.verdict === "correct"
                          ? "Supported by cited document sources"
                          : r.verdict === "wrong"
                            ? "Contradicted by cited evidence"
                            : "Review needed"}
                        . {r.explanation ?? r.assessment?.reason}
                      </p>
                      {r.retrieval && (
                        <p>
                          {r.retrieval.documentsSearched} reviewed documents
                          searched. {r.retrieval.selectedPages} of{" "}
                          {r.retrieval.totalPages} readable pages supplied;{" "}
                          {r.retrieval.contextCharacters.toLocaleString()}{" "}
                          source characters.{" "}
                          {r.retrieval.complete
                            ? "All readable pages included."
                            : "Selected evidence only."}
                        </p>
                      )}
                      {r.evidence?.map(
                        (e: { sourceId: string; quote: string }, i: number) => {
                          const source = sources.find(
                            (s) => s.id === e.sourceId,
                          );
                          return (
                            <blockquote key={i}>
                              <p>{e.quote}</p>
                              {source && (
                                <p>
                                  {source.fileName} · Version {source.revision}{" "}
                                  · Page {source.page} ·{" "}
                                  <a
                                    href={`/app/document-tests/file/${encodeURIComponent(source.documentId)}?revision=${source.revision}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Check original source
                                  </a>
                                </p>
                              )}
                            </blockquote>
                          );
                        },
                      )}
                      <details>
                        <summary>Advanced source evidence</summary>
                        <pre
                          style={{
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {JSON.stringify(r, null, 2)}
                        </pre>
                      </details>
                    </>
                  )}
                  {!["queued", "running"].includes(q.status) && (
                    <Form method="post">
                      <input type="hidden" name="question" value={q.question} />
                      <input type="hidden" name="parentId" value={q.id} />
                      <button disabled={!enabled || busy || pending}>
                        Test again with current reviewed sources
                      </button>
                    </Form>
                  )}
                </article>
              );
            })
          )}
          <nav aria-label="Library question pages">
            {after && <Link to="/app/library-tests">Newest questions</Link>}{" "}
            {hasMore && (
              <Link to={`?after=${encodeURIComponent(questions.at(-1)!.id)}`}>
                Older questions →
              </Link>
            )}
          </nav>
        </WorkspacePanel>
      </MerchantWorkspace>
    </s-page>
  );
}
