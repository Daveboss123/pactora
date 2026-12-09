# Pactora — backend acceptance report

**Gates 5 and 6 are cleared. The backend contract is frozen.** This report records the backend implementation, locally executed verification and confirmed Onyx evidence. Product requirements come from the unmodified [blueprint](PRODUCT_BLUEPRINT.md). The hosted product deployment is tracked separately in [DEPLOYMENT](DEPLOYMENT.md); production readiness and customer operations are not claimed complete — see [DEFERRED_AFTER_FRONTEND](DEFERRED_AFTER_FRONTEND.md).

## What exists

| Area | Files | Scope |
| --- | --- | --- |
| Project context and setup | `AGENTS.md`, `README.md`, `.env.example`, `.env.onyx.example`, `docs/` | Source of truth, named overrides, architecture, setup, deployment, API and security documentation. |
| PostgreSQL and identity | `apps/api/migrations`, `apps/api/src/db.ts`, `auth.ts`, `workspace.ts` | Versioned, checksummed migrations; Better Auth verification/recovery/session; tenant roles; full and scoped suppliers; expiring invitations; auditor grants; wallet activation; owner/recovery bindings. |
| Gno realm | `contracts/gno/realm` | Namespaced organisation ownership, direct wallet authentication, signatory roles and revocation, owner nomination/acceptance/recovery, versioned purchase state, contested receipts, acknowledgement, dispute/resolution and mutual closure/cancellation. Signed operations carry a one-hour deadline. |
| Private purchase operations | `apps/api/src/domain.ts`, `orders.ts`, `documents.ts`, `views.ts`, `commitment.ts` | Drafts and amendments, off-chain shipment notices, partial receipts, contested receipts, immutable invoice supersession, exact three-way reconciliation with duplicate detection, CSV/JSON export, private evidence and append-only activity. |
| Transactions and operations | `apps/api/src/intents.ts`, `intent-state.ts`, `chain.ts`, `sync.ts`, `repair.ts`, `notifications.ts`, `main.ts`, `resync.ts` | Noncustodial signing intents with expiry and retirement, exact RPC confirmation, durable cursor health, attempt history, divergence detection, previewed projection repair, notifications and optional SMTP retry transport. |
| API and evidence | `apps/api/src/app.ts`, [API contract](API_CONTRACT.md), [OpenAPI](openapi.json), `tests/`, `scripts/` | 59 scoped REST routes, read-only readiness/diagnostics, GnoVM and real-chain harnesses, opt-in Onyx acceptance. |

Runtime: PostgreSQL 16.15 and upstream Gno `v1.8.1` commit `296f29ac3a70e2110bdc84c0975aa43625b31132`. See [environment audit](ENVIRONMENT_AUDIT.md).

## Verification recorded

- `npm run typecheck`: passed.
- `npm run docs:openapi`: passed; OpenAPI 3.1 document regenerated. Route parity was checked mechanically: **59 application operations in `app.ts`, 59 in the specification, none missing or extra** (plus Better Auth and `/healthz`).
- `npm audit --omit=dev`: no reported vulnerabilities during the audit. This is not a full security audit.
- `gno fmt -w ./...`, `gno lint ./...` and `gno test -v ./...`: passed. Three contract tests cover the purchase lifecycle, owner recovery/expiry, rejection/cancellation, contested receipts, wallet delegation and owner transfer.
- `npm test` with `PACTORA_TEST_DATABASE_URL`: **6 passed, 0 failed, 0 skipped** (five unit tests and the signed PostgreSQL + real `gnodev` end-to-end test). The suite proves email verification/recovery, scoped supplier and auditor invitations, wallet link/unlink/relink, intent expiry and retirement, deadlined signing, supplier acceptance, amendment approval, partial receipt, contested receipt, invoice replacement, stale-reconciliation rejection on a cross-order duplicate, partial/final resolutions, closure, work queue, relationships, search/sort, activity filters, operator diagnostics, projection repair preview/apply, API restart/re-login and chain history reconstruction. RPC/mail failure injection is simulated; PostgreSQL and Gno are real.
- **Final local evidence:** realm `gno.land/r/dev/pactora`, chain `dev`; a recorded run closed at block `65`, transaction `1e8859dad3ced9b55318c0e552e623ea2883b1b403761d608b8fdee422ad9cbc`. All **14** order events matched raw transaction hashes, execution results and immutable realm receipts; the completed version-2 snapshot was queried. Each test run starts a fresh in-memory chain, so block/hash values differ; these are local test artefacts.
- A real HTTP smoke check started `main.js` and received `200 {"status":"ok"}` at `/healthz` against PostgreSQL. It does not assert on-chain health.
- **Onyx (Gate 5):** realm `gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora` deployed at block `1648466`, transaction `415743f6a45ea2d814ef0f0c2be7674d9048d9a2be2247586336d34010312125`. Two separately funded, locally generated, non-customer wallets completed **18 signed transactions and 14 order transitions**; every event was re-read from committed blocks and checked against realm `Proof`, and the final snapshot `COMPLETED|14|2|…|0|0` was queried independently after the run. Closing transaction at block `1648540`. Evidence: [onyx-acceptance.json](onyx-acceptance.json) and [DEPLOYMENT](DEPLOYMENT.md). This is synthetic acceptance with no goods, money or customer data.

## Gate 6 decision — contract frozen

- API routes, request/response schemas, role matrix, intent states, invoice supersession, reconciliation semantics and the nine-argument `p2` Gno wire are frozen for frontend work.
- Any later change to the wire, state machine, role matrix or reconciliation semantics requires a new decision entry and corresponding API, realm, test and documentation updates together.
- Known limitations are recorded in [SECURITY](SECURITY.md), [TEST_PLAN](TEST_PLAN.md) and [DEFERRED_AFTER_FRONTEND](DEFERRED_AFTER_FRONTEND.md).

## Security and limitations

- Signatory scope and order role are checked both off-chain and on-chain. No customer private key ever reaches the API. An attached hash is only a submission hint; committed execution, all nine signed arguments, actor and immutable proof are mandatory for projection.
- Direct on-chain changes that cannot be matched to stored private intent freeze the private projection instead of overwriting it. Repair verifies every entry and can rebuild derived projections, but it reports missing private evidence as blocked rather than inventing it. Recovery runbooks, independent backups and hosted operations remain deferred.
- Invite tokens are returned once for out-of-band sharing. Hosted SMTP, private S3-compatible storage, TLS at the Vercel edge and the daily catch-up cron are configured and have smoke checks; see [hosted deployment checks](DEPLOYMENT.md#hosted-application-vercel). Shared rate limiting, alerting, load testing, backup/restore and retention/deletion controls remain incomplete. Rate limiting is per API process.
- File validation checks type/size/digest, not malware or document contents. Email verification is not legal company verification. The product does not process payments or certify delivery.
- No private customer pilot should start before the deferred operational and legal work is completed.
