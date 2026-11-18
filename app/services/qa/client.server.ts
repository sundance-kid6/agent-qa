import { z } from "zod";
// Reuse the read-only public-policy client exercised by the original experiment.
import {
  rpc,
  interpret,
  QUESTIONS,
  BASELINE_QUESTIONS,
  FORTY_QUESTIONS,
} from "../../../spike/agent-qa/client.mjs";
export { BASELINE_QUESTIONS, FORTY_QUESTIONS };
export { generateStoreQuestions } from "./questions.server";

export const questions = z
  .array(z.object({ id: z.string(), query: z.string() }))
  .parse(QUESTIONS);
export type Probe = {
  status: string;
  answer: string | null;
  raw: unknown;
  elapsedMs: number;
  rateLimited: boolean;
};
export function installedDomain(value: string) {
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(value))
    throw new Error("Use the authenticated installed Shopify domain.");
  return value;
}
export function profileURL() {
  const configured = process.env.QA_AGENT_PROFILE_URL;
  if (configured) {
    const u = new URL(configured);
    if (u.protocol !== "https:" || u.username || u.password)
      throw new Error("QA_AGENT_PROFILE_URL must be an HTTPS profile.");
    return u.toString();
  }
  if (process.env.NODE_ENV === "production") {
    // This route ships with the app. Derive it from the deployed origin rather
    // than requiring a second environment variable to repeat that origin.
    try {
      const app = new URL(process.env.SHOPIFY_APP_URL ?? "");
      if (app.protocol !== "https:" || app.username || app.password)
        throw new Error("Invalid app URL");
      return new URL("/ucp/ask-profile.json", app.origin).toString();
    } catch {
      throw new Error("Configure a hosted HTTPS app URL or QA_AGENT_PROFILE_URL for policy checks.");
    }
  }
  return "https://shopify.dev/ucp/agent-profiles/examples/draft/ask.json";
}
export async function discover(shop: string) {
  const raw = await rpc(
    installedDomain(shop),
    "tools/list",
    {},
    { profile: profileURL(), timeoutMs: 15000 },
  );
  if (JSON.stringify(raw).length > 262144)
    return {
      available: false,
      raw: { reason: "Discovery exceeded storage limit." },
    };
  const response = "response" in raw ? raw.response : null;
  const available =
    raw.transport === "ok" &&
    Array.isArray(response?.result?.tools) &&
    response.result.tools.some(
      (t: { name: string }) => t.name === "ask_business",
    );
  return { available, raw };
}
export async function ask(
  shop: string,
  query: string,
  context = { country: "US", language: "en" },
): Promise<Probe> {
  const raw = await rpc(
    installedDomain(shop),
    "tools/call",
    { query },
    { profile: profileURL(), timeoutMs: 15000, ...context },
  );
  if (JSON.stringify(raw).length > 262144)
    return {
      status: "invalid_response",
      answer: null,
      raw: { reason: "Response exceeded the storage limit." },
      elapsedMs: raw.elapsedMs ?? 0,
      rateLimited: "httpStatus" in raw && raw.httpStatus === 429,
    };
  const parsed = interpret(raw);
  return {
    ...parsed,
    raw,
    elapsedMs: raw.elapsedMs ?? 0,
    rateLimited: "httpStatus" in raw && raw.httpStatus === 429,
  };
}
export const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
