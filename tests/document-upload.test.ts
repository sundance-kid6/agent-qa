import { test } from "node:test";
import assert from "node:assert/strict";
import { boundedDocumentForm } from "../app/services/documents/upload.server";
test("bounded HTTP multipart parser accepts files and standard form actions", async () => {
  const f = new FormData();
  f.set("intent", "upload");
  f.set(
    "file",
    new File(["%PDF-1.4"], "spec.pdf", { type: "application/pdf" }),
  );
  const parsed = await boundedDocumentForm(
    new Request("http://localhost/test", { method: "POST", body: f }),
  );
  assert.equal(parsed.get("intent"), "upload");
  assert.equal((parsed.get("file") as File).name, "spec.pdf");
  const plain = await boundedDocumentForm(
    new Request("http://localhost/test", {
      method: "POST",
      body: new URLSearchParams({ intent: "delete", id: "x" }),
    }),
  );
  assert.equal(plain.get("id"), "x");
});
test("oversize declared and streamed HTTP bodies stop before multipart parsing", async () => {
  await assert.rejects(
    boundedDocumentForm(
      new Request("http://localhost/test", {
        method: "POST",
        body: "x",
        headers: { "Content-Length": String(6 * 1024 * 1024) },
      }),
    ),
    /5 MB/,
  );
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(6 * 1024 * 1024));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(
    boundedDocumentForm(
      new Request("http://localhost/test", {
        method: "POST",
        body,
        duplex: "half",
      } as RequestInit),
    ),
    /5 MB/,
  );
  assert.equal(cancelled, true);
});
