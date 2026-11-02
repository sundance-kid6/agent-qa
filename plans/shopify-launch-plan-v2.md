# Shopify Launch Plan v2: PM + 2 AI Developers, Cash Flowing from Week 2

*Revised October 29, 2026 · Same goal, same timeline, cash arrives sooner*

---

## 0. The one-line plan

**Build the catalog engine once and earn from it two ways.** It powers a paid done-for-you service the PM sells starting in week 1, and it is the core of the Shopify app we submit at the end of week 2. Service cash covers the App Store review wait. Service clients become the app's first subscribers and reviewers.

---

## 1. What changed from the previous plan, and why

| Topic | Previous plan said | Verified reality (Oct 2026) | Change |
|---|---|---|---|
| App Store review | "~1 week" or "treat as variable" | Shopify staff said in March the wait was ~30 days. Developers report 3–6+ weeks, and **a resubmission goes to the back of the queue**. | Plan for **zero app revenue for ~4–6 weeks after submission**, and add a service bridge (section 3). Get the submission right the first time. |
| Charging before approval | Not addressed | Custom-distribution apps **can't use the Billing API**, and only public App Store apps can charge merchants. | The app can't earn until it's approved, so early cash has to come from a separate service. |
| Revenue share | "100% of first $1M *annual*" | **Lifetime**, not annual: 0% share on the first $1M of lifetime gross app revenue, then 15%. A **2.9% processing fee** applies to all billing. | Corrected below. |
| AI Toolkit skill | My earlier file said to use `/shopify-app-store-review` | **Deprecated.** All skills were merged into a single `shopify` skill, which also covers App Store requirement review. | Install only the `shopify` skill. |
| Billing method | Billing API | Shopify App Pricing handles plans, approvals, metering and invoicing, and supports recurring, usage and combined plans. It **does not** support one-time charges. | Use App Pricing (recurring plus usage). |
| Team | 3 generic builders | 1 PM (all non-code work) + 2 AI developers | Roles split in section 5. |
| MVP scope | Included the prompt-visibility tracker | Too much for 2 developers in 2 weeks | Tracker moves to v1.1, built during the review window. |

---

## 2. Product (unchanged in substance, tighter scope)

**An agent-ready catalog app for one vertical:** scan → prioritized problems → AI fixes → preview of each change → merchant approves → write back to Shopify → undo → rescan.

**Why this:** Agentic Storefronts now sends Shopify catalogs to ChatGPT, Copilot, Google AI Mode and Gemini by default, so catalog quality affects whether AI agents find and recommend a store's products. Most competing GEO apps have zero reviews. We win on depth of fixes and a vertical focus, not on how many features we have.

### MVP (submit at end of week 2)
1. Install, then a free scan that gives each product a readiness score with plain-language reasons.
2. AI fixes for title, description, product category, key vertical attributes (written to metafields), and alt text.
3. Approval queue with a preview of each change → bulk apply → **one-click undo** → audit log.
4. Plan limits enforced through Shopify App Pricing.
5. Compliance webhooks, minimal access scopes, embedded with App Bridge, and no changes to the storefront theme.

### v1.1 (built during the review wait, shipped after approval)
- Weekly rescans and alerts when new products fail checks.
- Prompt-visibility tracker (buyer questions checked across 2 AI engines, with caps per plan).
- Before/after report that can be exported (this doubles as the case-study generator).

**Do not deploy during review.** Build v1.1 behind a feature flag and turn it on after approval.

---

## 3. The cash bridge: "Agent-Ready Catalog Sprint" (service)

The PM sells this from **day 2**. The developers' week-1 engine delivers it.

| Package | Scope | Price |
|---|---|---|
| Audit | Free 1-page readiness report on 25 products, generated from the store's public pages | $0 (this is the lead magnet) |
| Sprint S | Up to 300 products fixed and reviewed | $490 |
| Sprint M | Up to 1,500 products | $990 |
| Sprint L | Up to 5,000 products, plus an attribute schema for the vertical | $1,990 |

**Delivery without app approval:**
1. The merchant exports their product CSV, or we read their public product pages.
2. The engine runs and the PM spot-checks the output.
3. We return an improved CSV, which the merchant imports with Shopify's own importer, or with Matrixify if they need metafields.
4. For larger clients, a single-store custom-distribution install is fine. We never charge through it.

**Payment:** 50% upfront by invoice, 50% on delivery.

**Policy line to respect:** this service is consulting. **App access is never sold off-platform.** Once the public app is live, all recurring software revenue goes through Shopify App Pricing. Each Sprint client gets a **free first month** of the app when it launches, converting to a paid plan after that.

**Why this matters:**
- Cash arrives in weeks 2–6, while the app earns $0.
- Every Sprint gives us real before/after data, design-partner feedback, and a merchant who is ready to install on launch day.
- These are the warmest possible source of genuine reviews. Ask once the merchant sees results, and never offer incentives for reviews.

---

## 4. Pricing (app)

| Plan | Price | Limits |
|---|---|---|
| Free | $0 | Full scan + fix 10 products |
| Starter | $49/mo | 500 products/mo of fixes |
| Growth | $149/mo | 5,000 products/mo, weekly rescans (v1.1) |
| Pro | $349/mo | 25,000 products/mo, visibility tracker (v1.1) |
| Usage | Per 100 extra products fixed | Through App Pricing usage charges |

**Math:**
- About 100 merchants at a ~$100 blended average gives ~$10k MRR.
- Revenue share is 0% until $1M lifetime revenue, minus the 2.9% processing fee and applicable taxes.
- **LLM cost guardrail:** AI cost per product fixed must stay under about $0.02. Dev 1 owns this metric.

---

## 5. Roles

| Person | Owns |
|---|---|
| **PM** | Choosing the vertical, outreach, selling Sprints, quality-checking Sprint output, the app listing (copy, screenshots, demo video, icon 1200×1200), privacy policy, support docs, reviewer instructions, plan setup in the Partner Dashboard, the review-request process, and all metrics |
| **Dev 1: Engine** | Data ingestion (bulk operations plus CSV), vertical schema, AI pipeline with validation, golden test set, cost controls, CSV output for Sprints |
| **Dev 2: App** | React Router scaffold, auth, embedded UI with Polaris and App Bridge, approval queue, write-back mutations, undo, App Pricing, compliance webhooks, uninstall cleanup |

Both developers install the Shopify AI Toolkit's single `shopify` skill on day 1 and use it for every Shopify-specific question.

---

## 6. Day-by-day plan (14 days to review-ready, unchanged)

| Day | PM | Dev 1 (Engine) | Dev 2 (App) |
|---|---|---|---|
| 1 | Choose vertical (review mining plus 20-store scan). Build a list of 300 prospect stores. | Data model, vertical schema v0, public-page reader | `shopify app init` (React Router), dev store, Toolkit, auth, scopes |
| 2 | Finalize Sprint offer and invoice template. **Start outreach: 30 audits a day.** | Rule-based checks: missing fields, duplicates, weak titles, category | Bulk-operation catalog read, data storage |
| 3 | Outreach + follow-ups; write listing copy v1 | AI fix generation with structured output and validation | Scan screen with readiness score list |
| 4 | Outreach; book calls | Golden test set (200 products) + scoring of every fix | Approval queue UI with change preview |
| 5 | **Target: first 2 Sprints sold** | CSV in/out for Sprints; cost per product measured | Write-back mutations, batching, retries |
| 6 | Deliver Sprint #1 (PM checks output) | Fix accuracy problems found in Sprint #1 | Undo and audit log |
| 7 | Outreach; Sprint #2; privacy policy draft | Accuracy push: target ≥95% "accept as-is" rate on the test set | App Pricing plans + plan limits |
| 8 | **Target: 5 Sprints sold total**; screenshot plan | Connect engine to the app's job queue | Compliance webhooks + uninstall/reinstall handling |
| 9 | Deliver Sprints; collect before/after numbers | Hardening: timeouts, rate limits, logging | Onboarding: install → scan in under 2 minutes |
| 10 | Demo video script; support docs | Load test on a 10k-product store | Polaris polish, empty/error states |
| 11 | Record demo video; finalize listing | Run the `shopify` skill's App Store review across the codebase | Fix review findings |
| 12 | Reviewer instructions with a test store and steps | Test fresh installs from scratch | Test fresh installs, upgrades and downgrades |
| 13 | Final listing check: icon, URLs, contact email without the word "Shopify" | Bug fixes | Run Shopify's automated pre-submission checks |
| 14 | **Submit** | Freeze; start v1.1 behind a flag | Freeze; start v1.1 behind a flag |

**Submission rule:** any finding from the automated checks or the Toolkit review is a release blocker. A rejection costs another full trip through the queue.

---

## 7. Weeks 3–8: during review and after launch

**Weeks 3–6 (in the queue):**
- The PM keeps selling and delivering Sprints. Target: 10–15 Sprints in total.
- Turn three of them into published case studies.
- The developers build v1.1 behind a flag. They don't deploy anything that touches what the reviewer sees.
- Answer reviewer messages within 24 hours.

**Approval day:**
- Email every Sprint client: "Your free month is ready."
- Target: 10+ installs in week 1.
- Publish case studies and link them to the listing.

**Weeks 1–4 after launch:**
- Turn on v1.1.
- Ask for reviews right after each merchant's first before/after report. Use a neutral request and offer no incentives.
- Keep doing 30 audits a day of outreach.

---

## 8. Cash forecast (realistic, not promised)

| Window | Sprint cash | App MRR | Total |
|---|---|---|---|
| Weeks 1–2 | $1–2.5k (5 Sprints, 50% upfront) | $0 | ~$1–2.5k |
| Weeks 3–6 | $4–8k | $0 (in review) | ~$4–8k |
| Month 2 after launch | $3–5k | $1–3k | ~$5–8k |
| Month 3 | $2–4k | $4–7k | ~$7–10k |
| Months 4–6 | Taper off or keep as premium onboarding | $10–20k | **Goal** |

The goal holds. The difference from the previous plan is that cash arrives from week 2 instead of after approval.

---

## 9. Kill and pivot rules

- **Day 7:** fewer than 2 Sprints sold from about 150 audits → change the vertical or the offer (the message isn't landing).
- **Day 14:** engine's accept-as-is rate below 90% → don't submit; spend 3 more days on accuracy.
- **Week 6:** fewer than 8 Sprints sold → the demand isn't there; rethink before investing more.
- **Day 30 after launch:** free-to-paid conversion under 5%, or churn over 10% a month → the value isn't proven; fix the product before more outreach.

---

## 10. Submission checklist

- [ ] Shopify App Pricing configured; no external billing for the app
- [ ] `customers/data_request`, `customers/redact` and `shop/redact` webhooks implemented and verified
- [ ] GraphQL Admin API only; minimal scopes; data deleted on uninstall
- [ ] Embedded with the latest App Bridge; no reliance on third-party cookies or local storage
- [ ] No theme or Asset API edits; no storefront performance impact
- [ ] Icon 1200×1200; listing claims we can back up; contact email without the word "Shopify"
- [ ] Privacy policy, support URL, and reviewer test instructions
- [ ] `shopify` skill App Store review and the automated checks pass with zero blockers

---

## 11. Sources

- Revenue share (lifetime $1M, 2.9% fee): https://shopify.dev/docs/apps/launch/distribution/revenue-share
- Review wait (~30 days, staff, Mar 2026): https://community.shopify.dev/t/app-submission-submission-delay/32609
- Longer review times notice: https://community.shopify.dev/t/longer-app-store-review-times-what-you-need-to-know/31728
- Second-round review waits: https://community.shopify.dev/t/second-app-review-pending-for-7-weeks-total-after-fixes-reference-103613/33977
- Distribution models (custom apps can't bill): https://shopify.dev/docs/apps/launch/distribution
- Only public apps can charge; App Pricing scope: https://help.shopify.com/en/partners/build-integrate/making-apps
- AI Toolkit skill consolidation: https://shopify.dev/changelog/ai-toolkit-skills-have-been-consolidated
- AI Toolkit docs: https://shopify.dev/docs/apps/build/ai-toolkit
- Agentic Storefronts: https://shopify.com/news/agentic-commerce-momentum
- Previous plan's market research: see `shopify-app-plan.md`
