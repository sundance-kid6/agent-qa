// Bounded numeric selection for the local prototype. No question IDs, expected
// answers, product handles, vendor names or example-specific values are embedded.
const units = {
  mm: 0.1,
  cm: 1,
  m: 100,
  in: 2.54,
  inch: 2.54,
  inches: 2.54,
  ft: 30.48,
  foot: 30.48,
  feet: 30.48,
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const money = (s) =>
  /^\d+(?:\.\d{1,2})?$/.test(String(s)) ? Math.round(Number(s) * 100) : null;
const equal = (a, b) => Math.abs(a - b) < 1e-7;
function lengthValue(s) {
  const m = String(s)
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in|feet|foot|ft)$/i);
  return m ? Number(m[1]) * units[m[2].toLowerCase()] : null;
}
function priceOK(value, c) {
  return c.op === "lt"
    ? value < c.value
    : c.op === "lte"
      ? value <= c.value
      : c.op === "gt"
        ? value > c.value
        : value >= c.value;
}
function review(reason, parsed) {
  return {
    requiresReview: true,
    parsed,
    answer: {
      status: "insufficient_evidence",
      matches: [],
      explanation: reason,
    },
  };
}
export function selectByNumericConstraints(question, products) {
  let rest = question.toLowerCase();
  const prices = [],
    lengths = [];
  let unsupported = null;
  const pricePattern =
    /(?:(?:priced|costing|price)\s+)?(below|under|less than|at most|no more than|up to|above|over|greater than|at least|more than)\s*([$€£]?)(-?\d+(?:\.\d+)?)/gi;
  rest = rest.replace(
    pricePattern,
    (whole, comparison, currency, amount, offset, text) => {
      // A number followed by a length unit is not automatically a price.
      if (
        /^\s*(?:mm|cm|m|inches|inch|in|feet|foot|ft)\b/i.test(
          text.slice(offset + whole.length),
        )
      )
        return whole;
      const value = money(amount);
      if (currency)
        unsupported =
          "The source currency is not established; explicit-currency constraints need review.";
      if (value === null)
        unsupported = "Invalid or unsupported monetary precision.";
      const op = /^(at most|no more than|up to)$/.test(comparison)
        ? "lte"
        : /^(at least)$/.test(comparison)
          ? "gte"
          : /^(above|over|greater than|more than)$/.test(comparison)
            ? "gt"
            : "lt";
      prices.push({ op, value, original: whole });
      return " ";
    },
  );
  rest = rest.replace(
    /(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in|feet|foot|ft)\b\s*(?:long|in length)\b/gi,
    (whole, amount, unit) => {
      lengths.push({
        cm: Number(amount) * units[unit.toLowerCase()],
        original: whole,
      });
      return " ";
    },
  );
  if (!prices.length && !lengths.length) return null;
  const vendors = [
    ...new Set(products.map((p) => p.vendor).filter(Boolean)),
  ].sort((a, b) => b.length - a.length);
  const matchedVendors = [];
  for (const v of vendors) {
    const pattern = new RegExp(
      "(?<![a-z0-9])" + escape(v.toLowerCase()) + "(?![a-z0-9])",
      "g",
    );
    if (pattern.test(rest)) {
      matchedVendors.push(v);
      rest = rest.replace(pattern, " ");
    }
  }
  if (matchedVendors.length > 1)
    unsupported = "Multiple vendor choices require an explicit interpretation.";
  const types = [
    ...new Set(
      products.map((p) => p.productType?.toLowerCase()).filter(Boolean),
    ),
  ];
  const matchedTypes = [];
  for (const t of types) {
    const pattern = new RegExp("\\b" + escape(t) + "s?\\b", "g");
    if (pattern.test(rest)) {
      matchedTypes.push(t);
      rest = rest.replace(pattern, " ");
    }
  }
  if (matchedTypes.length > 1)
    unsupported = "Multiple product types require an explicit interpretation.";
  rest = rest
    .replace(
      /\b(which|show|me|find|please|all|the|a|an|are|is|listed|as|and|from|products|product)\b/g,
      " ",
    )
    .replace(/[?.,!\s]+/g, " ")
    .trim();
  const parsed = {
    prices,
    lengths,
    vendor: matchedVendors[0] ?? null,
    unhandledText: rest,
  };
  if (unsupported || rest)
    return review(
      unsupported ??
        "Additional query conditions are not supported by this bounded numeric checker: " +
          rest,
      parsed,
    );
  let unknown = 0;
  const matches = [];
  for (const p of products) {
    if (matchedTypes.length && p.productType?.toLowerCase() !== matchedTypes[0])
      continue;
    if (parsed.vendor && p.vendor.toLowerCase() !== parsed.vendor.toLowerCase())
      continue;
    const validPrices = p.variants.map((v, index) => ({
      v,
      index,
      cents: money(v.price),
    }));
    const qualifying = validPrices.filter(
      (x) => x.cents !== null && prices.every((c) => priceOK(x.cents, c)),
    );
    if (prices.length && !qualifying.length) {
      if (validPrices.some((x) => x.cents === null)) unknown++;
      continue;
    }
    let lengthEvidence = [];
    if (lengths.length) {
      const facts = Object.entries(p.metafields ?? {})
        .filter(([key]) => /\blength\b/i.test(key.replaceAll("_", " ")))
        .map(([key, value]) => ({ key, value, cm: lengthValue(value) }));
      if (
        !facts.length ||
        facts.some((f) => f.cm === null) ||
        facts.some((f) => !equal(f.cm, facts[0].cm))
      ) {
        unknown++;
        continue;
      }
      if (!lengths.every((l) => equal(l.cm, facts[0].cm))) continue;
      lengthEvidence = facts.map((f) => ({
        field: "metafields." + f.key,
        value: String(f.value),
      }));
    }
    const eligible = prices.length ? qualifying : validPrices;
    const evidence = [];
    if (prices.length)
      evidence.push({
        field: "variants." + qualifying[0].index + ".price",
        value: String(qualifying[0].v.price),
      });
    evidence.push(...lengthEvidence);
    if (parsed.vendor) evidence.push({ field: "vendor", value: p.vendor });
    matches.push({
      handle: p.handle,
      variantOptions:
        eligible.length === 1 ? (eligible[0]?.v.options ?? {}) : {},
      evidence,
    });
  }
  return {
    requiresReview: false,
    parsed,
    unknownProductCount: unknown,
    answer: {
      status: matches.length
        ? "matched"
        : unknown
          ? "insufficient_evidence"
          : "no_matches",
      matches,
      explanation: matches.length
        ? "Selected all products with source-supported values satisfying every parsed numeric/vendor constraint. Unspecified facts were not inferred."
        : unknown
          ? "Some required source facts are missing or conflicting; no supported match was established."
          : "No products in this fixed sample satisfy the parsed constraints.",
    },
  };
}
