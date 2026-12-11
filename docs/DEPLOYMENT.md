# Pactora — Gno network and deployment

## Verified read-only

On 5 December 2026 the [official Gno network table](https://docs.gno.land/resources/gnoland-networks/) and [Onyx upgrade ledger](https://github.com/gnolang/gno/blob/chain/mainnet/misc/deployments/onyx.gno.land/UPGRADES.md) list Onyx as the current testnet. A read-only `/status` probe answered `onyx-1`, build `v1.8.1-rc.1`, `catching_up: false`, and RPC tx index `off`. Stable toolchain `v1.8.1` is the same commit `296f29ac3a70e2110bdc84c0975aa43625b31132` as that candidate. The backend indexes from RPC blocks and results, with no required GraphQL calls.

| Setting | Local | Onyx |
|---|---|---|
| Chain ID | `dev` | `onyx-1` |
| RPC | `http://127.0.0.1:26657` | `https://rpc.onyx.testnets.gno.land:443` |
| Indexer | Not required | `https://indexer.onyx.testnets.gno.land/graphql/query` (playground at `/graphql`) |
| Realm | `gno.land/r/dev/pactora` | `gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora` |
| Faucet | Isolated local prefunding | [Official Gno faucet](https://faucet.gno.land), Onyx |

## Gate 5: deployed Onyx acceptance

The realm is deployed and the two-wallet workflow is confirmed on `onyx-1`. Both wallets were generated locally and funded only through the official faucet. They are dedicated test identities, not customer accounts, and no mnemonic was placed in an API, environment variable or the repository.

- Buyer/deployer: `g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8`
- Supplier: `g1vmmzmkfv3jfhzdxsgu7h8r8sgys6lsd3d8f0tj`
- Realm: `gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora`
- Deployment transaction: height `1648466`, hash `415743f6a45ea2d814ef0f0c2be7674d9048d9a2be2247586336d34010312125` (shown by `gnokey` as base64 `QVdD9qReotgU7w8MK+dnTZBI2aK+IkdYYzbTQBAxISU=`). Simulated gas `22143268`; broadcast with a `33000000` ceiling and `33000ugnot` fee.
- Closing transaction: height `1648540`, hash `aa83a56d43fe197e018760ef7f77bde5f7a09a9ebcd540c31bf5bc66262e19d3`.
- Purchase key: `g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8_2f13b0071af2d8065b160132512f13ff_fc969dad5587aa8bc588d3ab8c4d38ef`.
- Final snapshot: `COMPLETED|14|2|40135ab6581b5e222bfb02f3f599d8d7d9404dadc00ca076e91c175ec1336cf5|0|0`.

### What was executed

`scripts/accept-onyx.mjs` created an isolated schema in a disposable local database, prepared each action through the real API, signed with the corresponding dedicated Onyx wallet, and required committed confirmation before continuing. It recorded **18 signed transactions** and **14 order transitions**: `create`, `accept`, `amend`, `accept_amendment`, `receive`, `ack_receipt`, `raise`, `respond`, `resolve_propose`, `resolve_accept`, `resolve_propose`, `resolve_accept`, `close_propose`, `close_accept`, plus two wallet `link` and two organisation `register` calls. For every order event the script re-read the committed block, matched the exact transaction hash and wire receipt, and compared `Proof(actor, op)` with the stored receipt. It then queried the final realm snapshot.

Independent re-check after the run: `gnokey query vm/qeval` returned the same `COMPLETED|14|2|…|0|0` snapshot, the realm page `https://onyx.testnets.gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora` returned `200`, and its render text was Pactora's. The network continued at block `1648601` with `catching_up: false`.

Raw evidence, including every action, actor, hash and height, is in [onyx-acceptance.json](onyx-acceptance.json). This is synthetic acceptance: no goods, money or customer data were involved. The realm does not certify delivery or process payments.

### Reproduce

1. Ensure both dedicated wallets still hold enough `ugnot` for gas; top up only through the official faucet. Never fund these from a customer account.
2. Run the existing realm copy through `gno fmt -diff ./...`, `gno lint ./...` and `gno test ./...`. `scripts/onyx.sh deploy` builds a temporary package with the deployed module path and simulates before broadcasting.
3. Set `PACTORA_ONYX_DATABASE_URL` to a disposable database, plus `PACTORA_ONYX_DEPLOY_HEIGHT`, `PACTORA_ONYX_DEPLOY_HASH` and `PACTORA_ACCEPT_SYNTHETIC_ONYX=yes`. The script refuses to run without all four.
4. Run `node scripts/accept-onyx.mjs`. It writes evidence with `flag:'wx'` so an earlier record is never silently overwritten.

## Mainnet deployment (required from 11 December 2026)

The event changed its rules on 11 December 2026: every build must also be published on **Gno.land mainnet** (`gnoland-1`, `https://rpc.gno.land:443`) by the unchanged deadline, 18 December 2026 at 01:00 UTC, using the same key that deployed the Onyx realm. Judges review the mainnet package as the final version. Mainnet paths are permanent and a deploy locks a storage deposit, so the path is fixed before broadcasting.

The package is ready; the deployer is not yet funded.

- GPAS passed for `gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora` on Onyx at `2026-12-05T18:24:53Z`; look it up by exact path at <https://gpas.latest.testnets.gno.land/>. GPAS runs the checks on mainnet too, so the same package is eligible there.
- The mainnet path is `gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora`. Its dependency `gno.land/p/nt/avl/v0` exists on mainnet, and Onyx runs mainnet's code and package set, so the realm compiles there unchanged.
- On `2026-12-11T20:55Z` the deployer `g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8` held **0 ugnot** on `gnoland-1`; `scripts/mainnet.sh simulate-deploy` reports the chain's answer, `account … does not exist`. The first GNOT batch did not reach this address. Mainnet has no faucet, so funds must come from the second batch (by 16 December 2026 at 13:00 UTC for builds that pass GPAS and screening by 16 December at 01:00 UTC) or from a transfer by the owner.

`scripts/mainnet.sh` reuses the dedicated release keyring from `scripts/onyx.sh` and adds a hard guard:

```bash
bash scripts/mainnet.sh addresses        # deployer, realm path, RPC, chain
bash scripts/mainnet.sh balance          # ugnot on gnoland-1 and the floor
bash scripts/mainnet.sh simulate-deploy  # compile and price the addpkg, no broadcast
PACTORA_MAINNET_CONFIRM=deploy bash scripts/mainnet.sh deploy
bash scripts/mainnet.sh verify           # vm/qrender of the mainnet realm
```

Defaults: 300,000,000 gas, a 500,000 ugnot fee, a 4,000,000 ugnot deposit cap and a 5,000,000 ugnot balance floor. The package is about 15 KB, so the deposit is roughly 1.5 GNOT at 100 ugnot per byte, plus gas. Override `MAINNET_GAS`, `MAINNET_FEE`, `MAINNET_MAX_DEPOSIT`, `MAINNET_MIN_BALANCE` or `MAINNET_RPC` only for a deliberate reason.

After a successful deploy, add these two lines at the top of the DoraHacks build details and save before the deadline:

```text
Mainnet deployment link: https://gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora
Mainnet realm or package path: gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora
```

Do not deploy a different path later: mainnet paths are permanent and the BUIDL records this one. The hosted app stays configured for Onyx because its stored records and transaction proofs are Onyx-specific; the mainnet package is the submitted on-chain artifact, and the BUIDL points at it.

## Gate 7: installed-wallet browser QA

Reuse the deployed Onyx realm with a separate local QA database and document directory. Set `APP_ORIGIN` to the exact browser origin and proxy `/api` to the local API port. The [browser QA guide](ONYX_BROWSER_QA.md) has the two-wallet walkthrough. This process does not deploy a new realm or overwrite the Gate 5 evidence.

The [8 December browser QA evidence](ONYX_BROWSER_RESULTS.md) records 14 confirmed actions and final closure acceptance at height `1713543`. One verified login operated two organisations with different wallets. A hosted run with independent accounts is a separate release check.

This workspace uses `http://localhost:5173` and loopback API port `3004`. On 8 December 2026 the QA stack restarted with the existing account and workspace preserved. No wallet bindings, signing intents, chain operations or on-chain organisation/order records existed. The unused QA cursor was set near a recent RPC height (`1702684`); the worker then caught up normally. Once signing has started, **resume from the durable cursor without jumping past unprocessed blocks**. An HTTP health response proves database readiness, not a caught-up indexer or any wallet confirmation.

If a signed request is `UNKNOWN` while **Network health** shows indexer lag, check the last verified block time against the time of signing. The worker reads ahead by at most four blocks but still applies only contiguous, verified heights. Keep the original request and wait for its verified result. In the meantime, test the inbox, supplier search, or preview/download for an already available document; do not change the pending issue’s invoice or attempt a dependent signature.

## Hosted application (Vercel)

The full product is deployed at <https://pactora-eight.vercel.app> from <https://github.com/Daveboss123/pactora>. The Vercel project root is the repository root, framework detection is off, Node.js is 24.x, and the function region is `iad1`. One serverless Fastify function (`api/index.mjs` importing the compiled `dist/apps/api/src/serverless.js`) receives `/api/*`, `/healthz` and `/internal/*`; the Vite build in `apps/web/dist` serves everything else with an SPA fallback. Same-origin rewrites keep cookies and document links working without CORS.

- **Database:** PostgreSQL from the Neon integration. Migrations run on cold start (`migrate()` is content-hashed and guarded by an advisory lock) and were also applied directly during provisioning. `/healthz` reads `pactora_migrations`.
- **Evidence:** the private `pactora-evidence` S3-compatible bucket from the Neon integration. Upload/download links are still HMAC-signed and session-bound. The per-file limit is 4 MiB to stay inside Vercel's request/response ceiling.
- **Auth mail:** SMTP via `SMTP_URL`/`MAIL_FROM`. The verification/reset send is awaited so a serverless invocation cannot be frozen before the message leaves the process. Delivery failures log a provider code only.
- **Chain sync:** nothing long-lived runs in the function. Signing reads and reported transactions trigger a throttled `syncOnce` that advances up to 40 blocks per refresh. `<https://pactora-eight.vercel.app/internal/sync>` drains 120-block batches inside a 25-second budget (plus one notification and document cleanup), retries a failed batch up to three times from the same cursor, and returns an explicit `503 {"status":"sync_failed"}` with a sanitized `detail` when a chain or database call still fails. A daily Vercel cron calls that route at `0 4 * * *`, and an external scheduler (cron-job.org) calls it every five minutes. Hobby cron frequency is daily, so a frequent caller is what keeps the cursor near the tip; the endpoint is a cheap no-op when caught up. Callers use `Authorization: Bearer $CRON_SECRET`; without the header the route returns 404. `.github/workflows/onyx-sync.yml` is now manual-only (`workflow_dispatch`) recovery: it prints each response body, retries transient errors, and fails only after three attempts. Its five-minute `schedule` was removed because GitHub ran it about twice a day — see [catch-up reliability](#catch-up-reliability-11-december-2026).
- **Request bodies:** `NODEJS_HELPERS=0` is set for production, preview and development. Vercel's helpers drain the request stream and only partially restore it, which made Fastify parse an empty JSON body; with helpers off, Fastify owns the stream for JSON and private binary uploads.
- **Secrets:** `APP_ORIGIN`, `AUTH_SECRET`, `DOCUMENT_SECRET`, `CRON_SECRET`, `SMTP_URL`, `MAIL_FROM`, the `GNO_*` settings, `SUPPORT_EMAILS` and `S3_BUCKET` are stored as Vercel Secrets. `DATABASE_URL` and the `AWS_*` bucket names come from the integration. Never commit them or paste them into an issue, screenshot or chat.

Checks performed on 9 December 2026 against the hosted origin:

| Check | Result |
|---|---|
| `GET /healthz` | `200 {"status":"ok"}` (database and migrations reachable) |
| `GET /` and `/demo` | `200` HTML from the SPA |
| `GET /api/v1/me` without a session | `401 AUTH_REQUIRED` JSON |
| Production sign-up + sign-in + `GET /api/v1/me` | sign-up returned an unverified account; the shared Neon test record was verified through the local QA mail-link handler, then the production origin returned a verified session. Hosted inbox delivery/link click is not confirmed |
| Password reset (local mail link against the shared Neon record) → production sign-in | reset applied, verified session returned |
| Organisation + draft order creation | `201`, persisted in Neon |
| Second verified account claims a supplier invitation | `200`; the supplier could not read the buyer's draft (`404`) or the buyer organisation (`404`) |
| Private PNG upload → list → signed download | `200`, SHA-256 matched the original |
| `GET /internal/sync` without a secret | `404` |
| `GET /internal/sync` with `CRON_SECRET` | `200`; repeated calls advanced the cursor from block `1729289` to `1731809`, then a burst brought the lag to `4` |
| `vercel crons ls` | one job: `/internal/sync` at `0 4 * * *` |
| GitHub Actions `onyx-sync.yml` dispatch | success; the cursor reached the tip (`lag 0`) that day; the 11 December measurement below shows the backlog that followed |

Still to verify before presenting it as a completed hosted acceptance: a full peer signing run through Adena on the hosted URL (link each organisation's wallet, share the order and confirm one transition) and the counterparty notification check. Account/organisation isolation without wallets passed. Hosted sign-in mail delivery and link-opening are confirmed after the SMTP rotation below. The prior browser evidence in [ONYX_BROWSER_RESULTS.md](ONYX_BROWSER_RESULTS.md) is a local two-organisation run, not this hosted acceptance.

### Catch-up reliability (11 December 2026)

The scheduled `onyx-sync.yml` run at 07:19Z failed with `curl: (22) ... error: 500` three times. The route let a chain or database exception escape to Fastify's generic handler, so the caller saw an opaque 500 with no body. A dispatched run at 12:24Z succeeded, which points to a transient RPC/database blip rather than a code regression — but the caller could not tell the two apart.

Changes made in response:

- `/internal/sync` catches a failed catch-up and returns `503 {"status":"sync_failed","error":{"code":"SYNC_UNAVAILABLE","type":"…","detail":"…"}}`. `detail` is a one-line message with any URL replaced by `[rpc]`; it never carries a credential. A request without the correct `Authorization` header still returns `404`.
- `catchUp` retries a failed batch up to three times with a short backoff (capped by a 20-second guard) before reporting failure, drains 120-block batches instead of 40 (still inside the 25-second budget), and writes `chain_cursors.last_poll_error_at` when it ultimately fails, so **Network health** and `/operator/chain` show when the last poll broke.
- The workflow prints the HTTP status and response body for every attempt, uses `--retry-all-errors`, and makes three attempts with a 45-second `--max-time` before failing. Its five-minute `schedule` was removed: GitHub ran it about twice a day, and those runs were the source of the failure mail. The workflow is now `workflow_dispatch`-only recovery, and the five-minute calls come from cron-job.org. The end-to-end suite asserts the 404, the 503 body and the 200 path against a stub `catchUp`.

The public RPC is the real bottleneck. A probe on 11 December measured a median of about 0.8 s per block read serially, about 2.5 s at the four-wide catch-up width, with occasional `fetch failed` errors and 25-second timeouts. From about 13:30Z the same endpoint returned one `200` in eight `status` probes, the rest `502` or 30-second timeouts, and it also rejects bursts of 120-block batches outright — which is why a single failed read used to abort a whole call. `/internal/sync` reported `Gno RPC HTTP 502` and timeout details during that window; `status.gno.land` showed no Onyx incident, so this is unmonitored testnet degradation. The per-batch retry absorbs individual failures, but sustained draining still depends on the RPC's health.

Measured backlog: the 12:24Z dispatch returned `{"status":"ok","sync":{"nextHeight":1733741,"tip":1781928,"lag":48188}}` — 48,188 blocks behind. GitHub's scheduler is not honouring `*/5`: the workflow had six runs in total at that point, and the scheduled ones fired at 10 Dec 00:22Z, 10 Dec 14:40Z and 11 Dec 07:19Z, roughly twice a day rather than every five minutes (288 runs a day). Onyx produces a block about every 3.9 s (≈22,000 blocks/day), so a caller that runs twice a day cannot catch up at 320–960 blocks per invocation.

After deploying the change (`52b5eb1`), a dispatch at 12:54Z printed `attempt 1: HTTP 200` and `{"status":"ok","sync":{"nextHeight":1734701,"tip":1782423,"lag":47723}}`. The cursor advanced by the full 960-block budget in one call, and the lag fell by 465 blocks against a tip that kept moving; the remaining backlog needs repeated calls or the five-minute caller.

Consequence: `lag 0` in the 9 December table was that day's measurement, not the steady state. The indexer needs a real five-minute caller. Options, cheapest first:

1. **cron-job.org** (free): a job every five minutes calling `https://pactora-eight.vercel.app/internal/sync` with `Authorization: Bearer <CRON_SECRET>`; enable failure notifications so a 503 raises an alert.
2. **Cloudflare Worker** with a `*/5` cron trigger and the same header.
3. **Vercel Pro cron** at five-minute cadence.

The owner created a free cron-job.org account on 11 December 2026. Vercel cannot reveal an existing production secret, so `CRON_SECRET` and the repository secret `PACTORA_SYNC_SECRET` were rotated together to a fresh 48-character value at the same time; the new value was handed over in a local file that was deleted after pasting, never through chat or Git. The cron-job.org job is defined in that account, not in this repository: `GET`, the endpoint URL above, the bearer header, a 30-second timeout (the call needs up to 25 s), every five minutes. Failure notifications stay off while the Onyx RPC is degraded. Two calls from that job were observed in the production logs at 13:46Z and 13:50Z: both authenticated — a wrong bearer token returns `404` and logs nothing — and both returned `503` with `Gno RPC HTTP 502` or a timeout, so the caller is working and only the testnet RPC is failing. Six more calls at 13:55, 14:00, 14:05, 14:10, 14:15 and 14:20Z all arrived on the five-minute boundary and all failed the same way, which confirms the cadence; the cursor does not move until the RPC answers.

With the five-minute caller in place, a 43,000-block backlog closes in roughly four hours at 960 blocks per call, provided the public RPC keeps answering. When it rejects requests the endpoint now reports `503` with a `detail` and the caller retries five minutes later, so a backlog can stall during a bad RPC window without any code change.

## Mail delivery

`mailer()` in `apps/api/src/auth.ts` has two transports:

- **SMTP** when `SMTP_URL` is set. `smtps://` uses implicit TLS (normally 465); `smtp://` requires STARTTLS (normally 587). `MAIL_FROM` is mandatory and is the `From` header, so it must be an address the provider authorises. User and password live in the URL and must be percent-encoded. Verify before relying on it:

  ```
  node --env-file=.env scripts/mail-check.mjs --verify-only
  ```

  To send a single test message, replace `--verify-only` with an address you control. An accepted message is not proof that it landed in the inbox. Startup checks the connection and logs `mail_transport_verified` or `mail_transport_unverified`; authentication mail failure logs omit the URL, address and token. Keep the credentials outside Git and shared/synced folders. Rotate an app password if it has been shared.

  To rotate the hosted Gmail app password, create a new Google app password and save it as a single line in a file outside the repository (for example under `%TEMP%`). Run `node scripts/rotate-smtp.mjs <password-file> <smtp-user>`. The helper validates the 16-character value, builds the `smtps://` URL with the encoded user and password, pipes it to `vercel env add SMTP_URL` on stdin and never prints it. Redeploy afterwards, then delete the password file. Override `SMTP_HOST`/`SMTP_PORT` only for a different provider.

  Rotation performed on 10 December 2026: a new app password was created, checked directly against `smtp.gmail.com:465`, written to Production `SMTP_URL` with `scripts/rotate-smtp.mjs` (the value was never printed or committed), and production was redeployed from `main` (`73eeaaf`, deployment `dpl_ETeVNgoLii2EwdL7bFUC3ToyiU1s`). A hosted password-reset link opened the hosted reset page. The previous app password was then revoked in the Google account, and a further hosted reset request sent after the revoke still arrived in the QA inbox. The local password file was deleted. A local `.env` that still holds the old value must be updated or blanked before running mail checks.
- **Local drop folder** when `SMTP_URL` is empty and `NODE_ENV` is not `production`: one JSON file per message in `DEV_MAIL_DIR`. Do not use this in production. Without a provider, email cannot arrive in the recipient’s inbox.

Notification email for purchase updates reuses the same transport (`apps/api/src/notifications.ts`) and is only dispatched when `SMTP_URL` is set, so a local stack with no provider still records in-app notifications and simply skips mail.

## Before hosted use

The hosted stack now has TLS at the Vercel edge, a private evidence bucket, database-backed sessions, per-instance rate limiting, the daily cron catch-up and a five-minute external caller. The SMTP app password has been rotated and hosted sign-in mail has been delivered and opened. Remaining release work: run the independent-account peer signing check, confirm the counterparty notification after a real hosted action, add alerting and backup/restore drills, and update any local `.env` that still holds a retired SMTP value. On Vercel Hobby, cron frequency is daily, so the signing-read refresh and cron-job.org are what keep the cursor close to the tip between cron runs; a long backlog costs several bounded calls. The Onyx deployment remains a competition acceptance environment, not a payment or production service.
