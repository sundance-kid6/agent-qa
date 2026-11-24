import db from "../../db.server";

export interface RelevantPage {
  page: number;
  text: string;
  score: number;
}

export interface SearchDocumentOptions {
  sku?: string;
  limit?: number;
}

/**
 * Searches a document's extracted pages for content relevant to the given query.
 * Uses PostgreSQL full-text search (tsvector + plainto_tsquery + ts_rank_cd)
 * with SKU-fact relevance boosting, and falls back to all readable pages if no
 * specific keywords match.
 */
export async function searchDocumentPages(
  shop: string,
  documentId: string,
  query: string,
  options: SearchDocumentOptions = {},
): Promise<RelevantPage[]> {
  const limit = options.limit ?? 3;
  const trimmed = query.trim();

  // If query is empty, return top pages in order
  if (!trimmed) {
    const pages = await db.qADocumentPage.findMany({
      where: { shop, documentId, readable: true },
      orderBy: { page: "asc" },
      take: limit,
      select: { page: true, text: true },
    });
    return pages.map((p) => ({ page: p.page, text: p.text, score: 1.0 }));
  }

  // 1. Identify pages where the selected SKU has extracted facts (for ranking boost)
  let skuBoostPages = new Set<number>();
  if (options.sku) {
    const skuFacts = await db.qADocumentFact.findMany({
      where: { shop, documentId, sku: options.sku },
      select: { page: true },
    });
    skuBoostPages = new Set(skuFacts.map((f) => f.page));
  }

  // 2. Query PostgreSQL full-text search
  let matchedPages: Array<{ page: number; text: string; rank: number }> = [];
  try {
    matchedPages = await db.$queryRaw<
      Array<{ page: number; text: string; rank: number }>
    >`
      SELECT "page", "text",
             ts_rank_cd(to_tsvector('english', "text"), plainto_tsquery('english', ${trimmed})) AS "rank"
      FROM "QADocumentPage"
      WHERE "shop" = ${shop}
        AND "documentId" = ${documentId}
        AND "readable" = true
        AND to_tsvector('english', "text") @@ plainto_tsquery('english', ${trimmed})
      ORDER BY "rank" DESC
      LIMIT ${limit * 2};
    `;
  } catch (error) {
    // If query contains special characters that plainto_tsquery fails on or DB is in transitional state,
    // gracefully fall back to ILIKE substring search
    const tokens = trimmed.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
    if (tokens.length > 0) {
      const allPages = await db.qADocumentPage.findMany({
        where: { shop, documentId, readable: true },
        select: { page: true, text: true },
      });
      matchedPages = allPages
        .map((p) => {
          const lower = p.text.toLowerCase();
          const hits = tokens.filter((t) => lower.includes(t)).length;
          return { page: p.page, text: p.text, rank: hits / tokens.length };
        })
        .filter((p) => p.rank > 0);
    }
  }

  // 3. Fallback: if FTS found 0 matches, check simple keyword substring / return all readable pages
  if (matchedPages.length === 0) {
    const fallbackPages = await db.qADocumentPage.findMany({
      where: { shop, documentId, readable: true },
      orderBy: { page: "asc" },
      select: { page: true, text: true },
    });

    if (fallbackPages.length === 0) {
      return [];
    }

    // Try token matching on fallback pages
    const tokens = trimmed.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
    const scoredFallback = fallbackPages.map((p) => {
      const lower = p.text.toLowerCase();
      const hits = tokens.filter((t) => lower.includes(t)).length;
      let score = hits > 0 ? hits / tokens.length : 0.1;
      if (skuBoostPages.has(p.page)) {
        score += 0.5;
      }
      return { page: p.page, text: p.text, score };
    });

    // If some matched tokens or SKU, sort by score; otherwise keep physical page order
    const hasAnyHit = scoredFallback.some((p) => p.score > 0.1);
    if (hasAnyHit) {
      scoredFallback.sort((a, b) => b.score - a.score);
    }
    return scoredFallback.slice(0, limit);
  }

  // 4. Combine FTS rank with SKU boost
  const scored = matchedPages.map((p) => {
    let score = Number(p.rank) || 0.1;
    if (skuBoostPages.has(p.page)) {
      score += 0.5;
    }
    return {
      page: p.page,
      text: p.text,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
