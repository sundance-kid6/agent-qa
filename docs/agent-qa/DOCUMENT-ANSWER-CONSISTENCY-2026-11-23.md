# Document answer consistency fix

## Report and cause

Max's question asked whether a table delivered October 25 could be returned on November 23. The generated document answer began with "No" but then calculated 29 days and described a conditional return within a 30-day window. The independent checker correctly rejected it. The bug was that the original rejected draft remained the main answer without a correction attempt or a prominent draft warning.

The separate Shopify-policy screenshot is a different case. Its saved store policy has no fixed return window. An answer accurately reporting that absence can pass an answer-accuracy check while the policy itself remains incomplete. An uploaded supplier document is not automatically the store's policy.

## Changes

- Date eligibility instructions require the opening conclusion, arithmetic, conditions and delivery/purchase basis to agree.
- An evidence-validated incorrect or incomplete document answer gets at most one correction attempt against the original pages. Feedback is diagnostic data, not evidence.
- The corrected draft must pass citation validation and a fresh independent assessment. Otherwise the original adverse verdict is retained and the answer is labelled an unverified draft.
- A correct assessment cannot be accepted when its expected answer and the generated answer have opposite explicit leading yes/no conclusions.
- Original answers and assessments remain in Advanced evidence. Existing historical runs are not rewritten.
- Document results name the uploaded file. Shopify QA identifies saved store policies/settings and distinguishes accuracy from policy completeness.
- The question worker lease allows four bounded 45-second requests plus storage overhead. No database migration is needed.

Normal document answers still use two model requests. A correction can use two additional requests. This does not alter Shopify's actual agent responses or invent return periods.

## Validation and live retest

Automated tests cover the reported contradiction, failed corrections, fabricated quotes, rate limiting, low-confidence checks, opposing conclusions and a valid negative return decision. They use mocked provider responses, so they verify control flow and evidence validation rather than proving model accuracy on every input.

After the hosting deployment reports this commit live:

1. Open Document tests in the authorized development store and use the same supplier document and source revision. Confirm its actual return policy text and page are visible.
2. Ask Max's exact question again. Confirm the conclusion is conditional yes when supported, the 29-day calculation agrees, and RMA, item-condition, restocking and shipping qualifications remain.
3. Test 30-day and 31-day dates with an explicit year, an already-used item, a custom item and a policy without a stated return window. Missing or conflicting evidence must remain reviewable, not become a pass by assumption.
4. Expand Advanced evidence if a correction occurs. The rejected original and fresh assessment must be retained. A rejected correction must not appear as verified.
5. Separately run Shopify policy QA. Confirm its source is the test store's saved policy, not the uploaded supplier file. A passed answer reporting no return window should also show the policy-information notice.

No live model retest or deployment is claimed by this document. Model errors remain possible; the change adds bounded correction and explicit failure handling rather than guaranteeing zero errors.
