export const DELIVERY_READ_SCOPES = [
  "read_shipping",
  "read_locations",
] as const;
export interface DeliveryScopeApi {
  query(): Promise<{
    granted: string[];
    required: string[];
    optional: string[];
  }>;
  request(scopes: string[]): Promise<void>;
}
/** Only a merchant-submitted action may call this. Never invoked by a loader. */
export async function requestDeliveryReadAccess(api: DeliveryScopeApi) {
  const details = await api.query();
  const granted = (scope: string) =>
    details.granted.includes(scope) ||
    details.granted.includes(scope.replace("read_", "write_"));
  const missing = DELIVERY_READ_SCOPES.filter((s) => !granted(s));
  if (!missing.length)
    return {
      ready: true,
      message:
        "Read access is available. Run a new test to capture the current settings.",
    };
  if (missing.some((s) => !details.optional.includes(s)))
    return {
      ready: false,
      message:
        "The app owner must first release the shipping and location reads as optional scopes in Shopify. Existing access has not changed.",
    };
  await api.request([...missing]);
  return {
    ready: true,
    message:
      "Return to the app and run a new test to check granted settings access. Shopify controls permission approval.",
  };
}
