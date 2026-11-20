import { z } from "zod";
import { DocumentInputError } from "./contract";

const messages = {
  ai_auth: "The AI service rejected the app credentials. Ask the app administrator to check the AI configuration.",
  ai_rate_limit: "The AI service reached a usage or rate limit. Ask the app administrator to check its allowance before uploading again.",
  ai_request: "The AI service rejected the extraction request. Ask the app administrator to check the request configuration.",
  ai_unavailable: "The AI service could not complete extraction. Please try again later.",
  ai_timeout: "AI extraction timed out. The file size may be valid. Please try again later or use a smaller excerpt.",
  ai_incomplete: "The AI response was incomplete. No extracted facts were accepted. Try a shorter excerpt.",
  ai_refusal: "The AI service declined to extract this document. No extracted facts were accepted.",
  ai_format: "The AI response did not match the required format. No extracted facts were accepted.",
  pdf_read: "The PDF reader could not read this file. Check whether it is password protected or damaged, or export it as a new PDF.",
  source_validation: "Extracted facts could not be verified against the document text. No facts were accepted. The file may still be within the size and page limits.",
  document_limit: "The document exceeds a text or page limit. Upload a shorter excerpt.",
  processing_failed: "Document processing failed. Ask the app administrator to check the diagnostic code before uploading again.",
} as const;
export type DocumentFailureCode = keyof typeof messages;

export class DocumentProcessingError extends Error {
  constructor(public readonly code: DocumentFailureCode, public readonly httpStatus?: number) {
    super(messages[code]);
    this.name = "DocumentProcessingError";
  }
}

// Never pass provider bodies, original exception messages, document text or keys to the UI/log.
export function documentFailure(error: unknown) {
  let code: DocumentFailureCode = "processing_failed";
  let httpStatus: number | undefined;
  let message: string | undefined;
  if (error instanceof DocumentProcessingError) {
    code = error.code;
    httpStatus = error.httpStatus;
  } else if (error instanceof z.ZodError || error instanceof SyntaxError) {
    code = "ai_format";
  } else if (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)) {
    code = "ai_timeout";
  } else if (error instanceof DocumentInputError) {
    const limits = [
      "Choose a PDF with at most 5 pages.",
      "A page contains too much text. Upload a shorter excerpt.",
      "Upload a shorter document excerpt.",
      "Document text exceeds the review limit.",
    ];
    if (limits.includes(error.message)) {
      code = "document_limit";
      message = error.message;
    } else {
      code = "source_validation";
    }
  }
  return { code, message: message ?? messages[code], ...(httpStatus === undefined ? {} : { httpStatus }) };
}
