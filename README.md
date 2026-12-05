# Pactora

Pactora gives buyers and suppliers one shared record from purchase offer through invoice reconciliation. Gno enforces which wallet can authorise each shared state transition. Commercial terms, quantities, identities and evidence stay in the private application workspace. A signature proves who made a statement, not whether the underlying delivery or invoice is true.

**Backend only; API frozen.** The [original blueprint](docs/PRODUCT_BLUEPRINT.md) is the source of truth. Gates 5 and 6 are recorded as passed in the [acceptance report](docs/BACKEND_ACCEPTANCE_REPORT.md): the realm is deployed on Onyx and the backend contract is frozen for frontend work. Hosted operations are deferred in [DEFERRED_AFTER_FRONTEND](docs/DEFERRED_AFTER_FRONTEND.md). No payments, escrow, customer wallet custody or frontend are included.

## Run locally

1. Install Node `24.20.0` and npm `11.19.0`, PostgreSQL 16+, and the Gno `v1.8.1` toolchain. On Windows, use WSL for Gno and PostgreSQL. `bash scripts/install-gno-wsl.sh` in Ubuntu installs the pinned Go/Gno source build under `~/.local/share/pactora`; no global Windows `PATH` change. If using an existing compatible Gno installation, `scripts/local-gno.sh` also respects the shell `PATH`.
2. Create a dedicated PostgreSQL login and a database owned by that login. Use loopback for local connections (this workspace used the Ubuntu `postgresql-16` package); do not share a database between local and testnet. For a separate test run, create a disposable database with permission to create schemas. If using Windows Node against WSL PostgreSQL, keep a WSL terminal open and verify the server with `pg_isready` inside WSL.
3. In the project root, run `npm ci`. Copy `.env.example` to a private config file or set the same environment variables outside the synced workspace. Replace `DATABASE_URL` and generate two different random secrets for `AUTH_SECRET` and `DOCUMENT_SECRET`. Set private mail and document directories outside a public or shared folder. SMTP is optional for local email, because verification and reset messages can go to `DEV_MAIL_DIR`; that directory contains sensitive, short-lived links. Do not copy it into the repository.
4. Start the local chain in a separate terminal: `bash scripts/local-gno.sh`. It loads `gno.land/r/dev/pactora` and listens only on loopback. If testing a CLI wallet manually, create a local-only key in `gnokey` before starting the node so the chain can prefund it. Use the signing request returned by the API to fill an actual `gnokey maketx call`; the backend never signs for users.
5. Run `npm run build`, `npm run migrate`, then `npm start`. Without a root `.env`, these commands read process environment. On PowerShell, use `npm.cmd` if running PowerShell scripts is disabled. `GET http://127.0.0.1:3000/healthz` checks database readiness. See [API contract](docs/API_CONTRACT.md) for actions, permissions and formats.

If you restart an in-memory dev chain, use a new database or restore a deliberately compatible dev chain. The projector does not rewind when a fresh chain has a lower height. Never point a previously populated local database at Onyx.

## Verify

- `npm run typecheck` and `npm test`. Without `PACTORA_TEST_DATABASE_URL`, the real-chain E2E test is skipped. With a disposable database URL (and free loopback port `36659`), the suite creates an isolated schema, starts `gnodev`, generates distinct local wallets, signs real transactions and verifies the realm and projected history. On Windows it defaults to Ubuntu 24.04 WSL; override the distro with `PACTORA_WSL_DISTRO`. Tests create synthetic records and disposable keybases; no shared networks are used.
- `npm run docs:openapi` regenerates [openapi.json](docs/openapi.json) from the route schemas. A parity check should show every route in `apps/api/src/app.ts` present and no undocumented application operation.
- In `contracts/gno/realm`: `gno fmt -diff ./...`, `gno lint ./...`, `gno test -v ./...`. If the local Gno tools directory is not on `PATH`, invoke them from `~/.local/share/pactora/bin`. Run the first Gno lint/test serially when dependencies are being downloaded, as they share a module cache.
- `npm run resync` scans the next batch. `npm run resync -- <height>` re-verifies a previously scanned height without duplicating projected activity. `npm run resync -- --order <id>` previews a verified rebuild of one divergent order projection; add `--apply` only after inspecting the preview. It reports missing private evidence instead of inventing it.
- The opt-in `scripts/accept-onyx.mjs` repeats the workflow on Onyx with dedicated non-customer wallets. It refuses to run without a disposable database URL, the deployment height/hash and `PACTORA_ACCEPT_SYNTHETIC_ONYX=yes`. See [deployment](docs/DEPLOYMENT.md) for the recorded evidence.

[Architecture](docs/ARCHITECTURE.md) · [Contract](docs/GNO_CONTRACT_SPEC.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md)
