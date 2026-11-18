import { z } from "zod";
import { OPENAI_EXTRACTION_MODEL } from "../../../engine/ai/openai";
import { assessmentSchema } from "./assessment";
import { ASSESSMENT_INSTRUCTIONS } from "./assessment-prompt";
import type { AssessmentProvider } from "./ai-grader.server";

const responseSchema = z.object({
  status: z.literal("completed"),
  output: z.array(
    z.object({
      type: z.string(),
      content: z
        .array(
          z.object({
            type: z.string(),
            text: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
});

export function openAiAssessmentProvider(
  apiKey: string,
  send: typeof fetch = fetch,
): AssessmentProvider {
  return async (input) => {
    if (!apiKey.trim())
      throw new Error("OpenAI policy assessment key is missing.");
    const response = await send("https://api.openai.com/v1/responses", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: OPENAI_EXTRACTION_MODEL,
        store: false,
        reasoning: { effort: "none" },
        max_output_tokens: 1200,
        instructions: ASSESSMENT_INSTRUCTIONS,
        input: JSON.stringify(input),
        text: {
          format: {
            type: "json_schema",
            name: "policy_assessment",
            strict: true,
            schema: z.toJSONSchema(assessmentSchema),
          },
        },
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      // Provider bodies may include request data. Never expose them to the UI.
      throw new Error(
        `OpenAI policy assessment failed with HTTP ${response.status}.`,
      );
    }
    const result = responseSchema.parse(await response.json());
    const content = result.output.flatMap((item) =>
      item.type === "message" ? (item.content ?? []) : [],
    );
    if (content.some((item) => item.type === "refusal"))
      throw new Error("OpenAI policy assessment declined.");
    const text = content
      .filter((item) => item.type === "output_text")
      .map((item) => item.text ?? "")
      .join("");
    return assessmentSchema.parse(JSON.parse(text));
  };
}
