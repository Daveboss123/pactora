# Frontend status (Gate 7, in progress)

The web client in `apps/web` is a Vite + React + TypeScript single-page app that talks to the frozen V1 API over same-origin cookie sessions. It is not a mock: every list, detail view and write in the app calls `apps/api`.

Gate 7 is **not yet passed**. This file records what exists, what it was verified against, and what remains, so the next step is explicit rather than implied.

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

Dev mail (verification, reset and optional invitation emails) lands as JSON files in `DEV_MAIL_DIR` (`.local/mail` in this workspace). Open the provider’s verification link, then sign in or reopen the original invitation. Do not copy the JSON files into Git.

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
- Verified in Chromium against the built client, real HTTP backend, isolated PostgreSQL schema, and a fresh `gnodev` realm (`.local/browser-signed.mjs`). The test-only injected provider validated the nine-argument handoff and sent real local transactions through ephemeral `gnokey` fixtures. Passed: wrong network, disconnect, zero fee balance, rejection, two wallet links and registrations, order share and supplier acceptance, a `SUBMITTED` order still private and resumable, lost wallet callback followed by independent confirmation, auditor invitation/claim/revoke, owner nomination accepted by the nominated wallet, and the whole order-operations slice described below. Every `axe` scan in the run reported 0 violations and no page overflow.
- Adena’s installed extension, physical-device wallet approval, the timed server transition to `UNKNOWN`, and Onyx browser transactions were not tested in that run. Browser QA with the installed extension is still required before Gate 7 can pass.

### Order operations slice

All steps below were exercised in the same browser run, each signed by the party the frozen role matrix permits, against the local `gnodev` realm:

- Amendment: the buyer proposed a new due date; the supplier accepted it; the order showed v2 pending against v1 until acceptance, then kept v1 in history and moved to v2.
- Receiving: the buyer recorded a signed receiving report with an accepted/damaged/rejected split and a PNG evidence file. The supplier saw the accepted quantities and acknowledged the report; a separate shipment notice stayed advisory and never counts as received goods.
- Invoices: an invoice was recorded as written; a correction created v2 with a reason while v1 stayed visible as superseded. An invoice check compared the current invoice with accepted terms and confirmed receipts, was marked reviewed, and offered a CSV download. “Reviewed” is presented as a record of the comparison, never a payment approval.
- Disputes: the buyer raised a signed issue with evidence, the supplier responded with evidence, the buyer proposed a resolution, and the supplier accepted it as the counterparty. The resolved issue and its timeline remained on the order.
- Closure: after acknowledged receipts and a resolved issue, the buyer proposed closure and the supplier accepted. Status became `Completed` only after the second signature was confirmed.
- Ownership: the owner invited a second member, that member linked a wallet, the owner nominated it, and the nominated wallet accepted. Roles changed from owner/admin to admin/owner exactly as the frozen rules require.
- Auditor access: revoking the claimed grant removed the auditor’s list entry and `/audit` returned to its empty state.
- `/demo`: a public, read-only tour with sample data, a buyer/supplier perspective toggle, four guided steps and an explicit “what this tour does not claim” section. It makes no network requests and shows no transaction hashes or confirmations. `axe` reported 0 violations and no overflow at 390 px and 1440 px.

## Accessibility and responsive checks

- `axe-core` 4.10.2 (WCAG 2.0/2.1 A and AA, plus best-practice): **0 violations** on `/`, `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/app`, `/app/orders`, `/app/orders/new`, an order detail, `/app/suppliers` and `/app/settings` at 390px, and on `/`, `/app`, order detail and `/app/settings` at 1440px.
- The signed-order run added 0-violation, no-overflow scans at 390px for the signing review, shared-order list, receipt review, received order and invoice check, at 1440px for the invoiced order, and on `/demo` at both widths.
- Contrast tokens were corrected after that check: `ink-2` `#475467`, `ink-3` `#667085`, `success` `#0F7A53`, `warning` `#8A5A0B`, `danger` `#B63434`. `#98A2B3` is not a text token any more.
- Mobile drawer traps focus, closes on Escape and returns focus to the trigger. The organisation menu supports arrow keys, Home/End and Escape, and restores focus.
- Interactive targets are at least 44px high on mobile except deliberately inline text links.
- Tables become stacked lists below `sm`; the tables themselves stay for wider viewports.
- `prefers-reduced-motion` is honoured in `styles.css`.

## Remaining gaps before Gate 7 can pass

The workflows are implemented and verified against the local backend and `gnodev`, but Gate 7's pass condition also names the actual Gno testnet. These gaps are visible, not hidden:

- The installed Adena extension in a normal browser profile, physical wallet approval, disconnect/reconnect, and the timed `UNKNOWN` transition have not been exercised by a person. The injected provider used in the browser run is a test double, not Adena, and no Onyx transaction has been sent from the browser adapter.
- Cancellation proposals and recovery designation/recovery have UI and backend coverage but were not driven through the browser run; only owner nomination → acceptance was.
- No block explorer is configured in the frozen configuration (`GNO_RPC_URL` and `GNO_REALM_PATH` only), so transaction hashes are copyable text rather than external links. Adding links needs an operator-configured explorer URL, not a client-side guess.
- The overview shows unread notification counts; there is no notification inbox page.

## Gate 8 work still open

- Indexer lag beyond the steady poll, and a backend restart while an intent is pending.
- Duplicate and invalid transaction handling is covered by the backend suite; the browser run covers a lost wallet callback and `UNKNOWN`, not a node restart.
- File download authorisation is covered by the backend suite (an unrelated party receives 404 before and after the document is referenced; links bind user, action and record with a five-minute expiry). The browser run checks that the download control appears.
- Explorer link verification is blocked on the missing explorer configuration above.
- A separate keyboard-only walkthrough beyond the checked drawer/menu, plus a fresh dead-button and placeholder sweep, remain to be run as a Gate 8 pass.

Gate 7's pass condition requires UI actions to operate against the actual backend **and** Gno testnet with no primary workflow mocked; the local stack is now end-to-end, but the Onyx browser check above still has to happen.
