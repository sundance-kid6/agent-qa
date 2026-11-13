# Equipment Comparison Decisions & Confirmed SKU Matches

**Date:** November 9, 2026  
**Author:** Dev 1 (Max Young)  
**Recipient:** Dev 2 (Rakshitha) & PM (Finn Drummond)  
**Reference:** [`docs/agent-qa/EQUIPMENT-REVIEW-CHECKLIST-2026-11-06.md`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/docs/agent-qa/EQUIPMENT-REVIEW-CHECKLIST-2026-11-06.md)  
**Target Fixture:** [`app/fixtures/equipment-option2.review-candidate.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/app/fixtures/equipment-option2.review-candidate.json)

---

## 1. Overview & Context

This document provides Dev 1's technical review and confirmation on the **Equipment Comparison Checklist** for the 10-SKU / 20-buyer-question controlled experiment (Option 2). 

Following Finn's confirmation of the exact equipment models, configurations, and cut sheets across all 10 seed SKUs, this document resolves the open decisions regarding:
1. **Dimension Rules & Tolerances** (Nominal class vs. strict boundaries)
2. **Voltage Compatibility** (115V vs. 120V)
3. **Confirmed Expected SKU Matches** for questions Q01 through Q20
4. **Negative-Case Abstention ("No Match") Criteria**

---

## 2. Dimension Rules & Stated Tolerances

Commercial foodservice equipment dimensions operate under two distinct criteria:

### A. Nominal Size Class Queries (Stated Tolerance: $\pm 1.0\text{ inch}$)
* **Applicable Queries:** Q08 (*"36 inch liquid propane range with griddle"*), Q15 (*"48 inch sandwich prep table"*).
* **Industry Standard:** Ranges and prep tables are manufactured and cataloged in standardized nominal width categories (e.g., 24", 36", 48", 60"). Actual exterior sheet metal routinely measures **36.25" to 36.5"** (or 48.2" to 48.375") to accommodate side heat shields, insulation, bullnoses, and handles.
* **Decision:** Allow a **$\pm 1.0\text{ inch}$ tolerance** for queries specifying nominal width classes.
  * Under this rule, **SKU-005 (36.5" W) is a valid match for Q08**.
  * Under this rule, **SKU-006 (48.375" W) is a valid match for Q15**.

### B. Strict Cutoff / Boundary Queries (Zero Tolerance — Strict Inequality $<$)
* **Applicable Queries:** Q12 (*"under 55 inches wide"*), Q13 (*"under 50 inches overall width"*), Q14 (*"under 30 inches wide"*), Q15 (*"depth under 31 inches"*), Q16 (*"under 32 inches tall"*).
* **Industry Standard:** When a restaurant buyer specifies *"under X inches"*, it represents a physical opening (kitchen doorway, hood space, counter cutout). An item that is 54.125" will physically fail to fit in a 54.0" opening.
* **Decision:** Enforce **strict mathematical inequality ($<$)**.
  * SKU-001 (54.125" W) matches Q12 ($54.125 < 55.0$).
  * SKU-002 (49.625" W) matches Q13 ($49.625 < 50.0$).
  * SKU-003 (28.7" W) matches Q14 ($28.7 < 30.0$).
  * SKU-006 (30.125" D) matches Q15 ($30.125 < 31.0$).
  * SKU-009 (30.625" H) matches Q16 ($30.625 < 32.0$).

---

## 3. Voltage Compatibility (115V vs. 120V)

* **Applicable Queries:** Q04 (*"120V manual meat slicer NEMA 5-15P"*), Q01, Q02, Q06.
* **Industry Standard (ANSI C84.1 / NEMA):** In North American electrical utility design, **115V and 120V single-phase operate on the same standard branch circuit**. Utilities deliver 120V nominal power; commercial refrigeration compressors and appliance motors are labeled with 115V utilization ratings. Both share standard 15-amp NEMA 5-15P wall plugs.
* **Decision:** **Allow 115V $\leftrightarrow$ 120V single-phase cross-compatibility** for NEMA 5-15P equipment.
  * SKU-008 (Hobart slicer labeled 120V / 60Hz / 1ph / NEMA 5-15P) is the exact expected match for Q04.
  * *Strict Boundary:* 115V/120V is **strictly incompatible** with commercial 208V, 240V, or 480V circuits. Never cross voltage classes.

---

## 4. Confirmed Expected SKU Matches (Q01 – Q20)

| QID | Buyer Query | Expected SKU Match | Decision & Matching Logic |
| :---: | :--- | :---: | :--- |
| **Q01** | Commercial reach-in refrigerator standard 115V with NEMA 5-15P plug | **SKU-001, SKU-003** | **Exact match.** Both are 115V / NEMA 5-15P solid-door reach-in refrigerators. (SKU-010 is excluded as it is a glass display merchandiser). |
| **Q02** | 2 door commercial freezer under 7 amps 115v | **SKU-002** | **Strict bound ($< 7\text{A}$).** SKU-002 is 2 doors, freezer, 6.3A (6.3 < 7.0). |
| **Q03** | Lowest amp single door reach in refrigerator | **SKU-003** | **Ranking match.** SKU-003 is 2.1A (lowest draw across catalog). |
| **Q04** | 120V manual meat slicer NEMA 5-15P | **SKU-008** | **Voltage compatibility match.** SKU-008 is 120V / NEMA 5-15P / manual slicer. |
| **Q05** | Undercounter freezer low draw NEMA 5-15P | **SKU-009** | **Exact match.** SKU-009 is undercounter freezer, 2.6A, NEMA 5-15P. |
| **Q06** | Double glass door display refrigerator 115V NEMA 5-15P under 10 amps | **SKU-010** | **Strict bound ($< 10\text{A}$).** SKU-010 is 8.5A with double glass doors. |
| **Q07** | 6 burner commercial gas range natural gas over 200000 BTU | **SKU-004** | **Strict bound ($> 200\text{k}$).** SKU-004 is 6 burners, Natural Gas, 215,000 BTU/hr (215k > 200k). |
| **Q08** | 36 inch liquid propane range with griddle | **SKU-005** *(or `[]` No Match)* | **Tolerance Choice:**<br>• *Nominal Class ($\pm 1''$):* SKU-005 is 36.5" W $\to$ **SKU-005**.<br>• *Strict Exact ($= 36.0''$):* SKU-005 is 36.5" $\to$ **`[]` (NO MATCH)**. |
| **Q09** | Commercial range high output natural gas | **SKU-004** | **Exact match.** SKU-004 is 215,000 BTU/hr on Natural Gas. |
| **Q10** | 4 burner LP gas range under 180000 BTU | **SKU-005** | **Strict bound ($< 180\text{k}$).** SKU-005 has 4 burners on LP at 173,000 BTU/hr (173k < 180k). |
| **Q11** | Commercial range with integrated griddle liquid propane | **SKU-005** | **Exact match.** SKU-005 has an integrated 12" griddle and operates on LP. |
| **Q12** | 2 door reach in refrigerator under 55 inches wide | **SKU-001** | **Strict bound ($< 55''$).** SKU-001 is 54.125" W (54.125 < 55.0). |
| **Q13** | Reach in freezer under 50 inches overall width | **SKU-002** | **Strict bound ($< 50''$).** SKU-002 is 49.625" W (49.625 < 50.0). |
| **Q14** | Compact single door refrigerator under 30 inches wide | **SKU-003** | **Strict bound ($< 30''$).** SKU-003 is 28.7" W (28.7 < 30.0). |
| **Q15** | 48 inch sandwich prep table depth under 31 inches | **SKU-006** | **Hybrid Rule:** Nominal 48" class ($48'' \pm 1''$; actual 48.375") + strict depth ($30.125'' < 31.0''$). |
| **Q16** | Low height undercounter freezer under 32 inches tall | **SKU-009** | **Strict bound ($< 32''$).** SKU-009 is 30.625" H (30.625 < 32.0). |
| **Q17** | R290 sandwich prep table 12 pan capacity NSF-7 | **SKU-006** | **Multi-attribute exact match.** SKU-006 has R-290, 12 pans, and NSF-7. |
| **Q18** | Mega top salad prep table holding at least 18 pans | **SKU-007** | **Inclusive bound ($\ge 18$).** SKU-007 holds 18 pans. |
| **Q19** | NSF certified 13 inch blade manual meat slicer | **SKU-008** | **Exact match.** SKU-008 has 13" blade, manual operation, NSF. |
| **Q20** | UL EPH commercial glass door merchandiser R290 | **SKU-010** | **Multi-attribute exact match.** SKU-010 has UL EPH, glass doors, R-290. |

---

## 5. Negative-Case Abstention ("No Match") Strategy

In real agent evaluation benchmarks, testing that an agent **abstains** when no product fits the criteria is just as important as matching valid products. 

For the Option 2 dataset:
1. **Recommendation on Q08:**
   - If Rakshitha wants to keep the realistic nominal sizing rule, **SKU-005** remains the expected match for Q08 under the nominal 36-inch class rule.
   - If Rakshitha prefers an immediate negative test case without adding new questions, enforce strict mathematical equality on Q08 ($W \le 36.0''$), which disqualifies SKU-005 (36.5") and sets **Q08 to `expectedSkus: []` with `allowNoMatches: true`**.

---

## 6. Execution Status & Unblocking Dev 2

With these decisions confirmed:
1. Dev 2 can freeze [`app/fixtures/equipment-option2.review-candidate.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/app/fixtures/equipment-option2.review-candidate.json).
2. Dev 2 can compute the fixture content fingerprint and record `approved` status in [`app/fixtures/equipment-option2.review-decisions.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/app/fixtures/equipment-option2.review-decisions.json).
3. The comparison test runner ([`scripts/run-equipment-comparison.ts`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/scripts/run-equipment-comparison.ts)) can execute the before/after baseline run across both baseline and enriched conditions.
