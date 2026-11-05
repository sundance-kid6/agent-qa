# Shopify App Plan: Agent QA — "Can an AI agent actually sell from this store?"

*Researched November 4, 2026. Figures come from the sources linked at the end; verify anything critical before you commit.*

---

## 1. The value proposition

A Shopify app that **acts like a real AI shopper** against the merchant's own store on a schedule, asks the questions real buyers ask, runs safe test checkouts, **compares every answer against the merchant's real settings**, and alerts them when an agent would get a wrong, empty, or missing answer.

Static "readiness checkers" look at *what the store declares*. This app tests *what an agent actually gets back*.

---

## 2. Why now (the trend)

- AI shopping is now a real channel on Shopify. Stores sell inside ChatGPT, Microsoft Copilot, Google AI Mode and Gemini, managed from Shopify Admin.
- Shopify turned on WebMCP agent tools for every Liquid storefront on **August 5, 2026**, and for checkout (including Shop Pay) on **September 28, 2026**. Merchants did nothing to get this, and there's no documented opt-out.
- The **Fall '26 Edition** (October 28, 2026) went further: shop.md, Shop Pay inside personal agents (Meta Muse, Claude Duet, Instinct), Checkout in Google AI Mode/Gemini, and a new **Knowledge base** page (Sales channels > Agentic) where merchants approve the facts agents get.
- Black Friday / Cyber Monday is weeks away. Merchants care about anything that silently loses sales right now.

---

## 3. The gap (with evidence)

The best evidence is a Search Engine Journal audit (Bill Hunt, Oct 14, 2026) of **122 top Shopify stores**. Key findings, paraphrased:

**What works (Shopify's part):**
- Checkout creation through the agent endpoint worked on 74 of 74 live tests, with clean status and error codes.

**What breaks (the merchant's part):**

| Buyer question asked to the store's own policy tool | Usable answer |
|---|---|
| What's the return window for this item? | 70 of 88 stores |
| _What does shipping cost to Boston, and when will it arrive?_ | **0 of 88** |
| Can I cancel after ordering, and by when? | **2 of 88** |
| Can open-box / used items be returned? | **5 of 88** |

Other findings:
- **Zero of 122** stores passed all nine checks needed for an agent to complete a purchase decision.
- No store returned a delivery estimate through any agent path.
- Every store with a UCP fulfillment declaration listed shipping only, including stores that clearly offer pickup. The agent gets a confident, wrong answer.
- Two stores answered a cancellation question with their shipping FAQ. Wrong-but-confident is worse than empty.
- 51 of 122 stores block `/policies/` in robots.txt because of an old theme template.
- About two-thirds of size/option dropdowns on product pages had no label, so a browser agent can't tell size from color.
- The author's core warning: _stores *look* agent-ready by default, and **many readiness checkers will score them well**, but they fail as soon as a buyer asks a real question._

**A second, sneaky gap — data drift:**
- Shopify says its auto-generated return policy text does **not** automatically include the structured return rules a merchant sets. So the policy page can say 30 days while the return rules say 14, and the agent quotes the text.
- Any theme update, app install, policy edit or product re-import can break things again. Re-importing products changes variant IDs, so agents holding old IDs fail.

**Why this costs money:** agents that can't answer "when will it arrive" or "can I cancel" get cautious and recommend a store that can answer. The merchant never sees those lost sales in analytics.

---

## 4. Competition (what already exists)

| Who | What they do | What they don't do |
|---|---|---|
| **AgenticRadar AI** (Shopify app) | Audits catalog fields, checks UCP and catalog MCP, publishes agents.md/llms.txt, JSON-LD, policy checklist | Doesn't advertise asking buyer-style questions and grading answers against real settings, or ongoing regression alerts |
| **GEO, AEO & UCP — AI Optimizer** (Shopify app) | Readiness audit, rewrites descriptions and UCP metafields, GTIN scanner. Pay per AI fix | Content optimization, not behavioral testing |
| **GEO / AI visibility apps** (Visibly AI, BrandEcho, Kwik GEO, Octolift, FoundGPT, etc.) | Track whether ChatGPT/Gemini *mention* the store; fix content | About being recommended, not whether the purchase decision can be completed |
| **Apify actors / free checkers / open-source (UCP Guardian)** | One-off readiness scans | Not Shopify-embedded, no merchant ground truth, no monitoring. One Apify actor showed 1 monthly active user |
| **Shopify itself** | Knowledge base for agent facts; checkout tools | Shows the merchant what they *published*, not whether agents *retrieve the right answer* |

**Your position:** the only app that answers "did the agent get the *correct* answer?" by testing live and checking against the merchant's own admin settings, then keeps checking every day.

_**Biggest threat:** Shopify keeps closing gaps natively (the Knowledge base is a sign). So build the part Shopify is least likely to build: independent testing, grading, drift detection and alerts. A platform rarely ships a tool that reports its own failures._

---

## 5. The product (MVP)

### Core loop
1. **Read the truth.** On install, pull ground truth from the Admin API: return rules, cancellation settings, shipping zones/rates, delivery-date settings, pickup locations, policies, markets.
2. **Ask like a buyer.** Call the store's own MCP endpoint (`/api/mcp`, tool `search_shop_policies_and_faqs`) with 20–40 buyer-style questions, generated per store from its products, markets and settings ("Can I return this jacket if I've worn it?", "Will it arrive before Dec 20 to Chicago?").
3. **Test checkout safely.** Run a non-completing checkout through UCP: create, read back (shipping cost, delivery estimate, pickup options), cancel. **Never call complete_checkout, never send payment.**
4. **Test the browser path.** Headless browser on product pages: are WebMCP tools registered, are option selectors labeled, is add-to-cart present?
5. **Grade.** An LLM grader compares each answer to the ground truth: Correct / Wrong / Missing / Off-topic. Wrong-but-confident is flagged highest.
6. **Fix list.** Plain-English fixes with deep links: "Set return rules in Settings > Policies", "Add this FAQ to your Knowledge base", "Remove the old robots.txt.liquid rule", "Label your size selector".
7. **Monitor.** Daily re-run plus a trigger on theme publish, product import, and policy/setting changes. Alert by email/Slack when a score drops.

### Screens
- **Agent Score** (0–100) with the "9 decision checks" breakdown.
- **Conversation replay:** the exact question, what the agent got, what it *should* have got.
- **Drift alerts:** "Your policy page says 30 days; your return rules say 14."
- **History:** score over time, tied to what changed (theme v12 published, 400 products re-imported).

### Out of scope for v1
- Auto-writing content (Shopify's Knowledge base and the GEO apps cover it; you can add one-click "push FAQ to Knowledge base" later if an API exists).
- Tracking whether ChatGPT *recommends* the store (crowded).

---

## 6. Why it's hard to copy (your moat)

- Generating good buyer questions per store and grading answers reliably against messy real settings (markets, zones, per-product return overrides, final-sale items).
- Running safe checkouts at scale without side effects, within rate limits, using Web Bot Auth (Shopify identifies server-side agents with WBA keys you register).
- Keeping up with a fast-moving spec: UCP versions, WebMCP (still an experimental standard), Shopify changes every Edition.
- A growing dataset of "what breaks after which change" across many stores. That powers better fix advice and benchmarks over time.

---

## 7. Tech stack (suggested)

- **Shopify app:** React Router app template, Polaris, App Bridge, Admin GraphQL API, Shopify Billing API. Webhooks for themes/publish, products/create/update, shop/update.
- **Test runner:** separate worker service (Node or Python) with a job queue. MCP/UCP JSON-RPC client. Playwright for browser checks and WebMCP.
- **Grader:** LLM with structured output, prompted with the ground-truth facts. Keep a human-reviewed test set to measure grader accuracy.
- **Data:** Postgres for runs, answers, scores. Store raw responses for replay.

Check before building:
- Current Checkout MCP / UCP and WebMCP docs on shopify.dev, especially rate limits and Web Bot Auth registration.
- Whether test checkouts show up in merchant analytics or abandoned-checkout flows (you don't want to trigger their recovery emails).
- Shopify App Store rules for apps that send automated traffic to the merchant's own storefront.
- Whether the new Knowledge base has a read/write API.

---

## 8. Pricing and the $10K/month math

| Plan | Price | For |
|---|---|---|
| Free | $0 | One-time scan, top 5 issues. This is your acquisition engine |
| Starter | $29/mo | Weekly tests, 20 questions, email alerts |
| Growth | $79/mo | Daily tests, 40 questions, change-triggered runs, Slack, history |
| Plus | $199/mo | Multi-market, custom question sets, pickup/B2B checks, report export |

**Target mix for ~$10K MRR:** 150 Starter + 50 Growth + 8 Plus ≈ $4,350 + $3,950 + $1,592 ≈ **$9,900/mo**, around 210 paying stores.

Check Shopify's current revenue-share terms for app developers and factor them in.

---

## 9. Validation before you code (2 weeks)

1. **Run the audit by hand on 30 stores** using the public `/api/mcp` endpoint and a non-completing checkout (the SEJ article shows the exact curl call). Note what breaks.
2. **Send each merchant their personal report** ("an AI agent asked your store 'when will it arrive?' and got nothing back"). Count replies.
3. **Ask 10 merchants** two questions: are you seeing orders from AI channels yet, and would you pay $29–79/month to know agents get correct answers?
4. **Go / no-go:** if 5+ merchants say yes or ask for the report again, build.

Good first targets: mid-size stores ($1M–$20M/yr) with multiple markets, pickup locations, or complex return rules. They have the most to break and the budget to care.

---

## 10. Build timeline (2-person dev team)

| Week | Deliverable |
|---|---|
| 1–2 | Validation (section 9). Dev store, app scaffold, Admin API ground-truth reader |
| 3–4 | MCP policy-question runner, LLM grader, first score |
| 5 | Non-completing UCP checkout test (cost, delivery estimate, pickup) |
| 6 | Browser/WebMCP and product-page label checks, robots.txt check |
| 7 | Dashboard, conversation replay, fix list |
| 8 | Scheduling, webhooks, alerts, billing. Submit to App Store |
| 9+ | Free-scan landing page, outreach with personal reports, content ("We tested 500 stores…") |

---

## 11. Go-to-market

- **Free public scanner** on your site: enter a store URL, get a score. Captures leads and builds your dataset.
- **Data content:** publish "We tested X Shopify stores" reports. The SEJ piece shows this angle gets attention.
- **Agencies:** a white-label report for Shopify Plus agencies preparing clients for agentic commerce.
- **App Store listing keywords:** agent ready, AI checkout test, UCP, agents.md, AI shopping.

---

## 12. Risks

| Risk | Mitigation |
|---|---|
| Shopify fixes the gaps natively | Stay the independent tester and monitor; follow every Edition and adapt checks |
| AI-channel revenue too small for merchants to care yet | Validate first; also sell the human side (labels, policy accuracy help regular shoppers too) |
| Readiness apps add live testing | Move fast; win on grading accuracy, drift detection and alerts |
| Test checkouts cause side effects | Never complete; cancel every checkout; test on a dev store first; confirm with Shopify docs |
| WebMCP spec changes | Isolate browser checks in one module |
| LLM grader errors | Human-reviewed test set; show the evidence so merchants can judge |

---

## Sources

- Search Engine Journal, "Your Store Is 'Agent-Ready' By Default, We Tested 122 Shopify Stores" (Oct 14, 2026): https://www.searchenginejournal.com/your-store-is-agent-ready-by-default-we-tested-122-shopify-stores/591767/
- Shopify Dev, Checkout WebMCP docs: https://shopify.dev/docs/agents/carts-and-checkout/checkout-webmcp
- TechCrunch, Shopify opens checkout to browser-based AI agents (Sep 28, 2026): https://techcrunch.com/2026/09/28/shopify-opens-checkout-to-browser-based-ai-agents/
- Shopify, Fall '26 Edition for developers: https://www.shopify.com/news/fall-26-edition-developer
- Coalition Technologies, Fall '26 rundown (Knowledge base): https://coalitiontechnologies.com/blog/shopify-editions-fall-26
- Identixweb, Fall '26 updates: https://www.identixweb.com/shopify-editions-fall/
- Craftshift, store policies for AI agents (return rules vs policy text): https://craftshift.com/?p=24074
- Shopify, agentic commerce stats: https://www.shopify.com/blog/agentic-commerce
- AgenticRadar AI: https://apps.shopify.com/agenticradar-ai
- GEO, AEO & UCP — AI Optimizer: https://apps.shopify.com/geo-aeo-ucp-agentic-ready
- Apify Agentic Commerce Readiness Audit: https://apify.com/reliable_tools/agentic-commerce-readiness-audit
- DEV Community, Shopify agents.md and llms.txt testing: https://dev.to/abhaygawade/shopify-agentsmd-and-llmstxt-what-we-found-testing-real-stores-okb
