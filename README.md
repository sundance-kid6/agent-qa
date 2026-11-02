# Shopify Equipment & PPE AI: Spec Optimization Engine

[![Project Status](https://img.shields.io/badge/Project%20Status-Day%201%20Scaffold%20Active-blue.svg)](#current-project-status--roadmap)
[![Node Version](https://img.shields.io/badge/Node-v20%2B-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict%20NodeNext-blue.svg)](https://www.typescriptlang.org/)
[![Shopify API](https://img.shields.io/badge/Shopify%20API-GraphQL%20Admin-95BF47.svg)](https://shopify.dev/)

> **A compliance-gated catalog intelligence engine and Shopify embedded app.**  
> Automatically extracts, validates, and structures hidden technical specifications and certifications (NSF, UL/ETL, ANSI, Voltage, Phase, BTU) from messy catalogs and manufacturer PDFs into Shopify Metafields for AI shopping agents (ChatGPT, Gemini, Perplexity) and B2B buyers.

---

## Table of Contents
1. [The Problem & Core Value](#the-problem--core-value)
2. [How the System Works](#how-the-system-works)
3. [Architecture & Monorepo Structure](#architecture--monorepo-structure)
4. [Getting Started (Step-by-Step Setup)](#getting-started-step-by-step-setup)
5. [CLI Commands & Developer Workflows](#cli-commands--developer-workflows)
6. [Team Roles & Parallel Tracks](#team-roles--parallel-tracks)
7. [Current Project Status & Roadmap](#current-project-status--roadmap)
8. [Docker & Containerization Policy](#docker--containerization-policy)
9. [Contributing & Living Document Log](#contributing--living-document-log)

---

## The Problem & Core Value

### The B2B Compliance Blindspot
Independent Shopify stores selling **commercial kitchen equipment** and **PPE safety gear** lose high-ticket orders ($1,000–$10,000+) because their listings lack structured compliance metadata.
* **The Reality:** Suppliers paste raw manufacturer text or Chinese factory codes (`GB14934`) into description blocks, while crucial specs (voltage, phase, NSF-4, ANSI Z87.1) sit trapped inside external PDF spec sheets.
* **The Consequence:** When restaurant owners, safety managers, or AI shopping agents (ChatGPT, Gemini, Copilot) search for compliance-gated queries like:
  > *"Find me an NSF-certified 36-inch natural gas commercial range with 6 burners under $3,500"*
  
  ...these independent Shopify stores are **completely eliminated** from search filters and AI recommendations.
* **The Freight Disaster:** When a customer orders equipment with ambiguous specs (e.g. 115V vs 208V 3-phase), freight returns cost **$700–$900 per incident** in LTL liftgate shipping, uncrating penalties, and restocking fees.

### Our Solution
1. **Multimodal Ingestion:** Extracts verified specifications directly from product descriptions and linked manufacturer PDF spec sheets using Google Gemini 2.0 Flash.
2. **Zero-Hallucination Validation:** Enforces strict Zod schemas on all regulatory fields. If a certification is not 100% verified, it outputs `null` (never guess).
3. **Dual-Layer Delivery:**
   * **Custom Metafields (`equipment_spec.*`):** Powers native Shopify filters and feeds AI shopping crawlers.
   * **Clean HTML Spec Tables:** Formats responsive specification tables in product descriptions for human buyers.
4. **1-Click State Rollback:** Logs snapshots in Prisma before writing changes, enabling zero-data-loss reversion.

---

## How the System Works

```mermaid
flowchart TD
    subgraph Ingestion ["1. Data Ingestion (Dev 1)"]
        CSV[Shopify Product CSV Export] --> Ingest[CSV / Web Parser]
        StoreURL[Public Product URL] --> Ingest
        Ingest --> DetectPDF{Contains Spec PDF?}
        DetectPDF -- Yes --> FetchPDF[Fetch Manufacturer PDF Buffer]
        DetectPDF -- No --> ExtractText[Extract Title & Body HTML]
    end

    subgraph Intelligence ["2. AI & Validation Pipeline (Dev 1)"]
        FetchPDF --> Gemini[Gemini 2.0 Flash Multimodal]
        ExtractText --> Gemini
        Gemini --> ZodValidate[Zod 10-Field Compliance Schema]
        ZodValidate --> Scorer[Weighted Readiness Scorer 0-100]
    end

    subgraph Output ["3. Dual Delivery Layer (Dev 1 & Dev 2)"]
        Scorer --> SprintCSV[Week 1-3: Enriched CSV for Done-For-You Sprints]
        Scorer --> MicroAudit[Day 2: 1-Page Lead Magnet Audit PDF]
        Scorer --> AppQueue[Week 2-4: Polaris Approval Queue]
        AppQueue --> Writeback[GraphQL Mutations: Metafields + HTML Table]
        Writeback --> RollbackDB[(Prisma DB: 1-Click Undo Snapshots)]
    end
```

---

## Architecture & Monorepo Structure

```
shopify-equipment-ai/
├── shared/                             # SHARED TYPES & SCHEMAS (Both Devs)
│   ├── schema/                        # Base, Kitchen Equipment, and PPE Zod schemas
│   │   ├── base.ts                    # Title, dimensions, brand, confidence
│   │   ├── kitchen.ts                 # NSF, UL, Voltage, Phase, BTU, NEMA
│   │   └── ppe.ts                     # ANSI Z87.1, ASTM cut levels, OSHA
│   ├── scoring/                       # 0–100 Weighted Readiness Formula
│   └── types/                         # Common TypeScript interfaces
├── engine/                            # DEV 1 DOMAIN (CLI, AI Pipeline & Benchmarks)
│   ├── index.ts                       # Exported engine module for Dev 2
│   ├── ai/                            # Gemini 2.0 Flash client & system prompts
│   ├── cli/                           # CLI commands: audit, enrich, benchmark
│   ├── data/                          # Golden Test Set (raw products & ground truth)
│   └── parsers/                       # Streaming CSV parser & linked PDF reader
├── app/                               # DEV 2 DOMAIN (Shopify Embedded App)
│   ├── components/                    # Polaris UI: DiffDrawer, StatusBadge
│   ├── routes/                        # React Router embedded app routes
│   ├── services/                      # GraphQL Admin API, Bulk Ops, Rollback
│   └── db/                            # Prisma ORM schema & ProductSnapshot storage
├── audits/                            # Output directory for 1-page outreach PDF audits
├── plans/                             # Phased engineering roadmaps & launch plans
├── references/                        # Research notes & technical framework docs
├── .env.example                       # Environment template (API keys)
├── package.json                       # Dependencies & execution scripts
├── requirements.txt                   # Auxiliary Python data utilities
└── tsconfig.json                      # Strict NodeNext TypeScript configuration
```

---

## Getting Started (Step-by-Step Setup)

Follow these steps to set up the development environment from scratch:

### 1. Prerequisites
* **Node.js:** `v20.x` or higher (verified on Node `v24.14.0`)
* **npm:** `v10.x` or higher
* **Git:** Installed and configured
* **Google AI Studio API Key:** Get a free key at [aistudio.google.com](https://aistudio.google.com/)

### 2. Clone the Repository
```bash
git clone https://github.com/sundance-kid6/shopify-equipment-ai.git
cd shopify-equipment-ai
```

### 3. Install Dependencies
```bash
npm install
```

*(Optional: If using Python helper scripts for local PDF data analysis:)*
```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables
Copy the template and supply your Gemini API key:
```bash
cp .env.example .env
```
Open `.env` in your editor and populate:
```env
GEMINI_API_KEY=your_actual_google_ai_studio_api_key_here
DATABASE_URL="file:./dev.db"
NODE_ENV=development
```
*(Note: `.env` is permanently ignored by Git to protect your private credentials).*

### 5. Verify Environment
Run the typechecker to verify everything compiles cleanly:
```bash
npm run typecheck
```

---

## CLI Commands & Developer Workflows

The engine provides standalone CLI commands designed for rapid testing, Sprint delivery, and outbound sales:

### 1. Micro-Audit Lead Magnet (Outreach Tool)
Inspects a public product URL, analyzes its compliance readiness, and generates a branded 1-page HTML audit report:
```bash
npm run audit -- https://store.com/products/atosa-40lb-fryer
```
*Output:* Saves a visual audit report in `./audits/audit-[handle].html` highlighting missing NSF/voltage specs.

### 2. Done-For-You Sprint CSV Enricher
Batch-processes a standard Shopify product export CSV, extracts technical specs, appends metafield columns, and measures processing costs:
```bash
npm run enrich -- input_catalog.csv output_enriched.csv
```
*Output:* Creates `output_enriched.csv` ready to re-import into Shopify, and appends token costs to `cost-log.csv`.

### 3. Golden Test Set Benchmark
Runs the extraction pipeline across 25 hand-curated real-store products with verified manufacturer ground truth:
```bash
npm run benchmark
```
*Output:* Reports exact-match certification accuracy (Target: $\ge 95\%$) and flags any hallucinations.

### 4. Visual Database Dashboard (Prisma Studio)
Opens a visual browser GUI to view, inspect, and edit the local database tables (`Session`, `ProductSnapshot`, `BatchAudit`) without writing SQL:
```bash
npx prisma studio --schema app/db/schema.prisma
# or using the npm shortcut:
npm run prisma:studio
```
*Output:* Automatically launches your browser at **`http://localhost:5555`** displaying interactive data tables. Press `Ctrl + C` in the terminal when done.

*(Note: If you ever make edits to `app/db/schema.prisma`, sync your local database with: `npx prisma db push --schema app/db/schema.prisma`)*

---

## Team Roles & Parallel Tracks

| Role | Person | Primary Responsibilities |
| :--- | :--- | :--- |
| **Dev 1 (Engine Core)** | Max | Ingestion pipeline, Gemini 2.0 Flash multimodal extraction, 10-field Zod compliance schemas, Golden Test Set benchmarking, token cost guardrails ($\le \$0.05/\text{SKU}$), and Sprint CSV processing. |
| **Dev 2 (App & Platform)**| Rakshitha | Shopify CLI scaffold, React Router + Vite, Polaris Approval Queue (Diff Drawer), Prisma state snapshots for **1-Click Undo**, GraphQL writeback mutations, and mandatory GDPR webhooks. |
| **Product Manager (PM)** | Finn | Outbound outreach (20 audits/day), selling $990–$2,500 Done-For-You Sprints, quality spot-checking Sprint outputs, customer discovery calls, and App Store listing assets. |

---

## Current Project Status & Roadmap

| Phase | Timeline | Key Deliverables | Status |
| :--- | :--- | :--- | :--- |
| **Pre-Day 1: Setup** | Day 0 | Monorepo scaffold, `.env` templates, `package.json`, Git repo synced | 🟢 **Complete** |
| **Week 1: Foundation** | Days 1–5 | Zod schemas, readiness scoring, Micro-Audit CLI, 20 store outreach test | 🟡 **In Progress (Day 1)** |
| **Week 2: Intelligence** | Days 6–10 | 25-item Golden Test Set, Gemini PDF multimodal, Polaris Diff Drawer, 1-Click Undo | ⚪ Scheduled |
| **Week 3: Live Fire** | Days 11–15 | Live Sprint deliveries 1 & 2, app engine connection, GDPR webhooks, billing API | ⚪ Scheduled |
| **Week 4: Harden & Ship** | Days 16–20 | Cost optimization ($\le \$0.05$), GraphQL Bulk Operations, pre-submission lint, **App Store Submission** | ⚪ Scheduled |

---

## Docker & Containerization Policy

### Do We Need Docker for Day 1?
**No. Introducing Docker before or during Day 1 is an anti-pattern.**

#### Technical Rationale:
1. **Local CLI Speed:** In Weeks 1–2, Dev 1 is developing and benchmarking local Node.js CLI scripts (`npm run audit`, `npm run enrich`). Running CLI scripts natively via `tsx` provides sub-second feedback and direct file access. Dockerizing a CLI adds volume mounting overhead, slower rebuilds, and unnecessary friction.
2. **Shopify CLI & Tunnel Incompatibilities:** Dev 2 runs `shopify app dev`, which automatically provisions local Cloudflare tunnels, handles App Bridge session tokens, and opens local browser sessions into Shopify Admin. Running Shopify CLI inside Docker containers frequently introduces port-binding and WebSocket callback issues on Windows.
3. **Zero Native OS Dependencies:** Our stack is pure TypeScript (Node v20+) and SQLite via Prisma. It runs identically across Windows, macOS, and Linux without OS-level container isolation.
4. **When We Will Add Docker:** Dockerization will be introduced in **Week 4** when preparing the production web server for cloud deployment (e.g., Fly.io, Railway, or AWS ECS). A production `Dockerfile` will be added then in under 15 minutes.

---

## Contributing & Living Document Log

*This is a living document that is continuously updated as milestones are reached.*

### Change Log:
* **2026-11-02 (Day 0):** Project repository initialized. Created monorepo directory layout, TypeScript/NodeNext configuration, dependency manifest, `.env` template, and Git synchronization. Established living documentation.
