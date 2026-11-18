# Merchant dashboard and testing conversations

This update follows the November 18 dashboard and saved-chat references. The supplied example scores, questions and fixed labels are not production data. The screens render saved Shopify answers and results.

## Implemented

- Dashboard is the default. The main tabs are Dashboard, Testing Chat, History and Settings. Product tools sit in the dashboard; plan proposals sit in Settings.
- Counts use real saved results and valid human reviews. Unknowns and service errors are never passes. The answer score remains the existing automated score, with its graded-question count and a clear distinction from human review totals.
- Problems appear first in compact cards. Six are shown initially, with a control to show all. Each card includes the buyer question, exact answer, result, recommended action and a settings link where supplied by the assessment.
- Original policies, explanations and JSON are tucked into expandable evidence sections. The original records are retained.
- A saved human review changes the visible badge to Reviewed: Passed/Incorrect/etc. The original automated verdict remains available in evidence. It does not rewrite the store or the automated score.
- The conversation list groups saved questions, follow-ups and retests. The right-hand pane shows the saved message history; the composer continues the selected conversation. New chats are saved after the first question is sent.
- A linked retest appears inside its chat, including before/after answers for matching questions with matching country/language. It does not claim that settings changed merely because a retest ran.
- Session counts use the latest answer to each question, so a passing retest does not hide other unresolved questions.
- History uses readable dates and result summaries. Existing retention and the latest-30-run read limit are unchanged and disclosed in the UI. Expired or unavailable ancestors are not recreated.

## Data and scope

Conversation ID/title metadata is saved inside the existing requestJson column. A follow-up identifies an existing run; the server verifies that it belongs to the signed-in store before attaching it. Retests preserve the exact question set and buyer context. No schema migration is needed. Old runs remain readable.

Follow-up messages are independent buyer questions with saved country/language context. This update does not introduce free-form conversational reasoning over prior messages.

The testing engine, grading rules, Shopify access, billing and AI provider configuration are unchanged. Retest controls on multi-question runs explicitly say that they retest the question set. A before/after pass is shown only from an actual saved grade, not copied from the reference images.

## Validation

- 366 automated tests passed, including tenant isolation for conversation anchors, durable follow-up and retest metadata, unchanged question/context, reviewed badge precedence and unresolved-question totals.
- Engine/app type checks and production build passed.
- Browser checked: default dashboard, new chat, follow-up in the same chat, linked retest, before/after, save human review, reviewed badge and problem filter, persistence after refresh, and readable history.
- Browser screenshots below use explicitly labelled synthetic test data in a local interface harness. They demonstrate presentation and interactions, not new live grading accuracy. No Shopify settings or production review records were changed; no paid AI requests were made.
- Main and Render have not been updated by this PR. After review/merge and deployment, repeat the hosted walkthrough against actual saved store results.

## Screenshots

![Dashboard preview](images/merchant-ui-2026-11-18/01-dashboard.png)

![Visible saved human review](images/merchant-ui-2026-11-18/02-reviewed-badge.png)

![Same-thread before and after](images/merchant-ui-2026-11-18/03-conversation-before-after.png)

![Readable history](images/merchant-ui-2026-11-18/04-history.png)
