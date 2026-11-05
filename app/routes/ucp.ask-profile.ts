export const loader = () =>
  Response.json(
    {
      ucp: {
        version: "draft",
        services: {
          "dev.ucp.common": [
            {
              version: "draft",
              spec: "https://ucp.dev/draft/specification/overview/",
              transport: "mcp",
              schema: "https://ucp.dev/draft/services/common/mcp.openrpc.json",
            },
          ],
        },
        capabilities: { "dev.ucp.common.ask": [{ version: "draft" }] },
        payment_handlers: {},
      },
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
