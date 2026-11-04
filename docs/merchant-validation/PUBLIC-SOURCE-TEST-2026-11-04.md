# Public-source extraction test: findings and limits

4 November 2026. Existing prototype commit `9d125a0`; no extraction code changed for this experiment.

## What was tested

Two public manufacturer PDFs, three model numbers and the prototype's three supported field types. Store SKUs are local TEST identifiers, not claimed merchant exports. No private merchant data, store credentials or paid apps were used.

| Model | Source | Voltage result | Phase result | BTU result |
| --- | --- | --- | --- | --- |
| Atosa MBF8001GR | Atosa PDF, page 2 | Supported 115V | Supported 1-Phase | Missing |
| Atosa MBF8003GR | Same multi-model PDF, page 2 | Conflict; compound supply notation is not collapsed to one voltage | Supported 1-Phase | Missing |
| Turbo Air M3R24-1-N | Turbo Air PDF | Missing despite the source supplying electrical data | Missing despite the source supplying electrical data | Missing |

Nine field checks: three supported, one conflict and five missing. These are output statuses, not a nine-case software pass/fail score. The two missing Turbo Air electrical fields are genuine coverage limitations; they must not be counted as successful extraction. Missing BTU is not automatically an error, nor can missing be assumed to mean not applicable.

The Turbo Air layout separates the model heading from the electrical table, whereas the conservative prototype expects model and fact on the same reconstructed row. Its electrical tuple also lacks the exact column-units marker currently required by the parser. A human can resolve these facts from the document; the automated prototype currently abstains.

## Implication

The prototype is not ready to sell as general automated PDF extraction. A bounded **manual** service can use it as an assistant while every proposed field is checked by a human. The next engineering decision should use permissioned merchant files and measured correction time, rather than extending rules around a single supplier until tests look green.

No NSF/UL/ETL/ANSI certification extraction was tested. No legal certification or compliance claim is established by this experiment. No Unload sandbox benchmark was run, so comparative accuracy and differentiation remain unknown.

## Public sources

- [Atosa multi-model specification sheet](https://atosausa.com/wp-content/uploads/2023/10/MBF15FSGR_MBF15FSGRL_8001GR_8001GRL_8002GR_8003GR_specsheet_09252025.pdf)
- [Turbo Air M3R24-1-N specification sheet](https://www.turboairinc.com/wp-content/uploads/2020/11/M3R24-1-N-3.pdf)
- [Turbo Air product page](https://www.turboairinc.com/products/m3r24-1-n/)

Raw, source-linked output is saved locally at `outputs/merchant-validation-2026-11-04/public-source-results.json`. Downloaded source PDFs remain local and untracked.

## Unload comparison procedure, prepared but not executed

Use the same permitted files and exact models. For each tool, record values, applicability to the model/variant, evidence visibility, unverified claims, abstentions, time and corrections needed. Test review and export separately from extraction. Do not install on a live merchant store for this experiment. A sandbox installation requires reviewing the app's permissions and any charges first.
