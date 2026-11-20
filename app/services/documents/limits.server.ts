// Temporary, user-authorized live regression window. Expires without a redeploy.
export function documentUploadLimit(shop: string, now = new Date()) {
  return shop === "agent-qa-first-install-test.myshopify.com" &&
    now.getTime() >= Date.parse("2026-11-20T15:27:00Z") &&
    now.getTime() < Date.parse("2026-11-20T17:30:00Z")
    ? 10
    : 5;
}
