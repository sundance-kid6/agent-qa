const MYSHOPIFY_DOMAIN_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/** Explicit shop approval for a small private beta. Never accepts wildcards. */
export function approvedBetaShop(shop: string, configured: string | undefined): boolean {
  if (!configured?.trim()) return false;
  const shops = configured.split(",").map(value => value.trim());
  if (shops.length > 10 || shops.some(value => !MYSHOPIFY_DOMAIN_RE.test(value))) return false;
  return shops.includes(shop);
}

/**
 * Allows any authenticated `.myshopify.com` store (including Shopify App Store
 * reviewers) when `QA_AI_ALLOW_ALL_SHOPS=1`; otherwise enforces the explicit
 * allowlist in `approvedBetaShop`.
 */
export function shopAllowedForAi(
  shop: string,
  configuredAllowlist: string | undefined,
  openAccessFlag: string | undefined = process.env.QA_AI_ALLOW_ALL_SHOPS,
): boolean {
  if (!MYSHOPIFY_DOMAIN_RE.test(shop)) return false;
  if (openAccessFlag === "1") return true;
  return approvedBetaShop(shop, configuredAllowlist);
}
