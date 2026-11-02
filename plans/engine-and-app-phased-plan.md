# Dev 1 (Engine) & Dev 2 (App): 4-Week Parallel Engineering Plan
### B2B Compliance & Spec Optimization Engine for Restaurant Equipment & PPE Suppliers

*Prepared for the #shopify-ai team · November 2, 2026*
*Framework: Adapted from the INFORMS Analytics Process Model*

---

## Phase Map Overview (Parallel Engineering Tracks)

```mermaid
flowchart TD
    subgraph W1["WEEK 1: Foundation & Scaffold"]
        direction LR
        D1_W1["Dev 1 (Engine):<br/>• CLI Scaffold & Zod Schemas<br/>• Text Extraction (Gemini Flash)<br/>• Micro-Audit Tool (npm run audit)<br/>• 20 Store Audits for Demand Test"]
        D2_W1["Dev 2 (App):<br/>• shopify app init (React Router + Vite)<br/>• Partner Dev Store & OAuth Auth<br/>• App Bridge 4.0 Shell<br/>• Polaris Table UI with Mock Badges"]
    end

    subgraph W2["WEEK 2: Intelligence & Approval Queue"]
        direction LR
        D1_W2["Dev 1 (Engine):<br/>• Golden Test Set (25 Real Products)<br/>• Ground Truth Verification<br/>• Multimodal Spec Sheet PDF Ingestion<br/>• Sprint CSV Pipeline (npm run enrich)"]
        D2_W2["Dev 2 (App):<br/>• Side-by-Side Diff Drawer (Polaris)<br/>• Prisma Snapshot DB for State Rollback<br/>• GraphQL Mutations (productUpdate & metafieldsSet)<br/>• 1-Click Undo Reversion Handler"]
    end

    subgraph W3["WEEK 3: Live Fire & Platform Wiring"]
        direction LR
        D1_W3["Dev 1 (Engine):<br/>• Process Paid Sprints #1 & #2<br/>• Measure Token Costs per SKU<br/>• Prompt Tuning on Real Edge Cases<br/>• Maintain ≥95% Benchmark Accuracy"]
        D2_W3["Dev 2 (App):<br/>• Connect Dev 1 Engine to App Server Routes<br/>• Mandatory GDPR Webhooks (data_request/redact)<br/>• Shopify App Pricing ($49/$149/$349)<br/>• Plan Limit Enforcement"]
    end

    subgraph W4["WEEK 4: Hardening & App Store Submission"]
        direction LR
        D1_W4["Dev 1 (Engine):<br/>• Cost Optimization (≤$0.05/SKU)<br/>• Batch Concurrency & Retry Handler<br/>• Engine Module Export (engine/index.ts)<br/>• Complete ENGINE_README.md"]
        D2_W4["Dev 2 (App):<br/>• GraphQL Bulk Operations (JSONL Streaming)<br/>• Polaris UX Polish & Loading Skeletons<br/>• shopify app config lint Pre-Check<br/>• SUBMIT APP TO SHOPIFY APP STORE"]
    end

    W1 --> W2 --> W3 --> W4
```

---

## I. Business Problem Framing

### The Problem
Independent Shopify suppliers of commercial kitchen equipment and PPE safety gear lose high-ticket sales ($500–$10,000+ per item) because their product catalogs lack structured compliance metadata. When a B2B buyer (restaurant owner, safety manager, procurement officer) searches via Google, Google Shopping, or AI shopping agents (ChatGPT, Gemini, Perplexity) using compliance-gated queries like:

* *"NSF-certified 36-inch natural gas range under $3,000"*
* *"ANSI Z87.1 anti-fog safety glasses for welding"*

...small Shopify stores are **filtered out entirely** because their data fields are blank, their certifications are buried in unstructured description text, or they reference non-US standards (e.g., Chinese GB codes instead of NSF/UL).

### The Stakeholders
| Stakeholder | Pain Point | What They Need from Us |
| :--- | :--- | :--- |
| **Billy (Equipment Dealer)** | Loses sales to WebstaurantStore because his Shopify listings lack structured NSF/voltage specs. Eats $700–$900 per freight return when buyers order wrong-spec equipment. | A fixed, compliance-ready catalog with structured metafields and zero theme code changes. |
| **Crash (Restaurant Owner / Buyer)** | Can't verify health-code compliance before purchasing. Wastes days dealing with returns and red-tagged inspections. | Clear, filterable spec data on the product page and accurate search results. |
| **AI Shopping Agents** | Cannot parse unstructured HTML paragraphs for hard constraint matching. | Structured Shopify metafields with standardized certification and spec values. |

### Demand Validation Gate (Week 1)
> [!IMPORTANT]
> **Go/No-Go Rule:** Dev 1 builds the Micro-Audit CLI on Days 1–2. PM sends 20 audit emails by Day 3. If fewer than 3 store owners reply with interest within 5 business days, we pause engine development and reassess the vertical before investing further. Dev 2's app scaffold remains reusable regardless of vertical.

### Sources & Evidence
* [Finn's Vertical Research Notes](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/references/Vertical%20Research%20Notes%20Restaurant%20Equipment%20and%20PPE.pdf): Confirmed compliance-gated search patterns, real store examples (Uncle Wiener's, Russo Power, Voltage Coffee, The Restaurant Warehouse), and StoreCensus data (23,199 B2B/Wholesale Shopify stores, median 2 apps installed).
* [Framework: B2B Compliance & Spec Optimization Engine](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/references/Framework%20B2B%20Compliance%20and%20Spec%20Optimization%20Engine.pdf): Confirmed zero-theme-injection architecture, manual approval queue requirement, and 3-phase GTM (Manual Sprints → Custom Automation → SaaS Scale).

---

## II. Analytics Problem Framing

### What the System Solves (The Core Engineering Question)

> **Given a raw, unstructured Shopify product listing (title, HTML description, tags, and optionally a linked manufacturer PDF spec sheet), extract and structure the compliance certifications and technical specifications into validated, schema-conformant metafield values — with zero hallucination on safety-critical fields — and present them to the merchant in a native Polaris approval queue with 1-click atomic undo.**

### Classification of Fields

| Field Type | Examples | Extraction Rule | Hallucination Policy |
| :--- | :--- | :--- | :--- |
| **Hard Constraint (Safety-Critical)** | NSF-4, UL, ETL, ANSI Z87.1, OSHA, ASTM cut levels | Exact-match extraction only. Must appear verbatim in source text or PDF. | **NEVER GUESS. Output `null` if not explicitly found.** |
| **Technical Specification** | Voltage (208V), Phase (3-Phase), BTU (102,000), Dimensions, NEMA plug type | Extract from text/PDF with high confidence. Flag ambiguous values. | Output `null` if ambiguous (e.g., "115V/208V" without clarification of which ships). |
| **Soft / Generative** | Clean GEO title, structured description, image alt text | AI-generated rewrite using extracted hard data as constraints. | Creative latitude allowed, but must incorporate only verified specs. |

### Success Metrics

| Metric | Target | Measured How | Owner |
| :--- | :--- | :--- | :--- |
| **Certification Accuracy** | ≥ 95% exact-match against ground truth | Golden Test Set benchmark (`npm run benchmark`) | Dev 1 |
| **Hallucination Rate (Hard Fields)** | 0% fabricated certifications | Any cert not in source = critical failure | Dev 1 |
| **Cost per SKU** | ≤ $0.05 (soft target; optimize in Week 4) | Token usage log per product (`cost-log.csv`) | Dev 1 |
| **Approval Queue Latency** | < 1.5s per product diff render | Polaris UI performance profiling | Dev 2 |
| **Rollback Reliability** | 100% state restoration on Undo | Prisma snapshot reversion tests | Dev 2 |
| **App Store Review Status** | First-pass approval (zero blockers) | Shopify CLI pre-submission automated checks | Dev 2 |

---

## III. Data

### Data Sources & Flow Architecture

```mermaid
flowchart TD
    subgraph RawData ["Raw Data Inputs"]
        CSV["Shopify Product CSV Export"]
        PDF["Manufacturer Spec Sheet PDFs"]
        AdminAPI["Shopify GraphQL Admin API"]
    end

    subgraph Dev1_Engine ["Dev 1: Ingestion & AI Pipeline"]
        Parser["CSV / HTML / PDF Parser"]
        Gemini["Gemini 2.0 Flash (Multimodal)"]
        ZodValidator["Zod Compliance Schema Validation"]
        Scorer["Readiness Scorer (0-100)"]
    end

    subgraph Dev2_Platform ["Dev 2: Polaris App & State Store"]
        PrismaDB[("Prisma Database<br/>• ProductSnapshots (Undo)<br/>• AuditLogs<br/>• StoreConfig")]
        PolarisUI["Polaris Approval Queue<br/>(Side-by-Side Diff)"]
        Writeback["GraphQL Mutations:<br/>• productUpdate<br/>• metafieldsSet"]
    end

    subgraph Outputs ["Merchant Outputs"]
        SprintCSV["Week 1-3: Enriched CSV for Sprints"]
        LiveShopify["Week 4+: Live Store Backend Updated"]
    end

    CSV --> Parser
    PDF --> Parser
    AdminAPI --> Parser
    Parser --> Gemini --> ZodValidator --> Scorer
    Scorer --> SprintCSV
    Scorer --> PolarisUI
    PolarisUI -->|Merchant Approves| Writeback
    PolarisUI -->|Pre-Save Snapshot| PrismaDB
    PrismaDB -->|1-Click Undo| Writeback
    Writeback --> LiveShopify
```

### Shared Database Schema (Prisma ORM)
*Dev 2 maintains this in `app/db/schema.prisma`; Dev 1's scripts and Dev 2's app routes share the client.*

```prisma
// app/db/schema.prisma

datasource db {
  provider = "sqlite" // local dev; postgresql in production
  url      = env("DATABASE.URL")
}

generator client {
  provider = "prisma-client-js"
}

model Session {
  id          String    @id
  shop        String
  state       String
  isOnline    Boolean   @default(false)
  scope       String?
  expires     DateTime?
  accessToken String
  userId      BigInt?
}

model ProductSnapshot {
  id               String   @id @default(uuid())
  productId        String   // Shopify Product GID: gid://shopify/Product/123456
  shop             String
  originalTitle    String
  originalBodyHtml String
  originalMetafields Json   // Key-value map of previous metafield values
  enrichedTitle    String
  enrichedMetafields Json
  readinessScoreBefore Int
  readinessScoreAfter  Int
  status           String   @default("PENDING") // PENDING, APPLIED, REVERTED
  appliedAt        DateTime?
  revertedAt       DateTime?
  createdAt        DateTime @default(now())

  @@index([shop, productId])
  @@index([status])
}

model BatchAudit {
  id          String   @id @default(uuid())
  shop        String
  totalProducts Int
  averageScore  Int
  criticalGaps  Int
  createdAt   DateTime @default(now())
}
```

---

## IV. Methodology (Approach)

### Unified Schema Architecture (`shared/schema/`)

```typescript
// shared/schema/base.ts
import { z } from "zod";

export const BaseProductSchema = z.object({
  clean_title: z.string().describe("Standardized GEO title"),
  brand: z.string().nullable(),
  model_number: z.string().nullable(),
  dimensions_wxdxh: z.object({
    width_in: z.number().nullable(),
    depth_in: z.number().nullable(),
    height_in: z.number().nullable(),
  }),
  capacity_or_size: z.string().nullable(),
  enriched_description_html: z.string().describe("HTML description with spec table"),
  image_alt_text: z.string().describe("SEO/accessibility descriptive text"),
  readiness_score: z.number().min(0).max(100),
  missing_critical_specs: z.array(z.string()),
  confidence_score: z.number().min(0).max(1)
});

// shared/schema/kitchen.ts
export const KitchenEquipmentSchema = BaseProductSchema.extend({
  vertical: z.literal("KITCHEN_EQUIPMENT"),
  sanitation_certifications: z.array(z.string()).describe("NSF-4, NSF-7, ETL-Sanitation, CSA"),
  electrical_safety_certifications: z.array(z.string()).describe("UL, cULus, ETL, CE"),
  power_source: z.enum(["Electric", "Natural Gas", "Liquid Propane", "Dual Fuel", "Manual"]),
  voltage: z.string().nullable().describe("e.g. 115V, 208V, 240V, 480V"),
  electrical_phase: z.enum(["1-Phase", "3-Phase"]).nullable(),
  plug_type_nema: z.string().nullable().describe("e.g. NEMA 5-15P, NEMA 6-20P, Hardwired"),
  gas_rating_btu: z.number().int().nullable(),
  refrigerant_type: z.string().nullable().describe("e.g. R290 Hydrocarbon, R404A"),
});

// shared/schema/ppe.ts
export const PPESafetySchema = BaseProductSchema.extend({
  vertical: z.literal("PPE_SAFETY"),
  ansi_rating: z.string().nullable().describe("e.g. ANSI Z87.1, ANSI Z89.1, ANSI/ISEA 105"),
  astm_cut_level: z.string().nullable().describe("e.g. A1 through A9"),
  osha_compliant: z.boolean().nullable(),
  chemical_resistance: z.array(z.string()),
  en_standard: z.string().nullable().describe("e.g. EN 388, EN 166"),
  protection_type: z.string().nullable().describe("Eye, Respiratory, Hand, Head, Foot"),
});
```

---

## V. Parallel Engineering Plan (Weeks 1–4)

---

### WEEK 1: Foundation, Scaffold & Demand Validation
*Theme: Dev 1 establishes the AI pipeline and outreach audit tool; Dev 2 establishes the Shopify embedded app foundation and UI shell.*

| Day | Dev 1 (Engine) Tasks | Dev 2 (App & Platform) Tasks | Handshake & Deliverables |
| :--- | :--- | :--- | :--- |
| **Day 1** | • Initialize TypeScript monorepo (`package.json`).<br/>• Create `shared/schema/` (Zod schemas for Base, Kitchen, PPE).<br/>• Write `shared/scoring/readiness.ts` (0–100 formula). | • Run `shopify app init` using official React Router + Vite template.<br/>• Configure Shopify Partner Dashboard, dev store & OAuth.<br/>• Set up shared Git repo & branch protection rules. | Shared repo initialized. Dev 1 and Dev 2 share `shared/schema` types. |
| **Day 2** | • Build `engine/cli/audit.ts` (Micro-Audit CLI).<br/>• Fetch public Shopify product JSON (`<store>/products/<handle>.json`).<br/>• Connect Gemini 2.0 Flash text extraction with Zod schema. | • Configure Shopify App Bridge 4.0 session token auth.<br/>• Build `app/services/shopify-graphql.server.ts` to query live store products.<br/>• Set up Prisma ORM and create `Session` table. | Audit CLI works on 1 product. Dev 2 verifies clean OAuth handshake. |
| **Day 3** | • Harden audit CLI for edge cases (missing descriptions, passworded stores).<br/>• Generate 10 test HTML audit reports from stores in Finn's notes.<br/>• Hand audit template to PM for cold outreach. | • Build Polaris dashboard layout shell (`app/routes/app._index.tsx`).<br/>• Render product data table with mock readiness score badges (🔴/🟡/🟢).<br/>• Add empty states and loading skeletons. | PM starts sending 20 audit emails. Dev 2's dashboard displays mock catalog health. |
| **Day 4** | • Build `engine/cli/enrich-csv.ts` (text-only parser).<br/>• Ingest standard Shopify CSV; append metafield columns.<br/>• Add token and dollar cost tracking per SKU to `cost-log.csv`. | • Build product list pagination and status filter tabs (*All, Critical Gaps, Ready*).<br/>• Implement search/filter bar by product title and SKU in Polaris.<br/>• Create Prisma schema for `ProductSnapshot`. | CSV enricher runs on a 10-row CSV. Polaris product list supports filtering. |
| **Day 5** | • Stress-test CSV enrichment on 50 scraped equipment products.<br/>• Log token costs and identify prompt edge cases.<br/>• Tune system prompt for dual-voltage and Chinese-standard items. | • Wire live GraphQL product read into the Polaris table (replacing mock data).<br/>• Display real merchant product counts and initial mock scores.<br/>• **Evaluate Demand Gate with PM:** check email reply status. | **Demand Validation Gate:** PM checks replies from 20 audits (target ≥3). |

**Week 1 Milestone Check:**
- [ ] Dev 1: `npm run audit -- <url>` generates clean 1-page compliance audit HTML.
- [ ] Dev 1: `npm run enrich -- input.csv output.csv` outputs Shopify-compatible CSV.
- [ ] Dev 2: Shopify app installs cleanly on dev store, embedded via App Bridge with zero auth bugs.
- [ ] Dev 2: Polaris table displays real store products with status badges.
- [ ] PM: Sent ≥ 20 audits to prospect stores.

---

### WEEK 2: Intelligence & Approval Queue (State Rollback)
*Theme: Dev 1 adds PDF multimodal intelligence and benchmarks accuracy; Dev 2 builds the core merchant trust engine: Side-by-Side Diff & 1-Click Undo.*

| Day | Dev 1 (Engine) Tasks | Dev 2 (App & Platform) Tasks | Handshake & Deliverables |
| :--- | :--- | :--- | :--- |
| **Day 6** | • Assemble 25-item Golden Test Set from Uncle Wiener's, Restaurant Warehouse, Voltage Coffee, Russo Power.<br/>• Save raw product payloads in `engine/data/golden-raw.json`. | • Build the **Side-by-Side Diff Drawer** in Polaris (`app/components/DiffDrawer.tsx`).<br/>• Show current title vs. suggested GEO title side-by-side.<br/>• Display current empty metafields vs. proposed extracted specs. | Golden test data locked. Polaris diff drawer UI functional with mock diffs. |
| **Day 7** | • Manually research official manufacturer spec sheets for ground truth.<br/>• Record verified specs in `engine/data/golden-truth.json`. | • Connect Prisma `ProductSnapshot` table to store pre-change product states.<br/>• Implement snapshot capture routine before any write action executes.<br/>• Add `status` tracking (`PENDING`, `APPLIED`, `REVERTED`). | Ground truth dataset verified. Snapshot DB model ready for state logging. |
| **Day 8** | • Build `engine/cli/benchmark.ts` to test extraction accuracy.<br/>• Implement exact-match scoring on hard constraints (NSF, UL, ANSI).<br/>• Run first baseline benchmark (target ≥90%). | • Implement Shopify GraphQL `productUpdate` mutation (writes clean title and formatted spec table to `bodyHtml`).<br/>• Implement `metafieldsSet` mutation (writes to `equipment_spec.*`). | Automated benchmark CLI working. Writeback mutations verified on dev store. |
| **Day 9** | • Add PDF spec sheet ingestion (`engine/parsers/pdf-reader.ts`).<br/>• Detect PDF links, fetch buffer, send as `inlineData` to Gemini 2.0 Flash.<br/>• Re-run benchmark to evaluate PDF accuracy lift (target ≥95%). | • Build the **1-Click Undo Reversion Engine** (`app/services/rollback.server.ts`).<br/>• Read `ProductSnapshot` record; execute reverse mutations to restore exact previous state.<br/>• Add Polaris toast notification: *"Changes reverted successfully."* | PDF spec extraction operational. 1-Click Undo tested on dev store with zero data corruption. |
| **Day 10** | • Tune prompts to eliminate misclassifications (e.g., NSF-4 vs. NSF-7).<br/>• Finalize Sprint CSV output format with verified metafield headers.<br/>• Confirm enriched CSV imports cleanly into Shopify dev store. | • Wire Diff Drawer approval buttons: `Approve & Apply`, `Edit Manually`, `Skip`.<br/>• Build bulk-selection action: *"Approve 10 Selected Products"*, saving batch snapshots.<br/>• Verify full loop: Apply diff $\rightarrow$ Live store changes $\rightarrow$ Undo reverts. | **Sprint Production Ready:** Dev 1 has CSV engine ready for Sprint #1; Dev 2 has approval/undo engine running. |

**Week 2 Milestone Check:**
- [ ] Dev 1: Golden Test Set (25 items) achieves ≥95% exact-match on certifications with 0 hallucinations.
- [ ] Dev 1: Gemini multimodal extracts technical specs directly from manufacturer PDF spec sheets.
- [ ] Dev 2: Polaris Diff Drawer displays clear Before vs. After comparison for any product.
- [ ] Dev 2: 1-Click Undo successfully rolls back titles and metafields to previous state.

---

### WEEK 3: Live Fire — First Sprints & App Platform Plumbing
*Theme: Dev 1 processes live customer catalogs and tunes prompts; Dev 2 connects Dev 1's engine to the app server and builds mandatory compliance/billing systems.*

| Day | Dev 1 (Engine) Tasks | Dev 2 (App & Platform) Tasks | Handshake & Deliverables |
| :--- | :--- | :--- | :--- |
| **Day 11** | • Ingest Sprint #1 customer CSV from PM.<br/>• Run `npm run enrich`; spot-check output on 20 products.<br/>• Log token counts and total processing cost. | • Connect Dev 1's engine extraction functions directly to React Router server action routes (`app/routes/app.scan.tsx`).<br/>• Trigger real-time scan from the Polaris UI button (*"Scan My Catalog"*). | Live Sprint #1 processed. Dev 2's app server can call Dev 1's extraction engine directly. |
| **Day 12** | • Deliver Sprint #1 enriched CSV to PM for customer return.<br/>• Analyze any failed extraction rows; refine prompt rules. | • Implement mandatory Shopify compliance webhooks:<br/>  - `customers/data_request`<br/>  - `customers/redact`<br/>  - `shop/redact`<br/>• Implement app uninstall webhook with 48h data cleanup. | Sprint #1 delivered to paying client. All mandatory GDPR webhooks live and returning HTTP 200. |
| **Day 13** | • Process Sprint #2 CSV from PM.<br/>• Re-run benchmark to verify that new prompt tweaks didn't regress golden test set accuracy. | • Integrate **Shopify App Pricing (Billing API)**:<br/>  - Starter: $49/mo (500 products)<br/>  - Growth: $149/mo (5,000 products)<br/>  - Pro: $349/mo (25,000 products)<br/>• Wire up plan approval redirects. | Sprint #2 delivered. In-app recurring subscription flow working in test mode. |
| **Day 14** | • Measure production cost per SKU across Sprints #1 & #2.<br/>• Build automated Before/After comparison report generator for PM case studies. | • Enforce plan usage limits (e.g. Free plan capped at 10 products; prompts upgrade modal on 11th product).<br/>• Build audit log viewer in Polaris: history of all applied batches with timestamps and undo buttons. | Proof assets generated for PM sales. Plan limits enforced in UI. |
| **Day 15** | • Freeze core prompt logic for v1.0.<br/>• Begin preparing batch concurrency architecture for Week 4. | • Test full subscription lifecycle: Install $\rightarrow$ Free Tier $\rightarrow$ Upgrade to Growth $\rightarrow$ Downgrade $\rightarrow$ Uninstall.<br/>• Verify data cleanup triggers properly on uninstall. | Engine v1.0 frozen. Billing and lifecycle verified. |

**Week 3 Milestone Check:**
- [ ] Dev 1 & PM: ≥2 paid Sprints successfully delivered with ≥90% PM accept-as-is rate.
- [ ] Dev 1: Benchmark accuracy maintained at ≥95%.
- [ ] Dev 2: App triggers real catalog scans via Dev 1's engine.
- [ ] Dev 2: All 3 GDPR compliance webhooks verified.
- [ ] Dev 2: Shopify App Pricing recurring billing operational.

---

### WEEK 4: Hardening, Scale & App Store Submission
*Theme: Dev 1 optimizes cost and concurrency; Dev 2 implements Bulk Operations, passes pre-submission linting, and submits to the Shopify App Store.*

| Day | Dev 1 (Engine) Tasks | Dev 2 (App & Platform) Tasks | Handshake & Deliverables |
| :--- | :--- | :--- | :--- |
| **Day 16** | • Analyze `cost-log.csv` across all runs.<br/>• Implement HTML pre-cleaning (strip scripts/inline styles before sending to Gemini to save tokens).<br/>• Target average cost ≤ $0.05 per SKU. | • Implement Shopify **GraphQL Bulk Operations API** (`bulkOperationRunQuery`).<br/>• Stream catalog data via JSONL for catalogs with >1,000 products without hitting UI timeouts. | Cost per SKU reduced. App handles 2,000-product stores asynchronously. |
| **Day 17** | • Package engine into clean, importable module: `engine/index.ts`.<br/>• Export typed functions: `enrichProduct()` and `enrichBatch()`.<br/>• Implement concurrency limiter (max 5 parallel calls) and exponential backoff on HTTP 429s. | • Connect Bulk Operations JSONL stream to Dev 1's `enrichBatch()` pipeline.<br/>• Add progress bar in Polaris: *"Enriching 1,420 products... (45% complete)"* using background polling. | Fully integrated batch engine processing large catalogs with progress feedback. |
| **Day 18** | • Write `engine/ENGINE_README.md`: setup guide, environment variables, schema definitions, known limitations, and prompt maintenance rules. | • UX polish: empty states, error boundaries, network retry toasts.<br/>• Verify zero storefront theme injection (check theme asset API calls = 0).<br/>• Verify 0ms storefront performance impact. | Engine documentation complete. App UI fully polished. |
| **Day 19** | • Final regression run: `npm run benchmark` across Golden Test Set.<br/>• Standby to support Dev 2 during pre-submission checks. | • Run official automated checks: `shopify app config lint`.<br/>• Fix any reviewer warnings or deprecation notices.<br/>• Prepare test account credentials and reviewer walkthrough instructions. | Automated pre-submission checks pass with 0 errors and 0 warnings. |
| **Day 20** | • **Code Freeze v1.0.**<br/>• Support PM in processing ongoing Sprint orders.<br/>• Begin research on v1.1 automated weekly rescan module behind a feature flag. | • Final smoke test on a clean dev store from scratch (Install $\rightarrow$ Scan $\rightarrow$ Approve $\rightarrow$ Undo $\rightarrow$ Billing).<br/>• Work with PM to finalize App Store listing (screenshots, icon, demo video).<br/>• **SUBMIT APP TO SHOPIFY APP STORE.** | **APP SUBMITTED TO SHOPIFY REVIEW QUEUE.** |

**Week 4 Milestone Check:**
- [ ] Dev 1: Average cost per SKU ≤ $0.05; concurrency handler survives 500-product batch.
- [ ] Dev 1: `engine/index.ts` exported and fully documented in `ENGINE_README.md`.
- [ ] Dev 2: GraphQL Bulk Operations streams 1,000+ products via JSONL cleanly.
- [ ] Dev 2: `shopify app config lint` passes with zero blockers.
- [ ] Team: Public App Store submission complete on Day 20.

---

## VI. Deployment & Go-to-Market Transition

```mermaid
stateDiagram-v2
    [*] --> Phase1_Sprints: Day 2 (PM Outbound)
    Phase1_Sprints --> Phase2_LiveApp: Day 20 (App Submitted)
    
    state Phase1_Sprints {
        [*] --> SendAudits: PM sends 20 micro-audits/day
        SendAudits --> CloseSprint: Client pays $990-$2,500
        CloseSprint --> ProcessCSV: Dev 1 runs npm run enrich
        ProcessCSV --> DeliverFile: Merchant imports clean CSV
        DeliverFile --> ProofAsset: Generate case study
    }

    state Phase2_LiveApp {
        [*] --> InReview: 4-6 weeks queue wait
        InReview --> ServiceCashFlow: PM continues selling Sprints ($4k-$8k)
        InReview --> BuildV11: Devs build weekly rescans behind flag
        InReview --> Approved: Shopify App Store Approval
        Approved --> OnboardSprintClients: Convert Sprint clients with 1-mo free
        OnboardSprintClients --> AppStoreOrganic: Collect verified 5-star reviews
    }
```

---

## VII. Analytics Solution Life Cycle Management

### Ongoing Monitoring Matrix

| Metric | Threshold | Action Triggered | Responsible |
| :--- | :--- | :--- | :--- |
| **Certification Accuracy** | < 95% on benchmark | Halt prompt changes; revert to last known good prompt. | Dev 1 |
| **Hallucinated Specs** | > 0 on hard fields | Critical release blocker. Investigate temperature setting and schema constraints. | Dev 1 |
| **Cost per SKU** | > $0.05 average | Run prompt compression; strip HTML boilerplate; consider Gemini Flash Lite. | Dev 1 |
| **Diff Approval Time** | > 3s per item in UI | Optimize React component re-renders; cache diff payloads in Redis/Prisma. | Dev 2 |
| **Undo Failure Rate** | > 0% of reversion attempts | Critical bug. Audit Prisma snapshot storage and GraphQL rollback mutation error handling. | Dev 2 |
| **App Uninstall Rate** | > 10% in 30 days | Review merchant feedback; audit whether suggested titles feel unnatural to merchants. | PM + Dev 2 |

### Schema Evolution Rules
* **Backward Compatibility:** All new schema fields must be marked `.nullable()` or have safe defaults. Existing snapshot records must never break.
* **Metafield Namespace Standard:** All custom fields reside under `equipment_spec.*` or `ppe_spec.*`. Never write to default `custom.*` namespaces to avoid naming collisions with other apps.
* **Deprecation Policy:** Provide 60-day migration notice before changing any metafield key format.

---

## Technical Stack & Git Monorepo Setup

### Monorepo Structure

```
shopify-equipment-ai/
├── .gitignore
├── package.json
├── shopify.app.toml
├── tsconfig.json
├── shared/                             # SHARED TYPES & SCHEMAS (Both Devs)
│   ├── schema/
│   │   ├── base.ts                    # Base product schema
│   │   ├── kitchen.ts                 # Commercial kitchen sub-schema
│   │   └── ppe.ts                     # PPE safety sub-schema
│   └── scoring/
│       └── readiness.ts               # 0-100 weighted readiness formula
├── engine/                            # DEV 1 DOMAIN (CLI & AI Pipeline)
│   ├── index.ts                       # Exported engine module for Dev 2
│   ├── cli/
│   │   ├── audit.ts                   # npm run audit -- <url>
│   │   ├── enrich-csv.ts              # npm run enrich -- <in> <out>
│   │   └── benchmark.ts               # npm run benchmark
│   ├── ai/
│   │   ├── gemini.ts                  # Gemini 2.0 Flash client
│   │   └── prompts.ts                 # Strict extraction instructions
│   ├── parsers/
│   │   ├── pdf-reader.ts              # Linked spec sheet PDF reader
│   │   └── csv-parser.ts              # Streaming CSV read/write
│   └── data/
│       ├── golden-raw.json            # 25 real scraped products
│       └── golden-truth.json          # Verified ground truth specs
└── app/                               # DEV 2 DOMAIN (Shopify Embedded App)
    ├── routes/
    │   ├── app._index.tsx             # Polaris dashboard & catalog health
    │   ├── app.approval-queue.tsx     # Side-by-side diff drawer UI
    │   ├── app.scan.tsx               # Server action calling engine
    │   └── webhooks.tsx               # Mandatory GDPR & lifecycle webhooks
    ├── components/
    │   ├── DiffDrawer.tsx             # Polaris side-by-side diff review
    │   └── StatusBadge.tsx            # Red/Yellow/Green readiness badge
    ├── services/
    │   ├── shopify-graphql.server.ts  # Admin API read/write queries
    │   ├── bulk-operations.server.ts  # Async JSONL streaming
    │   └── rollback.server.ts         # 1-click state undo engine
    └── db/
        └── schema.prisma              # Sessions & ProductSnapshot storage
```

---

## Open Questions for Team Discussion

> [!IMPORTANT]
> 1. **Metafield Import for Sprints:** Does Shopify's native CSV importer support custom metafield columns reliably, or should we recommend [Matrixify](https://apps.shopify.com/matrixify) ($20/mo) to Sprint clients who import CSVs manually? *(Dev 1 to verify on Day 4)*.
> 2. **Inaccessible Spec PDFs:** Some manufacturer PDFs are behind Cloudflare bot protection or login walls. The engine must catch fetch errors and fall back gracefully to text-only extraction. *(Dev 1 to verify on Day 9)*.
> 3. **Product vs. Variant Granularity:** A commercial reach-in refrigerator product may have 3 variants (1-door 115V, 2-door 115V, 3-door 208V). The engine should write voltage and capacity to **variant metafields** rather than product-level metafields when variant options differ. *(Dev 1 & Dev 2 alignment on Day 10)*.
