# OpenAI policy grading

The catalog extraction provider and policy grading provider are separate settings. This change adds OpenAI to policy grading; adding an OpenAI key alone does not select it.

## Render activation for the authorized development store

After merging and deploying this change, set:

```dotenv
QA_AI_ENABLED=1
QA_AI_PROVIDER=openai
QA_AI_SHOP=agent-qa-first-install-test.myshopify.com
OPENAI_API_KEY=<a new key entered directly in Render, never Git or chat>
```

Use a replacement for any key previously pasted into chat. The operator must enter the key directly in Render's secret environment settings. Do not put it in this document, a PR, screenshot or message. The assistant does not have access to edit Max's Render service.

Save the environment and redeploy the existing service. Leave SHOPIFY_APP_URL, Shopify credentials, scopes and DATABASE_URL unchanged. Catalog extraction settings are unchanged. Gemini remains the backward-compatible default for deployments that do not choose a provider. An explicit OpenAI selection with a missing key disables policy AI instead of silently charging another provider.

The provider uses the existing project's OpenAI model, `gpt-5.6-terra`, and the Responses API with strict structured output, no response storage, a 20-second timeout and 1,200 output tokens maximum. Existing per-execution limits remain 15 calls, 16,000 characters per input and 100,000 total input characters. Evidence quotes and confidence are independently checked by the existing validator; provider failure or unsupported evidence stops subsequent AI calls for the run. No score is invented.

## Live verification

1. Start a new custom question about who pays change-of-mind return shipping.
2. Confirm the saved run summary says `aiAssessment.provider: openai`, with one actual call. Verify the answer, source quote and verdict together.
3. Then run the 15-question suite once. Check actual answers, graded count, evidence coverage and whether the AI stopped.
4. The score remains correct / graded * 100. Review-required or unavailable-source answers are excluded and disclosed through coverage. Human review is kept separate.

A single successful question is not proof that the whole suite passed. The prior Gemini full run was unscored after its first failed assessment. Those historical results are retained. This change does not repair missing shipping/pickup permissions or claim GPT's full-run accuracy before a hosted test.

## Validation

All 370 automated tests, engine/app type checks and the production build passed. Provider tests use synthetic requests and do not spend API credits. Live OpenAI verification remains pending deployment and secret configuration.

API format reference: https://developers.openai.com/api/docs/guides/structured-outputs
