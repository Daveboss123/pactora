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

## Gate 7: installed-wallet browser QA

Reuse the deployed Onyx realm with a separate local QA database and document directory. Set `APP_ORIGIN` to the exact browser origin and proxy `/api` to the local API port. The [browser QA guide](ONYX_BROWSER_QA.md) has the two-wallet walkthrough. This process does not deploy a new realm or overwrite the Gate 5 evidence.

The [8 December browser QA evidence](ONYX_BROWSER_RESULTS.md) records 14 confirmed actions and final closure acceptance at height `1713543`. One verified login operated two organisations with different wallets. A hosted run with independent accounts is a separate release check.

This workspace uses `http://localhost:5173` and loopback API port `3004`. On 8 December 2026 the QA stack restarted with the existing account and workspace preserved. No wallet bindings, signing intents, chain operations or on-chain organisation/order records existed. The unused QA cursor was set near a recent RPC height (`1702684`); the worker then caught up normally. Once signing has started, **resume from the durable cursor without jumping past unprocessed blocks**. An HTTP health response proves database readiness, not a caught-up indexer or any wallet confirmation.

If a signed request is `UNKNOWN` while **Network health** shows indexer lag, check the last verified block time against the time of signing. The worker reads ahead by at most four blocks but still applies only contiguous, verified heights. Keep the original request and wait for its verified result. In the meantime, test the inbox, supplier search, or preview/download for an already available document; do not change the pending issue’s invoice or attempt a dependent signature.

## Read-only judge preview (Vercel)

The judge-facing showcase is deployed at <https://pactora-eight.vercel.app> from <https://github.com/Daveboss123/pactora>. It is a separate build mode (`vite build --mode showcase`) selected by `apps/web/vercel.json`; the project root is `apps/web`, the framework preset is Vite, and the Node.js version is 24.x. The public site serves only the landing page, the fictional walkthrough, and the verified Onyx evidence panel. It has no API, account creation, wallet connection, email, database or private upload, and it must not be presented as the signed product.

The Vercel project is connected to the `main` branch. A push that changes `apps/web` starts a new production build; verify the deployment status and the public URL afterwards. Never add server secrets to this project. The authenticated product still needs the separate hosted backend described under [Before hosted use](#before-hosted-use).

## Mail delivery

`mailer()` in `apps/api/src/auth.ts` has two transports:

- **SMTP** when `SMTP_URL` is set. `smtps://` uses implicit TLS (normally 465); `smtp://` requires STARTTLS (normally 587). `MAIL_FROM` is mandatory and is the `From` header, so it must be an address the provider authorises. User and password live in the URL and must be percent-encoded. Verify before relying on it:

  ```
  node --env-file=.env scripts/mail-check.mjs --verify-only
  ```

  To send a single test message, replace `--verify-only` with an address you control. An accepted message is not proof that it landed in the inbox. Startup checks the connection and logs `mail_transport_verified` or `mail_transport_unverified`; authentication mail failure logs omit the URL, address and token. Keep the credentials outside Git and shared/synced folders. Rotate an app password if it has been shared.
- **Local drop folder** when `SMTP_URL` is empty and `NODE_ENV` is not `production`: one JSON file per message in `DEV_MAIL_DIR`. Do not use this in production. Without a provider, email cannot arrive in the recipient’s inbox.

Notification email for purchase updates reuses the same transport (`apps/api/src/notifications.ts`) and is only dispatched when `SMTP_URL` is set, so a local stack with no provider still records in-app notifications and simply skips mail.

## Before hosted use

The local Onyx QA API was configured with SMTP: the provider accepted one test message and startup reported `mail_transport_verified`. Inbox delivery was not independently checked. Hosted delivery, a private bucket, TLS/reverse proxy, shared rate limiting, multi-instance workers, alerting and backup restore remain deferred in [DEFERRED_AFTER_FRONTEND](DEFERRED_AFTER_FRONTEND.md). The current Onyx deployment is a competition acceptance environment, not a production service.
