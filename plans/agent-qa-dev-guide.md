# Agent QA App — Step-by-Step Development Guide (for first-time Shopify developers)

*Written November 4, 2026. Shopify's agent APIs change often, so check the linked docs before each phase.*

You've already created the app with the Shopify CLI. This guide takes you from that blank app to an App Store submission, in small steps. Each step ends with **"Done when"** so you know you can move on.

**Golden rule for beginners:** build the smallest thing that proves the idea first. Version 1 only tests *policy questions*. Checkout tests and browser tests come later.

---

## Phase 0 — Get comfortable with the template (1–2 days)

### Step 0.1: Run the app
```bash
shopify app dev
```
Press **P** to open it, install it on your dev store.

**Done when:** you see the template's home page inside your Shopify admin.

### Step 0.2: Learn the 5 files that matter
| File | What it does |
|---|---|
| `shopify.app.toml` | App config: access scopes, webhooks, API version |
| `app/shopify.server.ts` | Sets up auth, sessions, billing |
| `app/routes/app._index.tsx` | Home page. Shows how a `loader` queries Shopify with GraphQL |
| `app/routes/webhooks.*.tsx` | Webhook handlers |
| `prisma/schema.prisma` | Your database tables (starts with just `Session`) |

### Step 0.3: Turn on AI help with Shopify's docs
The React Router template is already configured for the **Shopify Dev MCP**, which lets Claude Code, Cursor, Copilot or Gemini CLI look up Shopify docs and validate GraphQL. Use it constantly; it prevents made-up API fields.

### Step 0.4: Learn the beginner traps (from the template README)
- Inside the embedded app, use `Link` from react-router or Polaris, never a plain `<a>`.
- Use the `redirect` returned by `authenticate.admin`, not React Router's own `redirect`.
- **Whenever you change scopes in `shopify.app.toml`, reinstall the app on the dev store.** If you forget, auth goes into a loop.
- Declare webhooks in `shopify.app.toml`, not in code.

**Done when:** you changed the home page text, saved, and saw it update.

---

## Phase 1 — Prove the core idea with a plain script (2–3 days)

Before touching the app, write a **standalone Node script** in a `/spike` folder. No Shopify app complexity, just: "ask a store a question, see the answer."

### Step 1.1: Call a store's policy tool
Every Shopify store answers at `https://{shop}/api/mcp`, no authentication needed. The tool is `search_shop_policies_and_faqs`.

```js
// spike/ask.mjs
const shop = process.argv[2];        // e.g. somestore.com
const question = process.argv[3];

const res = await fetch(`https://${shop}/api/mcp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "search_shop_policies_and_faqs",
      arguments: { query: question },
    },
  }),
});
console.log(JSON.stringify(await res.json(), null, 2));
```

Run it:
```bash
node spike/ask.mjs allbirds.com "Can I cancel an order after placing it, and by when?"
```

### Step 1.2: Ask 6 buyer questions to 10 real stores
Use these:
1. What is the return window for this item?
2. What does shipping cost to [city], and when will it arrive?
3. Can I cancel an order after placing it, and by when?
4. Can used or open-box items be returned?
5. Can I pick this up in store today?
6. Do you ship to [country]?

Save results to a JSON file. Read them yourself and mark each Correct / Wrong / Missing / Off-topic.

### Step 1.3: Validation (do this in parallel)
Turn 2–3 of these results into short personal reports and send them to the store owners. Count replies. This is how you find out if anyone cares *before* you build for weeks.

**Done when:** you have 60 answers saved and you've seen with your own eyes that many are empty or wrong.

**⚠️ Endpoint warning:** Shopify moved catalog and cart tools from `/api/mcp` to `/api/ucp/mcp`, and the policy tool is listed as unchanged on `/api/mcp`. But developers on Shopify's forum reported a sunset header on `/api/mcp`. Check the [migration page](https://shopify.dev/docs/apps/build/storefront-mcp) and the [Policy and FAQs tool page](https://shopify.dev/docs/agents/catalog/policy-and-faqs-tool) before you rely on it, and keep the endpoint in one config value so it's easy to change.

---

## Phase 2 — Set up a realistic dev store (1 day)

Your dev store is your test lab. Make it messy on purpose.

1. Add ~20 products with sizes/colors.
2. **Settings > Policies:** write a refund policy that says **30 days**.
3. Set **return rules** to **14 days** (a deliberate mismatch your app must catch).
4. Set shipping zones and rates, turn on delivery dates if available.
5. Add one pickup location.
6. Add a few FAQs in the new **Knowledge base** (Sales channels > Agentic), if your store has it.

**Watch out:** dev stores usually have a storefront password. It may block calls to `/api/mcp`. Test this early; if blocked, check the docs for a dev-store workaround, or use a second store without a password for testing.

**Done when:** your spike script returns answers from your own dev store.

---

## Phase 3 — Read the "truth" from Shopify Admin (3–4 days)

Now go into the app. The app needs the merchant's *real* settings so it can say whether an answer is right.

### Step 3.1: Find the right GraphQL queries
Use the **Shopify Dev MCP** or the **GraphiQL explorer** (open it from the `shopify app dev` terminal) to find queries for:
- Shop policies (refund, shipping, terms)
- Return rules / return window
- Shipping zones, rates, delivery settings
- Pickup locations
- Markets / countries you ship to

### Step 3.2: Add the access scopes
Add whatever scopes those queries need to `[access_scopes]` in `shopify.app.toml`. Ask the Dev MCP which scope each query needs rather than guessing. Then **reinstall the app**.

Keep scopes minimal. Don't request customer or order data in v1; protected customer data scopes need extra approval steps.

### Step 3.3: Save a "truth snapshot"
Write a server function `getStoreTruth(admin)` that runs the queries and returns one clean object:
```json
{
  "returnWindowDays": 14,
  "policyText": { "refund": "...", "shipping": "..." },
  "shipsTo": ["US", "CA"],
  "pickupLocations": ["Main St Store"],
  "freeShippingThreshold": 75
}
```

### Step 3.4: Add database tables
Extend `prisma/schema.prisma`:
```prisma
model Shop {
  id          String   @id @default(cuid())
  domain      String   @unique
  plan        String   @default("free")
  createdAt   DateTime @default(now())
  runs        TestRun[]
}

model TestRun {
  id         String   @id @default(cuid())
  shopId     String
  shop       Shop     @relation(fields: [shopId], references: [id])
  startedAt  DateTime @default(now())
  finishedAt DateTime?
  score      Int?
  truthJson  String    // snapshot of settings at test time
  results    QuestionResult[]
}

model QuestionResult {
  id          String  @id @default(cuid())
  runId       String
  run         TestRun @relation(fields: [runId], references: [id])
  question    String
  rawAnswer   String  // exactly what the store returned
  expected    String  // what the truth says
  verdict     String  // correct | wrong | missing | off_topic
  explanation String
  fixHint     String?
}
```
Run `npx prisma migrate dev`.

**Done when:** clicking a button on the home page saves a truth snapshot to the database.

---

## Phase 4 — Build the question runner (3–4 days)

### Step 4.1: Question templates
Start with ~15 fixed templates, filled from the truth snapshot:
- "Can I return this {productTitle} after 20 days?" (tests the 14 vs 30 day trap)
- "Do you ship to {country}?" for a country in the list and one *not* in it
- "Can I pick up at {location} today?"
- "Is shipping free over ${threshold}?"

Fixed templates are easier to debug than AI-generated questions. Add AI-generated questions in a later version.

### Step 4.2: Runner function
`runPolicyTests(shopDomain, truth)`:
1. Loop through questions.
2. Call `/api/mcp` (reuse your spike code).
3. Wait ~1 second between calls. Respect rate limits.
4. Save each raw answer.

Use the shop's **primary domain** and the **myshopify domain** as a fallback.

**Done when:** one button click runs 15 questions against your dev store and stores 15 raw answers.

---

## Phase 5 — Build the grader (3–4 days)

Use an LLM (for example the Anthropic API) to compare each answer with the truth.

### Step 5.1: Grader prompt (skeleton)
```
You grade answers an AI shopping agent received from a store.

TRUTH (the store's real settings):
{truthJson}

BUYER QUESTION:
{question}

ANSWER THE AGENT RECEIVED:
{rawAnswer}

Return JSON only:
{
  "verdict": "correct" | "wrong" | "missing" | "off_topic",
  "expected": "what a correct answer would say, from TRUTH",
  "explanation": "one sentence",
  "fixHint": "one sentence telling the merchant what to change"
}
```

### Step 5.2: Make it reliable
- Ask for JSON only, strip code fences, parse safely, retry once on bad JSON.
- Build a **test set of 50 hand-graded answers** (from Phase 1). Run the grader on them and measure agreement. Aim for 90%+ before launch.
- "Wrong but confident" is the worst verdict. Highlight it in red.

### Step 5.3: Score
Simple first: `score = round(correct / total * 100)`. Weight "wrong" worse than "missing" later.

**Done when:** a run produces a score and a verdict for every question.

---

## Phase 6 — Build the UI (4–5 days)

Use the Polaris components the template already uses. Three pages:

1. **Home / Dashboard** (`app._index.tsx`): big score, "Run test now" button, last run time, top 3 problems.
2. **Run details** (`app.runs.$id.tsx`): table of questions. Click a row to see the question, what the agent got, what it should have got, and the fix.
3. **Settings** (`app.settings.tsx`): email for alerts, test frequency, extra countries/cities to test.

Tips:
- Long runs: don't make the merchant wait on one request. Start the run, show a "Running…" state, and poll every few seconds.
- Every fix hint should link to the exact admin page where it gets fixed.

**Done when:** a non-developer friend can install it, click Run, and understand what's wrong without your help.

---

## Phase 7 — Automate: schedules, webhooks, alerts (3–4 days)

### Step 7.1: Scheduled runs
Simplest approach: a cron job (from your hosting provider) calls a protected internal endpoint every hour; that endpoint runs tests for shops that are due. Move to a real job queue later when you have many shops.

### Step 7.2: Change-triggered runs
Add webhooks in `shopify.app.toml` (topics in SCREAMING_CASE as the template requires), e.g. theme publish, product updates, and shop updates. Confirm the exact topic names in the Webhooks reference. On these events, **queue** a run for a few minutes later; don't run instantly on every product edit.

### Step 7.3: Drift detection
Compare each new truth snapshot to the last one. If return rules changed but policy text didn't (or the reverse), raise a drift alert.

### Step 7.4: Alerts
Email first (Resend, Postmark, etc.). Send only when the score drops or a new "wrong" answer appears. Slack later.

**Done when:** you edit your dev store's refund policy, and within an hour you get an email saying an answer changed.

---

## Phase 8 — Extra checks (version 1.1, after launch)

Do these **after** v1 is live. They're harder.

### 8.1 robots.txt check (easy, do first)
Fetch `/robots.txt` and flag `Disallow: /policies/`.

### 8.2 Product page check (medium)
Use Playwright to load product pages and check: option dropdowns have labels, add-to-cart button exists and has a name.

### 8.3 Non-completing checkout test (hard)
Uses the UCP checkout tools on `/api/ucp/mcp`, which **require an agent profile in every request**, and Shopify identifies server-side agents with **Web Bot Auth** keys you register.
- Create a checkout → read shipping cost, delivery estimate, pickup options → cancel.
- **Never call `complete_checkout`. Never send payment.**
- Test only on stores that installed your app.
- Check whether test checkouts trigger abandoned-checkout emails or show in analytics before turning this on for merchants.

Read first: [Checkout MCP](https://shopify.dev/docs/agents/carts-and-checkout/checkout-mcp), [Agent profile](https://shopify.dev/docs/agents/get-started/profile), [Checkout WebMCP](https://shopify.dev/docs/agents/carts-and-checkout/checkout-webmcp).

---

## Phase 9 — Get ready for the App Store (1 week)

### 9.1 Billing
Use Shopify's Billing API through the `billing` config in `app/shopify.server.ts`. Create Free / $29 / $79 / $199 plans. Gate features in loaders by plan. Test with test charges.

### 9.2 Mandatory privacy webhooks
Public apps must handle the compliance webhooks (customer data request, customer redact, shop redact). Add them to `shopify.app.toml` and make shop redact delete that shop's data.

### 9.3 Uninstall cleanup
The template already has `app/uninstalled`. Extend it to stop scheduled runs for that shop.

### 9.4 Production database and hosting
- Switch Prisma from SQLite to **Postgres** (Neon, Supabase, Railway, etc.).
- Deploy the app (Fly.io, Render, Railway, or Google Cloud Run; Shopify has a deploy guide for the template).
- Run `shopify app deploy` to push config (scopes, webhooks) to Shopify.

### 9.5 Listing and review
- Screenshots of the dashboard and a run detail page.
- A demo video (short screen recording).
- Clear description: "Tests what AI shopping agents actually hear from your store."
- Run through Shopify's app requirements checklist before submitting. First reviews often come back with fixes; that's normal.

**Done when:** the app is submitted.

---

## Phase 10 — Launch (ongoing)

1. Turn your Phase 1 spike into a **free public scanner** on your website (enter a store URL → get a score). It's your lead magnet.
2. Email stores their personal results.
3. Publish a data post: "We tested 200 Shopify stores: here's what AI agents can't find out."
4. Talk to every early user. Ask what they'd pay more for.

---

## Suggested split for 2 developers

| Weeks | Dev A (backend) | Dev B (frontend + Shopify) |
|---|---|---|
| 1 | Phase 1 spike, validation outreach | Phase 0, Phase 2 dev store |
| 2 | Phase 4 runner | Phase 3 truth reader + database |
| 3 | Phase 5 grader + test set | Phase 6 UI |
| 4 | Phase 7 scheduling + alerts | Phase 6 UI polish, Phase 9.1 billing |
| 5 | Phase 9.2–9.4 compliance + deploy | Phase 9.5 listing, screenshots, video |
| 6 | Bug fixes, submit | Free public scanner (Phase 10) |

---

## When you get stuck

- Ask the **Shopify Dev MCP** inside your AI coding tool first.
- [community.shopify.dev](https://community.shopify.dev) for API questions.
- Re-read: wrong scopes → reinstall. Weird redirects inside admin → use `authenticate.admin`'s redirect.

## Key docs

- Build an app with React Router: https://shopify.dev/docs/apps/build/build?framework=reactRouter
- Template repo: https://github.com/Shopify/shopify-app-template-react-router
- Webhooks get started: https://shopify.dev/docs/apps/build/webhooks/get-started
- Storefront MCP server (policy tool): https://shopify.dev/docs/apps/build/storefront-mcp/servers/storefront
- Storefront MCP migration: https://shopify.dev/docs/apps/build/storefront-mcp
- WebMCP tools: https://shopify.dev/docs/api/web-mcp
- Checkout WebMCP: https://shopify.dev/docs/agents/carts-and-checkout/checkout-webmcp
