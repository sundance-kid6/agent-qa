# Agent-Ready Catalog & Policy Optimization Engine

> **Turn AI searchers into store customers.**  
> Built for the era of agentic commerce (Shopify WebMCP, Catalog MCP, and Shop MCP).  
> **Status:** Active Development · 14-Day Build to Submission  
> **Launch Blueprint:** [Shopify Launch Plan v4](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/shopify-launch-plan-v4.md) · [Engine & App Phased Plan](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/engine-and-app-phased-plan.md) · [Agent QA Developer Guide](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/agent-qa-dev-guide.md)

---

## Part 1: Guide for Businesses & Store Owners

### The Opportunity: The August 5 Shift
On August 5, 2026, Shopify enabled WebMCP across storefronts. AI shopping assistants—including **ChatGPT, Microsoft Copilot, Google AI Mode, and Gemini**—can now search product catalogs, evaluate options, and build buyer carts directly.

However, independent storefront audits reveal a critical bottleneck: **Shopify opened the doors, but what AI agents find inside most stores is thin or contradictory.**
* **Unstructured Specs:** Critical technical attributes (dimensions, power source, voltage, certifications like NSF or ANSI) are buried in unformatted HTML descriptions or missing entirely.
* **Missing Identifiers:** Fewer than 20% of independent stores publish structured GTIN/barcodes or standard categories.
* **Conflicting Policies:** Written refund policies often contradict structured store return rules (e.g. a written policy stating 30 days while admin return rules allow 14 days), causing agents to fail basic customer queries.
* **Untouched Templates:** Storefront `agents.md` files remain untouched boilerplate defaults.

When high-intent shoppers ask AI agents specific, compliance-driven questions—such as *"Find an NSF-certified commercial prep table under $1,000"* or *"What is your return policy on opened equipment?"*—stores with unstructured data are **silently filtered out**.

---

### How the Platform Works

Our system operates entirely within your Shopify Admin to audit, structure, and verify your store for AI commerce:

```mermaid
flowchart LR
    A["1. Readiness Scan<br/>(Products + Policies)"] --> B["2. AI Fix Proposals<br/>(Specs, Alt Text, Titles)"]
    B --> C["3. Owner Review Queue<br/>(Diff Drawer + Citations)"]
    C --> D["4. Safe Live Write<br/>(Shopify Metafields)"]
    D --> E["5. Shelf & QA Check<br/>(Catalog Visibility)"]
```

1. **Find the Problems (Readiness Scan):**  
   Evaluates each product and store policy, computing a clear **0–100 Readiness Score** based on title clarity, specification depth, barcode coverage, and policy consistency.
2. **Generate Verified Fixes:**  
   Produces standardized titles, structured specification tables, vertical attributes (written to native Shopify Metafields), image alt text, and reconciled policy drafts.
3. **The "Never Invent Facts" Guarantee:**  
   Our engine extracts specifications strictly from your existing product descriptions, HTML tables, and variant data, or explicit merchant input. **Safety-critical specs, certifications, and barcodes are never hallucinated or guessed.** If data is missing, the app asks you directly via a short, skippable form.
4. **Merchant Control & 1-Click Rollback:**  
   Every proposed change appears in an embedded Polaris approval queue with side-by-side previews, confidence scores, and source evidence. With atomic state snapshots, any change can be reversed with a single click.
5. **Zero Theme Intrusion:**  
   The app works entirely through official Shopify GraphQL Admin APIs and native metafields. **It never modifies your theme code, adds tracking scripts, or impacts storefront loading speed.**
6. **Prove It Works (Shelf Check & Agent Answer Test):**  
   Measures your store's appearance and ranking within Shopify's Global Catalog (using Catalog MCP / Shop MCP) and scores how accurately AI agents answer buyer questions before and after optimization.

---

### Pricing & Packages

We offer self-serve monthly app plans for continuous catalog optimization, complemented by done-for-you consulting Sprints:

#### Shopify App Subscription Plans (Billed via Shopify App Pricing)
| Plan | Price | Monthly Product Fixes | Included Features |
| :--- | :--- | :--- | :--- |
| **Free** | $0/mo | Up to 10 products | Full readiness scan, policy drift check, sample shelf check |
| **Starter** | $49/mo | Up to 500 products | Catalog fixes, policy & FAQ drafts, 1-click rollback |
| **Growth** | $149/mo | Up to 5,000 products | Bulk approvals, weekly monitoring, results tracking |
| **Pro** | $349/mo | Up to 25,000 products | Full shelf check, automated agent answer tests, API priority |

*Additional volume is available through transparent usage-based billing per 100 products.*

#### Done-For-You: Agent-Ready Catalog Sprints
For merchants wanting immediate turnkey optimization before installing the app:
* **Free Audit ($0):** 1-page readiness report covering 25 products and core policies.
* **Sprint S ($490):** Up to 300 products enriched + policy rewrite.
* **Sprint M ($990):** Up to 1,500 products enriched + policy rewrite + structured FAQ.
* **Sprint L ($1,990):** Up to 5,000 products + vertical attribute schema + before/after shelf check report.

---

## Part 2: System Architecture

The application is structured into decoupled, modular systems separating intelligence, platform UI, and QA evaluation:

```mermaid
flowchart TD
    subgraph EngineTrack ["1. Intelligence & Ingestion Engine (Dev 1)"]
        PublicReader["Public Storefront Parser<br/>(products.json, policies.json, agents.md)"]
        HTMLTableParser["HTML & Table Parser<br/>(Product Descriptions & Specs)"]
        GeminiAdapter["LLM Extraction Adapter<br/>(Gemini 2.0 Flash / OpenAI Fallback)"]
        SourceVerifier["Deterministic Source Verifier<br/>(Zero-Hallucination Gate)"]
        ZodSchema["Zod Schema Validator<br/>(Kitchen & PPE Specs)"]
    end

    subgraph AppTrack ["2. Embedded Shopify App (Dev 2)"]
        PolarisApp["React Router + Polaris UI<br/>(Approval Queue & Diff Drawer)"]
        SnapshotDB[("Prisma Database<br/>(Snapshots, Sessions, Audits)")]
        WritebackService["Shopify GraphQL Admin API<br/>(metafieldsSet with compareDigest)"]
        RollbackService["1-Click Selective Undo Engine"]
    end

    subgraph QATrack ["3. Agent QA & Shelf Check (v1.1)"]
        StorefrontMCP["Storefront MCP Client<br/>(/api/mcp search_shop_policies)"]
        TruthReader["Admin Policy Truth Reader<br/>(returns-truth.server.ts)"]
        ShelfChecker["Shopify Global Catalog Tester<br/>(Catalog MCP & Shop MCP)"]
    end

    PublicReader --> GeminiAdapter
    HTMLTableParser --> GeminiAdapter
    GeminiAdapter --> ZodSchema --> SourceVerifier
    SourceVerifier --> PolarisApp
    PolarisApp --> SnapshotDB
    PolarisApp -->|Merchant Approves| WritebackService
    RollbackService --> WritebackService
    TruthReader --> PolarisApp
    StorefrontMCP --> PolarisApp
    ShelfChecker --> PolarisApp
```

### Core Architecture Components:
* **The Intelligence Engine (`engine/`):**  
  Handles public storefront parsing ([`public-storefront.ts`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/engine/parsers/public-storefront.ts)), CSV transformation ([`csv-adapter.ts`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/engine/data/csv-adapter.ts)), HTML description and spec table extraction, and deterministic verification.
* **The Embedded App Platform (`app/`):**  
  Built with the official Shopify React Router template and App Bridge 4.0. Implements Polaris diff views, tenant-isolated Prisma session storage, GDPR compliance webhooks, and concurrency-safe GraphQL mutations.
* **The Draft Proposal Contract:**  
  Engine suggestions are passed to the dashboard via the strict [Engine Proposal Contract v2](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/ENGINE-PROPOSAL-CONTRACT-V2.md) ([`drafts.server.ts`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/app/services/catalog-review/drafts.server.ts)), requiring explicit target fields, verbatim quotes, snapshot hashes, and justified impact ratings.
* **Agent QA Subsystem (`spike/`, `docs/agent-qa/`):**  
  Runs automated synthetic buyer inquiries against storefront MCP endpoints to verify whether AI agents receive accurate answers matching real store policies.

---

## Part 3: Developer Setup & Quickstart Guide

This guide walks you through setting up and running the application locally.

### Prerequisites
* **Node.js**: `v22.13.0` or higher (per `package.json` engine requirements)
* **Package Manager**: `npm`
* **Shopify CLI**: `v3.x` or higher (`npm install -g @shopify/cli`)
* **Shopify Partner Account**: A development store with products and policy settings configured
* **API Keys**: Access keys for Google Gemini (`GEMINI_API_KEY`) and optionally OpenAI (`OPENAI_API_KEY`)

---

### Step-by-Step Installation

#### 1. Clone the Repository
```bash
git clone https://github.com/sundance-kid6/shopify-qa-ai.git
cd shopify-qa-ai
```

#### 2. Install Dependencies
```bash
npm install
```

#### 3. Configure Environment Variables
Create a local `.env` file based on the template:
```bash
cp .env.example .env
```

Open `.env` and configure your credentials:
```env
# AI Intelligence Engine Keys
GEMINI_API_KEY="your-gemini-api-key"
OPENAI_API_KEY="your-openai-api-key" # Optional fallback

# Local SQLite Database
DATABASE_URL="file:./dev.db"
NODE_ENV="development"
PORT=3000

# Shopify App Scopes (Minimal, read-only at baseline)
SCOPES="read_products,read_legal_policies"

# Feature Gates (Keep disabled unless testing gated local writes)
QA_CATALOG_WRITES_ENABLED=0
QA_CATALOG_WRITE_SHOP=""
```

#### 4. Initialize Local Database
Generate Prisma client and sync the schema to your local SQLite database:
```bash
npm run db:push:dev
```

#### 5. Launch the Development Server
Start the embedded app runner via the Shopify CLI:
```bash
npm run dev
```

> [!TIP]
> Once the tunnel is established, press **P** in your terminal. This opens your browser, completes OAuth authentication, and embeds the application directly inside your Shopify Partner Development Store Admin.

---

## Part 4: Testing & Verification Guide

We enforce strict test-driven development. Unit tests, schema checks, and golden set benchmarks must pass before submitting code.

### Running Test Suites

```bash
# Run all application and integration tests
npm test

# Run TypeScript typechecks across both engine and app
npm run typecheck

# Verify database schema consistency
npm run db:validate

# Inspect local database records, snapshots, and audit events
npm run prisma:studio
```

### Specialized QA & Benchmark Tools

```bash
# Run the 54-case Agent QA reference evaluation
npm run qa:reference

# Run reviewed QA evaluations
npm run qa:evaluate-reviewed

# Run schema and scoring verification
npm run test:schema
npm run test:scoring
```

---

## Part 5: Trust, Security & Compliance

To protect merchants and comply with Shopify App Store requirements:

1. **Deterministic Verification:**  
   The engine's truth verifier cross-references all extracted specifications against source HTML descriptions and table text before displaying them. Unverified claims are converted to `null` with a `[HALLUCINATION BLOCKED]` notice.
2. **Selective Rollback Isolation:**  
   The 1-click undo handler restores **only** the specific metafields and spec tables our engine touched. Manual merchant updates to prices, variants, inventory, or product handles are never overwritten.
3. **Atomic Writes via `compareDigest`:**  
   Shopify Admin GraphQL updates use conditional `metafieldsSet(compareDigest: ...)` mutations. If a merchant edits a product concurrently, our update fails cleanly rather than causing a race condition.
4. **Mandatory Privacy Webhooks:**  
   Fully implements mandatory GDPR endpoints: `customers/data_request`, `customers/redact`, and `shop/redact`. When an app is uninstalled, merchant data is purged within 48 hours.
5. **Shopify API Pacing:**  
   Operations are budgeted within Shopify's standard 100 points/second API refill rate. Large catalog syncs utilize asynchronous Bulk Operations (`bulkOperationRunQuery`) to prevent throttling.

---

## Part 6: Reference Documentation

* **Launch Blueprint:** [Shopify Launch Plan v4](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/shopify-launch-plan-v4.md)
* **Engineering Phased Plan:** [Engine & App Phased Plan](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/engine-and-app-phased-plan.md)
* **Developer Guide:** [Agent QA Dev Guide](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/agent-qa-dev-guide.md)
* **Data Contracts:**
  * [Engine Proposal Contract v2](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/ENGINE-PROPOSAL-CONTRACT-V2.md)
  * [Public Storefront Ingestion Contract](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/PUBLIC-STOREFRONT-CONTRACT.md)
  * [Catalog Writes & Concurrency Contract](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/CATALOG-WRITES-2026-11-06.md)
  * [Returns & Policy Truth Contract](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/RETURNS-TRUTH-2026-11-04.md)
  * [Golden Test Cases (54 Evaluated Edge Cases)](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/golden/cases.json)
* **Shopify Dev References:**
  * [Catalog MCP Reference](https://shopify.dev/docs/agents/catalog/catalog-mcp)
  * [Storefront MCP Server](https://shopify.dev/docs/apps/build/storefront-mcp/servers/storefront)
  * [Admin GraphQL API: metafieldsSet](https://shopify.dev/docs/api/admin-graphql/latest/mutations/metafieldsSet)
