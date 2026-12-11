# Pactora — test plan

Run actual format, lint and GnoVM tests in `contracts/gno/realm`, followed by the isolated signed-chain acceptance harness. `tests/domain.test.ts` runs without services; `tests/workflow.e2e.test.ts` requires a disposable PostgreSQL `PACTORA_TEST_DATABASE_URL`, locally installed Gno toolchain and a free test RPC port. `scripts/accept-onyx.mjs` is opt-in, refuses to run without an explicit confirmation variable, and uses a disposable schema/database and two dedicated non-customer wallets.

## Automated suites

- Contract (`gno test -v ./...`): namespaced ownership, role-gated calls, original version preservation, stale revisions, malformed digests, replay, deadline bounds, wallet delegation/revocation, owner nomination/acceptance/recovery, scoped-supplier promotion, rejection, cancellation, contested receipts, partial resolution, full closure and post-closure denial.
- Application (`tests/domain.test.ts`): strict schemas, exact decimal amounts and quantity scaling, canonical commitment reproduction, signed-file expiration, address and role matrices, currency metadata, and the nine-argument `p2` signing payload.
- Signed end-to-end (`tests/workflow.e2e.test.ts`, real PostgreSQL + real `gnodev`):
  - account verification, re-login after restart, scoped supplier and second buyer member, separate wallet confirmation;
  - superseded and expired signing intents, signed deadline enforcement, draft unblocking after expiry;
  - purchase, accept, amend, partial receipt, acknowledgement, invoice, mismatch, response, partial/final resolution, closure;
  - immutable invoice replacement and stale reconciliation rejection when a duplicate invoice appears;
  - contested receipt, auditor invitation/claim/reissue/revocation and read-only scope;
  - work queue flags, relationship listing, order search/sort, activity action filters, operator diagnostics;
  - wallet unlink/relink, late failed transaction reporting, projection repair preview (rolls back) and apply;
  - bad uploads, abandoned-upload cleanup, document listing and restricted downloads;
  - failed/duplicated wallet calls, simulated RPC/mail outages and genuine recovery. Only failure injection and mail transport are simulated; PostgreSQL and Gno are real.
  - the guarded catch-up route returns `404` without the secret, `503 {"status":"sync_failed"}` with a safe error type when catch-up throws, and `200` when it succeeds.
  - Every successful order event is matched to the raw transaction hash, execution result and immutable realm receipt, then compared with the final snapshot.

## Recorded local result

`npm test` with a disposable database: **6 passed, 0 failed, 0 skipped** (five unit tests and the signed end-to-end suite). A recorded run closed at block `65` with 14 independently verified order transitions; each run uses a fresh in-memory chain. These are local artefacts.

The 8 December 2026 regression (`node --test dist/tests/**/*.test.js` with a disposable loopback `PACTORA_TEST_DATABASE_URL`) again passed **6 tests, 0 skipped** and verified 14 local transitions. The API typecheck and web production build passed. This did not rerun the Gno contract unit suite or broadcast anything on Onyx.

Catch-up regression: `npm run build` and the same disposable-database test command passed **7 tests, 0 skipped**, including the signed local workflow in read-ahead mode. An isolated database test forced a middle block to fail after later heights returned; only the earlier contiguous block was stored, and retry resumed at the failed height. No Onyx signing or cursor reset was performed.

10 December UI pass: `npm run vercel-build` and the final `npm --prefix apps/web run build` passed. `npm test` with a fresh disposable local PostgreSQL database returned **7 passed, 0 failed, 0 skipped**, including the local signed workflow (`LOCAL ONLY`, block 61, 14 verified transitions). An earlier run of the same suite had reported **6 passed, 1 failed** in the notification-retry step: the retry delivery picked an arbitrary pending notification instead of the one that had just failed. The test now moves other pending notifications' due time forward first, so the assertion no longer depends on queue order. No application notification code changed.

11 December 2026 indexer fix: `npm run build` passed and `npm test` with a fresh disposable local PostgreSQL database returned **7 passed, 0 failed, 0 skipped**. The signed workflow closed at block 65 with 14 verified transitions, and the same suite asserted the guarded `/internal/sync` route: `404` without the secret, `503 {"status":"sync_failed","error":{"code":"SYNC_UNAVAILABLE","type":"TypeError","detail":"rpc unavailable"}}` when catch-up throws, and `200` with the returned status when it succeeds. No Onyx transaction was signed and the hosted cursor was not reset. The hosted backlog measurement, the RPC latency probe and the scheduler finding are in [deployment checks](DEPLOYMENT.md#catch-up-reliability-11-december-2026).

## Browser regression

`scripts/browser-signed.mjs` is a Windows/WSL local test. Build both the API and web app first. Set `PACTORA_PLAYWRIGHT` to a local Playwright module path, `PACTORA_CHROMIUM` to a Chromium executable and `PACTORA_AXE` to the local `axe-core` script. Run `node --env-file=.env scripts/browser-signed.mjs` from the root with a disposable loopback database connection and free ports `3002`, `5180` and `36663`. The test starts the API and preview in isolation, creates a temporary database schema and uses local test wallets. It does not use a configured SMTP provider, Adena or Onyx.

8 December 2026: the expanded browser suite passed the two-wallet local workflow, pending-intent API restart and `UNKNOWN` safety, draft conflicts, notification reads, activity filters, dialog keyboard focus, PNG preview/download, supplier search and the sampled 390/1440 px accessibility and overflow checks.

`node --env-file=.env scripts/browser-signed.mjs --registration-recovery` passed the focused guided setup regression. With two locally confirmed wallet links on one test account, a wrong Adena selection did not create a request; the retired reservation blocked switching wallets until the worker verified expiry; the replacement registration then confirmed; and the original wallet stayed linked because it owned another organisation. Pending Settings passed the 390/1440 px accessibility and overflow checks. No user wallet or Onyx transaction was used.

The full browser suite also passed after the order layout change. It opened the delivery, invoice, issue, activity and document sections as needed, verified previous versions stayed closed until opened by keyboard, and confirmed both closure signatures on local `gnodev`. Focused synthetic browser checks at 390 and 1440 px also covered the closure form's section link, multiple current invoices, a reused check and underlined notification links. These tests did not modify the Onyx QA order.

After the account-context change, the web build and full local signed-browser suite passed again. A focused browser fixture at 390 and 1440 px verified that switching between two memberships kept the signed-in email unchanged, selected the correct owner wallet for the active organisation, and marked that wallet in Settings without page overflow.

10 December UI pass: public Chromium smoke tests and `axe-core` scans passed at widths 320, 390, 768, 844 (landscape), 1024 and 1440 px. They covered keyboard skip, menu and FAQ, visible sample and proof details, buyer/supplier walkthrough navigation and password visibility, with no public API calls. In the Frontend Atlas `motion-audit.mjs` run against the production preview, normal and reduced motion both showed no page overflow, console errors or content stuck hidden at 390 and 1440 px; measured layout shift was at most 0.002.

10 December UI pass, full signed browser run: `scripts/browser-signed.mjs` passed against the rebuilt bundle. It covered the two-wallet local signed workflow, an API restart and `UNKNOWN` before confirmation, draft conflict and reload, notifications, activity filters, keyboard dialog focus, evidence preview and exact-byte download, supplier search, auditor revoke, and the 390/1440 px accessibility and overflow scans. The scans used `axe-core` 4.14.1, whose `label-content-name-mismatch` check requires visible text to be part of an explicit accessible name; the organisation switcher, account menu, unread notification badge and auditor revoke button were corrected. This is local `gnodev` QA, not Onyx or hosted evidence.

Hosted check, 10 December 2026: the production alias served the rebuilt assets (commit `c6a76f3`). Chromium opened `/` and `/demo` at 390 and 1440 px with no console errors, no document overflow and no WCAG 2.0/2.1 A/AA violations from `axe-core` 4.14.1. `/healthz` returned `{"status":"ok"}` and `/api/v1/me` returned 401 without a session. This verifies public rendering only; authenticated hosted flows and Onyx signing keep the status recorded below and in [frontend status](FRONTEND_STATUS.md).

## Onyx acceptance

`scripts/accept-onyx.mjs` ran the 14-transition workflow against the deployed realm `gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora` with two funded Onyx wallets, re-read every event from committed blocks, verified each realm `Proof`, and queried the final `COMPLETED|14|2|…|0|0` snapshot. Evidence is in [onyx-acceptance.json](onyx-acceptance.json) and [DEPLOYMENT](DEPLOYMENT.md). The separate [installed-wallet browser results](ONYX_BROWSER_RESULTS.md) record 14 confirmed order actions through closure on Onyx and explicitly distinguish this single-login test from the remaining separate-account QA.

## Still not proven by these tests

- Hosted signup/verification, same-origin routing, private object upload/download and guarded catch-up sync were smoke-checked on 9 December 2026; see [deployment checks](DEPLOYMENT.md#hosted-application-vercel). On 10 December the production SMTP app password was rotated: a hosted reset link opened the hosted reset page, the previous password was revoked, and a reset request sent after the revoke still reached the QA inbox. Independent-account peer signing, counterparty notification after a real hosted action, shared rate limiting, operations alerts and backup/restore remain unverified or incomplete per [the deferred operations list](DEFERRED_AFTER_FRONTEND.md).
- Full manual accessibility, load, penetration and retention/deletion checks. Browser automation results and remaining limitations are in [frontend status](FRONTEND_STATUS.md).
- Real customer data or customer wallets. No test or script may use them.
