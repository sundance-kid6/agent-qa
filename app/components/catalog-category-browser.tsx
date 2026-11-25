import { Form, Link } from "react-router";
import type { CategoryNode } from "../services/catalog-categories";
import { categoryCode } from "../services/catalog-categories";
export function CatalogCategoryBrowser({
  tree,
  checkedAt,
  hasMore,
  search,
  params,
}: {
  tree: CategoryNode[];
  checkedAt: string | Date | null;
  hasMore: boolean;
  search: string;
  params: URLSearchParams;
}) {
  const href = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete("after");
    next.delete("category");
    next.set("categoryId", categoryCode(id)!);
    return `?${next}`;
  };
  const nodes = (items: CategoryNode[]) => (
    <ul>
      {items.map((node) => (
        <li key={node.key}>
          {node.children.length ? (
            <details>
              <summary>
                {node.label} <span>{node.count.toLocaleString()}</span>
              </summary>
              {node.direct.map((group) => (
                <Link key={group.id} to={href(group.id)}>
                  View products assigned here ({group.count})
                </Link>
              ))}
              {nodes(node.children)}
            </details>
          ) : (
            <>
              {node.direct.map((group) => (
                <Link key={group.id} to={href(group.id)}>
                  {node.label} <span>{group.count.toLocaleString()}</span>
                </Link>
              ))}
            </>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <section
      className="line-sheet-category-browser"
      aria-label="Browse category hierarchy"
    >
      <div>
        <h2>Explore categories</h2>
        <p>
          {checkedAt
            ? `From your catalog check on ${new Date(checkedAt).toLocaleDateString()}. Counts reflect that check.`
            : "Run a whole-catalog check to build this view from your Shopify category assignments."}{" "}
          <Link to="/app/catalog-scan">Refresh catalog check</Link>
        </p>
      </div>
      {checkedAt && (
        <Form method="get">
          {[...params.entries()]
            .filter(([key]) => !["after", "categorySearch"].includes(key))
            .map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
          <label htmlFor="category-directory-search">Find a category</label>
          <input
            id="category-directory-search"
            name="categorySearch"
            type="search"
            defaultValue={search}
            maxLength={80}
            placeholder="Refrigeration, tables, TVs…"
          />
          <button className="line-sheet-button" type="submit">
            Find category
          </button>
        </Form>
      )}
      <nav aria-label="Shopify category tree">{nodes(tree)}</nav>
      {checkedAt && !tree.length && (
        <p>
          {search
            ? "No assigned categories match this search."
            : "No Shopify category assignments were found. You can still browse by product type below."}
        </p>
      )}
      {hasMore && (
        <p>
          Showing the first 1,000 matching categories. Narrow the category
          search to find the others.
        </p>
      )}
    </section>
  );
}
