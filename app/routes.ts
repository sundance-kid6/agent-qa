import { index, route, type RouteConfig } from "@react-router/dev/routes";

// Explicit routes avoid the filesystem glob dependency and keep auth routes visible in review.
export default [
  index("routes/_index/route.tsx"),
  route("internal/qa/worker", "routes/internal.qa.worker.ts"),
  route("ucp/ask-profile.json", "routes/ucp.ask-profile.ts"),
  route("webhooks/compliance", "routes/webhooks.compliance.tsx"),
  route("webhooks/qa/change", "routes/webhooks.qa.change.tsx"),
  route("auth/login", "routes/auth.login/route.tsx"),
  route("auth/*", "routes/auth.$.tsx"),
  route("app", "routes/app.tsx", [
    index("routes/app._index.tsx"),
    route("agent-qa", "routes/app.agent-qa.tsx"),
    route("refund-policy-review", "routes/app.refund-policy-review.tsx"),
    route("catalog-scan", "routes/app.catalog-scan.tsx"),
    route("catalog-search", "routes/app.catalog-search.tsx"),
    route("document-tests", "routes/app.document-tests.tsx"),
    route("library-tests", "routes/app.library-tests.tsx"),
    route("document-tests/file/:id", "routes/app.document-file.ts"),
    route("catalog-review", "routes/app.catalog-review.tsx"),
  ]),
  route("webhooks/app/uninstalled", "routes/webhooks.app.uninstalled.tsx"),
  route("webhooks/app/scopes_update", "routes/webhooks.app.scopes_update.tsx"),
] satisfies RouteConfig;
