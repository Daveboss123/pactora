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
  - Every successful order event is matched to the raw transaction hash, execution result and immutable realm receipt, then compared with the final snapshot.

## Recorded local result

`npm test` with a disposable database: **6 passed, 0 failed, 0 skipped** (five unit tests and the signed end-to-end suite). A recorded run closed at block `65` with 14 independently verified order transitions; each run uses a fresh in-memory chain. These are local artefacts.

## Onyx acceptance

`scripts/accept-onyx.mjs` deployed realm `gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora`, ran the same 14-transition workflow with two funded Onyx wallets, re-read every event from committed blocks, verified each realm `Proof`, and queried the final `COMPLETED|14|2|…|0|0` snapshot. Evidence is in [onyx-acceptance.json](onyx-acceptance.json) and [DEPLOYMENT](DEPLOYMENT.md).

## Still not proven by these tests

- Hosted SMTP, private object storage, reverse-proxy/TLS, shared rate limiting, multi-instance workers and backup restore are deferred with [section 3](DEFERRED_AFTER_FRONTEND.md).
- Load, penetration, browser accessibility and retention/deletion behaviour.
- Real customer data or customer wallets. No test or script may use them.
