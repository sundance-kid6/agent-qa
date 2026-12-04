import { MerchantWorkspace, WorkspacePanel, DocumentLibrary } from "../components/merchant-workspace";
import { boundedDocumentForm } from "../services/documents/upload.server";
import { documentModels, DocumentInputError } from "../services/documents/contract";
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRevalidator,
  useSearchParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { useEffect } from "react";
import { authenticate } from "../shopify.server";
import {
  documentAiEnabled,
  type ExtractionRecord,
} from "../services/documents/provider.server";
import {
  deleteDocument,
  documentLibraryDashboard,
  kickDocumentWorker,
  queueDocumentQuestion,
  reviewDocument,
  uploadDocument,
  uploadDocuments,
} from "../services/documents/store.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  kickDocumentWorker(session.shop);
  return {
    enabled: documentAiEnabled(session.shop),
    documents: await documentLibraryDashboard(session.shop, new URL(request.url).searchParams.get("document") ?? undefined),
  };
}
export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  try {
    const f = await boundedDocumentForm(request),
      intent = String(f.get("intent") ?? ""),
      id = String(f.get("id") ?? "");
    if (intent === "delete") {
      await deleteDocument(session.shop, id);
      return { message: "Document and its conversations deleted." };
    }
    if (!documentAiEnabled(session.shop))
      throw new DocumentInputError(
        "Document AI is not enabled for this store yet.",
      );
    if (intent === "upload") {
      if (f.get("consent") !== "yes")
        throw new DocumentInputError(
          "Confirm permission to process this file first.",
        );
      const files = f.getAll("file");
      if (!files.length || files.some(file => typeof file === "string" || !file.size)) throw new DocumentInputError("Choose non-empty PDF, JPG or PNG files.");
      const sources = await Promise.all((files as File[]).map(async file => ({name:file.name,mime:file.type,bytes:new Uint8Array(await file.arrayBuffer())})));
      if (id) {
        if (sources.length !== 1) throw new DocumentInputError("Replace one source at a time.");
        await uploadDocument(session.shop, sources[0].name, sources[0].mime, sources[0].bytes, id);
      } else await uploadDocuments(session.shop, sources);
    } else if (intent === "review") {
      if (f.get("verified") !== "yes")
        throw new DocumentInputError("Check the source before confirming it.");
      await reviewDocument(session.shop, id, Number(f.get("revision")));
    } else if (intent === "ask") {
      await queueDocumentQuestion(
        session.shop,
        id,
        String(f.get("question") ?? ""),
        String(f.get("sku") ?? ""),
        String(f.get("parentId") ?? "") || undefined,
      );
    } else throw new DocumentInputError("Unknown action.");
    kickDocumentWorker(session.shop);
    return { message: "Saved. Processing continues in the background." };
  } catch (error) {
    return {
      error:
        error instanceof DocumentInputError
          ? error.message
          : "The action could not be completed.",
    };
  }
}
export default function DocumentTests() {
  const { enabled, documents } = useLoaderData<typeof loader>(),
    actionData = useActionData<typeof action>(),
    nav = useNavigation(),
    revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("document");
  const setSelectedId = (id: string) => setSearchParams(previous => { const next = new URLSearchParams(previous); next.set("document", id); return next; });
  const activeDocument = documents.find(d => d.id === selectedId) ?? documents[0];
  const pending = documents.some(
    (d) =>
      ["queued", "processing"].includes(d.status) ||
      d.questions.some((q) => ["queued", "running"].includes(q.status)),
  );
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      if (revalidator.state === "idle") revalidator.revalidate();
    }, 3000);
    return () => clearInterval(timer);
  }, [pending, revalidator]);
  const busy = nav.state !== "idle";
  return (
    <s-page heading="AgentProof"><MerchantWorkspace active="documents" title="Answers with a source." description="Upload a document, review its evidence and test the questions your buyers ask.">
        <p><Link to="/app/library-tests">Ask across reviewed documents →</Link></p>
        {!enabled && (
          <p role="status">
            Document AI is not enabled for this store. An administrator must
            configure the store allowlist and API key first.
          </p>
        )}
        {actionData && (
          <p role="status">
            {"error" in actionData ? actionData.error : actionData.message}
          </p>
        )}
      <div className="workspace-stats" aria-label="Document library summary">
        <div><strong>{documents.length}</strong><span>Saved documents</span></div>
        <div><strong>{documents.filter(d => d.sourceReviewedAt).length}</strong><span>Sources confirmed</span></div>
        <div><strong>{documents.reduce((total, d) => total + d.questions.length, 0)}</strong><span>Saved questions</span></div>
      </div>
      <div className="workspace-document-layout">
        <DocumentLibrary documents={documents} activeId={activeDocument?.id} onSelect={setSelectedId} />
        <div>
      <details className="workspace-upload-toggle" open={!documents.length}><summary>＋ Upload a PDF or image</summary>
      <WorkspacePanel className="workspace-upload" heading="Add a source to your library">
        <p>
          Upload a product sheet or policy document, check the extracted evidence, then ask buyer
          questions. These answers come from your document, separately from
          Shopify's agent answers.
        </p>
        <p>
          PDF, JPG or PNG. Select up to 5 files, with a combined size of 5 MB. Each PDF may have 5 pages. Keep up to 100 saved documents.
          Files and conversations expire after 30 days. Delete a document to
          remove its conversations immediately.
        </p>
        <p>
          AI transcription can be wrong, especially on scans. Check every model,
          value and quote against the original. This tool does not certify
          safety, compliance or suitability and does not change Shopify
          products.
        </p>
        <Form method="post" encType="multipart/form-data">
          <input type="hidden" name="intent" value="upload" />
          <label>
            Product document{" "}
            <input
              name="file"
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg"
              required
              disabled={!enabled || busy}
            />
          </label>
          <p>
            <label>
              <input type="checkbox" name="consent" value="yes" required /> I
              may use this file, it contains no customer or payment information,
              and I agree to send it to OpenAI for extraction and answer
              checking.
            </label>
          </p>
          <button disabled={!enabled || busy}>Upload files and extract</button>
        </Form>
        <p>
          Usage limits: 5 uploads and 50 questions per store per UTC day, up to
          100 questions per conversation. Tests use paid AI requests. Failed or
          interrupted requests are not automatically replayed.
        </p>
      </WorkspacePanel></details>
      {!documents.length && <div className="workspace-empty"><h2>Your first source starts here.</h2><p>Upload a PDF or image above. Once the evidence is reviewed, you can ask about any content in the document.</p></div>}
      {documents.filter(d => d.id === activeDocument?.id).map((d) => {
        const record = d.extractionJson
          ? (JSON.parse(d.extractionJson) as ExtractionRecord)
          : null;
        const skus = record ? documentModels(record.extraction) : [];
        return (
          <WorkspacePanel className="workspace-document-detail" key={d.id} heading={d.fileName}>
            <p>
              Status: {d.status}. {d.errorCode} Expires{" "}
              {new Date(d.expiresAt).toLocaleDateString()}.
            </p>
            <a
              href={`/app/document-tests/file/${d.id}`}
              target="_blank"
              rel="noreferrer"
            >
              Download original to check evidence
            </a>
            <Form method="post">
              <input type="hidden" name="intent" value="delete" />
              <input type="hidden" name="id" value={d.id} />
              <button disabled={busy}>Delete document and conversation</button>
            </Form>
            <details>
              <summary>Replace source in this conversation</summary>
              <p>
                Old answers keep their original evidence. Replacing a file
                requires a new source review and uses one upload allowance. The
                original expiry date stays the same.
              </p>
              <Form method="post" encType="multipart/form-data">
                <input type="hidden" name="intent" value="upload" />
                <input type="hidden" name="id" value={d.id} />
                <input
                  type="file"
                  name="file"
                  accept="application/pdf,image/png,image/jpeg"
                  required
                />
                <p>
                  <label>
                    <input
                      type="checkbox"
                      name="consent"
                      value="yes"
                      required
                    />{" "}
                    I may process this product document with OpenAI; it contains
                    no customer or payment information.
                  </label>
                </p>
                <button disabled={busy || pending || !enabled}>
                  Replace and extract
                </button>
              </Form>
            </details>
            {record && (
              <>
                <p>
                  Extraction:{" "}
                  {record.method === "pdf_text"
                    ? "PDF text"
                    : "AI transcription from image or scan"}
                  . Source confirmation:{" "}
                  {d.sourceReviewedAt
                    ? "Confirmed by merchant"
                    : "Review needed"}
                  .
                </p>
                {record.extraction.warnings.map((w, i) => (
                  <p key={i}>Review: {w}</p>
                ))}
                <details>
                  <summary>Page text and extracted facts</summary>
                  {record.extraction.pages.map((p) => (
                    <div key={p.page}>
                      <h3>
                        Page {p.page}
                        {!p.readable ? " (unreadable)" : ""}
                      </h3>
                      <pre style={{ whiteSpace: "pre-wrap" }}>{p.text}</pre>
                    </div>
                  ))}
                  {record.extraction.facts.map((f, i) => (
                    <p key={i}>
                      <strong>
                        {f.sku}: {f.field} = {f.value} {f.unit}
                      </strong>
                      <br />
                      Page {f.page}: “{f.quote}”
                    </p>
                  ))}
                </details>
                {!d.sourceReviewedAt && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="review" />
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="revision" value={d.revision} />
                    <p>
                      <label>
                        <input
                          type="checkbox"
                          name="verified"
                          value="yes"
                          required
                        />{" "}
                        I checked all page text, model associations and
                        extracted facts against the original. For incorrect
                        extraction I will delete and upload a clearer source.
                      </label>
                    </p>
                    <button disabled={busy || !enabled}>
                      Confirm source for testing
                    </button>
                  </Form>
                )}
                <p>Ask about any content using Whole document. The optional product list is AI-extracted and may be incomplete. If a product is missing, name it in your question. Older uploads need Replace and extract to refresh the product list.</p>
                {d.sourceReviewedAt && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="ask" />
                    <input type="hidden" name="id" value={d.id} />
                    <label>
                      Product focus (optional){" "}
                      <select name="sku" defaultValue="">
                        <option value="">Whole document, including policies</option>
                        {skus.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                    <p>
                      <label>
                        Buyer question{" "}
                        <input
                          name="question"
                          required
                          minLength={5}
                          maxLength={1000}
                          placeholder="Ask about products, specifications or policies in this document"
                          style={{ width: "80%" }}
                        />
                      </label>
                    </p>
                    <button
                      disabled={busy || pending || !enabled}
                    >
                      Ask this document
                    </button>
                  </Form>
                )}
                {d.questions.map((q) => {
                  const r = q.resultJson ? JSON.parse(q.resultJson) : null;
                  return (
                    <article
                      key={q.id}
                      className="workspace-question"
                    >
                      <h3>
                        {q.parentId ? "Retest: " : "Buyer asked: "}
                        {q.question}
                      </h3>
                      <p>
                        Source: uploaded document {d.fileName}. Not the Shopify store policy. Source version {q.sourceRevision}. Product focus:{" "}
                        {q.sku || "Whole document"}.{" "}
                        {new Date(q.createdAt).toLocaleString()}. {q.status}.
                      </p>
                      {r && (
                        <>
                          {q.parentId && (
                            <p>
                              <strong>Earlier answer:</strong>{" "}
                              {JSON.parse(
                                d.questions.find(
                                  (previous) => previous.id === q.parentId,
                                )?.resultJson ?? "{}",
                              ).answer ?? "Earlier evidence is unavailable."}
                            </p>
                          )}
                          {r.repairStatus === "verified" && <p>A first draft failed its source check. The corrected answer below passed a fresh check. The original is retained in Advanced evidence.</p>}
                          {r.verdict !== "correct" && <p role="status"><strong>Unverified draft:</strong> This answer has not passed its source check. Check the document and the explanation below before relying on it.</p>}
                          <p>
                            <strong>{r.verdict === "correct" ? "Document answer:" : "Draft document answer:"}</strong>{" "}
                            {r.answer ?? r.error}
                          </p>
                          <p>
                            <strong>Source check:</strong>{" "}
                            {r.verdict === "correct"
                              ? "Supported by reviewed document"
                              : r.verdict === "wrong"
                                ? "Incorrect"
                                : "Review needed"}
                            . {r.explanation ?? r.assessment?.reason}
                          </p>
                          {r.assessment?.expectedAnswer && (
                            <p>
                              <strong>Expected answer:</strong>{" "}
                              {r.assessment.expectedAnswer}
                            </p>
                          )}
                          {r.assessment?.suggestedFix && (
                            <p>
                              <strong>Recommended action:</strong>{" "}
                              {r.assessment.suggestedFix}
                            </p>
                          )}
                          {r.retrieval && <p>Evidence search: {r.retrieval.selectedPages.length ? `pages ${r.retrieval.selectedPages.join(", ")}` : "no matching pages"} of {r.retrieval.totalPages}. {r.retrieval.contextCharacters.toLocaleString()} source characters supplied. {r.retrieval.complete ? "All readable pages checked." : "Selected pages only; review required."}</p>}
                          {r.evidence?.map(
                            (e: { page: number; quote: string }, i: number) => (
                              <blockquote key={i}>
                                Page {e.page}: {e.quote}
                              </blockquote>
                            ),
                          )}
                          <details>
                            <summary>Advanced evidence</summary>
                            <pre style={{ whiteSpace: "pre-wrap" }}>
                              {JSON.stringify(r, null, 2)}
                            </pre>
                          </details>
                        </>
                      )}
                      {q.status === "complete" && (
                        <Form method="post">
                          <input type="hidden" name="intent" value="ask" />
                          <input type="hidden" name="id" value={d.id} />
                          <input type="hidden" name="parentId" value={q.id} />
                          <input type="hidden" name="sku" value={q.sku} />
                          <input
                            type="hidden"
                            name="question"
                            value={q.question}
                          />
                          <button disabled={busy || pending || !enabled}>
                            Test the same question again
                          </button>
                        </Form>
                      )}
                    </article>
                  );
                })}
              </>
            )}
          </WorkspacePanel>
        );
      })}
    </div></div></MerchantWorkspace></s-page>
  );
}
