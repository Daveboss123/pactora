# Pactora release and submission roadmap

**Current milestone:** the core workflow ran from draft through two-party closure in the browser against Onyx. Both closure transactions were verified; the final acceptance is at block `1713543`. See the [browser evidence](ONYX_BROWSER_RESULTS.md). This was QA on a local backend, not a hosted production release. Gate 8 remains open; Gate 9 is not submitted.

## What's next

The order of work after submission, in the order it should happen:

1. **Close the hosted peer-signing check.** Two independent verified accounts, one wallet each, one shared order, and the counterparty notification that a real hosted action produces. The same-account run already passed.
2. **Make operations boring.** Alerting, tested backup and restore, rate limits that hold across instances, and a documented secret-rotation procedure (see [deferred operations](DEFERRED_AFTER_FRONTEND.md)).
3. **Run a small consented pilot.** One buyer and one supplier, real but low-risk orders. Measure time to agreement and whether reconciliation actually gets shorter before adding anything.
4. **Earn each new feature.** Accounting exports, invoice extraction, editable order titles and notification preferences wait for pilot evidence that they matter.
5. **Keep the hard things hard.** Payments, escrow, company identity verification and running a production mainnet service each need their own security, product and legal decision. Publishing the competition package on mainnet does not change that.

The detailed gates, priorities and post-pilot work are below. The same list, written for a reader who has two minutes, is in the [README](../README.md#whats-next).

## How accounts, organisations and wallets fit together

| Identity | What it controls |
|---|---|
| Pactora account | A person signs in with a verified email. The account sees organisations where it has active membership. |
| Active organisation | Which buyer or supplier workspace the person is acting for. A business relationship shares the relevant order; it does not make either party a member of the other organisation. |
| Adena wallet | Which address signs an approved transaction. A wallet links to one Pactora account per network; organisation signing authority is granted separately. Pactora does not hold wallet keys. |

Two browser profiles using the **same email** still use one account, so they share its memberships and linked wallets. With separate verified logins and distinct wallet addresses, an ordinary buyer account sees only its own organisation and links, and a supplier account sees its own. An employee can legitimately see more than one organisation if invited to both. A shared order never grants access to the other organisation's account settings. A test where one account signs for both sides also will not generate notices to itself.

## What is built

| Area | Implemented |
|---|---|
| Accounts and permissions | Email verification, sign-in and recovery; buyer/supplier workspaces, role-based membership, expiring invitations, scoped suppliers, read-only order auditors and grant revocation. |
| Wallets and chain | Adena linking, organisation registration, grant/revoke of signatory roles, owner nomination and recovery. Reviews show the expected signer and exact arguments. The Onyx realm enforces signer, revision and deadline checks. The worker verifies committed events before advancing the order. |
| Orders | Private drafts with revision protection, supplier assignment, share/accept/decline/withdraw, amendments with preserved versions, and two-party closure or cancellation. |
| Deliveries | Off-chain shipment notices, partial and full receiving reports, accepted/damaged/rejected quantities, evidence, supplier acknowledgement and receipt contest. |
| Invoices and checks | Manual invoice capture, corrections without overwriting history, comparisons against agreed terms and confirmed receipts, difference review and CSV export. Reviewing a check is not a payment approval. |
| Issues and files | Discrepancy, counterparty response, partial or final resolution, and evidence access through authorised short-lived links. Documents and prices are private, not recorded as clear text on-chain. |
| Daily workspace | Dashboard work queues, order filters and reference search, supplier search, activity and transaction details, notification inbox, collapsible order sections and previous versions. |
| Demo and QA | Branded landing and separate read-only `/demo`; backend, realm and browser regression harnesses; earlier Onyx CLI acceptance and the later browser closure evidence. |

Scope, API and realm details remain in [frontend status](FRONTEND_STATUS.md), [API contract](API_CONTRACT.md), [architecture](ARCHITECTURE.md), and the [test plan](TEST_PLAN.md). Not built: payments, escrow, settlement, company identity verification, or hosted production operations.

## Before submission

1. **Gate 8: independent accounts.** Run a buyer and supplier with different verified emails and different test wallets. Confirm each sees only its own memberships and linked wallet, can access the shared record but not the other party’s private drafts or documents, and receives notifications generated by the other account. The same-account Onyx run cannot test that distinction.
2. **Gate 8: usability and safeguards.** Run the full purchase workflow on desktop and a narrow phone; do a keyboard-only pass and a fresh dead-control/placeholder sweep. Cover wallet rejection, wrong network, low balance, disconnect/reconnect, duplicate signing, API restart/lag and document access including PDF. Much of this is covered by local tests; the hosted environment and installed-wallet edge cases still need a check. Use a verified explorer link if configured, or publish a clear block/hash verification procedure rather than a guessed URL.
3. **Give judges a working link.** The full product is live at <https://pactora-eight.vercel.app>: accounts, organisations, invitations, private evidence and signing review share one HTTPS origin, with PostgreSQL, a private evidence bucket and SMTP behind it. `/demo` remains a clearly labelled synthetic walkthrough for visitors without Adena or testnet GNOT. A daily Vercel cron plus a five-minute external caller (cron-job.org) keep the Onyx cursor near the tip. Still verify a second independent account signing peer actions on the hosted URL, rotate any credential that was shared before hosting, and inspect the public URL in a separate browser profile. Keep demo records synthetic and clearly labelled.
4. **Package the project.** Review and commit the intended changes, confirm a clean public repository with no credentials or private evidence, update the README with actual links, and include the proof and the local run instructions. Record a demo video with the real buyer/supplier flow, mismatch, resolution and closure. Identify the network and show what Gno authorises; don't imply that it verifies deliveries or processes payments.
5. **Publish on mainnet (required 11 December 2026).** Run `scripts/mainnet.sh simulate-deploy`, confirm the deployer holds enough GNOT on `gnoland-1`, then `PACTORA_MAINNET_CONFIRM=deploy bash scripts/mainnet.sh deploy` and `bash scripts/mainnet.sh verify`. Add the gnoweb link and realm path at the top of the build details before 18 December 2026 at 01:00 UTC. Mainnet has no faucet; the funds come from the organiser batch or a transfer. See [mainnet deployment](DEPLOYMENT.md#mainnet-deployment-required-from-11-december-2026).
6. **Gate 9: submit.** Recheck the current official event deadline, eligibility and required fields. Validate all repository, demo, video and realm links from outside the development session. Assemble the project description, evidence and required team details, then submit with the owner's approval and retain the receipt. The official submission rules and deadline have not been re-verified in this pass.

## Improvements to prioritise

| Priority | Improvement | Why |
|---|---|---|
| Now | Separate **Signed in as**, **Acting for**, and **Signing wallet**. Identify the buying/selling organisation and prefer its known owner wallet without changing authority. | Removes the confusion found in actual QA. |
| Before submission | Walk mobile and keyboard routes through onboarding and one full order; simplify the first empty state and use one obvious next action at each step. Show closure blockers in plain language with a direct link to the relevant section. | Judges and first-time users should not need a walkthrough. |
| Before submission | Make waits useful: show whether a request was reported, the last verified chain progress, and whether it is safe to check again. Monitor the worker after restarts. | Prevents repeat signatures and makes lag understandable. |
| If time permits | Check usable tap targets and zoom at narrower widths; shorten repetitive copy and use the existing neutral palette and supplied Pactora brand. Measure load time before changing dependencies or bundling. | Improves clarity without a risky redesign. |
| After submission | Add an editable off-chain order title, denser search/filtering, and sensible notification preferences if the pilot needs them. Keep the canonical order reference and signed terms unchanged. | Makes busy workspaces easier to identify and navigate. |
| After submission | Study receipt entry with real test users. Consider named units, clearer remaining quantities, supplier onboarding, and accessible PDF/document tools. | Prioritises changes people actually need over more features. |

## After submission, before a production pilot

- Harden hosting: monitored email and worker, tested backups/restores, rate limits across instances, operational alerts, secret rotation, least privilege and recovery procedures. See the [deferred operations checklist](DEFERRED_AFTER_FRONTEND.md).
- Verify storage policies, attachment scanning and retention/deletion. Review privacy terms, test data isolation with unrelated users, and keep real commercial data out until the controls are ready.
- Run a small consented pilot with independent buyer and supplier teams. Measure completion time, where users get stuck, and whether records reduce reconciliation work. Fix the workflow before adding integrations.
- Consider accounting exports, templates or invoice extraction only after pilot evidence. Mainnet, commercial verification and any payment capability need a separate security, product and legal decision.
