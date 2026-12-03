import assert from "node:assert/strict";
import { createRequestHandler } from "react-router";

// Run after build using placeholder Shopify credentials, never production ones.
const build = await import("../build/server/index.js");
const publicOrigin = new URL(process.env.SHOPIFY_APP_URL).origin;
assert.deepEqual(build.allowedActionOrigins, [new URL(publicOrigin).host]);
const handler = createRequestHandler(build, "test");
for (const path of ["/app/catalog-review.data", "/app/catalog-review"]) {
  const submit = (origin) => handler(new Request(`http://internal-render-host${path}`, {
    method: "POST",
    headers: { origin, "content-type": "application/x-www-form-urlencoded" },
    body: "intent=engine",
  }));
  // An unauthenticated request must reach Shopify's auth gate, not fail the
  // framework origin check. No shop, session or access token is supplied.
  const trusted = await submit(publicOrigin);
  assert.ok([200, 302, 401].includes(trusted.status), `Public app origin rejected: ${trusted.status}`);
  assert.equal((await submit("https://untrusted.example")).status, 400);
}
console.log("Forwarded app actions pass the origin check; unrelated origins remain blocked.");
process.exit(0);
