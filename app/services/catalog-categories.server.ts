import db from "../db.server";
import { CATALOG_COVERAGE_TRIGGER } from "./catalog-coverage/contract";
import { categoryTree } from "./catalog-categories";
export async function readCatalogCategories(shop: string, search = "") {
  const run = await db.qARun.findFirst({
    where: { shop, trigger: CATALOG_COVERAGE_TRIGGER, status: "complete" },
    orderBy: { createdAt: "desc" },
    select: { id: true, finishedAt: true, summaryJson: true },
  });
  let complete=false;
  try { complete=!!run && JSON.parse(run.summaryJson ?? "{}").categoryMetadataComplete===true; } catch { /* Legacy malformed summaries require a fresh check. */ }
  if (!run || !complete)
    return { tree: [], checkedAt: null, hasMore: false };
  const rows = await db.qACatalogCoverageResult.groupBy({
    by: ["categoryId", "categoryPath"],
    where: {
      shop,
      runId: run.id,
      categoryId: { not: null },
      categoryPath: { not: null },
      ...(search.trim()
        ? {
            categorySearch: {
              contains: search.trim().toLowerCase().slice(0, 80),
            },
          }
        : {}),
    },
    orderBy: [{ categoryPath: "asc" }, { categoryId: "asc" }],
    take: 1001,
    _count: { _all: true },
  });
  return {
    tree: categoryTree(
      rows
        .slice(0, 1000)
        .map((r) => ({
          id: r.categoryId!,
          path: r.categoryPath!,
          count: r._count._all,
        })),
    ),
    checkedAt: run.finishedAt,
    hasMore: rows.length > 1000,
  };
}
