# Shopify Agent QA — "Can an AI agent actually sell from this store?"

> **Status:** Active Development (Day Zero)  
> **Target Release:** 3–4 Weeks to Shopify App Store Submission  
> **Blueprints:** [`plans/agent-ready-qa-plan.md`](plans/agent-ready-qa-plan.md) · [`plans/agent-qa-dev-guide.md`](plans/agent-qa-dev-guide.md) · [`plans/Agent QA — How the app works.html`](plans/Agent%20QA%20%E2%80%94%20How%20the%20app%20works.html)

---

## 1. Project Overview

**Shopify Agent QA** is an automated "mystery shopper" Shopify application designed for the era of AI commerce. 

Starting in late 2026, Shopify enabled WebMCP and agent endpoints across storefronts, allowing autonomous AI agents (such as ChatGPT, Microsoft Copilot, Google AI Mode, and Gemini) to browse store policies, evaluate product variants, and initiate checkout natively within chat interfaces.

However, recent merchant audits reveal a silent crisis: **over 90% of stores fail basic pre-purchase questions** regarding return windows, shipping costs, cancellation policies, and pickup options—often returning confidently incorrect or blank answers that cause AI shoppers to abandon transactions.

### What Agent QA Does:
1. **Extracts Ground Truth:** Queries the merchant's real Shopify Admin settings (return rules, shipping zones, fulfillment policies, pickup locations).
2. **Simulates AI Shoppers:** Fires realistic high-intent buyer inquiries directly at the store's public agent endpoints (`/api/mcp`).
3. **Grades with LLM Precision:** Cross-references the live store responses against the real backend settings to detect discrepancies, hallucinations, or missing data.
4. **Guides the Merchant to Fix It:** Displays a 0–100 Readiness Score and conversation replay in an embedded Polaris dashboard with direct 1-click links to resolve the underlying setting.

---

## 2. System Architecture

```mermaid
flowchart LR
  subgraph Shopify [Shopify Platform]
    Admin[Shopify Admin API]
    StoreMCP[Public Storefront /api/mcp]
  end

  subgraph Engine [Agent QA Backend / Engine]
    Reader[Truth Reader]
    QBuilder[Question Builder]
    Runner[MCP Probe Runner]
    Grader[LLM Grader & Scorer]
  end

  subgraph App [Merchant App & Dashboard]
    Queue[Durable Job Queue]
    DB[(Prisma: SQLite / Postgres)]
    Polaris[Polaris UI Dashboard]
  end

  Admin -->|Fetch Truth Settings| Reader
  Reader -->|Ground Truth Snapshot| DB
  DB -->|Trigger Test Run| Queue
  Queue -->|Generate Traps & Questions| QBuilder
  QBuilder -->|JSON-RPC Tool Calls| Runner
  Runner -->|search_shop_policies| StoreMCP
  StoreMCP -->|Live Agent Answer| Runner
  Runner -->|Raw Answers| Grader
  Reader -.->|Truth Reference| Grader
  Grader -->|Verdicts & 0-100 Score| DB
  DB -->|Render Runs & Replays| Polaris
```

---

## 3. Team Roles & Division of Responsibilities

To ensure rapid execution without stepping on each other's toes, work is partitioned cleanly:

| Area | Dev 1 (Backend & Engine Lead) | Dev 2 (Frontend & App Platform Lead) |
| :--- | :--- | :--- |
| **Primary Directory** | [`engine/`](engine/) · [`app/services/qa/`](app/services/qa/) · [`scripts/`](scripts/) | [`app/components/`](app/components/) · [`app/routes/`](app/routes/) · [`app/styles/`](app/styles/) |
| **Core Systems** | • MCP JSON-RPC probe runner<br>• Question builder (15–40 dynamic traps)<br>• LLM Grader prompt engineering & JSON parser<br>• Ground truth extraction & drift detection<br>• Phase 2: Safe non-completing UCP checkouts | • Polaris UI Dashboard & score badges<br>• React Router loaders/actions & App Bridge<br>• Durable worker queue & SQLite/Postgres DB<br>• Webhook handling (compliance, uninstalled, drift)<br>• Shopify App Pricing & Partner billing API |
| **Testing Ownership** | • Golden dataset calibration (90%+ agreement)<br>• Policy probe and LLM grader test suites | • UI integration tests, worker lease recovery<br>• App Bridge sessions, OAuth, billing gates |

---

## 4. 4-Week Roadmap to Launch

```text
Week 1: Setup & Policy Spike (Phase 0 – 1)
  ├── Shopify CLI scaffold & Polaris embedded layout
  ├── Public MCP probe spike (/api/mcp search_shop_policies)
  └── Initial 54-case synthetic golden evaluation set

Week 2: Ground Truth & Question Engine (Phase 2 – 4)
  ├── Admin GraphQL ground truth reader (returns, shipping, cancellation)
  ├── Ingest worker & drift detection snapshot engine
  └── Question builder: 15–40 realistic buyer questions with store traps

Week 3: LLM Grader & Merchant Dashboard (Phase 5 – 6)
  ├── LLM Grader (structured JSON output: correct, wrong, missing, off-topic)
  ├── 0–100 Readiness scoring formula (penalizing confident falsehoods)
  └── Polaris dashboard polish (score card, conversation replay, 1-click admin fix links)

Week 4: Automation, Billing & App Store Launch (Phase 7 – 8)
  ├── Nightly cron runner & shop-update webhook triggers (5-min debounce)
  ├── Shopify App Pricing integration (Free / Starter $29 / Monitor $79)
  ├── Production PostgreSQL deployment & secret verification
  └── Shopify App Store submission & review audit
```

---

## 5. Local Development Setup

### Prerequisites
- **Node.js**: `v20.x` or higher
- **Package Manager**: `npm`
- **Shopify CLI**: `v3.x` or higher (`npm install -g @shopify/cli`)
- **Shopify Partner Account**: With a development store having test products and policies configured.

### Step-by-Step Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/sundance-kid6/shopify-qa-ai.git
   cd shopify-qa-ai
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   *Fill in your LLM API keys (e.g., `ANTHROPIC_API_KEY` or `GEMINI_API_KEY`) and Shopify Partner credentials.*

4. **Initialize local database (SQLite for development):**
   ```bash
   npm run db:push:dev
   ```

5. **Start local development server:**
   ```bash
   npm run dev
   ```
   *Press `P` in the terminal to launch your browser, authenticate, and open the embedded app inside your Shopify Development Store Admin.*

---

## 6. Verification & Test Commands

```bash
# Run the core Agent QA test suite
npm test

# Run specific integration workflow tests
node --import tsx --test tests/qa-workflow.integration.test.ts

# Inspect local database tables in Prisma Studio
npm run prisma:studio

# Run archived Equipment AI reference verification
npm run test:schema
npm run test:scoring
```

---

## 7. Living Document Log

* **2026-11-05 (Day Zero):** Project rebranded to **Shopify Agent QA**. Legacy Equipment & PPE Spec Engine archived to [`archive/`](archive/) and tagged `v0.1.0-equipment-ai`. Dev 2 completed initial durable queue, policy check runner, and Polaris dashboard draft (`5f3c886`).
