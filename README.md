# Pactora

**One shared purchase record for buyer and supplier — with every approval signed from the party's own wallet and enforced by a Gno realm.**

![Pactora landing page: "When an invoice doesn't match, both sides can see why."](docs/screenshots/landing-hero.png)

Pactora follows a purchase from agreed terms to a closed invoice: what was ordered, what actually arrived, what was billed, and who approved each version. The commercial record stays private. The chain records who signed which version, so neither side can quietly rewrite it later.

Pactora does not process payments, hold funds, or take custody of a customer wallet. A signature proves who made a statement, not that a delivery happened or an invoice is true.

## The problem

By the time an invoice is disputed, three records exist in three places: the terms in an email thread or a spreadsheet, the delivery note with operations, and the invoice in finance. Nobody can say which version both sides accepted, so the argument becomes whose copy is right.

Email and PDFs prove nothing about authorship — anyone can forward, edit or re-send them. Pactora gives both parties one record they can compare, and places the approvals somewhere neither party administers.

## How it works

1. **Agree the terms.** The buyer drafts quantities, prices and a due date, then shares the order. The supplier can accept, decline or propose an amendment, and every version is kept.
2. **Record the delivery.** The supplier posts shipment notices; the buyer reports what arrived, splitting quantities into accepted, damaged and rejected. The supplier acknowledges the receipt, and can contest it.
3. **Check the invoice.** The invoice is compared with the agreed terms and the confirmed receipt. A difference becomes a case with a stated reason, a counterparty response, and a partial or final resolution.
4. **Close together.** Closure needs both signatures. One side cannot finish the record alone.

At every step the app prepares an exact call, the party's wallet signs it, and the realm checks the signer's role, the revision and the deadline. A transaction that was merely reported changes nothing; the workspace updates only after the RPC confirms the committed transaction and its matching realm proof.

Visitors without a wallet can use the guided [walkthrough](https://pactora-eight.vercel.app/demo) — a clearly labelled synthetic example that never claims an on-chain action.

## What Gno does here

The realm is not an optional receipt stapled to a normal invoicing app. It is the authority for shared order state.

| Gno piece | What it does in Pactora |
|---|---|
| **Realm** — [`contracts/gno/realm`](contracts/gno/realm) | Holds the order state machine: signer roles, organisation membership, revisions, deadlines, receipt decisions, dispute responses and two-party closure. The frontend cannot advance an order on its own. |
| **Adena wallet** | Signs the exact realm call a person approved. Every organisation registers its own signing wallets and can revoke them. Pactora never holds keys or signs for a party. |
| **Onyx testnet** | The [deployed realm](https://onyx.testnets.gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora) is the authority for the hosted app. The browser QA run recorded 14 confirmed order actions through closure at block `1713543`. |
| **`gnodev` and `gnokey`** | Power the end-to-end test: it starts a local chain, funds distinct test wallets, signs real transactions and checks each one against the committed block and realm proof. |
| **`gno fmt`, `gno lint`, `gno test`** | Check and test the realm as Gno code, including stateful cases such as stale revisions, wrong signers, replay attempts and post-closure calls. |

Private records stay private: only a commitment to a version of the off-chain record goes on-chain. Prices, invoice lines, email addresses and evidence files never do. The chain proves an approval, not that goods physically arrived.

## Try it

- **Live product:** <https://pactora-eight.vercel.app> — create a verified account, set up an organisation, invite a supplier, upload private evidence, and inspect the Onyx proof panel.
- **Guided walkthrough:** <https://pactora-eight.vercel.app/demo> — one purchase from agreed terms to a signed closure, with verified Onyx evidence in a separately labelled panel. No wallet needed.
- **Deployed realm:** <https://onyx.testnets.gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora>
- **Evidence:** [14 confirmed actions and the closing block](docs/ONYX_BROWSER_RESULTS.md) · [screenshots](docs/screenshots) · [submission notes](docs/COMPETITION_SUBMISSION.md)

Signing needs the **Adena** wallet on the Onyx testnet and a little testnet GNOT for fees. Accounts, the API and the private evidence bucket share the hosted origin, so the browser keeps a same-origin session; verification and reset mail go through SMTP.

The full product is hosted and configured for Onyx. Hosted single-account flows, private uploads and routing are checked; the open release check is a hosted peer-signing run with two independent accounts.

## Run locally

You need Node `24.20.0`, npm `11.19.0`, PostgreSQL 16+, and the Gno `v1.8.1` toolchain. On Windows, run Gno and PostgreSQL in WSL; `bash scripts/install-gno-wsl.sh` installs the pinned toolchain under `~/.local/share/pactora`.

1. **Database and configuration.** Create a dedicated PostgreSQL login and a database it owns (loopback only — never share it with a testnet database). Run `npm ci`, then copy `.env.example` to a private config file. Set `DATABASE_URL` and generate two different random values for `AUTH_SECRET` and `DOCUMENT_SECRET`. Keep mail and document directories outside the repository.
2. **Chain.** In a second terminal, run `bash scripts/local-gno.sh`. It loads `gno.land/r/dev/pactora` and listens on loopback only.
3. **API.** Run `npm run build`, `npm run migrate`, then `npm start`. `GET http://127.0.0.1:3000/healthz` confirms the database is reachable. The [API contract](docs/API_CONTRACT.md) lists actions, permissions and formats.
4. **Web client.** Set `APP_ORIGIN` to the dev-server origin (for example `http://localhost:5173`), then in `apps/web` run `npm ci` and `npm run dev`. The dev server proxies `/api` to `127.0.0.1:3000`.
5. **Email.** Set `SMTP_URL` and `MAIL_FROM` for real delivery, or leave `SMTP_URL` empty in development and read messages from `DEV_MAIL_DIR` (they contain short-lived links). `node --env-file=.env scripts/mail-check.mjs --verify-only` checks an SMTP connection without sending.

If you restart the in-memory dev chain, use a new database or a deliberately compatible one: the projector does not rewind when a fresh chain starts at a lower height. Never point a populated local database at Onyx.

**Checks.** `npm run typecheck` and `npm test`. Without `PACTORA_TEST_DATABASE_URL` the real-chain test is skipped; with a disposable database (and free loopback port `36659`) it creates a throwaway schema, starts `gnodev`, signs real transactions and verifies the projected history. In `contracts/gno/realm`, run `gno fmt -diff ./...`, `gno lint ./...` and `gno test -v ./...`. `npm run docs:openapi` regenerates the OpenAPI document from the route schemas.

Detailed setup, hosted configuration, mail handling and troubleshooting: [deployment](docs/DEPLOYMENT.md).

## What's next

- **Finish the hosted peer-signing check.** Two independent accounts, two wallets, one shared order, and the notification the counterparty receives. The same-account run already passed.
- **Harden operations before a pilot.** Alerting, backup and restore drills, rate limits that hold across instances, and a documented rotation procedure ([deferred operations](docs/DEFERRED_AFTER_FRONTEND.md)).
- **Run a small consented pilot.** One buyer and one supplier, real but low-risk orders, measuring time to agreement and whether reconciliation gets shorter. Fix the workflow before adding integrations.
- **Then, if the pilot justifies it:** accounting exports, invoice extraction, editable order titles, notification preferences ([roadmap](docs/RELEASE_ROADMAP.md)).
- **Deliberately later:** payments and escrow, company identity verification, and running Pactora as a production mainnet service. The competition build publishes the same realm on Gno.land mainnet; using it for real commercial records still needs its own security, product and legal decision.

## Docs

[Architecture](docs/ARCHITECTURE.md) · [Gno contract](docs/GNO_CONTRACT_SPEC.md) · [API contract](docs/API_CONTRACT.md) · [Data model](docs/DATA_MODEL.md) · [Security](docs/SECURITY.md) · [Test plan](docs/TEST_PLAN.md) · [Deployment](docs/DEPLOYMENT.md) · [Release roadmap](docs/RELEASE_ROADMAP.md) · [Blueprints and decisions](docs/PRODUCT_BLUEPRINT.md)
