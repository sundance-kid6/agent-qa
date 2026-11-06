# Shopify Launch Plan v4: PM + 2 AI Developers

*Revised November 5, 2026 · Builds on v3 · Same goal, same 14-day build to submission*

**What's new since v3:** a clear product definition, an "AI shelf check" test that uses Shopify's own catalog, results tracking added back, product-level buyer answers, an optional free web tool for outreach, anticipated bottlenecks and complaints (section 14), and a developer change note (section 18).

## 1. The one-line plan

Build the catalog engine once and earn from it two ways. It powers a paid done-for-you service (the Sprint) that the PM sells from week 1, and it is the core of the Shopify app we submit at the end of week 2. Sprint cash covers the App Store review wait, and Sprint clients become the app's first subscribers and reviewers.

**Positioning:** Shopify built the doors for AI agents. We fill each store with what agents need to answer shoppers and recommend its products.

## 2. What the product is (plain language)

**Who uses it:** the shop owner. They install the app, pay for it, and use it inside their Shopify admin. Shoppers never see our app.

**Who it serves indirectly:** the shopper, meaning the shop owner's customer, who asks ChatGPT, Google AI or Copilot things like "a walnut coffee table under $500 that ships this week."

**What it does, in order:**

1. **Find the problems.** Scan every product and the store's policies for what AI agents can't understand: vague titles, missing details, no barcodes, unclear delivery or return rules.
2. **Fix them.** Write better versions. The owner approves each change, and the app saves it to the store, with undo.
3. **Prove it worked.** Check whether the store now shows up for shopper questions, before and after our fixes.
4. **Keep it working.** Watch for new problems and show the owner the results in visits and orders.

## 3. Why now: the August 5 shift

- On August 5, Shopify switched on WebMCP across storefronts, so AI agents can search products and build carts directly. Agent checkout with buyer approval followed in late September.
- Shopify Catalog sends eligible products from Shopify stores to ChatGPT, Copilot, Google AI Mode and Gemini by default. Owners can opt out, and some stores are silently left out because of missing policies or thin data.
- Independent audits found agents can build a checkout but often can't answer basic delivery or cancellation questions. Most agents.md files are untouched Shopify templates, and only about 18% of stores publish GTINs.
- AI-driven traffic and orders to Shopify stores each tripled year over year in Q2 2026.

**So:** agent *access* is now free and automatic. What agents *find* is thin. That gap is our product.

## 4. Feature set

### Launch version (submit at end of week 2)

1. **Readiness scan**, free on every plan, with a score per product and per store:
   - Product facts: title clarity, description completeness, category, key vertical attributes, variant consistency, alt text, duplicates.
   - Identifiers: GTIN/barcode coverage, SKU, brand/vendor.
   - Buyer answers: shipping, returns, refunds, cancellation and privacy policies, checked for presence, specific details and consistency.
   - Agent-facing defaults: is agents.md still Shopify's template?
2. **AI fixes** for titles, descriptions, category, vertical attributes (written to metafields), alt text, and policy and FAQ drafts.
3. **Never invent facts.** Missing facts such as return windows, delivery times or barcodes become questions for the owner, not guesses.
4. **Approval queue** with a before/after preview of each change, bulk apply, one-click undo and an audit log.
5. **Plans and limits** through Shopify App Pricing.

### Version 1.1 (built during the review wait, behind a feature flag)

1. **AI shelf check (main test method).**
   - The app writes typical shopper questions for the store's products.
   - A GPT model, through the API, searches **Shopify's Global Catalog** using Shopify's official agent tools (Catalog MCP / Shop MCP).
   - It records whether the store and its products appear, their rank against competitors, and how often across repeated runs, for example "shown in 6 of 10 runs, average position 3."
   - It runs before and after fixes and is shown in the free plan, so owners see the problem before paying.
   - **Bonus check:** compare fields Shopify's AI inferred about the products with the store's real data, and flag where Shopify guessed wrong.
   - **Honest label:** this searches the same catalog ChatGPT draws on, but it is not identical to what a shopper sees in the ChatGPT app. Show it as "estimated AI shelf visibility."
2. **Agent answer test.** About 20 buyer questions ("Can I return this?", "When will it arrive?") are answered from the store's catalog and policies and scored before and after. Run it only for consenting client stores, at a gentle request rate.
3. **Ongoing monitoring.** Weekly rescans, plus alerts when new products, price changes or policy edits fail the checks. This is the main reason owners keep paying.
4. **Results tracking** *(added back from the first plan)*. Visits and orders from AI tools, before and after fixes. Dev 2 must confirm which Shopify analytics data and access scopes this needs.
5. **Product-level buyer answers.** Clear answers for sizing, compatibility, care and delivery per product, written from approved facts.
6. **Exportable before/after report**, which doubles as the case-study generator.

### Optional: free "AI Shelf Check" web tool (PM decision)

- A simple public web page: enter a store and a shopper question, and see whether the store shows up in Shopify's catalog.
- It needs no App Store review, so it can go live within days of the shelf check being built.
- It serves as the PM's outreach tool and lead source and feeds installs to the main app.
- **Decision needed by day 7.** If yes, Dev 1 reuses the shelf-check code in about 1–2 days during the review wait.

### Decided: one app, not two

The shelf check stays inside the main app. A second App Store app would mean a second review queue of about a month and would split reviews across two listings. Revisit only after the main app has traction.

### Do-not-build list

- llms.txt or agents.md generators, or anything that only "enables" agent access. Shopify does this by default.
- Checkout or buy-for-me automation.
- Automating the ChatGPT consumer app to check results, which breaks OpenAI's rules.
- Bulk crawling of prospect stores.
- Blog posting, generic SEO, chatbots.

## 5. Corrections carried over (still true)

| Topic | Reality | Consequence |
| --- | --- | --- |
| App Store review | About 30-day waits reported; a resubmission goes to the back of the queue | Expect $0 app revenue for 4–6 weeks after submission. Get the submission right the first time. |
| Charging before approval | Only public App Store apps can charge merchants | Early cash comes from Sprints |
| Revenue share | 0% on the first $1M of lifetime revenue, then 15%; 2.9% processing fee | Used in the pricing math |
| AI Toolkit | Use only the consolidated `shopify` skill | Old review skill is deprecated |
| Billing | Shopify App Pricing: recurring plus usage, no one-time charges | Plans below |

## 6. The cash bridge: "Agent-Ready Catalog Sprint"

| Package | Scope | Price |
| --- | --- | --- |
| Audit | Free 1-page report: 25 products + policies, from public pages | $0 |
| Sprint S | Up to 300 products + policy rewrite | $490 |
| Sprint M | Up to 1,500 products + policies + FAQ | $990 |
| Sprint L | Up to 5,000 products + vertical attribute schema + shelf check before/after | $1,990 |

- **Outreach hook:** "Shopify opened your store to AI agents on August 5. Here's what they can't answer."
- **Delivery:** the merchant exports a CSV, the engine runs, the PM checks the output, and we return an improved CSV plus policy text ready to paste in.
- **Payment:** 50% upfront, 50% on delivery.
- **Rules:** the Sprint is consulting, and app access is never sold off-platform. Each Sprint client gets a free first month of the app. Ask for reviews only after results, and never offer incentives.

## 7. App pricing

| Plan | Price | Includes |
| --- | --- | --- |
| Free | $0 | Full scan, shelf check on a few questions (v1.1), fixes for 10 products |
| Starter | $49/mo | 500 products/mo of fixes, policy fixes |
| Growth | $149/mo | 5,000 products/mo, weekly monitoring, results tracking (v1.1) |
| Pro | $349/mo | 25,000 products/mo, full shelf check + agent answer test (v1.1) |
| Usage | Per 100 extra products | Through App Pricing usage charges |

**Math:** about 100 merchants at a ~$100 blended average gives about $10k MRR. Keep LLM cost under about $0.02 per product fixed, and cap shelf-check runs per plan.

## 8. Roles

| Person | Owns |
| --- | --- |
| **PM** | Vertical choice, outreach, selling and checking Sprints, listing (copy, screenshots, video, icon), privacy policy, support docs, reviewer instructions, plan setup, review requests, metrics, web-tool decision |
| **Dev 1: Engine** | Data ingestion, vertical schema, product and policy checks, AI pipeline with validation, golden test set, cost controls, Sprint output; v1.1 shelf check, agent answer test, web tool if approved |
| **Dev 2: App** | React Router scaffold, auth, embedded UI, approval queue, write-back, undo, policy approval flow, App Pricing, compliance webhooks; v1.1 monitoring, results tracking, shelf-check screens |

## 9. Day-by-day plan (14 days, unchanged length)

| Day | PM | Dev 1 (Engine) | Dev 2 (App) |
| --- | --- | --- | --- |
| 1 | Choose vertical; list 300 prospect stores | Data model, vertical schema, public-page reader; start seeding test stores for all five tiers | `shopify app init`, dev store, Toolkit, auth, scopes |
| 2 | Finalize Sprint offer + audit; start 30 audits/day | Product, GTIN and agents.md checks | Bulk catalog read, storage |
| 3 | Outreach; listing copy v1 | Policy checks + AI fixes with validation | Scan screen: product + store scores |
| 4 | Outreach; book calls | Golden test set (200 products + 20 policy sets) | Approval queue with previews |
| 5 | **Target: 2 Sprints sold** | CSV in/out + policy text; cost measured | Write-back, batching, retries |
| 6 | Deliver Sprint #1 | Fix accuracy issues | Undo, audit log, policy approval flow |
| 7 | Sprint #2; privacy policy; **web-tool decision** | Accuracy push to ≥95% accept-as-is | App Pricing + limits |
| 8 | **Target: 5 Sprints sold** | Engine connected to the job queue | Compliance webhooks, uninstall/reinstall |
| 9 | Deliver Sprints; collect before/after numbers | Hardening | Onboarding: install → scan in under 2 minutes |
| 10 | Demo video script; support docs | Scale tier 4 (10,000 products) | UI polish, empty and error states |
| 11 | Record video; finalize listing | `shopify` skill App Store review | Fix findings |
| 12 | Reviewer instructions | Fresh-install testing | Install, upgrade and downgrade testing |
| 13 | Final listing check | Bug fixes | Automated pre-submission checks |
| 14 | **Submit** | Freeze; start shelf check (Catalog MCP registration) | Freeze; start monitoring + results tracking |

## 10. Testing

### Is the app easy for shop owners to use?

- **Before launch:** Sprint clients try the app on a test store while we watch on a video call.
- **Targets:** install to first scan in under 2 minutes; first fix approved without help.
- **After launch:** track scan completion, fix approval, undo usage and drop-off points, and fix the worst screen first.

### Does it work for the owner's business?

- **Shelf check:** store appearance and rank in Shopify's catalog, before and after.
- **Agent answer test:** buyer questions answered correctly, before and after.
- **Results tracking:** AI-referred visits and orders over the following weeks.

### Incremental scale testing (test-driven)

We prove the app on small stores first and move up one size only when the current size passes every gate. Hosting is a VPS with 24 GB RAM and 240 GB storage; the real limits are Shopify's API rate limits and the AI provider's throughput and cost, which grow with store size.

**Test-driven rules**

- Write the tests before the feature: unit tests for every check, golden-set accuracy tests for every AI fix, integration tests against a dev store for every write-back.
- Every code change runs the full test suite; a failing test blocks the merge.
- Each size tier is a gate: no moving up until all pass criteria are met.

**Size tiers**

| Tier | Store size | Day | Pass criteria |
| --- | --- | --- | --- |
| 1 | 50 products | 5 | All checks correct; ≥95% accept-as-is on golden set; apply and undo work on every product |
| 2 | 1,000 products | 7 | Full scan + fix run with zero failed writes; first results within 2 minutes; cost per product measured |
| 3 | 5,000 products | 9 | Batches resume after a forced failure; no rate-limit errors reach the owner; memory stable |
| 4 | 10,000 products | 10 | Full run completes; time and AI cost within plan limits; progress bar accurate |
| 5 | 20,000 products | 12 | Full run completes; confirms limits for Pro plan (25,000) |

**At every tier, measure:** total run time, AI cost per product, failed or retried writes, accuracy on a sample, peak memory and CPU on the VPS.

**Test stores:** seed dev stores with realistic catalogs for each tier, including messy data (duplicate titles, empty descriptions, many variants). Start seeding on day 1, because creating 20,000 test products takes time. Shopify's variant-creation throttle only applies above 500,000 variants (then 10,000 new variants a day), so our test stores are not affected.

**If a tier fails:** fix and re-run that tier before moving up. If tier 5 isn't passed by day 13, launch with plan limits that cap stores at the largest size that passed, and lift the cap once tier 5 passes.

**Incremental API points testing**

Shopify meters API use in points per store: about 1 point to read a simple field, about 10 to update a product, and a single request may not exceed 1,000 points. The budget refills per second: 100 on Standard, 200 on Advanced, 1,000 on Plus, 2,000 on Enterprise. Most merchants are on Standard, so the app must work at 100 points a second.

| Step | Points pacing | What we check |
| --- | --- | --- |
| A | App uses at most 25% of the budget | Points cost per product read and per update, measured and logged |
| B | 50% | No throttled requests; owner never sees a rate-limit error |
| C | 80% (production setting) | Run time for each size tier at Standard-plan speed |
| D | Simulated Plus plan (1,000/s) | App detects the store's real budget and speeds up automatically |

- Run steps A–C at each size tier, moving up only when the current step passes.
- The app reads Shopify's remaining-points figure on every response and slows down before hitting the limit, never after.
- Scans and large reads use bulk operations, which don't count against the per-second budget.
- Estimate shown to owners: fixing 20,000 products on a Standard store takes roughly 30+ minutes; the progress bar must reflect this honestly.

### Internal Shopify usage dashboard (team only)

A private dashboard for our team, not part of the merchant app, showing how close each installed store is to Shopify's limits. It also shows live activity, live test results and which AI tools send customers. Server and AI-provider limits are out of scope.

**What it shows, per store**

| Metric | Green | Orange | Red |
| --- | --- | --- | --- |
| API points used per second vs the store's plan budget (100 / 200 / 1,000 / 2,000) | Under 60% | 60–85% | Over 85% |
| Throttled requests (last 24 hours) | 0 | 1–5 | More than 5 |
| Most expensive single request vs the 1,000-point cap | Under 500 | 500–800 | Over 800 |
| Bulk operations running vs Shopify's per-store concurrency limit | Under half | At half or more | At the limit |
| Product variant count vs the 500,000-variant creation throttle | Under 300,000 | 300,000–450,000 | Over 450,000 |
| App usage charges this month vs the plan's capped amount (Shopify App Pricing) | Under 70% | 70–90% | Over 90% |

**Views**

- All-stores list, sorted worst first, with a colored status per store.
- Store detail: points usage over time, throttle events, bulk job history, plan and cap.
- Alerts: a message to the team when any store turns red.

**Live activity (all stores)**

- One live list of every store using the app right now, whether 10 or 100: current activity (scanning, fixing, shelf check, test run), progress, and green/orange/red status.
- Updates in real time as jobs move forward; click any store for its detail view.

**Live test results (per store)**

- While a test runs on a store, the dashboard shows it live: size tier, points pacing step, products done, points used, throttles, and pass or fail against the tier's criteria.
- Shelf-check runs show each shopper question, whether the store appeared, and its rank, as results arrive.

**AI referral tracking (which AI sends customers)**

| What | Possible? | How |
| --- | --- | --- |
| Visits from ChatGPT, Perplexity, Copilot, Gemini | Yes | Source and referrer data on the visit (for example, ChatGPT links carry a chatgpt.com source tag) |
| Orders from AI tools | Yes | The order's recorded source and sales channel, including Shopify's AI channels |
| AI crawlers reading the store in the background | No | Shopify hosts the storefront, so we don't get raw traffic logs |

- Shown per store and across all stores, by AI tool and by week. Shop owners see their own numbers in the app (results tracking, v1.1).
- Order data requires Shopify's protected customer data access, which is reviewed more strictly. Request it before submitting the app or after approval; it can't be requested while the app is under review.

**Build timing (no change to the 14 days)**

- Launch: the app logs points cost, remaining budget, throttles and bulk-job status on every Shopify response. This logging is needed for pacing anyway.
- During the review wait: Dev 2 builds the dashboard on top of these logs. It is a separate internal site, so it can ship without touching the app under review.
- Owner: PM checks it daily after launch.

## 11. Weeks 3–8: during review and after launch

- **In the queue:** 10–15 Sprints; three case studies using shelf-check numbers; developers build v1.1 behind a flag; no deploys that affect what the reviewer sees; reply to reviewers within 24 hours.
- **Approval day:** give every Sprint client their free month; target 10+ installs in week 1.
- **Weeks 1–4 after launch:** turn on v1.1; ask for reviews after each owner's first before/after result; keep up 30 audits a day.

## 12. Cash forecast (realistic, not promised)

| Window | Sprint cash | App MRR |
| --- | --- | --- |
| Weeks 1–2 | $1–2.5k | $0 |
| Weeks 3–6 | $4–8k | $0 (in review) |
| Month 2 after launch | $3–5k | $1–3k |
| Month 3 | $2–4k | $4–7k |
| Months 4–6 | Optional | **$10–20k goal** |

## 13. Kill and pivot rules

- **Day 7:** fewer than 2 Sprints sold from about 150 audits → change the vertical or the offer.
- **Day 14:** accept-as-is rate below 90% → don't submit; spend 3 more days on accuracy.
- **Week 6:** fewer than 8 Sprints → rethink the plan.
- **Day 30 after launch:** free-to-paid conversion under 5% or churn over 10% a month → fix the value first.
- **Any Shopify release** that automates our features → review the plan within one week.

## 14. Anticipated bottlenecks and complaints

The biggest risk is AI writing wrong facts into a store; every safeguard below exists to prevent that or to make it instantly reversible.

### Developer bottlenecks

| Bottleneck | What we do |
| --- | --- |
| Launch scope is full for 14 days | Full scope ships. Start bulk jobs, billing and webhooks early, and flag any slip to the PM by day 7. |
| Large catalogs (10k+ products) hit Shopify rate limits | Bulk operations and background jobs from day 2; work in batches with progress. |
| Metafield definitions per store are fiddly | Build the full vertical attribute set; create metafield definitions automatically on install. |
| AI accuracy | The golden test set (day 4) is a release gate, not optional. |
| Unknowns in v1.1 (catalog search limits, update lag) | Verify before building (section 15). |
| The plan is long | Each developer works from their own column in section 9 plus the change note in section 18. |

### Where shop owners could get stuck

| Friction | What we do |
| --- | --- |
| Slow first scan on big stores | Scan the top 50 products first and show results within 2 minutes; finish the rest in the background. |
| Too many suggestions at once | Show the 10 highest-impact fixes first. |
| Approving fixes one by one | Bulk-approve high-confidence fixes; review only the rest. |
| Homework: missing facts like barcodes or return windows | One short form, skippable, with gentle reminders. |
| Shelf-check results vary between runs | Show averages over repeated runs, explain why results vary, never promise rankings. |

### Complaints seen in similar apps

From Shopify App Store reviews of AI description and bulk-edit apps, checked November 5, 2026:

| Complaint | Our safeguard |
| --- | --- |
| AI replaced titles with products the store doesn't carry | Never invent; facts only from store data and the owner; approval required; one-click undo |
| Paid, ran a bulk job, output was basic and low quality | Golden test set; show sample fixes before any bulk run; free plan fixes 10 products |
| A bulk run on 4,000+ products at once failed | Batches, a progress bar, resume after failure |
| App injected itself into every theme without permission | We never touch themes |

Sources: [AI Product Description–ChatGPT reviews](https://apps.shopify.com/automated-description-writing/reviews) · [AI ChatGPT Product Description reviews](https://apps.shopify.com/product-description-ai/reviews) · [Avada AI Product Description](https://apps.shopify.com/ai-product-copy) · [PC SEO: AI Product Description](https://apps.shopify.com/ai-product-description-1)

## 15. Things to verify before building v1.1

- Global Catalog / Shop MCP terms of use for automated, repeated test queries, and any rate limits.
- Whether catalog results reflect the store's updates quickly enough for before/after tests.
- Which analytics data and access scopes are needed to attribute visits and orders to AI tools.

## 16. Submission checklist

- [ ] Shopify App Pricing configured; no external billing
- [ ] Compliance webhooks implemented and verified
- [ ] GraphQL Admin API only; minimal scopes; data deleted on uninstall
- [ ] Embedded with the latest App Bridge; no reliance on third-party cookies
- [ ] No theme edits; no storefront performance impact
- [ ] Icon 1200×1200; claims we can back up (no promised rankings); contact email without the word "Shopify"
- [ ] Privacy policy, support URL, reviewer instructions
- [ ] `shopify` skill review + automated checks: zero blockers

## 17. Key sources

- Global Catalog MCP: https://shopify.dev/docs/agents/catalog/catalog-mcp
- About Catalogs: https://shopify.dev/docs/agents/catalog
- Search the Catalog guide: https://shopify.dev/docs/agents/get-started/search-catalog
- Shop MCP launch (Oct 13): https://www.hypotenuse.ai/blog/shopify-shop-mcp
- August 2026 updates (WebMCP): https://www.fudge.ai/blog/shopify-updates-august-2026/
- 122-store agent test: https://www.searchenginejournal.com/your-store-is-agent-ready-by-default-we-tested-122-shopify-stores/591767/
- AI traffic tripled: https://www.pymnts.com/news/retail/2026/ai-agents-knock-retailers-decide-how-wide-to-open-the-door/
- Revenue share: https://shopify.dev/docs/apps/launch/distribution/revenue-share
- Review wait: https://community.shopify.dev/t/app-submission-submission-delay/32609
- Distribution and billing: https://shopify.dev/docs/apps/launch/distribution
- AI Toolkit: https://shopify.dev/docs/apps/build/ai-toolkit

## 18. Change note for developers (v3 → v4)

The launch scope from v3 stands; v4 tightens it and defines version 1.1. The 14-day schedule is unchanged.

**Dev 1 (Engine)**

- Ship the full vertical attribute set at launch, with metafield definitions created automatically.
- The golden test set is a release gate.
- Scan the top 50 products first, then the rest in the background.
- Run bulk fixes in batches with progress and resume after failure.
- v1.1, main test method: the AI shelf check. Register an agent profile in Shopify's Dev Dashboard; a GPT model via the API searches Shopify's Global Catalog (Catalog MCP / Shop MCP); repeat runs and report average rank; compare Shopify-inferred fields with the store's real data. Verify terms, rate limits and update lag first.
- v1.1: product-level buyer answers (sizing, compatibility, care, delivery) from approved facts only.
- If the PM approves the free web tool on day 7: reuse the shelf-check code, 1–2 days, during the review wait.

**Dev 2 (App)**

- Scan screen shows the top 10 fixes first.
- Bulk-approve for high-confidence fixes; individual review for the rest.
- One short, skippable form for missing facts.
- Progress UI for batch runs.
- Policy fixes ship in full at launch: draft, approve, apply, undo.
- v1.1: shelf-check screens (the free plan shows a few questions), results tracking for AI visits and orders (confirm analytics data and scopes first), monitoring alerts.

**Never:** invent facts or barcodes, touch themes, automate the ChatGPT consumer app, automate checkout, or bulk-crawl prospect stores.
