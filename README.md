# Shopify Equipment & PPE AI: Spec Optimization Engine

An agentic catalog intelligence and B2B compliance enrichment engine for Shopify stores selling commercial restaurant equipment and PPE safety gear.

---

## Architecture Overview

This project is organized as a unified TypeScript monorepo to enable concurrent development between **Dev 1 (Engine)** and **Dev 2 (App & Platform)**:

```
shopify-equipment-ai/
├── shared/                             # Shared Zod Schemas & Scoring Logic
│   ├── schema/                        # Base, Kitchen Equipment, and PPE schemas
│   ├── scoring/                       # 0–100 Weighted Readiness Formula
│   └── types/                         # Common TypeScript interfaces
├── engine/                            # Dev 1 Domain: CLI, AI Extraction & Benchmarks
│   ├── ai/                            # Gemini 2.0 Flash client & system prompts
│   ├── cli/                           # CLI commands: audit, enrich-csv, benchmark
│   ├── data/                          # Golden Test Set (raw & ground truth)
│   └── parsers/                       # CSV streaming and linked PDF spec readers
├── app/                               # Dev 2 Domain: Shopify Embedded App
│   ├── components/                    # Polaris UI: DiffDrawer, StatusBadge
│   ├── routes/                        # React Router routes (app._index, app.scan)
│   ├── services/                      # GraphQL Admin API, Bulk Ops, Rollback
│   └── db/                            # Prisma ORM models & ProductSnapshot storage
├── audits/                            # Output directory for 1-page outreach PDF audits
├── references/                        # Research notes and architecture frameworks
├── plans/                             # Launch plans and engineering roadmaps
├── .env.example                       # Environment template (API keys)
├── package.json                       # Node.js dependencies & CLI scripts
├── requirements.txt                   # Python auxiliary utilities (PDF/data inspection)
└── tsconfig.json                      # Strict TypeScript compiler config
```

---

## Quickstart & Setup

### 1. Prerequisites
* **Node.js:** `≥ 20.x` (Recommended: v24.x)
* **npm:** `≥ 10.x`
* **Python:** `≥ 3.10` (Optional, for auxiliary PDF inspection scripts)

### 2. Environment Setup
Copy `.env.example` to `.env` and supply your API keys:
```bash
cp .env.example .env
```
Key variables required:
* `GEMINI_API_KEY`: Google AI Studio key for Gemini 2.0 Flash multimodal extraction.
* `DATABASE_URL`: Prisma database connection (defaults to `file:./dev.db`).

### 3. Install Dependencies
```bash
# Node.js / TypeScript dependencies
npm install

# Optional: Python helper libraries
pip install -r requirements.txt
```

---

## Core CLI Commands (Dev 1 Engine)

```bash
# 1. Generate 1-page compliance audit from a public Shopify product URL
npm run audit -- <product_url>

# 2. Enrich a Shopify product CSV export for Done-For-You Sprints
npm run enrich -- input.csv output.csv

# 3. Run accuracy benchmark across the 25-item Golden Test Set
npm run benchmark

# 4. Typecheck the entire monorepo
npm run typecheck
```

---

## Engineering Roles & Roadmap

* **Dev 1 (Engine Core):** Ingestion, Gemini 2.0 Flash multimodal extraction, 10-field compliance Zod schemas, golden test set benchmark (target: ≥95% accuracy), token cost guardrails (≤$0.05/SKU), and Sprint CSV exports.
* **Dev 2 (App & Platform):** Shopify CLI scaffold, React Router + Vite, Polaris UI Approval Queue (side-by-side diff), Prisma state snapshots for **1-Click Undo**, mandatory GDPR webhooks, and App Pricing.
* **PM (Growth & Outreach):** 20 micro-audits/day to equipment suppliers, closing $990–$2,500 consulting Sprints, customer quality checks, and App Store listing.

See [plans/dev1_engine_phased_plan.md](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/dev1_engine_phased_plan.md) for the complete day-by-day roadmap.
