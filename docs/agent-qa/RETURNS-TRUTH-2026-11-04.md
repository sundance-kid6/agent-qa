# Returns-only truth reader and conflict proof

4 November 2026, America/Chicago. Prepared on the Agent QA branch. This document separates software verification from live integration.

## Implemented

- `app/services/returns-truth.server.ts`: authenticated Admin GraphQL reader for written refund policy and return policy profiles. Read-only queries, no mutation. Separates missing policy, denied/invalid data, disabled rules and ambiguous profiles.
- `app/services/returns-compare.ts`: bounded comparison of explicit numerical return-window statements. Detects disagreement between written policy and structured default rules. It does not grade full natural-language answers or determine item eligibility.
- `/app/agent-qa`: authenticated screen to read current settings, optionally compare an exact answer, inspect evidence and download a snapshot. Persistent history is not implemented.
- Local app scope proposal includes `read_legal_policies`; the environment template matches it and no longer contains duplicated credential/scope entries or a write-products scope. This does not grant permission to an installed app by itself.
- `scripts/demo-returns-truth.ts`: reproducible synthetic 30-day policy / 14-day rule example. Its source is explicitly `synthetic_fixture`, never presented as a live result.

## Source schema checked

- https://shopify.dev/docs/api/admin-graphql/2026-10/queries/returnPolicyProfiles
- https://shopify.dev/docs/api/admin-graphql/latest/objects/ReturnPolicyProfile
- https://shopify.dev/docs/api/admin-graphql/latest/objects/ReturnPoliciesReturnRules
- https://shopify.dev/docs/api/admin-graphql/latest/objects/ShopPolicy

The current docs list `read_legal_policies` for both policy text and structured profiles. This is different from `read_returns`, which concerns returns for actual orders; no customer or order access is needed here.

Only one untruncated default profile with enabled returns, finite window, individual-delivery start and no business-day extension can be compared automatically. Multiple/market profiles, disabled rules, unavailable values, unlimited windows and last-item timing require review. Product exceptions and overrides are not resolved.

## Comparison semantics

- `source_conflict`: written policy and default rule differ. Ask the merchant to resolve it before assigning an answer-correctness grade.
- `answer_differs`: a narrowly parsed answer differs from an available default nominal rule, without a detected policy conflict. Other claims are not graded.
- `matches_default_window`: only the supported day-count/start-point comparison matches. This is not a full correct-answer verdict.
- `truth_unavailable`, `needs_review`, `answer_missing`: no invented default or pass/fail grade.

The parser accepts only a small set of complete numerical statements. It deliberately declines negation, qualifiers, multiple numbers, spelled-out values and unsupported prose. A test initially caught a negated sentence being read as positive; matching was restricted before the final passing checks. This is a deterministic proof, not an LLM grader or validated 50-example golden set.

## Live baseline observed

The named development store `restaurant-ppe-sandbox` was accessible through Shopify Admin. The Policies page showed **No policy set** for refund policy and **No rules set** for default rules. The public sandbox MCP endpoint returned HTTP 200 and offered `ask_business`. Its baseline question/response is saved locally. This does not verify app authentication or Admin API access.

The local app registration is still unlinked (`client_id` empty) and local credentials are placeholders. No usable installed app session was established for this reader.

## Prepared next live test, pending approval

1. Register an Agent QA development app under the existing company organization and configure the official CLI template.
2. Install only on `restaurant-ppe-sandbox`, requesting read_products and read_legal_policies. Keep secrets server-side and ignored by Git.
3. Capture the original settings. Temporarily set the written policy to 30 days from delivery and the default rule to 14 days. Read them through the installed app and capture the public answer.
4. Confirm detection of the conflict without assigning a false whole-answer grade. Record if public answers lag settings or do not update.
5. Restore original policy/rules and verify the restoration. Retain only the test evidence, not credentials.

The policy editor explicitly says using/saving the policy agrees to Shopify's disclaimer. New app access also requires confirmation. The temporary policy sentence is drafted in the editor but **not saved**. No live policy/rules mismatch or restored-state claim is made until this test actually runs.

## Verification

58 software checks passed (3 schema, 3 scoring, 52 app tests including 11 new truth/comparison checks). App/engine type checks, production build and diff checks passed. An approved live installation and saved sandbox settings remain required; a passing local test does not remove those requirements.
