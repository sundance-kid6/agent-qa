# Archived: Shopify Equipment & PPE AI Spec Optimization Engine

This directory contains the preserved code, prototypes, schemas, and research documents from the previous **Shopify Equipment & PPE AI** project.

> [!NOTE]
> The full, uncompressed Git history and working tree of this project are also permanently tagged and archived on GitHub:
> - **Git Tag:** `v0.1.0-equipment-ai`
> - **Archive Branch:** `archive/equipment-ai`

---

## Directory Structure

```text
archive/
├── engine/                       # Equipment CLI and store scraper skeletons
│   ├── ai/extractor.ts           # Spec sheet multimodal AI extractor
│   ├── cli/audit.ts              # Command-line audit tool
│   ├── cli/report-template.ts    # HTML/Markdown audit report generator
│   ├── parsers/store-scraper.ts  # Public store catalog crawler
│   └── index.ts                  # Engine entrypoint
├── prototype/                    # Early catalog intake prototype & review UI
│   ├── app/                      # Prototype routes, services, fixtures, and preview styles
│   ├── examples/                 # Sample freezer specs (specifications.pdf, catalog.csv)
│   ├── scripts/                  # demo-catalog.ts
│   └── tests/                    # Intake prototype and preview-review test suites
├── shared/                       # Schema and readiness scoring modules
│   ├── schema/                   # Zod schemas for kitchen equipment and PPE safety gear
│   │   ├── base.ts               # Evidence schema with source citations
│   │   ├── kitchen.ts            # NSF/UL electrical and gas specifications
│   │   └── ppe.ts                # ANSI/OSHA safety gear specifications
│   └── scoring/                  # 0-100 equipment spec readiness algorithm
└── docs/                         # Specifications, workflow notes, and merchant validation
    ├── ENGINE-UI-CONTRACT-DRAFT.md
    ├── MARKET-DECISION-2026-11-04.md
    ├── PROTOTYPE-VERIFICATION-2026-11-04.md
    ├── PROTOTYPE-WORKFLOW.md
    ├── SMALL-APP-RELEASE-PROPOSAL.md
    └── merchant-validation/      # Initial merchant outreach templates and test reports
```

---

## Running Archived Verification Tests
If you ever need to run the equipment schema or readiness scoring verification:
```bash
# Verify Kitchen & PPE Zod schemas
npm run test:schema

# Verify 0-100 equipment readiness scoring formula
npm run test:scoring
```
