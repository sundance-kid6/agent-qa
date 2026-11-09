# Engine Phased Implementation Plan (Dev 1: Engine Lead)

*Derived from `plans/shopify-launch-plan-v4.md` · Timeline: 14 Days to App Store Submission*

This document tracks the pending phases and tasks owned by **Dev 1 (Engine Lead)** to build the catalog and policy intelligence engine for both the consulting Sprints and the Shopify App submission.

---

## Completed Foundation (Day 0)

The policy evaluation and MCP JSON-RPC probe runner infrastructure is complete:
- **Public MCP Probe Runner**: `spike/agent-qa/client.mjs` and `app/services/qa/client.server.ts` query `/api/mcp` using the Ask draft profile with URL safety checks.
- **Dynamic Question Builder**: `app/services/qa/questions.server.ts` implements 40 scenario-based AI assistant questions with dynamic shopper traps tailored to store truth.
- **Admin GraphQL Truth Reader**: `app/services/returns-truth.server.ts` extracts structured return rules and written policies.
- **Deterministic Fact Grader**: `app/services/returns-compare.ts` and `app/services/qa/grader.ts` deterministically evaluate return windows and flag source conflicts.
- **Golden Evaluation Suite**: `docs/agent-qa/golden/cases.json` and `tests/qa-golden.test.ts` (54 cases) passing 100%.
- **Test Suite**: 81 tests passing across queue, policy grading, and question generation.

---

## Phase A: Catalog Ingestion & Product Checks (Days 1–2)

Focus: Data models, public storefront reader, identifier validation, and product readiness checks.

- [x] **Data Model & Vertical Attribute Schema**
  - Define the vertical schema for catalog attributes (`Commercial Foodservice Prep & Refrigeration Equipment`).
  - Structure schema so Shopify metafield definitions can be created automatically on install (`generateMetafieldDefinitions` in `engine/data/schema.ts`).
  - Establish Unified Suggestion Contract (`namespace: "core"` vs `"agent_ready"`, `impact`, `confidence`) compatible with `CatalogProposal`.
- [x] **Public-Page Reader & Catalog Ingestion**
  - Build public storefront scraping / JSON endpoint ingestion for non-installed audit scans.
  - Support reading product facts and policies from public web pages.
- [x] **Product Readiness Scanners** *(implemented [`engine/checks/product-scanners.ts`](../engine/checks/product-scanners.ts), tested [`tests/product-scanners.test.ts`](../tests/product-scanners.test.ts))*
  - **Title Clarity & Length**: Flag vague titles, keyword stuffing, or truncation.
  - **Description Completeness**: Evaluate structured specifications vs thin descriptions.
  - **Category Mapping & Vertical Attributes**: Check standard product taxonomy and vertical attribute presence.
  - **Variant Consistency & Duplicates**: Detect duplicate titles and mismatched variant options.
  - **Alt Text Coverage**: Verify image accessibility and description quality.
  - **Identifiers & GTIN**: Audit barcode/GTIN coverage, SKU validity, and brand/vendor fields.
  - **`agents.md` Check**: Detect whether the storefront `agents.md` file is still Shopify's default uncustomized template.

---

## Phase B: AI Fix Pipeline & Golden Test Set Gate (Days 3–4)

Focus: AI-assisted content improvement, strict truth enforcement, cost controls, and the 200-product golden set release gate.

- [x] **AI Fix Pipeline** *(implemented [`engine/ai/`](../engine/ai/), tested [`tests/ai-fix-pipeline.test.ts`](../tests/ai-fix-pipeline.test.ts))*
  - Generate optimized titles, descriptions, categories, vertical metafields, alt text, and FAQ/policy drafts.
  - **Strict Validation (Never Invent Facts)**: Never hallucinate missing specifications, barcodes, or policy terms; convert missing facts into structured questions for the merchant.
  - **Cost Controls**: Track token usage, explicitly set `max_output_tokens: 1500`, and enforce a hard limit under **$0.02 per product fixed**.
- [ ] **200-Product Golden Test Set (Release Gate)**
  - Construct a comprehensive benchmark dataset: 200 diverse products across key verticals + 20 policy sets.
  - Implement automated evaluation suite measuring fix quality.
  - Gate requirement: achieve **≥95% accept-as-is** accuracy prior to submission.

---

## Phase C: Sprint Delivery Engine & Job Queue Integration (Days 5–8)

Focus: Consulting Sprint fulfillment (cash bridge), fast initial scan UX, and background worker queue integration.

- [ ] **Sprint CSV Engine**
  - Ingest merchant catalog CSV exports.
  - Run the catalog engine transformations and export improved CSVs + clean policy text ready for merchants to paste into Shopify Admin.
- [ ] **Top-50 Fast Scan Pacing**
  - Structure product scans to evaluate the top 50 products first (sub-2-minute first result).
  - Queue remaining catalog items for asynchronous background processing.
- [ ] **Connect Engine to Durable Job Queue**
  - Integrate bulk product and policy scanners into the worker queue.
  - Implement batching, progress updates, and failure-resilient resumption.

---

## Phase D: Scale Tiers & API Points Testing (Days 9–13)

Focus: Load testing across catalog tiers, rate-limit pacing, and App Store pre-submission checks.

- [ ] **Test Store Seeding**
  - Seed dev stores with realistic catalog data across all 5 scale tiers:
    - Tier 1: 50 products (Day 5 target)
    - Tier 2: 1,000 products (Day 7 target)
    - Tier 3: 5,000 products (Day 9 target)
    - Tier 4: 10,000 products (Day 10 target)
    - Tier 5: 20,000 products (Day 12 target)
- [ ] **Shopify API Points Pacing**
  - Track `extensions.cost` on GraphQL Admin API requests.
  - Pace API consumption at 80% of budget (100 pts/sec for Standard Shopify plans).
  - Route large catalog reads and writes through Shopify Bulk Operations to prevent throttling.
- [ ] **`shopify` Skill App Store Review**
  - Run the consolidated `shopify` skill review checks to verify zero blockers before freeze and submission on Day 14.

---

## Phase E: Version 1.1 (During Review Wait — Behind Feature Flag)

Focus: Proving visibility, agent answer tests, and lead-generation tools during the 30-day review period.

- [ ] **AI Shelf Check (Main Test Method)**
  - Register agent profile in Shopify Dev Dashboard.
  - Query **Shopify Global Catalog** via Catalog MCP / Shop MCP using a GPT model.
  - Measure store appearance, competitive ranking, and average position across repeated runs.
  - Compare Shopify AI-inferred fields against real store data to surface discrepancies.
- [ ] **Product-Level Buyer Answers**
  - Generate verified Q&A blocks for sizing, compatibility, care instructions, and delivery details per product from approved facts.
- [ ] **Free Web Tool (PM Decision on Day 7)**
  - If approved, build a standalone 1–2 day public web tool reusing shelf-check code for merchant outreach and lead generation.
