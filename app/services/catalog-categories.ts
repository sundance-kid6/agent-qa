export type CategoryGroup = { id: string; path: string; count: number };
export type CategoryNode = {
  key: string;
  label: string;
  count: number;
  direct: CategoryGroup[];
  children: CategoryNode[];
};
export function categoryCode(id: string) {
  const code = id.replace(/^gid:\/\/shopify\/TaxonomyCategory\//, "");
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) ? code : null;
}
export function categoryTree(groups: CategoryGroup[]): CategoryNode[] {
  const roots: CategoryNode[] = [];
  for (const group of groups) {
    if (!categoryCode(group.id)) continue;
    const parts = group.path
      .split(" > ")
      .map((p) => p.trim())
      .filter(Boolean);
    if (!parts.length) continue;
    let nodes = roots;
    let key = "";
    for (const [index, label] of parts.entries()) {
      key = key ? `${key} > ${label}` : label;
      let node = nodes.find((n) => n.key === key);
      if (!node) {
        node = { key, label, count: 0, direct: [], children: [] };
        nodes.push(node);
      }
      node.count += group.count;
      if (index === parts.length - 1) node.direct.push(group);
      nodes = node.children;
    }
  }
  const sort = (nodes: CategoryNode[]) => {
    nodes.sort((a, b) => a.label.localeCompare(b.label));
    for (const n of nodes) sort(n.children);
  };
  sort(roots);
  return roots;
}
