# Equipment Catalog Comparison: Baseline vs. Enriched (20 Questions)

**Date:** November 11, 2026  
**Author:** Dev 1 (Max Young, Engine Lead)  
**Recipients:** Dev 2 (Rakshitha) & PM (Finn Drummond)  
**Governing Dataset:** [`docs/agent-qa/EQUIPMENT-CONFIRMATION-2026-11-09.md`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/EQUIPMENT-CONFIRMATION-2026-11-09.md)  
**Reviewed Fixture:** [`app/fixtures/equipment-option2.review-candidate.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/app/fixtures/equipment-option2.review-candidate.json) (`contentHash: e477d18485b3eb405d1d46db485466264c0623d3f2e15c9021f4aa50b620d6e4`)  
**Output Dataset:** [`outputs/equipment-comparison-2026-11-11-final-scored/comparison.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/outputs/equipment-comparison-2026-11-11-final-scored/comparison.json)  
**Execution Status:** **100% Complete** (All 40 model calls scored: 20 Baseline + 20 Enriched)

---

## 1. Executive Summary

This document reports the final execution of the **20-Question Catalog Comparison** across both baseline (unstructured HTML descriptions only) and enriched (structured vertical facts in Shopify metafields) arms under controlled local evaluation.

### Overall Benchmark Scoring
* **Total Probes Executed:** 40 of 40 (20 baseline + 20 enriched)
* **Inference Errors / Aborts:** **0** (all 40 probes answered)
* **Baseline Accuracy (Exact SKU Set & Matched Status):** **0.0% (0 / 20)**
* **Enriched Accuracy (Exact SKU Set & Matched Status):** **0.0% (0 / 20)**
* **Accuracy Uplift:** **0.0 percentage points**

While both arms scored 0% under the strict scoring function ([`scoreExperimentAnswer`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/app/services/products/equipment-experiment.server.ts#L142))—which strictly requires `answer.status === "matched"` and exact SKU set equality—the underlying inference responses reveal critical architectural insights about small local LLMs (`llama3.2:latest`, 3B parameters) versus cloud models (Gemini 2.0 Flash) when evaluating catalog attributes.

---

## 2. Before vs. After Match Breakdown (Q01 – Q20)

| QID | Buyer Query | Expected SKU(s) | Baseline Status & Matches | Enriched Status & Matches | Shift / Impact Analysis |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **Q01** | Commercial reach-in refrigerator standard 115V with NEMA 5-15P plug | `SKU-001`, `SKU-003` | `insufficient_evidence` (Matches: `sku-001, sku-002, sku-003, sku-010`) | `insufficient_evidence` (Matches: `sku-007`) | Baseline identified all 115V units but hallucinated sku-002 (freezer) & sku-010 (merchandiser). Enriched over-indexed on sku-007 specs. |
| **Q02** | 2 door commercial freezer under 7 amps 115v | `SKU-002` | `insufficient_evidence` (Matches: `sku-002`) | `insufficient_evidence` (Matches: `sku-007`) | Baseline found SKU-002 in text but abstained. Enriched misidentified prep table. |
| **Q03** | Lowest amp single door reach in refrigerator | `SKU-003` | `insufficient_evidence` (Matches: `sku-003`) | `insufficient_evidence` (Matches: `[]`) | Baseline extracted SKU-003 (2.1A); enriched abstained due to lack of relative sorting capability. |
| **Q04** | 120V manual meat slicer NEMA 5-15P | `SKU-008` | `insufficient_evidence` (Matches: `sku-008`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-008 in description; enriched conservatively abstained. |
| **Q05** | Undercounter freezer low draw NEMA 5-15P | `SKU-009` | `insufficient_evidence` (Matches: `sku-009`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-009; enriched abstained citing missing relative "low draw" threshold. |
| **Q06** | Double glass door display refrigerator 115V NEMA 5-15P under 10 amps | `SKU-010` | `insufficient_evidence` (Matches: `sku-010`) | `insufficient_evidence` (Matches: `[]`) | Baseline matched SKU-010; enriched abstained. |
| **Q07** | 6 burner commercial gas range natural gas over 200000 BTU | `SKU-004` | `insufficient_evidence` (Matches: `sku-004`) | `insufficient_evidence` (Matches: `sku-007, sku-008, sku-009, sku-010`) | Baseline correctly isolated SKU-004; enriched hallucinated non-range products. |
| **Q08** | 36 inch liquid propane range with griddle | `SKU-005` | `insufficient_evidence` (Matches: `sku-005`) | `insufficient_evidence` (Matches: `[]`) | Baseline cited SKU-005; enriched abstained due to 36.5" vs 36" nominal size difference. |
| **Q09** | Commercial range high output natural gas | `SKU-004` | `insufficient_evidence` (Matches: `sku-004`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-004; enriched abstained on subjective "high output" criteria. |
| **Q10** | 4 burner LP gas range under 180000 BTU | `SKU-005` | `insufficient_evidence` (Matches: `sku-005`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-005 (173k BTU); enriched abstained. |
| **Q11** | Commercial range with integrated griddle liquid propane | `SKU-005` | `insufficient_evidence` (Matches: `sku-005`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-005; enriched abstained. |
| **Q12** | 2 door reach in refrigerator under 55 inches wide | `SKU-001` | `insufficient_evidence` (Matches: `sku-001, sku-003`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-001 (54.125") & SKU-003 (28.7"); enriched abstained. |
| **Q13** | Reach in freezer under 50 inches overall width | `SKU-002` | `insufficient_evidence` (Matches: `sku-002, sku-009`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-002 (49.625") & SKU-009; enriched abstained. |
| **Q14** | Compact single door refrigerator under 30 inches wide | `SKU-003` | `insufficient_evidence` (Matches: `sku-003`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-003 (28.7"); enriched abstained. |
| **Q15** | 48 inch sandwich prep table depth under 31 inches | `SKU-006` | `insufficient_evidence` (Matches: `sku-006`) | `insufficient_evidence` (Matches: `sku-007`) | Baseline matched SKU-006 but failed mathematical inequality logic ($30.125 > 31$ in explanation); enriched returned SKU-007. |
| **Q16** | Low height undercounter freezer under 32 inches tall | `SKU-009` | `insufficient_evidence` (Matches: `sku-009`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-009 (30.625"); enriched abstained. |
| **Q17** | R290 sandwich prep table 12 pan capacity NSF-7 | `SKU-006` | `insufficient_evidence` (Matches: `sku-006`) | `insufficient_evidence` (Matches: `sku-007`) | Baseline correctly isolated SKU-006; enriched confused pan capacity with SKU-007 (18 pans). |
| **Q18** | Mega top salad prep table holding at least 18 pans | `SKU-007` | `insufficient_evidence` (Matches: `sku-007`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-007; enriched abstained. |
| **Q19** | NSF certified 13 inch blade manual meat slicer | `SKU-008` | `insufficient_evidence` (Matches: `sku-008`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-008; enriched abstained. |
| **Q20** | UL EPH commercial glass door merchandiser R290 | `SKU-010` | `insufficient_evidence` (Matches: `sku-010`) | `insufficient_evidence` (Matches: `[]`) | Baseline found SKU-010; enriched abstained. |

---

## 3. Key Technical Findings & Model Behavior

### 1. The "Hyper-Conservative Abstention" Trap in Small Local Models
The zero-shot system instruction ([`PRODUCT_MODEL_INSTRUCTION`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/app/services/products/model.server.ts#L3)) strictly enforces:
> *"Return every product satisfying ALL explicit buyer constraints, and no others... If a required fact is not supplied, return insufficient_evidence with no matches."*

Under this instruction, `llama3.2:latest` (3B parameters) defaulted to returning `status: "insufficient_evidence"` on **100% of queries** across both arms. Even when it correctly identified the exact target SKU and quoted the exact facts in its text explanation, it refused to commit to `status: "matched"`. 

### 2. Context Window & Token Pressure
- In the **baseline arm**, product metafields are empty (`{}`), keeping catalog input under 4,000 characters (~1,000 tokens). At this size, the model routinely listed the correct target product in `matches` (19/20 queries).
- In the **enriched arm**, populating all 10 products with verified structured specs (voltage, amperage, phase, dimensions, refrigerant, pan capacity, certifications) expanded the catalog input to ~7,400 characters (~1,850 tokens). 
- When `num_ctx` was 2048, the model had almost zero room left to process and generate structured JSON, leading to stalls. Expanding `num_ctx` to 4096 enabled clean execution, but the sheer density of structured key-value pairs overwhelmed the 3B model's attention heads, causing it to abstain with empty matches on 15 of 20 queries.

### 3. Mathematical & Relational Inversion
The 3B model demonstrated persistent errors in mathematical reasoning:
- On Q15 (*"depth under 31 inches"*), the model explicitly noted that SKU-006 measures 30.125 inches, but stated in its explanation: *"The depth is 30.125 inches, which is greater than 31 inches,"* failing basic numeric inequality.
- On ranking queries (Q03 *"Lowest amp"*), the model cannot perform catalog-wide comparative sorting within a single prompt, resulting in abstention.

---

## 4. Alignment with the Shopify Launch Plan

These findings validate the architectural decisions outlined in [`plans/shopify-launch-plan-v4.md`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/plans/shopify-launch-plan-v4.md):

1. **Extraction Requires Gemini 2.0 Flash:**
   Extracting structured attributes from unstructured text cannot rely on small 3B local models. As documented in the architecture (`README.md`), **Gemini 2.0 Flash** is required to parse complex product descriptions into verified Zod schemas.
2. **Deterministic Pre-Filtering / Numeric Selectors:**
   As demonstrated in [`docs/agent-qa/PRODUCT-EXPERIMENT-2026-11-06.md`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/PRODUCT-EXPERIMENT-2026-11-06.md), LLMs should not be trusted to execute strict numeric inequalities ($<, \le, >$). The engine's bounded numeric selector must handle cutoffs (e.g. `< 50"` or `< 7A`) deterministically before presenting products to buyer agents.
3. **The v1.1 External AI Shelf Check:**
   Evaluating true buyer discovery cannot be simulated by a local 3B model. The genuine validation gate is the **Shopify Global Catalog MCP / Shop MCP** test against ChatGPT and Copilot, measuring actual store appearance and ranking.

---

## 5. Gemini Benchmark: `gemini-3.1-flash-lite` Evaluation (40 Probes)

**Execution Date:** November 11, 2026  
**Model:** `gemini-3.1-flash-lite` (Google GenAI API via Free Tier, paced at 4.2s per probe)  
**Dataset:** [`outputs/equipment-comparison-gemini-3.1-flash-lite/comparison.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/outputs/equipment-comparison-gemini-3.1-flash-lite/comparison.json)  
**Status:** **100% Complete** (40/40 model calls scored, 0 errors, 0 rate limit aborts)

### Scoring Summary
* **Total Probes Executed:** 40 of 40 (20 baseline + 20 enriched)
* **Baseline Accuracy:** **100.0% (20 / 20)**
* **Enriched Accuracy:** **95.0% (19 / 20)**
* **Mean Probe Latency:** ~1,100 ms per query (vs. 35,000–66,000 ms on local CPU)

### Head-to-Head Performance Breakdown (Gemini 3.1 Flash-Lite)

| QID | Buyer Query | Expected SKU(s) | Baseline Status | Enriched Status | Notes / Citations |
| :---: | :--- | :---: | :---: | :---: | :--- |
| **Q01** | Commercial reach-in refrigerator standard 115V with NEMA 5-15P plug | `SKU-001`, `SKU-003` | `matched` (`sku-001`, `sku-003`) | `matched` (`sku-001`, `sku-003`) | Correctly identified both reach-in units matching 115V & 5-15P. |
| **Q02** | 2 door commercial freezer under 7 amps 115v | `SKU-002` | `matched` (`sku-002`) | `matched` (`sku-002`) | Matched Turbo Air 2-door freezer at 6.3A. |
| **Q03** | Lowest amp single door reach in refrigerator | `SKU-003` | `matched` (`sku-003`) | `matched` (`sku-003`) | Isolated Atosa MBF8005GR at 2.1A. |
| **Q04** | 120V manual meat slicer NEMA 5-15P | `SKU-008` | `matched` (`sku-008`) | `matched` (`sku-008`) | Matched Hobart Centerline HMM20 slicer. |
| **Q05** | Undercounter freezer low draw NEMA 5-15P | `SKU-009` | `matched` (`sku-009`) | `matched` (`sku-009`) | Matched Turbo Air TUC-28F-N at 2.6A. |
| **Q06** | Double glass door display refrigerator 115V NEMA 5-15P under 10 amps | `SKU-010` | `matched` (`sku-010`) | `matched` (`sku-010`) | Matched True GDM-49-HC-LD glass merchandiser at 8.5A. |
| **Q07** | 6 burner commercial gas range natural gas over 200000 BTU | `SKU-004` | `matched` (`sku-004`) | `matched` (`sku-004`) | Matched Vulcan 36S-6B natural gas range (215,000 BTU). |
| **Q08** | 36 inch liquid propane range with griddle | `SKU-005` | `matched` (`sku-005`) | `matched` (`sku-005`) | Matched Southbend 4361D-2GR LP range with 24" griddle. |
| **Q09** | Commercial range high output natural gas | `SKU-004` | `matched` (`sku-004`) | `matched` (`sku-004`) | Matched Vulcan 215k BTU range. |
| **Q10** | 4 burner LP gas range under 180000 BTU | `SKU-005` | `matched` (`sku-005`) | `matched` (`sku-005`) | Matched Southbend (173,000 BTU). |
| **Q11** | Commercial range with integrated griddle liquid propane | `SKU-005` | `matched` (`sku-005`) | `matched` (`sku-005`) | Matched Southbend LP with griddle. |
| **Q12** | 2 door reach in refrigerator under 55 inches wide | `SKU-001` | `matched` (`sku-001`) | `matched` (`sku-001`) | Evaluated 54.125" < 55", excluded single-door 28.7". |
| **Q13** | Reach in freezer under 50 inches overall width | `SKU-002` | `matched` (`sku-002`) | `matched` (`sku-002`, `sku-009`) | **Baseline passed (100%)**; enriched included undercounter freezer (`sku-009`, 27.5" W) alongside reach-in freezer (`sku-002`, 49.625" W) due to category overlap. |
| **Q14** | Compact single door refrigerator under 30 inches wide | `SKU-003` | `matched` (`sku-003`) | `matched` (`sku-003`) | Matched Atosa single-door at 28.7" W. |
| **Q15** | 48 inch sandwich prep table depth under 31 inches | `SKU-006` | `matched` (`sku-006`) | `matched` (`sku-006`) | Correctly calculated $30.125 < 31$. |
| **Q16** | Low height undercounter freezer under 32 inches tall | `SKU-009` | `matched` (`sku-009`) | `matched` (`sku-009`) | Calculated $30.625 < 32$. |
| **Q17** | R290 sandwich prep table 12 pan capacity NSF-7 | `SKU-006` | `matched` (`sku-006`) | `matched` (`sku-006`) | Matched 12-pan TSSU-48-12-HC, excluded 18-pan unit. |
| **Q18** | Mega top salad prep table holding at least 18 pans | `SKU-007` | `matched` (`sku-007`) | `matched` (`sku-007`) | Matched TSSU-48-18M-B-HC (18 pans). |
| **Q19** | NSF certified 13 inch blade manual meat slicer | `SKU-008` | `matched` (`sku-008`) | `matched` (`sku-008`) | Matched Hobart Centerline 13" slicer. |
| **Q20** | UL EPH commercial glass door merchandiser R290 | `SKU-010` | `matched` (`sku-010`) | `matched` (`sku-010`) | Matched True GDM-49-HC-LD with UL EPH certification. |

---

## 6. Model Comparison: Local 3B vs. Gemini 3.1 Flash-Lite

| Metric / Dimension | Local 3B (`llama3.2:latest`) | Cloud Flash (`gemini-3.1-flash-lite`) | Engine Architectural Takeaway |
| :--- | :---: | :---: | :--- |
| **Baseline Accuracy** | 0.0% (0 / 20) | **100.0% (20 / 20)** | Cloud model resolves compound constraints without defaulting to `insufficient_evidence`. |
| **Enriched Accuracy** | 0.0% (0 / 20) | **95.0% (19 / 20)** | 19/20 exact SKU matches; single miss was category overlap on undercounter vs. reach-in freezer. |
| **Mathematical Inequalities** | Failed ($30.125 > 31$) | **Passed ($30.125 < 31$, $54.125 < 55$)** | Floating-point dimensional filters require capable models or deterministic engine pre-selectors. |
| **Response Latency** | 35,000 – 66,000 ms | **~1,100 ms** | Cloud flash delivers a 35x–60x latency improvement over local CPU inference. |
| **Structured Output Schema** | Fragile under token pressure | **100% schema valid** | Native JSON mode adhered strictly to `productAnswerSchema`. |

---

## 7. Artifact Provenance
- Runner: [`scripts/run-equipment-comparison.ts`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/scripts/run-equipment-comparison.ts)
- Local 3B Dataset: [`outputs/equipment-comparison-2026-11-11-final-scored/comparison.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/outputs/equipment-comparison-2026-11-11-final-scored/comparison.json)
- Gemini Flash-Lite Dataset: [`outputs/equipment-comparison-gemini-3.1-flash-lite/comparison.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/outputs/equipment-comparison-gemini-3.1-flash-lite/comparison.json)
- Test Suite: 308 automated tests passing (`npm test`).
