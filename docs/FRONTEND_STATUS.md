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

Dev mail (verification and reset links) lands as JSON files in `DEV_MAIL_DIR` (`.local/mail` in this workspace). Open the link from the file; it returns to `/sign-in?verified=true`.

Typecheck and build the client with `npm run typecheck` and `npm run build` inside `apps/web`.

## Verified against a running backend

Manual end-to-end run on the local stack, not a synthetic fixture:

- Sign up → verification email in `.local/mail` → verification link → sign in.
- Organisation setup (buyer, GB, GBP, `Africa/Lagos`).
- Create a draft order with two lines; totals computed in minor units (`£897.00`).
- Orders list, order detail (draft terms, delivery/invoice/check empty states, version history, activity), suppliers, settings.
- Organisation profile save with dirty-state detection; chain diagnostics show cursor lag and last poll.

## Accessibility and responsive checks

- `axe-core` 4.10.2 (WCAG 2.0/2.1 A and AA, plus best-practice): **0 violations** on `/`, `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/app`, `/app/orders`, `/app/orders/new`, an order detail, `/app/suppliers` and `/app/settings` at 390px, and on `/`, `/app`, order detail and `/app/settings` at 1440px.
- Contrast tokens were corrected after that check: `ink-2` `#475467`, `ink-3` `#667085`, `success` `#0F7A53`, `warning` `#8A5A0B`, `danger` `#B63434`. `#98A2B3` is not a text token any more.
- Mobile drawer traps focus, closes on Escape and returns focus to the trigger. The organisation menu supports arrow keys, Home/End and Escape, and restores focus.
- Interactive targets are at least 44px high on mobile except deliberately inline text links.
- Tables become stacked lists below `sm`; the tables themselves stay for wider viewports.
- `prefers-reduced-motion` is honoured in `styles.css`.

## Not implemented yet (Gate 7 remainder)

These are visible gaps, not hidden stubs:

- Signing intents: the API exposes `POST /purchase-orders/:id/signing-intents` with `Idempotency-Key` and nine ordered wire arguments. There is no UI yet, so no order can advance past `DRAFT` in the client.
- Invitations: `POST /organizations/{org}/invitations` (supplier, member, auditor) has no issuing UI; only the claim screen at `/invitations/accept` exists.
- Deliveries/receipts, invoice versions and invoice checks: read sections exist inside order detail but there are no create flows.
- Discrepancies and resolutions.
- Wallet binding and organisation registration flows in Settings (currently read-only status).
- Mobile receiving experience.
- `/demo` tour.

Gate 7's pass condition requires UI actions to operate against the actual backend **and** Gno testnet with no primary workflow mocked; signing and the receiving/reconciliation flows must exist before it can be claimed.
