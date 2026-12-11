# Gnome Tavern submission notes

The [official DoraHacks event page](https://dorahacks.io/hackathon/gnome-tavern/detail) was checked on 8 December 2026. It lists **18 December 2026 at 01:00 UTC** as the submission deadline. The page requires a working Gno.land testnet deployment link, a public code repository, a genuine Gno component, a README, a video showing the working project, and a short description. Check the live page again before submitting. The project’s technical fit is not a guarantee of participant eligibility or a prize.

## Short description for the submission

Pactora gives a buyer and supplier one private purchase record. They compare invoices against agreed terms and accepted deliveries, resolve differences, and sign decisions from their own wallets. A deployed Gno realm enforces which organisation may act and which version it may approve. Prices, invoices, email addresses and evidence files stay off-chain.

## What is genuinely Gno-powered

- **Stateful Gno realm:** the [deployed Onyx realm](https://onyx.testnets.gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora) enforces signer roles, order states, revisions, deadlines, receipt decisions, dispute resolution and two-party closure. It is not an optional transaction added to a conventional invoicing page.
- **Wallet-authorised actions:** Adena signs exact realm calls. Pactora does not hold keys, sign on behalf of a party, or move purchase payments.
- **Independent confirmation:** the worker verifies committed RPC transactions and their matching immutable realm proof before updating the workspace. A reported hash or stalled request does not move the order forward.
- **Private records with public commitments:** on-chain commitments bind a version of the off-chain record without publishing the commercial terms or documents. The chain proves an approval, not that goods physically arrived.
- **Working evidence:** the [browser results](ONYX_BROWSER_RESULTS.md) record 14 confirmed order actions and final closure acceptance at block `1713543`; [CLI acceptance and deployment evidence](DEPLOYMENT.md) are separate. The judge walkthrough uses a fictional example and displays verified Onyx evidence in a separately labelled panel.

## Ready versus still needed

The deployed Gno realm, source, README and verified order evidence are present. The **full product** is live at <https://pactora-eight.vercel.app>: verified account creation, organisation setup, invitations, private evidence and the signing review screens all run on that origin, with wallet signatures made in Adena on the Onyx testnet. A clearly labelled synthetic [walkthrough](https://pactora-eight.vercel.app/demo) remains for visitors without Adena or testnet GNOT and never claims a local action happened on chain. Hosted account, private-upload, catch-up-sync and routing checks pass. Hosted sign-in mail is no longer unverified: after the 10 December SMTP rotation a reset request from the hosted URL arrived in the QA inbox and its link opened the hosted reset page; An independent second account signing peer actions on the hosted URL is still to be demonstrated. The product supplements, but does not replace, the required **video showing the working app**. Finish publication, verify all public links, and record that video before submitting. Check the participant’s eligibility separately. The project has not been submitted by the agent.

For Vercel, the project root is the repository root. A serverless Fastify function (`api/index.mjs` plus `apps/api/src/serverless.ts`) serves `/api`, `/healthz` and the guarded `/internal/sync` cron under the same origin as the Vite build in `apps/web/dist`. PostgreSQL and the private evidence bucket come from the Neon integration; auth mail uses SMTP; `CRON_SECRET` protects the daily catch-up. Vercel's Node helpers are disabled with `NODEJS_HELPERS=0` so Fastify reads JSON and binary request bodies directly. Do not upload a local `.env` or QA files to either platform.
