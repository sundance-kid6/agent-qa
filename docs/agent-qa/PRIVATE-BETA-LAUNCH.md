# Agent QA private beta launch kit

Prepared November 25, 2026. Target: up to ten deliberately selected merchants.
Status: preparation only. No testers selected, invitations sent or production
approval flags changed by this package. Public release is not authorized by this kit.

## Current evidence

Max reported successful hosted MongoDB verification: Shopify login, saved history,
settings/documents/suggestions, original downloads, a new buyer question, a five-page
PDF extraction/question/retest, disposable document deletion, clean worker logs and
restored traffic/schedules. This is an operator report, not an independent rerun by
the author of this document. Matching migration counts and retained SQL backup evidence have not been inspected
here. Record the operator's actual evidence and deploy commit in the release log
rather than substituting sample values.

This private-beta patch extends the existing QA_AI_SHOP and QA_DOCUMENT_AI_SHOP
settings from a single exact shop domain to a comma-separated list of at most ten
exact .myshopify.com domains. One-store settings remain compatible. Blank,
malformed, wildcard, URL and over-limit lists deny AI access. QA_AI_ENABLED and
provider-key requirements still apply. Catalog write and product-demo flags are
unchanged. The flags approve AI features, not all installations or all app routes;
this is not a comprehensive tenant enrollment or entitlement system.

## Owners

| Work | Owner | Completion evidence |
| --- | --- | --- |
| Confirm actual deploy commit, database/worker health and rollback backup | Max | Deployment link and sanitized migration/test results |
| Confirm supported Shopify installation path for external beta merchants | Max | Fresh authorized store installation walkthrough |
| Approve privacy notice, support contact, beta scope and commercial wording | Product owner | Published owner-reviewed policy and agreed wording |
| Recruit/select testers and capture baseline source answers | Rakshitha with product owner | Merchant permission, store domain, reviewer and source checklist |
| Configure approved shop lists, deploy patch and investigate failures | Max | Recorded config change, CI pass, fresh-store smoke test |
| Run merchant sessions, record expected/actual results and triage feedback | Rakshitha | Completed case records, issue links and retest evidence |

## Before any external invitation

- [ ] Max supplies the deployed commit and confirms backup/copy verification.
- [ ] A fresh disposable authorized Shopify store can install through the actual
  distribution method. The current test-store admin URL is not an onboarding link
  for another merchant. Verify the existing Shopify app/distribution configuration;
  do not assume it supports arbitrary external installs.
- [ ] Privacy policy is published and owner-reviewed for current hosting,
  providers, retention, document uploads, support and deletion. Earlier repo
  drafts are reference material, not proof that this is complete.
- [ ] Support contact and issue owner are named and reachable.
- [ ] Both AI approval lists contain the intended stores and only those stores.
  Each feature flag has a maximum of ten entries, but their union is not centrally
  enforced: the operator must use the same approved roster for both.
- [ ] Provider credentials are configured privately and the usage budget/limits
  are recorded. Show actual limits to merchants; do not promise unlimited use.
- [ ] Fresh-store tests verify features are enabled, saved evidence belongs to
  that shop and another shop cannot retrieve its documents/history.
- [ ] No paid subscription is advertised or charged unless its actual pricing,
  entitlement flow and cancellation behavior have separately been verified.

## Selecting and onboarding merchants

Start with one guided external merchant. After reviewing that session and fixing
blocking issues, expand to three, then at most ten. These are rollout stages,
not a promise that all ten can immediately enroll.

Choose merchants who can provide their own product/policy documents and review
answers. Include a simple catalog and a catalog with similar products/variants.
Use restaurant equipment as the first structured catalog vertical. Document and
policy tests may exercise broader text, but do not promise unimplemented category
validation. Large-catalog performance remains unverified.

For each merchant:

1. Obtain willingness to participate and record their exact .myshopify.com domain.
2. Explain the supported scope, actual upload/usage limits, provider processing,
   retention, support contact and review responsibilities before upload.
3. Have Max approve the domain in both feature lists and provide the verified
   installation route. Never ask for the merchant's Shopify password.
4. Let the merchant authorize installation. Record successful login and visible
   features; do not request broader scopes merely to get a test to pass.
5. Establish source-based expected answers before running the tests below.
6. Run a guided session, record problems, then arrange one follow-up retest.
7. Confirm deletion/offboarding instructions and how they can contact support.

## Guided test session

The merchant is acting as a buyer asking questions. This is a QA workspace,
not a customer-support bot deployed to shoppers.

| Case | Action | What to verify |
| --- | --- | --- |
| 1 | Log in to the installed app | Correct shop and sections; no cross-shop data |
| 2 | Open saved history/settings | Data remains consistent across refresh |
| 3 | Ask who pays change-of-mind return shipping | Answer and citation match this merchant's policy, including exceptions |
| 4 | Ask the return window | Quote the actual source; do not assume 30 days |
| 5 | Run the automatic policy checks | Jobs finish; unknown/ungraded results are not silently passes |
| 6 | Review a failed or missing-information card | Problem, source and suggested manual action are understandable |
| 7 | Merchant corrects disposable policy content and retests | Saved before/after answers use their corresponding source versions |
| 8 | Upload an authorized readable PDF within displayed limits | Status, page text and model associations can be reviewed |
| 9 | Ask a policy question with Whole document selected | Product selection is optional; source is the document, not Shopify policy |
| 10 | Ask a numeric/spec question with nearby similar products | Correct product, units, qualifiers and cited page; no cross-model claim |
| 11 | Ask something absent from the source | Honest insufficient-information response and no unsupported pass |
| 12 | Upload an image/scan within limits | Merchant can inspect transcription; poor evidence remains reviewable |
| 13 | Search catalog by known title or SKU; expand variants | Results match real Shopify data; price/SKU/variant stay associated |
| 14 | Read a suggested catalog change | Before/proposed/source are clear; approval is separate from publishing |
| 15 | Retest and delete a disposable upload | History links are clear; deletion removes its conversation |

A green verdict alone is not success. Independently compare the answer with the
merchant's source. A grounded unknown can be appropriate; an unsupported confident
answer or a falsely supported source check must be logged. Do not edit real product
or policy data merely to demonstrate the UI without the merchant's authorization.

## Test and issue record template

Copy for each observed issue; avoid customer names, orders, credentials and files
that have not been approved for sharing.

- Beta merchant ID / exact shop domain:
- Date, app commit and feature area:
- File name/source revision/page or policy URL and capture time:
- Buyer question:
- Expected answer and supporting excerpt:
- Actual answer and displayed source-check verdict:
- Exact reproduction steps:
- Sanitized error category and request/job ID if available:
- Screenshot/evidence location with sharing permission:
- Severity / owner / issue link:
- Fix commit and retest result:
- Merchant confirmed resolution:

Severity guidance: stop expansion for data exposure, lost data, failed authentication,
unsupported confident numeric answers, false source support, or stuck jobs with no
usable recovery. Confusing wording/layout can be fixed within the current cohort
when the answer/evidence and merchant data remain correct. Track both false passes
and false failures; do not loosen validation merely to obtain green results.

## Tester roster

No testers selected as of preparation. Leave identities blank until confirmed.

| Slot | Merchant / contact | Shop domain | Permission & policy acknowledgement | Stage | Session / findings | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | Not selected | | |
| 2 | | | | Not selected | | |
| 3 | | | | Not selected | | |
| 4 | | | | Not selected | | |
| 5 | | | | Not selected | | |
| 6 | | | | Not selected | | |
| 7 | | | | Not selected | | |
| 8 | | | | Not selected | | |
| 9 | | | | Not selected | | |
| 10 | | | | Not selected | | |

## Operator feature configuration

Apply only after the patch is deployed and domains are selected. Preserve current
single-store values until then. Never replace real settings with example domains.

```text
QA_AI_ENABLED=1
QA_AI_SHOP=approved-one.myshopify.com,approved-two.myshopify.com
QA_DOCUMENT_AI_SHOP=approved-one.myshopify.com,approved-two.myshopify.com
```

Keep the actual QA_AI_PROVIDER and provider secrets privately configured. These
flags do not create a billing plan or remove existing cost/usage caps. Expand by
recorded roster, then verify the newly enrolled shop from a fresh session. Remove
a shop from the feature lists when beta participation ends. Uninstall/deletion
and retention remain separate data-lifecycle actions.

## Beta exit and public-release decision

Before expanding beyond the cohort, review actual completed sessions, source-based
accuracy, task completion, confusion points, recurring defects and measured usage
cost. No unresolved data/isolation issue or unsupported high-confidence answer
should be accepted as launch-ready. Resolve failures and obtain retest evidence.

The existing independent accuracy review, privacy/compliance, billing, installation,
backup/recovery and Shopify submission gates still apply. This kit neither marks
those gates complete nor submits the app. Typesense, normalized document retrieval,
large catalogs and more than current document limits remain separate work.

## Draft outreach (send manually only after entry gates pass)

Hi [name], we're inviting a small group of merchants to test Agent QA. It helps you
check buyer-facing answers against your store policies and authorized documents,
review the evidence and identify unclear information. We'd like to run a guided
session using your store's own source material and collect candid feedback. We'll
explain the current limits, data processing and support arrangements before you
install. Would you be interested in participating?
