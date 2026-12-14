import { shopAllowedForAi } from "../beta-access";
import {
  GeminiFlashProvider,
  GEMINI_31_FLASH_LITE,
  type ExtractionProvider,
} from "../../../engine/ai/adapter";
import { runAiFixPipeline } from "../../../engine/ai/pipeline";
import { OpenAiExtractionProvider } from "../../../engine/ai/openai";
import type { EngineProduct } from "../../../engine/data/product";
import {
  CATALOG_AI_PRODUCT_LIMIT,
  engineReviewFields,
  type EngineReviewField,
} from "./contract";
import {
  buildSuggestionsForFields,
  sourceFingerprint,
  type SourceProduct,
} from "./engine";

const fields = Object.keys(engineReviewFields) as EngineReviewField[];

export function catalogAiEnabled(shop: string) {
  if (!shopAllowedForAi(shop, process.env.CATALOG_AI_SHOP)) return false;
  if (process.env.CATALOG_AI_PROVIDER === "openai")
    return Boolean(process.env.OPENAI_API_KEY?.trim());
  if (process.env.CATALOG_AI_PROVIDER && process.env.CATALOG_AI_PROVIDER !== "gemini")
    return false;
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function catalogAiProvider(shop: string): ExtractionProvider | undefined {
  if (!catalogAiEnabled(shop)) return;
  if (process.env.CATALOG_AI_PROVIDER === "openai")
    return new OpenAiExtractionProvider();
  return new GeminiFlashProvider({
      modelName: GEMINI_31_FLASH_LITE,
      evidenceFields: fields.map((field) => engineReviewFields[field].key),
  });
}

export async function verifyAiDrafts(
  products: SourceProduct[],
  provider: ExtractionProvider,
  stillOwnsRun: () => Promise<boolean>,
) {
  const quotesByTarget = new Map<string, string>();
  const usage = {
    attempted: 0,
    completed: 0,
    estimatedCostUsd: 0,
    failed: false,
    overBudget: false,
  };
  for (const source of products) {
    if (usage.attempted === CATALOG_AI_PRODUCT_LIMIT || !(await stillOwnsRun()))
      break;
    if (
      !source.description || source.description.length > 12_000 ||
      (provider.name === "OpenAI" && source.description.length > 2_000) ||
      source.moreVariants || source.variants.length !== 1
    )
      continue;
    const candidates = buildSuggestionsForFields([source], fields).proposals.filter(
      (p) => p.eligible && p.evidence.source === "store_description",
    );
    if (!candidates.length) continue;

    const [variant] = source.variants;
    const product: EngineProduct = {
      id: source.id,
      handle: "",
      title: source.title,
      descriptionHtml: source.description,
      productType: null,
      vendor: null,
      attributes: {},
      images: [],
      variants: [{
        id: variant.id,
        title: variant.title,
        sku: null,
        barcode: null,
        price: null,
        inventoryQuantity: null,
      }],
      status: "ACTIVE",
      updatedAt: source.updatedAt,
      source: "graphql",
    };
    usage.attempted++;
    try {
      const result = await runAiFixPipeline(product, {
        provider,
        snapshotHash: sourceFingerprint(source),
        precomputedFindings: [],
      });
      usage.completed++;
      usage.estimatedCostUsd += result.tokenUsage.estimatedCostUsd;
      if (!result.tokenUsage.withinBudget) {
        usage.overBudget = true;
        break;
      }
      for (const proposal of result.suggestions) {
        const quote = proposal.evidence.quote;
        // The engine's corpus check alone does not prove a number belongs to
        // this field. Require independent agreement on value, owner and quote.
        const match = candidates.find((p) =>
          proposal.namespace === p.namespace && proposal.key === p.key &&
          proposal.variantId === p.variantId &&
          proposal.proposedValue === p.proposedValue &&
          proposal.evidence.source === "description" &&
          source.description.includes(quote) && quote.includes(p.evidence.quote),
        );
        // The approval path requires the exact verified excerpt for electrical
        // ratings, so keep the catalog check's quote for those fields.
        if (match) {
          const evidence = match.field === "amperage" || match.field === "wattage"
            ? match.evidence.quote
            : quote;
          quotesByTarget.set(`${source.id}/${match.key}`, evidence);
        }
      }
    } catch {
      // Keep the scan useful and avoid further provider calls after a failure.
      usage.failed = true;
      break;
    }
  }
  return {
    ...usage,
    quotesByTarget,
    estimatedCostUsd: Number(usage.estimatedCostUsd.toFixed(6)),
  };
}
