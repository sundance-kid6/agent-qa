# Agent QA release review

This is a concrete review checklist, not a claim of App Store readiness.

## Engineering package

- [x] Authenticated dashboard, six-question queue and exact response capture.
- [x] Stored per-shop runs, review notes, evidence export and alerts.
- [x] Bounded additional policy checks and 54 labelled development reference cases.
- [x] Scheduler/cron code, leases, retention and uninstall/redaction handling.
- [x] Draft PostgreSQL schema and baseline migration.
- [x] Draft paid plans with no live charge creation.
- [x] Record the final live dashboard results and screenshots in LIVE-DASHBOARD-2026-11-05.md.

## Required before public release

- [ ] Independent held-out review: at least 50 real labelled examples, category coverage, at least 90% agreement and analysis of false wrong-answer flags. Author-written regression tests do not satisfy this gate.
- [ ] Owner approves product name, target merchants, supported fact scope and the commercial plan/quotas. No rankings, lost-sales or exact ChatGPT/Gemini experience claim.
- [ ] Owner supplies permanent HTTPS hosting, durable PostgreSQL, support email, privacy-policy URL and data-controller/contact details.
- [ ] Deploy app and production migration to an empty dedicated database; verify backup, recovery, session refresh, server restarts and multi-tenant isolation on the hosted system.
- [ ] Host the app's own Ask draft profile and check protocol compatibility/rate limits before launch.
- [ ] Configure the long-lived worker/cron and monitor actual scheduled completions and retention, not just accepted cron calls.
- [ ] Deploy and verify compliance/uninstall/change webhook subscriptions, including invalid HMAC rejection and redaction on hosted infrastructure. Confirm current webhook coverage; nightly retesting remains needed for changes without a delivered webhook.
- [ ] Publish an owner-reviewed privacy policy covering raw policy answers, store settings, retention, deletion and service providers. No customer/order access is requested in this build.
- [ ] Configure Shopify App Pricing and Partner API entitlement verification. Test no-charge sandbox subscriptions, approval, cancellation and paid feature/quota gating before activating charges.
- [ ] Add final screenshots and a demo showing queued work, saved evidence, an actual issue and an honest unknown state.
- [ ] Complete the current Shopify app requirements checklist and submit through the owning Partner account. Submission date and approval time are controlled by Shopify.

Emails, Slack delivery, arbitrary public-store scanners, cart/checkout testing, broad LLM judgement and catalog writeback are not enabled by this implementation.
