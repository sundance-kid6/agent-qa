import { DocumentInputError, MAX_DOCUMENT_BYTES } from "./contract";
export async function boundedDocumentForm(request: Request) {
  const limit = MAX_DOCUMENT_BYTES + 65536;
  if (Number(request.headers.get("Content-Length")) > limit)
    throw new DocumentInputError("Choose a file no larger than 5 MB.");
  const reader = request.body?.getReader();
  if (!reader) throw new DocumentInputError("Upload is empty.");
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.length;
      if (size > limit)
        throw new DocumentInputError("Choose a file no larger than 5 MB.");
      parts.push(r.value);
    }
  } finally {
    await reader.cancel();
  }
  return new Response(Buffer.concat(parts), {
    headers: { "Content-Type": request.headers.get("Content-Type") ?? "" },
  }).formData();
}
