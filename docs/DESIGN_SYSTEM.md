# Pactora — design system

Source: [blueprint §9](PRODUCT_BLUEPRINT.md). This defines Pactora’s presentation and interaction rules; adjust them with a recorded [decision](DECISIONS.md).

## Direction

Calm, precise business software with the structure of a purchase ledger. Use ruled entries and aligned figures to show how order terms, delivery and invoices relate. The public site can show the whole document as an example; the workspace prioritises the next decision, not decoration.

- Neutral surfaces, one action colour, semantic colours only for status.
- Borders and spacing do the structural work; shadows are rare and subtle.
- No gradients, glassmorphism, neon, coin motifs or animated backgrounds.
- Motion is short and functional; respect `prefers-reduced-motion`.
- The public signature is a white invoice reconciliation sheet in a navy cover. The fictional invoice shows the comparison a user makes: agreed total, invoiced total and the line that differs. Navy proof sections identify evidence from a separate Onyx QA run; colour never signals a confirmation on its own.

### Brand

Use the supplied blue ribbon emblem and navy Pactora wordmark together on public, authentication and workspace headers. Use the emblem on its own in the collapsed sidebar, loading states and browser tab. The original ribbon lighting stays inside the artwork; do not extend it to backgrounds or UI controls. The cropped web assets live in `apps/web/public/brand`, and `apps/web/src/components/brand.tsx` defines the shared sizing and text alternatives.

## Colour tokens

| Token | Value | Use |
|---|---|---|
| `canvas` | `#F5F7FA` | App background |
| `surface` | `#FFFFFF` | Cards, tables, sheets |
| `surface-2` | `#EDF1F6` | Toolbars, secondary rows |
| `ink` | `#121E32` | Primary text |
| `ink-2` | `#43526A` | Secondary text |
| `ink-3` | `#5A687E` | Muted and help text |
| `line` | `#DBE2EC` | Borders and dividers |
| `control` | `#8493A9` | Form control outline, distinct from a decorative divider |
| `primary` | `#3157D5` | Primary action and focus |
| `success` | `#0F7A53` | Confirmed, matched, completed |
| `warning` | `#8A5A0B` | Pending decision, amendment |
| `danger` | `#B63434` | Failed, rejected, overdue |
| `info` | `#2563A6` | Informational, in review |
| `docket` | `#192C4E` | Public sample cover and separate proof sections |
| `docket-ink` / `docket-muted` | `#F5F7FF` / `#C3D1E8` | Primary and secondary text on navy |
| `docket-line` | `#465C80` | Dividers on navy |

Use semantic tokens, never raw hex in components. Use `ink` through `ink-3` on light surfaces, dark text on soft status backgrounds and `docket-ink`/`docket-muted` on `docket`. Keep `#98A2B3` out of text. Status is never conveyed by colour alone: pair it with a label or icon.

## Typography

- Sans: Geist, falling back to Inter/system sans.
- Mono: Geist Mono or the platform monospace, only for addresses, hashes, IDs and numeric references.
- Scale: public display 40–66px, public section title 28–42px, workspace title 26–34px, card title 16/24, body 14/20, label 13/18, helper 12/16.
- Important statuses and form guidance are not rendered as tiny grey text.
- Numeric table columns use tabular figures and right alignment.

## Spacing and layout

- 4px base scale: 4, 8, 12, 16, 20, 24, 32, 40, 48.
- Desktop sidebar 248px, collapsible; content max width 1280px.
- Public pages share a 1280px content rail with fluid gutters. The landing page shows the specimen beside the headline on a wide screen and under the calls to action on a narrow one.
- Workspace pattern: title and primary action, optional ruled work summary, content. A count that hasn't loaded is not displayed as zero.
- Tables align numeric data consistently; row actions are reachable by keyboard.
- Cards group related information; not every element is a card.
- Radii 8–12px on workspace panels; the landing document cover has a 16px corner and understated paper edges.
- Frontend Atlas’s **Swiss precise** motion: 160ms control feedback and a single 500ms decorative rule draw on the landing specimen. Keep amounts, status, headings and controls visible throughout; the rule is static with reduced motion.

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
