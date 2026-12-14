import type { Config } from "@react-router/dev/config";

// Render terminates HTTPS before forwarding to the Node server. Trust only the
// configured public app host when the forwarded request URL has another origin.
const appUrl = process.env.SHOPIFY_APP_URL;
export default {
  ssr: true,
  allowedActionOrigins: appUrl ? [new URL(appUrl).host] : [],
} satisfies Config;
