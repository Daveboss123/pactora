# Pactora

Pactora gives buyers and suppliers one shared record from purchase offer through invoice reconciliation. Gno enforces which wallet can authorise each shared state transition. Commercial terms, quantities, identities and evidence stay in the private application workspace. A signature proves who made a statement, not whether the underlying delivery or invoice is true.

**Full Pactora app is hosted and configured for the Onyx testnet; independent-account and signed-wallet hosted QA are the remaining release checks.** The [blueprint](docs/PRODUCT_BLUEPRINT.md) is the source of truth. Gates 5 and 6 are recorded in the [backend acceptance report](docs/BACKEND_ACCEPTANCE_REPORT.md). The web client uses the frozen API; the [Onyx browser results](docs/ONYX_BROWSER_RESULTS.md) show 14 confirmed order actions through closure. For the remaining quality checks and submission work, see the [release roadmap](docs/RELEASE_ROADMAP.md). No payments, escrow or customer wallet custody are included.

## Judge quick look

- **Live product:** <https://pactora-eight.vercel.app> — create a verified account, set up an organisation, invite a supplier, keep private evidence and inspect the Onyx proof panel.
- **Guided walkthrough:** <https://pactora-eight.vercel.app/demo> — follow one purchase order from agreed terms to a signed closure, then inspect evidence from a separate Onyx run. No wallet is needed for the walkthrough itself.
- **Deployed realm:** <https://onyx.testnets.gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora>
- **Verified testnet evidence:** [14 confirmed actions](docs/ONYX_BROWSER_RESULTS.md), closing at Onyx block `1713543`.
- **Submission notes:** [what is ready and what is still required](docs/COMPETITION_SUBMISSION.md).

| Landing page | Guided walkthrough | Onyx evidence |
| --- | --- | --- |
| ![Landing page](docs/screenshots/landing-hero.png) | ![Guided walkthrough](docs/screenshots/walkthrough.png) | ![Confirmed Onyx actions](docs/screenshots/onyx-evidence.png) |

Signing needs the **Adena** browser wallet switched to the Onyx testnet and a little testnet GNOT for fees. Visitors without Adena can still create an account, prepare work and use the clearly labelled synthetic walkthrough; that walkthrough never claims a local action happened on testnet. The API, accounts, database and private evidence bucket are served from the same origin as the web client, so the browser keeps a same-origin session; verification and reset mail go through SMTP.

## Why this is a Gno build

- The **[Pactora realm](contracts/gno/realm)** is the authority for shared order state: it enforces signer roles, organisation membership, revisions, deadlines, delivery decisions, dispute responses and two-party closure. The frontend cannot advance an order on its own.
- **Wallet-authorised actions:** each approval is an exact Adena-signed realm call. Pactora never holds customer keys, signs for a party, or moves purchase payments.
- **Verified, not optimistic:** the indexer updates a workspace only after the RPC confirms a committed transaction and its immutable realm proof. A submitted hash alone changes nothing; an unconfirmed request stays `UNKNOWN`.
- **Private records, public commitments:** only commitments to a private record go on-chain. Commercial terms, invoices, email addresses and evidence stay off-chain, while the chain proves who approved which version.
- **Stateful contract tests:** the realm is tested with Gno tooling (`gno fmt`, `gno lint`, `gno test`), and the end-to-end test signs real transactions against a local `gnodev` chain.


## Run locally

1. Install Node `24.20.0` and npm `11.19.0`, PostgreSQL 16+, and the Gno `v1.8.1` toolchain. On Windows, use WSL for Gno and PostgreSQL. `bash scripts/install-gno-wsl.sh` in Ubuntu installs the pinned Go/Gno source build under `~/.local/share/pactora`; no global Windows `PATH` change. If using an existing compatible Gno installation, `scripts/local-gno.sh` also respects the shell `PATH`.
2. Create a dedicated PostgreSQL login and a database owned by that login. Use loopback for local connections (this workspace used the Ubuntu `postgresql-16` package); do not share a database between local and testnet. For a separate test run, create a disposable database with permission to create schemas. If using Windows Node against WSL PostgreSQL, keep a WSL terminal open and verify the server with `pg_isready` inside WSL.
3. In the project root, run `npm ci`. Copy `.env.example` to a private config file or set the same environment variables outside the synced workspace. Replace `DATABASE_URL` and generate two different random secrets for `AUTH_SECRET` and `DOCUMENT_SECRET`. Set private mail and document directories outside a public or shared folder. SMTP is optional for local email, because verification and reset messages can go to `DEV_MAIL_DIR`; that directory contains sensitive, short-lived links. Do not copy it into the repository.
4. Start the local chain in a separate terminal: `bash scripts/local-gno.sh`. It loads `gno.land/r/dev/pactora` and listens only on loopback. If testing a CLI wallet manually, create a local-only key in `gnokey` before starting the node so the chain can prefund it. Use the signing request returned by the API to fill an actual `gnokey maketx call`; the backend never signs for users.
5. Run `npm run build`, `npm run migrate`, then `npm start`. Without a root `.env`, these commands read process environment. On PowerShell, use `npm.cmd` if running PowerShell scripts is disabled. `GET http://127.0.0.1:3000/healthz` checks database readiness. See [API contract](docs/API_CONTRACT.md) for actions, permissions and formats.
6. For the web client, set `APP_ORIGIN` to the dev-server origin (this workspace uses `http://localhost:5173`). In `apps/web`, run `npm ci` and `npm run dev`; the server proxies `/api` to `http://127.0.0.1:3000`. See [frontend status](docs/FRONTEND_STATUS.md) for verification evidence and remaining QA work.
7. Email delivery is either SMTP or a local drop folder. Set `SMTP_URL` and `MAIL_FROM` in private configuration, then run `node --env-file=.env scripts/mail-check.mjs --verify-only` to check the connection without sending. Pass a test address instead of `--verify-only` only when you want to send a test message. If `SMTP_URL` is empty, development verification, reset and optional invitation emails go to `DEV_MAIL_DIR`. See [mail delivery](docs/DEPLOYMENT.md#mail-delivery) for credential handling and hosted requirements.

If you restart an in-memory dev chain, use a new database or restore a deliberately compatible dev chain. The projector does not rewind when a fresh chain has a lower height. Never point a previously populated local database at Onyx.

## Verify

- `npm run typecheck` and `npm test`. Without `PACTORA_TEST_DATABASE_URL`, the real-chain E2E test is skipped. With a disposable database URL (and free loopback port `36659`), the suite creates an isolated schema, starts `gnodev`, generates distinct local wallets, signs real transactions and verifies the realm and projected history. On Windows it defaults to Ubuntu 24.04 WSL; override the distro with `PACTORA_WSL_DISTRO`. Tests create synthetic records and disposable keybases; no shared networks are used.
- `npm run docs:openapi` regenerates [openapi.json](docs/openapi.json) from the route schemas. A parity check should show every route in `apps/api/src/app.ts` present and no undocumented application operation.
- In `contracts/gno/realm`: `gno fmt -diff ./...`, `gno lint ./...`, `gno test -v ./...`. If the local Gno tools directory is not on `PATH`, invoke them from `~/.local/share/pactora/bin`. Run the first Gno lint/test serially when dependencies are being downloaded, as they share a module cache.
- `npm run resync` scans the next batch. `npm run resync -- <height>` re-verifies a previously scanned height without duplicating projected activity. `npm run resync -- --order <id>` previews a verified rebuild of one divergent order projection; add `--apply` only after inspecting the preview. It reports missing private evidence instead of inventing it.
- The opt-in `scripts/accept-onyx.mjs` repeats the workflow on Onyx with dedicated non-customer wallets. It refuses to run without a disposable database URL, the deployment height/hash and `PACTORA_ACCEPT_SYNTHETIC_ONYX=yes`. See [deployment](docs/DEPLOYMENT.md) for the recorded evidence.

[Architecture](docs/ARCHITECTURE.md) · [Contract](docs/GNO_CONTRACT_SPEC.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md)
