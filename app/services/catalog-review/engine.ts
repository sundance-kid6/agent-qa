import { createHash } from "node:crypto";
import {
  engineReviewFields,
  fields,
  type EngineReviewField,
  type SpecField,
} from "./contract";
export { fields, type SpecField } from "./contract";
export type ExistingFields = Partial<
  Record<EngineReviewField, { value: string; type: string } | null>
>;
export type SourceProduct = {
  id: string;
  title: string;
  description: string;
  updatedAt: string;
  metafields: ExistingFields;
  variants: {
    id: string;
    title: string;
    selectedOptions: { name: string; value: string }[];
    metafields: ExistingFields;
  }[];
  moreVariants: boolean;
};
export type Evidence = {
  source: "store_description" | "variant_option" | "merchant";
  field: string;
  quote: string;
};
export type Suggestion<Field extends EngineReviewField = SpecField> = {
  productId: string;
  productTitle: string;
  variantId: string | null;
  variantTitle: string | null;
  field: Field;
  namespace: "agent_ready";
  key: string;
  type: string;
  expectedBefore: string | null;
  proposedValue: string;
  evidence: Evidence;
  snapshotHash: string;
  eligible: boolean;
  reason: string;
};
export type Unresolved<Field extends EngineReviewField = SpecField> = {
  productId: string;
  title: string;
  field: Field;
  reason: string;
};
export function sourceFingerprint(source: SourceProduct) {
  // Keep existing source hashes compatible. Individual review checks the two
  // extra metafield baselines directly against the exact Shopify target.
  const snapshot = JSON.stringify(source, (key, value) => {
    if (key !== "metafields") return value;
    const { amperage, wattage, ...original } = value as ExistingFields;
    return original;
  });
  return createHash("sha256").update(snapshot).digest("hex");
}
export function validateMerchantValue(field: EngineReviewField, value: string) {
  const v = value.trim();
  if (
    !/^\d+(?:\.\d+)?$/.test(v) ||
    !Number.isFinite(Number(v)) ||
    Number(v) <= 0 ||
    Number(v) > 10000000
  )
    throw new Error(
      "Enter a positive numeric specification, without units or guesses.",
    );
  if (field === "phase" && !["1", "3"].includes(v))
    throw new Error("Electrical phase must be 1 or 3.");
  return String(Number(v));
}
function extractElectrical(
  field: "amperage" | "wattage",
  text: string,
  namedOption: boolean,
) {
  const unit = field === "amperage" ? "(?:amps?|amperes?|A)" : "(?:watts?|W)";
  const numberWithUnit = `(\\d+(?:\\.\\d+)?)\\s*${unit}`;
  const labels =
    field === "amperage"
      ? "(?:amperage|rated current|operating current)"
      : "(?:wattage|input power|rated power)";
  const matches = namedOption
    ? [...text.matchAll(new RegExp(`^\\s*${numberWithUnit}\\s*$`, "gi"))]
    : [
        ...text.matchAll(
          new RegExp(
            `(?:^|[;\\n]|\\.(?!\\d))\\s*(${labels}\\s*[:=]\\s*${numberWithUnit})(?=\\s*(?:[;\\n]|\\.(?!\\d)|$))`,
            "gi",
          ),
        ),
      ];
  if (matches.length !== 1) return null;
  if (
    !namedOption &&
    [...text.matchAll(new RegExp(`\\b${labels}\\s*[:=]`, "gi"))].length !== 1
  )
    return null;
  const [quote, value] = namedOption
    ? [matches[0][0].trim(), matches[0][1]]
    : [matches[0][1], matches[0][2]];
  try {
    return { value: validateMerchantValue(field, value), quote };
  } catch {
    return null;
  }
}
function extract(
  field: EngineReviewField,
  text: string,
  namedOption = false,
): { value: string; quote: string } | null {
  if (field === "amperage" || field === "wattage")
    return extractElectrical(field, text, namedOption);
  // Deliberately bounded recognition. Ranges, alternatives and negated values require a human.
  const pattern =
    field === "voltage"
      ? /(?<![\d.,/–—-])(\d+(?:\.\d+)?)\s*V(?:olts?)?\b/gi
      : field === "phase"
        ? /\b([13])\s*[- ]?\s*(?:phase|ph)\b/gi
        : /(?<![\d.,/–—-])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*BTU\s*\/\s*(?:hr|h|hour)\b/gi;
  const matches = [...text.matchAll(pattern)];
  if (!matches.length) return null;
  const found: { value: string; quote: string }[] = [];
  for (const match of matches) {
    const at = match.index ?? 0;
    const prefix = text.slice(Math.max(0, at - 40), at);
    if (
      /(?:not|no|without|unsupported|incompatible|except)\b[^.!?;]*$/i.test(
        prefix,
      ) ||
      /[/–—-]\s*$|\d\s+(?:or|to|through|and)\s*$/i.test(prefix)
    )
      return null;
    try {
      found.push({
        value: validateMerchantValue(field, match[1].replaceAll(",", "")),
        quote: match[0],
      });
    } catch {
      return null;
    }
  }
  return new Set(found.map((x) => x.value)).size === 1 ? found[0] : null;
}
export function buildSuggestions(products: SourceProduct[]) {
  return buildSuggestionsForFields(
    products,
    Object.keys(fields) as SpecField[],
  );
}
export function buildSuggestionsForFields<Field extends EngineReviewField>(
  products: SourceProduct[],
  requestedFields: readonly Field[],
) {
  const proposals: Suggestion<Field>[] = [];
  const unresolved: Unresolved<Field>[] = [];
  for (const product of products) {
    const snapshotHash = sourceFingerprint(product);
    for (const field of requestedFields) {
      const definition = engineReviewFields[field];
      const targets: {
        variantId: string | null;
        variantTitle: string | null;
        current: ExistingFields;
        fact: { value: string; quote: string } | null;
        evidence: Evidence;
      }[] = [];
      const optionNames = {
        voltage: ["voltage", "volts"],
        phase: ["phase", "electrical phase"],
        btu: ["btu", "btu/hr", "heat output"],
        amperage: ["amperage", "amps", "rated current", "operating current"],
        wattage: ["wattage", "watts", "input power", "rated power"],
      }[field];
      const hasVariantOption = product.variants.some((v) =>
        v.selectedOptions.some((o) =>
          optionNames.includes(o.name.toLowerCase().trim()),
        ),
      );
      if (
        product.variants.length === 1 &&
        !product.moreVariants &&
        !hasVariantOption
      ) {
        const fact = extract(field, product.description);
        targets.push({
          variantId: null,
          variantTitle: null,
          current: product.metafields,
          fact,
          evidence: {
            source: "store_description",
            field: "description",
            quote: fact?.quote ?? "",
          },
        });
      } else {
        for (const variant of product.variants) {
          const matchingOptions = variant.selectedOptions.filter((o) =>
            optionNames.includes(o.name.toLowerCase().trim()),
          );
          const [option] = matchingOptions;
          if (
            !option ||
            ((field === "amperage" || field === "wattage") &&
              matchingOptions.length !== 1)
          )
            continue;
          let fact: { value: string; quote: string } | null = null;
          try {
            const withUnit =
              field === "voltage"
                ? `${option.value} V`
                : field === "phase"
                  ? `${option.value} phase`
                  : field === "amperage"
                    ? `${option.value} A`
                    : field === "wattage"
                      ? `${option.value} W`
                      : `${option.value} BTU/hr`;
            fact = extract(field, option.value, true);
            if (
              !fact &&
              (field !== "btu" || option.name.toLowerCase().trim() === "btu/hr")
            )
              fact = extract(field, withUnit, true);
            const shared =
              product.variants.length === 1
                ? extract(field, product.description)
                : null;
            if (shared && fact && shared.value !== fact.value) fact = null;
          } catch {
            /* Unknown option values remain unresolved. */
          }
          targets.push({
            variantId: variant.id,
            variantTitle: variant.title,
            current: variant.metafields,
            fact,
            evidence: {
              source: "variant_option",
              field: `variants/${variant.id}/selectedOptions/${option.name}`,
              quote: option.value,
            },
          });
        }
      }
      let supported = 0;
      for (const target of targets) {
        if (!target.fact) continue;
        supported++;
        const existing = target.current[field];
        if (
          existing?.value === target.fact.value &&
          existing.type === definition.type
        )
          continue;
        const eligible = !existing || existing.type === definition.type;
        proposals.push({
          productId: product.id,
          productTitle: product.title,
          variantId: target.variantId,
          variantTitle: target.variantTitle,
          field,
          namespace: "agent_ready",
          key: definition.key,
          type: definition.type,
          expectedBefore: existing?.value ?? null,
          proposedValue: target.fact.value,
          evidence: target.evidence,
          snapshotHash,
          eligible,
          reason: eligible
            ? "Exact value found in the identified store field. Merchant review is required."
            : "Existing metafield type differs. Resolve the definition before approval.",
        });
      }
      if (
        !supported ||
        (hasVariantOption && supported < product.variants.length)
      )
        unresolved.push({
          productId: product.id,
          title: product.title,
          field,
          reason: product.moreVariants
            ? "The variant list is incomplete; no shared specification was inferred."
            : "No single unambiguous value linked to this product or variant was found. Skip or supply a verified value later.",
        });
    }
  }
  return { proposals, unresolved };
}
