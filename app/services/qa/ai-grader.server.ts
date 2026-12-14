import { shopAllowedForAi } from "../beta-access";
import { ASSESSMENT_INSTRUCTIONS } from "./assessment-prompt";
import { openAiAssessmentProvider } from "./openai-assessment.server";
import { deliveryAssessmentBlock } from "./delivery-settings";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { GEMINI_31_FLASH_LITE } from "../../../engine/ai/adapter";
import type { ReturnsTruth } from "../returns-truth.server";
import { compareReturns } from "../returns-compare";
import type { Grade } from "./grader";
import { resolveCategory } from "./grader";
import {
  assessmentSources,
  validateAssessment,
  type AssessmentSource,
} from "./assessment";
export type AssessmentInput = {
  question: string;
  answer: string;
  sources: AssessmentSource[];
};
export type AssessmentProvider = (input: AssessmentInput) => Promise<unknown>;
export type RunAiBudget = {
  calls: number;
  stopped: boolean;
  inputCharacters: number;
};
export const newAiBudget = (): RunAiBudget => ({
  calls: 0,
  stopped: false,
  inputCharacters: 0,
});
export function qaAiEnabled(shop: string): boolean {
  if (
    process.env.QA_AI_ENABLED !== "1" ||
    !shopAllowedForAi(shop, process.env.QA_AI_SHOP)
  )
    return false;
  const provider = process.env.QA_AI_PROVIDER ?? "gemini";
  if (provider === "openai") return Boolean(process.env.OPENAI_API_KEY?.trim());
  if (provider === "gemini") return Boolean(process.env.GEMINI_API_KEY?.trim());
  return false;
}
export function configuredQaProvider(
  shop: string,
): AssessmentProvider | undefined {
  if (!qaAiEnabled(shop)) return;
  if (process.env.QA_AI_PROVIDER === "openai")
    return openAiAssessmentProvider(process.env.OPENAI_API_KEY!.trim());
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return async (input) => {
    const response = await ai.models.generateContent({
      model: GEMINI_31_FLASH_LITE,
      contents: JSON.stringify(input),
      config: {
        temperature: 0,
        maxOutputTokens: 900,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        httpOptions: { timeout: 20000, retryOptions: { attempts: 1 } },
        abortSignal: AbortSignal.timeout(20000),
        systemInstruction: ASSESSMENT_INSTRUCTIONS,
      },
    });
    return JSON.parse(response.text ?? "{}");
  };
}
export async function assessWithAi(
  question: string,
  idOrTopic: string,
  answer: string | null,
  transport: string,
  truth: ReturnsTruth,
  fallback: Grade,
  budget: RunAiBudget,
  provider?: AssessmentProvider,
): Promise<
  Grade & {
    expectedAnswer?: string;
    suggestedFix?: string;
    assessmentMethod?: string;
    confidence?: number;
  }
> {
  const topic = resolveCategory(idOrTopic);
  if (
    !answer ||
    transport !== "answered_unverified" ||
    fallback.verdict === "source_conflict"
  )
    return fallback;
  if (
    (topic === "returns" || topic === "used-items") &&
    compareReturns(truth, "").status === "source_conflict"
  )
    return {
      ...fallback,
      verdict: "source_conflict",
      explanation:
        "The written policy and default return rules disagree. Resolve both sources before grading.",
    };
  if (fallback.verdict === "wrong")
    return { ...fallback, assessmentMethod: "bounded_rules" };
  if (["shipping", "pickup", "international"].includes(topic)) {
    const blocked = deliveryAssessmentBlock(
      topic,
      question,
      answer,
      truth.delivery,
    );
    if (blocked)
      return {
        ...fallback,
        verdict:
          fallback.verdict === "truth_unavailable"
            ? "truth_unavailable"
            : "needs_review",
        explanation: blocked,
        assessmentMethod: "review_required_delivery_context",
      };
  }
  const sources = assessmentSources(truth, topic);
  if (!sources.length)
    return {
      ...fallback,
      verdict: "truth_unavailable",
      explanation: "No relevant captured store evidence supports a comparison.",
    };
  if (!provider || budget.stopped || budget.calls >= 15)
    return { ...fallback, assessmentMethod: "bounded_rules" };
  const input = { question, answer, sources };
  const chars = JSON.stringify(input).length;
  if (chars > 16000 || budget.inputCharacters + chars > 100000)
    return { ...fallback, assessmentMethod: "review_required_input_limit" };
  budget.calls++;
  budget.inputCharacters += chars;
  try {
    const a = validateAssessment(await provider(input), sources);
    return {
      ...fallback,
      verdict: a.verdict,
      explanation: a.reason,
      evidence: a.evidence.map((e) => ({
        source: sources.find((s) => s.id === e.sourceId)!.source,
        quote: e.quote,
      })),
      scope:
        "AI assessment of captured policy evidence. Confidence and quotes do not guarantee correctness; merchant review is available.",
      expectedAnswer: a.expectedAnswer,
      suggestedFix: a.suggestedFix,
      assessmentMethod: "ai_with_source_validation",
      confidence: a.confidence,
    };
  } catch {
    budget.stopped = true;
    return {
      ...fallback,
      assessmentMethod: "review_required_ai_unavailable",
      explanation:
        fallback.explanation +
        " AI assessment was unavailable or did not meet evidence checks; no AI pass is claimed.",
    };
  }
}
