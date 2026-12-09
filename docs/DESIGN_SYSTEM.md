# Pactora — design system

Source: [blueprint §9](PRODUCT_BLUEPRINT.md). This is the Gate 7 starting point. It defines tokens and interaction rules for the authenticated workspaces; adjust only with a recorded decision.

## Direction

Calm, precise business software. Close in spirit to Shopify Admin, Stripe Dashboard, Mercury, Ramp and Linear: operational density, restrained colour, clear status, confident typography. Not a crypto dashboard and not a marketing template.

- Neutral surfaces, one action colour, semantic colours only for status.
- Borders and spacing do the structural work; shadows are rare and subtle.
- No gradients, glassmorphism, neon, coin motifs or animated backgrounds.
- Motion is short and functional; respect `prefers-reduced-motion`.

### Brand

Use the supplied blue ribbon emblem and navy Pactora wordmark together on public, authentication and workspace headers. Use the emblem on its own in the collapsed sidebar, loading states and browser tab. The original ribbon lighting stays inside the artwork; do not extend it to backgrounds or UI controls. The cropped web assets live in `apps/web/public/brand`, and `apps/web/src/components/brand.tsx` defines the shared sizing and text alternatives.

## Colour tokens

| Token | Value | Use |
|---|---|---|
| `canvas` | `#F7F8FA` | App background |
| `surface` | `#FFFFFF` | Cards, tables, sheets |
| `surface-2` | `#F2F4F7` | Toolbars, secondary rows |
| `ink` | `#101828` | Primary text |
| `ink-2` | `#475467` | Secondary text |
| `ink-3` | `#667085` | Muted/help text (lowest text token that clears 4.5:1) |
| `line` | `#E4E7EC` | Borders and dividers |
| `primary` | `#3157D5` | Primary action and focus |
| `success` | `#0F7A53` | Confirmed, matched, completed |
| `warning` | `#8A5A0B` | Pending decision, amendment |
| `danger` | `#B63434` | Failed, rejected, overdue |
| `info` | `#2563A6` | Informational, in review |

Use semantic tokens, never raw hex in components. Every text token above clears WCAG 2.2 AA (4.5:1) on `canvas`, `surface` and its matching soft status background; `#98A2B3` is too light for text and must not be reintroduced. Status is never conveyed by colour alone: pair it with a label or icon.

## Typography

- Sans: Geist, falling back to Inter/system sans.
- Mono: Geist Mono or the platform monospace, only for addresses, hashes, IDs and numeric references.
- Scale: display 32/38, page title 24/30, section 20/26, card title 16/22, body 14/20, label 13/18, helper 12/16.
- Important statuses and form guidance are not rendered as tiny grey text.
- Numeric table columns use tabular figures and right alignment.

## Spacing and layout

- 4px base scale: 4, 8, 12, 16, 20, 24, 32, 40, 48.
- Desktop sidebar 248px, collapsible; content max width 1280px.
- Page pattern: title row (title + primary action), optional summary strip, content.
- Tables align numeric data consistently; row actions are reachable by keyboard.
- Cards group related information; not every element is a card.
- Radii 8–12px; shadows only for overlays and the top bar.

## Components

Built with React, Tailwind and shadcn-style primitives where needed.

- Shell: sidebar, collapsible mobile drawer, top bar, organisation switcher, account menu.
- Navigation: section links with active state, breadcrumbs for record pages.
- Data: dense table, pagination, filter bar, empty state, summary tiles.
- Forms: labelled inputs, inline validation, date picker, quantity/price inputs with unit hints, destructive confirmation.
- Status: badge with text, timeline, progress/step indicator.
- Overlays: dialog, drawer, toast.
- Evidence: file uploader with digest/size feedback, attachment list, preview/download.
- Wallet: connection state, signing panel, transaction status, explorer link.
- States: skeleton loading, empty, permission-denied, error with retry, offline/indexing notice.
- Order pages keep status and order actions above collapsible sections. Show the current record first inside an open section; use counted **See previous…** disclosures for older terms, superseded invoices and earlier checks. Keep a proposal awaiting a decision separate from history.

### Status vocabulary

Use the API values directly rather than inventing synonyms:

`DRAFT`, `PENDING_SUPPLIER`, `AMENDMENT_PENDING`, `ACCEPTED`, `DECLINED`, `CANCELLED`, `COMPLETED`; reconciliation `NOT_STARTED`, `MATCHED`, `MISMATCH_FOUND`, `UNDER_REVIEW`, `RESOLUTION_PENDING`, `RESOLVED`; intent `PREPARED`, `AWAITING_SIGNATURE`, `SUBMITTED`, `UNKNOWN`, `FAILED`, `CONFIRMED`, `EXPIRED`.

### Signing UX rules

- Show the action, organisation, order, revision/version and commitment before the wallet opens.
- Display all nine wire arguments, including empty strings and the deadline.
- `SUBMITTED` and `UNKNOWN` are not success. Only `CONFIRMED` may advance the UI.
- A timeout offers "check status", never a blind "retry transaction".
- Expired intents explain that the action must be prepared again.
- Explorer links appear only after confirmation and use the recorded chain/network.

## Responsive behaviour

- Desktop: persistent sidebar, full tables, contextual actions.
- Tablet: collapsible sidebar, single-column forms, unavoidable horizontal table scroll.
- Mobile: drawer navigation, single-column workflows, large controls; receiving is optimised for one-handed use with a sticky primary action.

## Accessibility

- Semantic landmarks, visible focus rings, keyboard-operable menus/dialogs/tables.
- Labels are real labels; errors are announced and linked to fields.
- Minimum 44px touch targets on mobile.
- Reduced motion honoured; no animation hides a slow or failed action.
- Empty states explain the next action, not just "no data".

## Demo separation

`/demo` is a read-only, clearly labelled tour with seeded records and no wallet requirement. It never mixes demo records into authenticated workspaces and never presents demo transactions as testnet activity.
