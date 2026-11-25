/** Explicit shop approval for a small private beta. Never accepts wildcards. */
export function approvedBetaShop(shop: string, configured: string | undefined): boolean {
  if (!configured?.trim()) return false;
  const shops = configured.split(",").map(value => value.trim());
  if (shops.length > 10 || shops.some(value => !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(value))) return false;
  return shops.includes(shop);
}
