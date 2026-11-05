export function requireLocalPreview(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV === "production" || env.DEV2_PREVIEW !== "1") {
    throw new Response("Not found", { status: 404 });
  }
}
