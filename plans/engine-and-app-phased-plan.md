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

### Plain-English Overview: How Data Moves Through the System
Before looking at the technical diagrams and database definitions, here is how product information physically moves through our engine from raw chaos to verified compliance:

* **Where the data originates:** We pull product information from three distinct sources:
  1. **Merchant CSV Exports:** The standard spreadsheet a store owner downloads from their Shopify admin. It contains product titles, body HTML, tags, and prices, but is usually missing structured specifications.
  2. **Linked Manufacturer Spec Sheet PDFs:** Often, a merchant's product description contains a link like *"Click here for spec sheet (PDF)"*. Crucial specs like voltage, phase, and NSF marks are trapped inside these PDFs. Our engine detects and downloads these files.
  3. **Shopify GraphQL Admin API:** For the embedded app, we query the merchant's live store database directly to fetch product details and existing metafields.
* **How Dev 1 processes it:** Our ingestion pipeline takes this raw text and PDF data, feeds it to Google Gemini 2.0 Flash alongside strict validation rules (Zod schemas), and calculates an objective **0–100 Readiness Score**.
* **How Dev 2 protects the merchant:** Before any change is written back to Shopify, our database saves an exact copy of the product's original state. This powers our **1-Click Undo** guarantee: if a merchant dislikes an edit, their original listing is restored instantly with zero data loss.
* **Where the output goes:** In Weeks 1–3, the output is a pristine, enhanced CSV file delivered directly to Sprint clients. In Week 4+, the output writes directly to live Shopify Metafields (`equipment_spec.*`) and generates clean spec tables in the product description.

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

#### Plain-English Model Breakdown: What Each Table Does
* **`Session` (Authentication & Security):**  
  Stores the merchant's active Shopify store domain (e.g., `thepremierrestaurantwarehouse.myshopify.com`) and their secure OAuth access token. This ensures our app only reads and writes data for authorized stores that have actively installed our software.
* **`ProductSnapshot` (The 1-Click Undo Time Machine):**  
  This is the core of our zero-risk merchant promise. Before we modify a product on Shopify, this table saves an exact freeze-frame snapshot of the product: its previous title, original description HTML, and all previous metafields. If Billy clicks "Undo" on an Atosa fryer, our app queries this record and immediately overwrites Shopify with the original untouched data.
* **`BatchAudit` (Audit Ledger & History):**  
  Logs high-level metrics for every catalog scan: how many total products were evaluated, what the store's average compliance score was, how many critical gaps (e.g., missing NSF/voltage tags) were discovered, and when the audit occurred. This powers the merchant's progress dashboard over time.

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

### Shopify CSV Format (What Dev 1 Receives and Returns)

#### Plain-English Breakdown of the Data Files
* **What Billy Exports from Shopify:** Billy downloads a standard product CSV. It has columns like `Title` (e.g. `ATFS-40`), `Body (HTML)` (a wall of text), and `Price`, but all certification and specification columns are missing.
* **What Dev 1 Returns to Billy:** Dev 1 keeps all of Billy's original columns untouched (so Shopify recognizes the product `Handle` without creating duplicate listings), and appends our verified spec columns to the right side of the sheet.
* **Why this format works:** Billy doesn't have to install any unverified third-party software to get the benefit of our work. He simply clicks `Products` $\rightarrow$ `Import` $\rightarrow$ `Overwrite existing products`. In 30 seconds, his entire live store is updated with structured metafields.

**Input columns (standard Shopify export):**  
`Handle`, `Title`, `Body (HTML)`, `Vendor`, `Product Category`, `Type`, `Tags`, `Image Src`, `Image Alt Text`, `Variant SKU`, `Variant Price`

**Output columns (Pure Native Shopify Format):**  
All original columns preserved, plus native Shopify metafield columns (strictly dropping third-party bracketed syntax like `[single_line_text_field]` used by Matrixify so merchants can import directly using Shopify's free built-in CSV importer):
* `equipment_spec.certifications_sanitation`
* `equipment_spec.certifications_safety`
* `equipment_spec.power_source`
* `equipment_spec.voltage`
* `equipment_spec.electrical_phase`
* `equipment_spec.plug_type_nema`
* `equipment_spec.gas_btu`
* `equipment_spec.dimensions_wxdxh`
* `equipment_spec.capacity`
* `equipment_spec.refrigerant`

Plus PPE sub-schema columns (when applicable):
* `ppe_spec.ansi_rating`
* `ppe_spec.astm_cut_level`
* `ppe_spec.osha_compliant`
* `ppe_spec.chemical_resistance`

---

### Golden Test Set Construction (Week 2)

#### Plain-English Overview: Why We Need Ground Truth
In machine learning and AI engineering, you cannot judge an engine's accuracy without a **Golden Test Set** (an answer key). 
* **The Danger of Untested AI:** If our prompt extracts "115V" when an oven is actually "208V 3-phase", the merchant eats an $800 freight return disaster.
* **How We Build the Answer Key:** Dev 1 hand-curates **25 real, messy products** from live Shopify stores. For every product, Dev 1 manually tracks down the official manufacturer engineering cut-sheet (e.g. from Atosa USA or True Refrigeration) and records the verified, certified specs into `golden-truth.json`.
* **How We Score:** Every time Dev 1 updates a prompt or adjusts Gemini settings, the benchmark tool runs against this answer key. If accuracy drops below 95%, the change is rejected.

| Source Store | # Products | Sub-Vertical | Ground Truth Source |
| :--- | :--- | :--- | :--- |
| Uncle Wiener's Wholesale | 5 | Commercial Dishwashers / Cooking | Manufacturer product pages (official sites) |
| The Restaurant Warehouse | 5 | Refrigeration / Prep Tables | Manufacturer spec PDFs |
| Voltage Coffee Supply | 5 | Commercial Espresso / Grinders | Manufacturer spec PDFs |
| Russo Power Equipment | 5 | PPE / Safety Gloves / Eyewear | Manufacturer ANSI/ASTM ratings |
| Miscellaneous small stores | 5 | Mixed equipment + PPE | Cross-referenced from multiple sources |

**Total: 25 products with verified ground truth specifications.**

---

## IV. Methodology (Approach)

### Plain-English Overview: Our Scientific Approach
Our extraction and optimization methodology relies on three foundational pillars designed to eliminate guesswork and deliver verified B2B accuracy:

1. **A Modular Schema Architecture:**  
   Instead of forcing every product into a rigid, one-size-fits-all mold, we create a shared **Base Product Schema** (fields every item has: title, brand, dimensions, description) and extend it with specialized industry sub-schemas:
   * **Kitchen Equipment:** Requires physical engineering specs like power source (Gas vs. Electric), voltage/phase (115V 1-phase vs. 208V 3-phase), gas BTU ratings, and health-code sanitation marks (NSF-4, NSF-7).
   * **PPE Safety Gear:** Requires workplace compliance ratings like ANSI Z87.1 (impact eye protection), ASTM cut resistance levels (A1 to A9 for gloves), and OSHA regulatory standards.
2. **The "Digital Bouncer" (Zod Validation):**  
   We never let raw LLM output write directly to a database. Zod acts as an uncompromising filter: if the AI attempts to invent a certification, misspell a technical unit, or output ambiguous voltage, Zod rejects the output instantly.
3. **Phased Technical Execution:**  
   * **Week 1:** Focuses purely on extracting data from existing text and HTML descriptions to launch our outreach audit CLI and deliver early CSV Sprints.
   * **Week 2:** Introduces multimodal PDF reading, allowing Gemini to extract deeply buried tables from manufacturer spec sheets that competitors cannot parse.

### Unified Schema Architecture (`shared/schema/`)

```typescript
// shared/schema/base.ts
import { z } from "zod";

// Field-level evidence object powering Rakshitha's Polaris Diff Drawer citations
export const EvidenceSchema = <T extends z.ZodTypeAny>(valueSchema: T) =>
  z.object({
    value: valueSchema,
    source: z.enum(["PRODUCT_TEXT", "PDF_SPEC_SHEET", "UNVERIFIED"]),
    quote: z.string().describe("Exact snippet or table row confirming this specification"),
  });

// Variant-level overrides for multi-model appliances (e.g. 1-door 115V vs 3-door 208V)
export const VariantOverrideSchema = z.object({
  variant_id: z.string().nullable(),
  sku: z.string().nullable(),
  title: z.string().nullable(),
  voltage: EvidenceSchema(z.string().nullable()).optional(),
  electrical_phase: EvidenceSchema(z.enum(["1-Phase", "3-Phase"]).nullable()).optional(),
  plug_type_nema: EvidenceSchema(z.string().nullable()).optional(),
  dimensions_wxdxh: z.object({
    width_in: z.number().nullable(),
    depth_in: z.number().nullable(),
    height_in: z.number().nullable(),
  }).optional(),
  capacity: z.string().nullable().optional(),
});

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
  confidence_score: z.number().min(0).max(1),
  variants: z.array(VariantOverrideSchema).optional().describe("Variant-level specs when sizes/voltages differ"),
});

// shared/schema/kitchen.ts
export const KitchenEquipmentSchema = BaseProductSchema.extend({
  vertical: z.literal("KITCHEN_EQUIPMENT"),
  sanitation_certifications: EvidenceSchema(z.array(z.string())).describe("NSF-4, NSF-7, ETL-Sanitation, CSA"),
  electrical_safety_certifications: EvidenceSchema(z.array(z.string())).describe("UL, cULus, ETL, CE"),
  power_source: EvidenceSchema(z.enum(["Electric", "Natural Gas", "Liquid Propane", "Dual Fuel", "Manual"])),
  voltage: EvidenceSchema(z.string().nullable()).describe("e.g. 115V, 208V, 240V, 480V"),
  electrical_phase: EvidenceSchema(z.enum(["1-Phase", "3-Phase"]).nullable()),
  plug_type_nema: EvidenceSchema(z.string().nullable()).describe("e.g. NEMA 5-15P, NEMA 6-20P, Hardwired"),
  gas_rating_btu: EvidenceSchema(z.number().int().nullable()),
  refrigerant_type: EvidenceSchema(z.string().nullable()).describe("e.g. R290 Hydrocarbon, R404A"),
});

// shared/schema/ppe.ts
export const PPESafetySchema = BaseProductSchema.extend({
  vertical: z.literal("PPE_SAFETY"),
  ansi_rating: EvidenceSchema(z.string().nullable()).describe("e.g. ANSI Z87.1, ANSI Z89.1, ANSI/ISEA 105"),
  astm_cut_level: EvidenceSchema(z.string().nullable()).describe("e.g. A1 through A9"),
  osha_compliant: EvidenceSchema(z.boolean().nullable()),
  chemical_resistance: EvidenceSchema(z.array(z.string())),
  en_standard: EvidenceSchema(z.string().nullable()).describe("e.g. EN 388, EN 166"),
  protection_type: z.string().nullable().describe("Eye, Respiratory, Hand, Head, Foot"),
});
```

### Extraction Pipeline (2-Phase)

#### Plain-English Pipeline Breakdown: How the AI Extracts Specs
* **Phase 1 (Week 1 — Rapid Text Extraction):**  
  We take the raw product title and description HTML and send it to Gemini 2.0 Flash with temperature set to `0.0` (pure deterministic extraction, zero creative guessing). The model is strictly instructed: *"Extract only facts explicitly stated. If not found, output null."* The result is validated against our Zod schema and scored. This allows us to start auditing stores and delivering early Sprints immediately without waiting for complex PDF parsing.
* **Phase 2 (Week 2 — Deep Multimodal Spec Sheet Reading):**  
  We enhance the engine by automatically scanning product descriptions for linked PDF spec sheets (e.g., `<a href="...spec.pdf">`). When found, the engine downloads the PDF document and sends the raw document bytes directly into Gemini 2.0 Flash alongside the text. This extracts technical tables, electrical wiring schematics, and certification stamps that never appeared in the merchant's web text.

**Phase 1 (Week 1): Text-Only Extraction**
```
Raw Title + Body HTML
       │
       ▼
┌─────────────────────────┐
│  Gemini 2.0 Flash       │
│  temperature: 0.0       │
│  responseSchema: Zod    │
│  System Prompt:         │
│  "Extract ONLY specs    │
│   explicitly stated.    │
│   Output null if not    │
│   found. NEVER GUESS    │
│   certifications."      │
└─────────────┬───────────┘
              │
              ▼
┌─────────────────────────┐
│  Zod Schema Validation  │
│  (Type-safe parsing)    │
└─────────────┬───────────┘
              │
              ▼
┌─────────────────────────┐
│  Readiness Scorer       │
│  (Weighted 0-100)       │
└─────────────────────────┘
```

**Phase 2 (Week 2): Add PDF Spec Sheet Ingestion**
```
Raw Title + Body HTML
       │
       ├──► Detect PDF links in description HTML
       │         │
       │         ▼
       │    Fetch PDF Buffer
       │         │
       │         ▼
       └──► Gemini 2.0 Flash (Multimodal)
                 │
                 │  Send text + PDF as inlineData
                 │
                 ▼
            Zod Schema Validation
                 │
                 ▼
            Readiness Scorer (0-100)
```

### Readiness Scoring Formula

#### Plain-English Scoring Breakdown: The Catalog Credit Score
Just like a credit score tells a bank how risky a borrower is, our **0–100 Readiness Score** tells an equipment merchant how invisible their products are to search engines and AI agents.
* **Certifications (30 Points):** This is the heaviest compliance gate. If an item is missing sanitation (NSF) or electrical safety (UL/ETL) marks, it immediately loses up to 30 points because health inspectors will red-tag it.
* **Core Operational Specs (30 Points):** Evaluates whether a buyer knows how to plug it in or hook it up (Voltage, Phase, Plug Type, Gas Type, BTU, Dimensions). Missing these specs is what causes $700 freight return disasters.
* **GEO Title Structure (20 Points):** Rewards titles that follow the proven search formula: `[Brand] + [Model] + [Equipment Type] + [Core Spec] + [Certification]`. Cryptic model numbers like `ATFS-40` get heavily penalized.
* **Description & Alt Text (20 Points):** Rewards clean, readable bulleted specification tables and descriptive image alt tags that visual AI crawlers require.

$$\text{Score} = \underbrace{W_{\text{cert}} \cdot S_{\text{cert}}}_{30} + \underbrace{W_{\text{spec}} \cdot S_{\text{spec}}}_{30} + \underbrace{W_{\text{title}} \cdot S_{\text{title}}}_{20} + \underbrace{W_{\text{desc}} \cdot S_{\text{desc}}}_{20}$$

| Component | Weight | Scoring Criteria |
| :--- | :--- | :--- |
| **Certifications** | 30 pts | 20 pts: ≥1 sanitation cert (NSF/ETL-S) present. 10 pts: ≥1 electrical/safety cert (UL/ETL/cUL or ANSI for PPE). |
| **Core Specs** | 30 pts | 10 pts: Power source identified (Electric/Gas/Manual). 10 pts: Voltage+Phase or Gas BTU specified. 10 pts: Dimensions present. |
| **GEO Title** | 20 pts | 10 pts: Contains brand + equipment type. 5 pts: Contains primary spec (voltage or gas). 5 pts: Contains certification mention. |
| **Description Quality** | 20 pts | 10 pts: Structured spec bullets or table in HTML. 10 pts: At least 1 image has descriptive alt text. |

**Badges:**
* 🔴 **Red (0–49):** Critical compliance data missing. AI agents will filter this product out.
* 🟡 **Yellow (50–79):** Partially structured. Some specs present but gaps remain.
* 🟢 **Green (80–100):** Agent-Ready. Full compliance metadata verified and structured.

---

### Deterministic Source Verification (Truth Filter: `engine/ai/verifier.ts`)

#### Why Zod Alone Is Not Enough
* **Zod validates structure, NOT truth:** If an LLM hallucinates `"sanitation_certifications": { "value": ["NSF-4"], ... }` on an uncertified stove, Zod passes it because it matches the schema type.
* **The Deterministic Truth Filter:** Dev 1 introduces a dedicated verification module (`engine/ai/verifier.ts`) that runs immediately after the LLM output:
  1. It performs exact and case-insensitive substring/regex matches of extracted values and evidence quotes against the raw product description HTML and extracted PDF text.
  2. If an extracted certification (e.g., `NSF-4`) or critical electrical spec does not appear in the source text or PDF buffer, the verifier **automatically nullifies the field** (`value: null`, `source: "UNVERIFIED"`), logs an alert `[HALLUCINATION BLOCKED]`, and docks the product's readiness score.
  3. This guarantees that **zero fabricated safety claims** ever reach the merchant's live store or Sprint CSV.

---

### LLM Provider Decoupling: Adapter Pattern (`engine/ai/adapter.ts`)

#### Eliminating Vendor Lock-in & Outage Vulnerability
To prevent reliance on a single AI vendor and insulate against API rate limits or outages, Dev 1 implements the **Provider Adapter Pattern**:

```typescript
// engine/ai/adapter.ts
export interface ExtractionProvider {
  name: string;
  extract(title: string, bodyHtml: string, pdfBuffer?: Buffer): Promise<any>;
}

// Primary: Google Gemini 2.0 Flash (Native PDF multimodal, sub-cent token pricing)
export class GeminiFlashProvider implements ExtractionProvider { ... }

// Fallback: OpenAI GPT-4o-mini (Strict structured outputs, drop-in replacement)
export class OpenAIProvider implements ExtractionProvider { ... }
```
* **Primary Path:** `GeminiFlashProvider` handles 100% of standard production runs due to native multimodal PDF table parsing and sub-$0.01 per product economics.
* **Circuit Breaker Fallback:** If Google API returns HTTP 429/500 errors, the engine seamlessly routes text requests to `OpenAIProvider` without requiring any changes to Dev 2's Polaris UI or server routes.

---

### Merchant Trust Guardrails: Safe Undo & Quota Protection

#### 1. Safe Undo Isolation (`app/services/rollback.server.ts`)
* **The Risk:** If a merchant manually edits a product's price, inventory, or promotional banner after our engine runs, a naive "Undo" would overwrite their manual work.
* **The Policy:** Our rollback logic strictly reverts **only the fields our engine touched** (`equipment_spec.*` metafields and the generated HTML technical spec table). All core merchant fields (prices, variants, SKUs, inventory quantities, images) remain 100% untouched.

#### 2. Processing Allowances & Plan Quotas
* **The Risk:** An uncapped bulk run could blow past merchant tier limits or cause run-away LLM token costs.
* **The Policy:** Dev 2 gates catalog scans at the Polaris UI and API level:
  * The app queries the merchant's current billing tier and monthly usage count in Prisma *before* calling Dev 1's engine.
  * If a merchant on the Free Tier attempts to process an 11th product, the scan button is disabled and displays an upgrade modal (*"Upgrade to Starter for $49/mo to process 500 products"*).

---

## V. Parallel Engineering Plan (Weeks 1–4)

---

### WEEK 1: Foundation, Scaffold & Demand Validation
*Theme: Dev 1 establishes the AI pipeline and outreach audit tool; Dev 2 establishes the Shopify embedded app foundation, dev store, and UI shell.*

| Day | Dev 1 (Engine) Tasks | Dev 2 (App & Platform) Tasks | Handshake & Deliverables |
| :--- | :--- | :--- | :--- |
| **Day 1** | • Initialize TypeScript monorepo (`package.json`).<br/>• Create `shared/schema/` with `EvidenceSchema` and `VariantOverrideSchema`.<br/>• Write `shared/scoring/readiness.ts` (0–100 formula). | • Create Shopify Partner Account & Dev Store (`restaurant-ppe-sandbox.myshopify.com`).<br/>• Run `shopify app init` using official React Router + Vite template.<br/>• Configure OAuth credentials & App Bridge 4.0.<br/>• Set up shared Git repo & branch protection. | **Milestone 1A:** Dev store live, shared repo initialized, schemas locked. |
| **Day 2** | • Build `engine/cli/audit.ts` (Micro-Audit CLI).<br/>• Fetch public Shopify product JSON (`<store>/products/<handle>.json`).<br/>• Connect Gemini 2.0 Flash text extraction with Zod schema. | • Build `app/services/shopify-graphql.server.ts` to query live store products.<br/>• Set up Prisma ORM and create `Session` and `ProductSnapshot` tables.<br/>• Verify session token exchange inside Shopify Admin. | Audit CLI works on 1 product. Dev 2 verifies clean OAuth handshake. |
| **Day 3** | • Harden audit CLI for edge cases (missing descriptions, passworded stores).<br/>• Generate 10 test HTML audit reports from stores in Finn's notes.<br/>• Hand audit template to PM for cold outreach. | • Build Polaris dashboard layout shell (`app/routes/app._index.tsx`).<br/>• Render product data table querying live store products with mock readiness badges (🔴/🟡/🟢).<br/>• Add empty states and loading skeletons. | **Milestone 1B:** Polaris table lists store products with status badges. PM starts sending 20 audits. |
| **Day 4** | • Build `engine/cli/enrich-csv.ts` with **Pure Native Shopify headers** (`equipment_spec.voltage`, etc.).<br/>• Build `engine/ai/verifier.ts` (Deterministic Source Verifier to block hallucinations).<br/>• Add token/cost logging to `cost-log.csv`. | • Build product list pagination and status filter tabs (*All, Critical Gaps, Ready*).<br/>• Implement search/filter bar by product title and SKU in Polaris.<br/>• Test native CSV import compatibility on dev store. | Native CSV enricher runs on test CSV. Polaris product list supports filtering. |
| **Day 5** | • Stress-test CSV enrichment on 50 scraped equipment products.<br/>• Log token costs and verify source verifier catches edge cases.<br/>• Tune system prompt for dual-voltage and Chinese-standard items. | • Build the **Side-by-Side Diff Drawer** in Polaris (`app/components/DiffDrawer.tsx`) using mock schema JSON.<br/>• Display evidence citations and variant specs in Diff Drawer.<br/>• **Evaluate Demand Gate with PM:** check email reply status. | **Milestone 1C Complete:** Working dev app displaying products and interactive Diff Drawer. PM checks 20 audit replies. |

**Week 1 Milestone Check:**
- [ ] Dev 1: `npm run audit -- <url>` generates clean 1-page compliance audit HTML.
- [ ] Dev 1: `npm run enrich -- input.csv output.csv` outputs Pure Native Shopify CSV (no Matrixify syntax).
- [ ] Dev 1: `engine/ai/verifier.ts` deterministically strips unbacked claims.
- [ ] Dev 2: Shopify app installed on `restaurant-ppe-sandbox`, embedded via App Bridge with zero auth bugs.
- [ ] Dev 2: Polaris table displays products; clicking a product opens the Side-by-Side Diff Drawer with evidence tooltips.
- [ ] PM: Sent ≥ 20 audits to prospect stores.

---

### WEEK 2: Intelligence & Approval Queue (State Rollback)
*Theme: Dev 1 adds PDF multimodal intelligence and benchmarks accuracy; Dev 2 builds the core merchant trust engine: Selective 1-Click Undo and live GraphQL writebacks.*

| Day | Dev 1 (Engine) Tasks | Dev 2 (App & Platform) Tasks | Handshake & Deliverables |
| :--- | :--- | :--- | :--- |
| **Day 6** | • Assemble 25-item Golden Test Set from Uncle Wiener's, Restaurant Warehouse, Voltage Coffee, Russo Power.<br/>• Save raw product payloads in `engine/data/golden-raw.json`. | • Connect Prisma `ProductSnapshot` table to store pre-change product states.<br/>• Implement snapshot capture routine before any write action executes.<br/>• Add `status` tracking (`PENDING`, `APPLIED`, `REVERTED`). | Golden test data locked. Snapshot DB model ready for state logging. |
| **Day 7** | • Manually research official manufacturer spec sheets for ground truth.<br/>• Record verified specs in `engine/data/golden-truth.json`. | • Implement Shopify GraphQL `productUpdate` mutation (writes clean title and formatted spec table to `bodyHtml`).<br/>• Implement `metafieldsSet` mutation (writes to `equipment_spec.*`). | Ground truth dataset verified. Writeback mutations verified on dev store. |
| **Day 8** | • Build `engine/cli/benchmark.ts` to test extraction accuracy.<br/>• Implement exact-match scoring on hard constraints (NSF, UL, ANSI).<br/>• Run first baseline benchmark (target ≥90%). | • Wire Diff Drawer approval buttons: `Approve & Apply`, `Edit Manually`, `Skip`.<br/>• Build bulk-selection action: *"Approve 10 Selected Products"*, saving batch snapshots. | Automated benchmark CLI working. Approval actions execute GraphQL mutations. |
| **Day 9** | • Add PDF spec sheet ingestion (`engine/parsers/pdf-reader.ts`).<br/>• Build `engine/ai/adapter.ts` with `GeminiFlashProvider` (primary) and `OpenAIProvider` (fallback).<br/>• Re-run benchmark to evaluate PDF accuracy lift (target ≥95%). | • Build the **1-Click Undo Reversion Engine** (`app/services/rollback.server.ts`).<br/>• Implement **Selective Reversion**: revert only `equipment_spec.*` metafields and spec table, preserving manual price/inventory edits.<br/>• Add Polaris toast notification: *"Changes reverted successfully."* | PDF spec extraction operational with fallback adapter. 1-Click Undo tested on dev store with zero data corruption. |
| **Day 10** | • Tune prompts to eliminate misclassifications (e.g., NSF-4 vs. NSF-7).<br/>• Finalize Sprint CSV output format with verified native metafield headers.<br/>• Confirm enriched CSV imports cleanly into Shopify dev store. | • Test full interactive loop on dev store: Scan product $\rightarrow$ Review Diff Drawer with citations $\rightarrow$ Apply to live store $\rightarrow$ Click Undo $\rightarrow$ Confirm state matches original.<br/>• Implement plan quota check before scan button. | **Sprint & Approval Production Ready:** Dev 1 has CSV engine ready for Sprint #1; Dev 2 has approval and selective undo running. |

**Week 2 Milestone Check:**
- [ ] Dev 1: Golden Test Set (25 items) achieves ≥95% exact-match on certifications with 0 hallucinations.
- [ ] Dev 1: Gemini multimodal extracts technical specs directly from manufacturer PDF spec sheets with OpenAI fallback adapter.
- [ ] Dev 2: Polaris Diff Drawer displays clear Before vs. After comparison with field citations.
- [ ] Dev 2: Selective 1-Click Undo successfully rolls back titles and metafields while preserving manual edits.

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
