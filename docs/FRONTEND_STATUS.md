# Frontend status — core Onyx workflow verified

The web client in `apps/web` is a Vite + React + TypeScript single-page app that talks to the frozen V1 API over same-origin cookie sessions. It is not a mock: every list, detail view and write in the app calls `apps/api`.

Gate 7's **core browser workflow was verified on Onyx** on 8 December 2026. The [browser results](ONYX_BROWSER_RESULTS.md) record 14 confirmed order actions through closure. The same Pactora account operated two organisations with two authorised wallets. On 9 December 2026 the full app was hosted; account creation, sign-in, a second verified account, draft/private access isolation, private upload/download, password reset and chain catch-up passed against the hosted origin. Gate 8 still needs the peer wallet-signing run, counterparty notifications and the remaining hosted edge cases. See [hosted deployment checks](DEPLOYMENT.md#hosted-application-vercel).

## Stack

| Concern | Choice |
|---|---|
| Build | Vite 8, React 19, TypeScript 7 |
| Styling | Tailwind CSS 4 with tokens in `src/styles.css` |
| Routing | React Router 7 (`src/app.tsx`) |
| Data | TanStack Query 5, one query key per resource |
| Icons | `lucide-react` |
| Type | Geist Variable / Geist Mono Variable via `@fontsource-variable` |

Design tokens, components, status vocabulary and signing rules are in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Run locally

Prerequisites are the same as the backend: Node 24.20, PostgreSQL 16, and the Gno toolchain. On Windows, PostgreSQL and Gno run inside WSL.

1. Start WSL and keep it alive (PostgreSQL stops when the distro shuts down):
   `wsl -d Ubuntu-24.04 -u root -- sleep infinity`
2. Confirm PostgreSQL is listening: `wsl -d Ubuntu-24.04 -u postgres -- pg_isready`
3. Root `.env` must set `APP_ORIGIN` to the exact browser origin. Vite binds `localhost` (IPv6 `::1`) on this machine, so use `APP_ORIGIN=http://localhost:5173`; `http://127.0.0.1:5173` is refused and the API's same-origin write check will fail.
4. Start the dev chain: `bash scripts/local-gno.sh` (from WSL). It serves `gno.land/r/dev/pactora` on `127.0.0.1:26657`.
5. In the repository root: `npm run build`, `npm run migrate`, `npm start`.
6. In `apps/web`: `npm ci`, then `npm run dev`. The dev server proxies `/api` to `http://127.0.0.1:3000` (override with `VITE_API_PROXY`).

With SMTP configured, open the verification or reset message in the recipient’s inbox. Without SMTP, development verification/reset/invitation messages land as JSON in `DEV_MAIL_DIR`. Those files contain secrets; keep them out of Git and screenshots. See [mail delivery](DEPLOYMENT.md#mail-delivery).

Typecheck and build the client with `npm run typecheck` and `npm run build` inside `apps/web`.

## Verified against a running backend

Manual end-to-end run on the local stack, not a synthetic fixture:

- Sign up → verification email in `.local/mail` → verification link → sign in.
- Organisation setup (buyer, GB, GBP, `Africa/Lagos`).
- Create a draft order with two lines; totals computed in minor units (`£897.00`).
- Orders list, order detail (draft terms, delivery/invoice/check empty states, version history, activity), suppliers, settings.
- Organisation profile save with dirty-state detection; chain diagnostics show cursor lag and last poll.

### Invitation and team slice

- Settings: invite a member to a permitted workspace role; edit, deactivate or reactivate an existing member. Workspace roles do not grant signing authority.
- Suppliers: invite an ongoing supplier from the directory, or attach a supplier to a buyer draft without revealing its terms. A recipient may use an eligible existing supplier organisation, create a full one, or choose one-order access for a scoped invite.
- Order access: owners, admins and supplier admins can invite auditors to a non-draft order. Auditors use separate read-only views at `/audit`, including when they have no organisation membership. Post-claim grants are listed on the order with an explicit revoke confirmation; revoking removes the auditor’s list entry immediately.
- Lists show status without tokens. Creation and replacement show a one-time link in the mounted panel; links keep secrets in a URL fragment. Replacement and revocation require confirmation. Optional email uses the existing transport.
- Local Playwright run (`.local/browser-invitations.cjs`): browser sign-up and verification, local mail delivery, member link replacement (old link rejected), claim, role change, deactivate/reactivate, scoped supplier link revocation (revoked link rejected), new supplier claim, and draft access denied to that supplier. Post-claim auditor revocation is covered in the signed-order run below. `axe-core` 4.10.2 reported 0 violations on Settings at 390 and 1440 px and the draft order invitation at 390 px, with no page overflow. Auditor issuance, claim, shared-order access without membership, and the read-only view passed in the signed-order browser run.

### Signing slice (Adena)

- Settings links a wallet via a signed Gno challenge, unlinks unused wallets, registers an organisation, and exposes signatory grant/revoke and scoped-supplier promotion reviews where permitted. Owner nomination, cancellation, acceptance, recovery designation and recovery are exposed to the wallets the frozen API allows. The detailed organisation record is loaded for these controls because the workspace list response omits the ownership binding fields.
- The order detail opens review for share, accept, decline, withdraw and applicable counterparty decisions. `/app/signing/:id` reads the prepared action, shows the organisation/order and all nine ordered strings (including blanks), and uses the configured RPC, network, realm, signer and function. The extension holds the key. There is no value transfer in the call.
- Mutations use a caller-generated `Idempotency-Key`; retrying the same payload keeps the key in the mounted controller. Reopening a pending action resumes the matching server request. Wallet network, RPC and account are checked at signing time. The app stores only an attempt marker keyed by the request ID so a missing wallet callback does not offer another broadcast after reload. Only the server’s `CONFIRMED` status invalidates and refreshes the affected projections. A reserved chain key alone does not mean a draft or organisation is registered.
- Verified in Chromium against the built client, real HTTP backend, isolated PostgreSQL schema, and a fresh `gnodev` realm (now reproduced by `scripts/browser-signed.mjs`). The test-only injected provider validated the nine-argument handoff and sent real local transactions through ephemeral `gnokey` fixtures. Passed: wrong network, disconnect, zero fee balance, rejection, two wallet links and registrations, order share and supplier acceptance, a `SUBMITTED` order still private and resumable, lost wallet callback followed by independent confirmation, auditor invitation/claim/revoke, owner nomination accepted by the nominated wallet, and the whole order-operations slice described below. Every `axe` scan in that run reported 0 violations and no page overflow.
- The automated run used an injected provider and did not test an installed wallet. The separate [Onyx browser QA](ONYX_BROWSER_RESULTS.md) used the installed Adena workflow.

### Order operations slice

All steps below were exercised in the same browser run, each signed by the party the frozen role matrix permits, against the local `gnodev` realm:

- Amendment: the buyer proposed a new due date; the supplier accepted it; the order showed v2 pending against v1 until acceptance, then kept v1 in history and moved to v2.
- Receiving: the buyer recorded a signed receiving report with an accepted/damaged/rejected split and a PNG evidence file. The supplier saw the accepted quantities and acknowledged the report; a separate shipment notice stayed advisory and never counts as received goods.
- Invoices: an invoice was recorded as written; a correction created v2 with a reason while v1 remained accessible under **See previous invoice versions**. An invoice check compared the current invoice with accepted terms and confirmed receipts, was marked reviewed, and offered a CSV download. “Reviewed” is presented as a record of the comparison, never a payment approval.
- Invoice entry now labels what to copy from the supplier invoice and explains when to choose a different Order SKU. The production web build passed; an isolated Chromium fixture verified both invoice lines, accessible field hints and totals without overflow or axe violations at 390 and 1440 px. This rendering check did not submit an invoice or transaction to the QA stack.
- Disputes: the buyer raised a signed issue with evidence, the supplier responded with evidence, the buyer proposed a resolution, and the supplier accepted it as the counterparty. The resolved issue and its timeline remained on the order.
- Closure: after acknowledged receipts and a resolved issue, the buyer proposed closure and the supplier accepted. Status became `Completed` only after the second signature was confirmed.
- Ownership: the owner invited a second member, that member linked a wallet, the owner nominated it, and the nominated wallet accepted. Roles changed from owner/admin to admin/owner exactly as the frozen rules require.
- Auditor access: revoking the claimed grant removed the auditor’s list entry and `/audit` returned to its empty state.
- `/demo`: a public, read-only tour with sample data, a buyer/supplier perspective toggle, four guided steps and an explicit “what this tour does not claim” section. It makes no network requests and shows no transaction hashes or confirmations. `axe` reported 0 violations and no overflow at 390 px and 1440 px.

### Inbox, drafts, activity and evidence

- **Drafts:** a permitted buyer can edit saved draft terms and their supplier assignment. A conflicting revision preserves the stale form and blocks saving. The user must explicitly reload to work from the latest saved terms; the client does not quietly apply old terms to a newer revision.
- **Notifications:** an account inbox lists confirmed order updates from other accounts, filters unread entries, marks individual or displayed notifications read, and pages through the frozen list endpoint. The empty state explains why an account acting for both sides does not receive its own notices. The sidebar unread count is from its first page; the inbox surfaces subsequent pages.
- **Order references:** generated references use a short, searchable prefix in order browsing and the order heading. The unchanged full reference can be revealed and copied from the order footer. The production build and isolated browser check passed at 390 and 1440 px for display, search, copy and the notification empty state. Editable order names are not part of frozen V1.
- **Order layout:** status and **Order actions** stay above the order sections. Older terms, invoices and comparisons are closed by default inside their respective section. Delivery and issue signing returns open the matching section. The web build, isolated 390/1440 px layout and accessibility checks, and full local two-wallet browser workflow passed, including both closure signatures. The notification order links now have visible underlines.
- **Activity:** order actions are filterable and can open a keyboard-accessible transaction dialog with the hash, block position and event receipt when available. Observed-but-unmatched chain actions are labelled as such; the client does not advance the order.
- **Documents:** the order lists permitted files, status, size, date and digest. Preview and download both use the authorised, short-lived download route. Supplier/buyer directory search filters by organisation name, business type or country.

### Guided signing setup

- Settings now shows the active organisation, a wallet-link step and a registration step. With multiple linked wallets, the owner must select one. Pactora checks the address currently selected in Adena before it prepares a new registration. An outstanding request shows the reserved wallet, deadline and status instead of offering another registration.
- Signing history identifies the organisation and wallet. Retirement stops this review from accepting signatures, but it does not invalidate a broadcast, remove confirmed authority or release a cross-wallet reservation until verified expiry. Unlink explains the difference and does not require removal of an existing wallet just to select another.
- The focused `--registration-recovery` local browser run passed wrong-wallet prevention, retirement/expiry, replacement registration and confirmed-owner unlink protection. Onyx QA identified the expired holds and confirmed authority separately; this test did not submit any user transaction on Onyx.
- The account menu distinguishes the signed-in email from the organisation being represented. The switcher labels buying and supplier workspaces; Settings identifies the active organisation’s confirmed owner wallet. Order, delivery and issue forms prefer that linked wallet for the owner when known. The build, full local signed-browser suite, and focused 390/1440 px context-switch checks passed. No permissions or linked wallets changed.

## Accessibility and responsive checks

- `axe-core` 4.10.2 (WCAG 2.0/2.1 A and AA, plus best-practice): **0 violations** on `/`, `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/app`, `/app/orders`, `/app/orders/new`, an order detail, `/app/suppliers` and `/app/settings` at 390px, and on `/`, `/app`, order detail and `/app/settings` at 1440px.
- The signed-order run added 0-violation, no-overflow scans at 390px for the signing review, shared-order list, receipt review, received order and invoice check, at 1440px for the invoiced order, and on `/demo` at both widths.
- The 8 December browser regression reached confirmed local closure, rejected a stale draft without losing the newer version, persisted read notifications and filtered activity. During a deliberate indexer pause, restarting the local HTTP API preserved `SUBMITTED`; ageing the fixture triggered the real `UNKNOWN` branch, with no draft advancement or second-signing action. Resuming block ingestion confirmed the original transaction. These are local QA results, not Onyx wallet evidence.
- The expanded run found a mobile keyboard-scroll accessibility violation in the transaction detail dialog. After making its scrolling region keyboard-focusable, the full rerun passed: activity and preview dialogs opened from the keyboard and restored focus, PNG evidence rendered, the download matched the original bytes, and the sampled pages and dialogs had no axe violations or page overflow at 390 and 1440 px.
- Logo update: the two supplied images decoded and fit on home, demo, sign-in, sign-up and not-found pages at 390, 768 and 1440 px. After increasing the mobile password-reset link’s hit area, axe reported no violations on the sampled home, demo, sign-in and sign-up pages at 390 and 1440 px. The web production build passed and includes both brand assets. No QA account was created and no signup settings changed in this check.
- Contrast tokens were corrected after that check: `ink-2` `#475467`, `ink-3` `#667085`, `success` `#0F7A53`, `warning` `#8A5A0B`, `danger` `#B63434`. `#98A2B3` is not a text token any more.
- Mobile drawer traps focus, closes on Escape and returns focus to the trigger. The organisation menu supports arrow keys, Home/End and Escape, and restores focus.
- Interactive targets are at least 44px high on mobile except deliberately inline text links.
- Tables become stacked lists below `sm`; the tables themselves stay for wider viewports.
- `prefers-reduced-motion` is honoured in `styles.css`.

### Ledger polish (10 December 2026)

- The public pages use one content rail and a sample invoice comparison. The specimen and buyer/supplier walkthrough remain fictional and make no API or wallet calls. The Onyx section retains the original proof links, block heights and hashes from the separate signed browser run.
- The workspace keeps the existing navigation, permissions and signing actions. The acting organisation has clearer emphasis, the overview uses a ruled work summary, and forms and order disclosures have more visible keyboard focus. There are no dependency, route, schema, role or chain changes.
- Local production build and browser smoke checks passed. Chromium exercised `/`, `/demo`, `/sign-in` and `/sign-up` at 320, 390, 768, 844 (landscape), 1024 and 1440 px with no automated accessibility violations or document overflow. The keyboard menu, FAQ, perspective and step controls, sample/proof expansion, auth field labels, reduced motion and a 4× CPU-throttled mobile route transition were checked.
- The full local signed browser regression then passed: two-wallet signing without Adena, API restart and `UNKNOWN` before confirmation, draft conflict and reload, notifications, activity filters, keyboard dialog focus, evidence preview and exact-byte download, supplier search, auditor revoke, and the 390/1440 px scans. `axe-core` 4.14.1 rejected explicit labels that omit the visible text, so the organisation switcher, account menu, unread badge and auditor revoke button now carry accessible names that include it. This is local `gnodev` QA, not new hosted or Onyx evidence.
- Production serves this build (commit `c6a76f3`, deployment `dpl_Gift74mvmLYG3RrboQamT5SoPQMr`). A hosted Chromium check of `/` and `/demo` at 390 and 1440 px found no console errors, no document overflow and no WCAG 2.0/2.1 A/AA violations; the browser theme colour matches the canvas token. `/healthz` returned `ok` and `/api/v1/me` still requires sign-in. No hosted order or wallet action was taken.
- This is local visual and workflow QA, not new hosted or Onyx acceptance. See [test plan](TEST_PLAN.md#browser-regression) for detailed results.

## Remaining coverage and limitations

- The Onyx order run did not exercise independent buyer/supplier sign-ins, because both profiles used the same account. A hosted run now has separate verified accounts and passes draft/private access isolation, but the peer wallet-signing and counterparty-notification checks still need Adena on Onyx.
- Cancellation proposals and recovery designation/recovery have UI and backend coverage but were not driven through the browser run; only owner nomination → acceptance was.
- No block explorer is configured in the frozen configuration (`GNO_RPC_URL` and `GNO_REALM_PATH` only), so transaction hashes are copyable text rather than external links. Adding links needs an operator-configured explorer URL, not a client-side guess.
- Notification preferences are not exposed: frozen V1 contains no preferences route. The inbox and per-notification read state work without it.

## Gate 8 work still open

- In the Onyx walkthrough, the original issue confirmed after a restart and indexer catch-up while the request was `UNKNOWN`. The local suite also exercises this state with failure injection. Repeat restart and lag checks on the hosted stack.
- Duplicate and invalid transaction handling is covered by the backend suite. Loss of the wallet callback was tested locally rather than induced on Onyx.
- File download authorisation is covered by the backend suite (an unrelated party receives 404 before and after the document is referenced; links bind user, action and record with a five-minute expiry). The local browser run also rendered a PNG preview and checked an authorised download byte-for-byte. Installed-browser PDF behaviour has not been checked.
- Explorer link verification is blocked on the missing explorer configuration above.
- A separate keyboard-only walkthrough beyond the checked drawer/menu, plus a fresh dead-button and placeholder sweep, remain to be run as a Gate 8 pass.

For the order of remaining work, see the [release and submission roadmap](RELEASE_ROADMAP.md).
