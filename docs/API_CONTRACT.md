# Pactora — API contract (`/api/v1`)

The [OpenAPI route and request document](openapi.json) is generated from the same schemas with `npm run docs:openapi`; it covers all 59 application routes. The hosted API is same-origin with cookie sessions. Send `Origin: <APP_ORIGIN>` on session-authenticated writes. Set JSON writes to `application/json`. Protected endpoints require a verified session. Responses are `{ "data": … }` except Better Auth routes (provider format), `/healthz`, signed file download bytes and CSV export. A denied or invalid request returns a 4xx with `{ "error": { "code", "message", "requestId", "issues"? } }`; unauthorised tenant objects are 404, disallowed roles are 403, and revisions or lifecycle conflicts are 409. Auth responses use the provider's status and body. No URL or private request body should be logged.

`id`/`org`/`invite`/`invoice`/`comparison`/`case`/`artifact`/`relationship`/`member` are 32 lowercase hex characters. User IDs are opaque provider strings. `after` is an exclusive cursor; use the last `id` from a page. Paginated routes accept `limit` from 1 to 100 (default 30). Audit and notification cursors/IDs are decimal strings. Opaque IDs are not secrets or permission tokens.

## Identity and organisations

| Method and route | Input and result | Authority |
|---|---|---|
| `POST /auth/sign-up/email` | `{email, password, name}`; password 12–128 chars. Requests verification email. | Public, rate-limited |
| `GET /auth/verify-email` | Use the provider-issued verification URL. | Verification token |
| `POST /auth/sign-in/email`, `POST /auth/sign-out` | `{email,password}` or `{}`; sets or clears a session cookie. | Public login, session logout |
| `POST /auth/send-verification-email` | `{email}`; reissue verification mail. | Public, rate-limited |
| `POST /auth/request-password-reset`, `POST /auth/reset-password` | `{email,redirectTo?}` requests recovery (`redirectTo` is a same-origin path for the eventual client); `{token,newPassword}` changes password using the email token and revokes old sessions. The token is not a new login. | Email account recovery |
| `GET /auth/reset-password/{token}` | Browser-compatible reset-link redirect from the provider. | Reset token |
| `POST /auth/update-user`, `GET /me` | `{name}` or no body. Profile and the caller's verified chain wallets, including whether each is still active. | Own user |
| `GET /currencies/{code}` | Minor-unit digits, three-decimal quantity rule and `PER_LINE_HALF_UP` rounding. | Verified user |
| `POST /organizations`, `GET /organizations` | `{mode, profile}` creates; GET lists the user's active organisations with role, chain key, revision and conflict flag. | Verified user |
| `GET /organizations/{org}`, `PATCH /organizations/{org}` | View or replace `profile`; no mode/owner changes. Profile: `name`, `country`, `businessType`, `currency`, `timezone`. | Member reads; owner/admin/supplier admin edits |
| `GET /organizations/{org}/members`, `PATCH /organizations/{org}/members/{member}` | List team; `{role,active}`. Does not silently revoke chain authority. | Owner/admin for edits; supplier admin can list. Only owner can change admin roles. |
| `GET /organizations/{org}/signatories` | Verified members' wallets, assigned role and confirmation/revocation status. | Owner/admin/supplier admin |
| `GET /organizations/{org}/chain-diagnostics` | Chain cursor, lag, intent counts by state and the organisation's conflicting orders. | Owner/admin/supplier admin |
| `GET /operator/chain` | Aggregate cursor health, intent counts and conflict totals. Read-only support endpoint. | Configured `SUPPORT_EMAILS` only |
| `GET /organizations/{org}/work-queue` | Actionable orders with side, own pending signature, supplier/amendment/final decision flags, unacknowledged receipts, open cases and unread notices. | Organisation member |
| `POST /organizations/{org}/invitations` | `{kind:"supplier", email, hours?, sendEmail?, orderId?}`, `{kind:"member", email, hours?, sendEmail?, role}` or `{kind:"auditor", email, hours?, sendEmail?, orderId}`. Returns invite ID, expiration, one-time token and delivery status. | Buyer managers/purchasing, team managers, or the granting order party |
| `GET /organizations/{org}/invitations` | Paged invitation status (`PENDING`, `CLAIMED`, `EXPIRED`, `REVOKED`) without tokens. | Invite management |
| `POST /organizations/{org}/invitations/{invite}/reissue` | `{hours?,sendEmail?}` replaces an unused token and returns it once. | Invite management |
| `POST /invitations/claim` | `{token}` for a team member or auditor. Supplier supplies `existingOrgId` or `profile` with optional `lightweight:true` for a specific order; returns organisation, relationship and scope IDs. An auditor must claim with the invited email and receives access to one non-draft order. | Verified intended email |
| `POST /organizations/{org}/invitations/{invite}/revoke` | Revoke an unused invite; cannot revoke an already claimed membership. | Invite management |
| `GET /organizations/{org}/suppliers` | Paged supplier relationships including scope. | Buyer organisation member |
| `GET /organizations/{org}/relationships[/{relationship}]` | Authorised buyer/supplier relationships with counterparty profile and scope. | Full organisation member |
| `GET /audit-orders` | Paged non-draft orders where the caller is an active transaction auditor. | Auditor |
| `GET /purchase-orders/{id}/auditors` | `orgId`; auditors granted by that organisation's side. | Granting side owner/admin/supplier admin |
| `DELETE /purchase-orders/{id}/auditors/{member}` | `{orgId}`; revokes that organisation's grant. | Granting side owner/admin/supplier admin |

## Purchases, evidence and notifications

| Method and route | Input and result | Authority |
|---|---|---|
| `POST /purchase-orders` | `{orgId, supplierId?, terms}` creates a private draft (`201`). Null supplier is allowed before a scoped invite. | Buyer owner/admin/purchasing |
| `GET /purchase-orders` | `orgId`, optional `agreement`, `q` (reference or visible counterparty name), `side`, `sort=id|newest|oldest`, paging. Lists the permitted summary view. | Order participant |
| `GET /purchase-orders/{id}` | Optional `orgId` selects the caller's membership. Snapshot, term versions/current payload, pending amendment/closure, fulfilment and reconciliation. | Order participant; draft buyer only |
| `PATCH /purchase-orders/{id}/draft` | `{orgId,draftRevision,terms,supplierId?}`; returns new draft revision. Refuses once the current draft was prepared for signature. | Buyer owner/admin/purchasing |
| `POST /purchase-orders/{id}/shipments`, `GET /purchase-orders/{id}/shipments` | `{orgId,reference,expectedOn,notes?}` creates a private expected shipment notice (`201`); GET lists notices. This never marks goods as received. | Supplier operations writes; participants read |
| `GET /purchase-orders/{id}/receipts` | Only receipts anchored on-chain, with acknowledgement, contest and deciding-intent references. | Order participant |
| `POST /purchase-orders/{id}/invoices`, `GET /purchase-orders/{id}/invoices` | `{orgId,invoice}` saves immutable version 1 (`201`); GET lists saved records with `current`, predecessor and reason. | Buyer finance/purchasing/owner/admin writes; participants read |
| `GET /purchase-orders/{id}/invoices/{invoice}` | Invoice number, lines, totals, optional document ID and supersession status. | Order participant |
| `POST /purchase-orders/{id}/invoices/{invoice}/replacements` | `{orgId,invoice,reason}` records an immutable successor (`201`), marks the prior record non-current and preserves both. Only the current invoice can be replaced. | Buyer finance/purchasing/owner/admin |
| `POST /purchase-orders/{id}/invoices/{invoice}/reconcile` | `{orgId}`. Deterministic comparison of accepted terms, current receipt versions and the invoice, with expected/observed values, record sources and duplicate-invoice basis. | Buyer finance/purchasing/owner/admin |
| `GET /purchase-orders/{id}/reconciliations`, `POST /purchase-orders/{id}/reconciliations/{comparison}/review` | List comparisons including invoice basis; mark a current, unchanged comparison reviewed with `{orgId}`. A later invoice can invalidate an unreviewed snapshot. | Participants read; buyer finance/purchasing/owner/admin reviews |
| `GET /purchase-orders/{id}/reconciliations/{comparison}/export` | `format=json` (default) or `csv`. Returns the reviewed basis, exact issue rows and sources; CSV neutralises spreadsheet formula prefixes. | Order participant |
| `GET /purchase-orders/{id}/discrepancies[/{case}]` | List cases; get a case's current status, canonical record and wallet-confirmed response/resolution timeline. | Order participant |
| `GET /purchase-orders/{id}/commitments/{artifact}` | Private canonical bytes, salt, version and digest for independent verification. | Order participant |
| `GET /purchase-orders/{id}/activity`, `GET /organizations/{org}/activity` | Paged activity, optional exact `action` filter. Purchase audit joins reference, operation receipt, height, tx index and event index. | Scoped participant/member |
| `GET /purchase-orders/{id}/documents` | Paged document metadata visible to the caller: own uploads, shared receipt/invoice evidence and eligible counterparties. | Order participant |
| `POST /purchase-orders/{id}/documents/upload-intents` | `{orgId,filename,mime,size,sha256}` returns upload URL (`201`). `PUT` bytes to the signed URL within five minutes with matching MIME. | Editing order participant; upload link tied to creator session |
| `POST /documents/{id}/renew-upload` | Reissues a short upload link for the caller's unfinished document without duplicating metadata. Abandoned intents are cleaned up after 24 hours. | Original uploader |
| `GET /documents/{id}/download-url` | Returns a five-minute URL plus filename/digest; `GET` URL with same user's session returns attachment bytes. | Owner org participant, auditor, or counterparty after intentional shared reference |
| `GET /notifications`, `PATCH /notifications/{notice}/read` | Paged in-app events; mark only an accessible own notice read. | Own current scope |

`terms` is `{currency,dueDate,notes?,lines:[{sku,description,unit,quantity,unitPriceMinor}]}` with distinct SKUs. `invoice` is `{number,date,currency,subtotalMinor,taxMinor,feeMinor,totalMinor,documentId?,lines:[{sku,unit,quantity,unitPriceMinor,taxMinor,lineTotalMinor}]}`. Quantities are decimal integer strings in thousandths of the stated unit (`"1250"` means 1.25); prices and totals are decimal strings in the currency's minor units. Dates use `YYYY-MM-DD`. Currency mismatch, unknown SKU/unit, duplicates, ordered/received quantity, price, line total, subtotal and tax/total issues are distinct. Operational reconciliation is not a payment, accounting opinion or statement that physical evidence is true.

## Wallet signing

All prepare routes require a caller-generated `Idempotency-Key` header (16–80 letters, digits, `_` or `-`) and a matching JSON request on retry. A returned `signing` payload supplies `chainId`, `rpc`, `signer`, `realm`, `function`, `args`, `gnoConnectPath` and no `send` amount. `args` contains exactly nine values in order: `op, kind, org, target, ref, revision, digest, option, deadline`; the deadline is a UTC Unix timestamp at most one hour ahead and must be signed unchanged. The `preview` includes organisation/order, expected effect/action, revision/version and commitment. Pass arguments in order (including empty strings), e.g. as repeated `-args=<value>` in `gnokey maketx call`; signing occurs outside the API. Never put a mnemonic into an API or environment variable.

| Route | JSON inputs |
|---|---|
| `GET /signing-intents` | Paged own intents. |
| `POST /wallets/challenges` | `{address}`. Signs a distinct, short-lived proof of wallet control, not an approval or organisation registration. |
| `DELETE /wallets/{id}` | Unlinks an unused wallet binding; refuses if it has signed or holds authority. |
| `POST /organizations/{org}/signing-intents` | `{kind:"register",wallet}`; `{kind:"set_wallet",wallet,revision,bindingId,role}` (`role:"none"` revokes); `{kind:"promote_supplier",wallet,revision}`; `{kind:"propose_owner",wallet,revision,bindingId}`; `{kind:"cancel_owner",wallet,revision}`; `{kind:"accept_owner",wallet,revision}`; `{kind:"set_recovery",wallet,revision,bindingId?}`; or `{kind:"recover_owner",wallet,revision}`. Owner only, except acceptance signed by the nominated wallet. |
| `POST /purchase-orders/{id}/signing-intents` | `{orgId,wallet,revision,kind,...}`. Role/action matrix in [contract spec](GNO_CONTRACT_SPEC.md); extra fields below. |
| `GET /signing-intents/{id}` | Current `status`, `reportedHash`, confirmed `txHash`, block height, reason, `signUntil`, `retireRequestedAt`, `canSign` and every reported attempt. Restricted to the intent actor with appropriate scope. |
| `POST /signing-intents/{id}/retire` | Abandons an unsigned request without relaxing its on-chain deadline; the draft/order can then be re-prepared. |
| `POST /signing-intents/{id}/reported-transaction` | `{hash}` accepts 32-byte hex or standard padded base64 (`202`); merely hints that a wallet broadcast. The worker discovers verified success even if this callback is lost. Repeating the same hash is safe. |

| `kind` | Additional JSON fields |
|---|---|
| `create`, `accept`, `decline`, `cancel_offer` | None |
| `amend` | `terms` |
| `accept_amendment`, `reject_amendment` | None; intended proposal is selected by current revision. |
| `receive` | `report: {reference,date,notes?,documents?,lines:[{sku,unit,delivered,accepted,damaged,rejected}]}`. Require `accepted+damaged+rejected=delivered`. Only accepted counts towards received quantities. |
| `ack_receipt` | `receiptId` |
| `contest_receipt` | `receiptId`, `caseId`, `details:{summary,documents?,type?,affected?}`. Records a dispute before acknowledgement; a contested receipt cannot later be acknowledged. |
| `raise` | `details: {type,summary,affected,documents?,reconciliationId?,issueKeys?}`. `type`: quantity, condition, pricing, invoice or other. `affected`: `{type:"order",sku?}` or `{type:"receipt"|"invoice",id,sku?}`. Comparison issues must be from the reviewed record. |
| `respond` | `caseId`, `details: {summary,documents?}` |
| `resolve_propose` | `caseId`, `details: {summary,documents?,outcome,extent,reference?}`. Extent `partial`/`final`; outcome `replace`, `invoice_correction`, `accept_partial`, `adjustment` or `no_discrepancy`. |
| `resolve_accept`, `resolve_reject` | `caseId` |
| `close_propose` | `extent: "complete"|"waive"`, `explanation`. Every latest invoice comparison must be reviewed and any mismatches explicitly resolved. |
| `cancel_propose` | `explanation` |
| `close_accept`, `close_reject`, `cancel_accept`, `cancel_reject` | None; wallet approval by opposing organisation required. |

Intent states are `PREPARED`, `AWAITING_SIGNATURE`, `SUBMITTED` (reported, unverified), `UNKNOWN` (not yet verified; do not retry blindly), `FAILED` (invalid link or a reported attempt rejected on-chain), `CONFIRMED` (exact committed event, all nine arguments, actor and matching realm proof) and `EXPIRED` (deadline passed unsigned). A timeout is never treated as "not committed". Read-only `GET /healthz` only proves database readiness, not chain health. Inspect `/operator/chain` or `/organizations/{org}/chain-diagnostics`, and repair a divergent order projection with the previewed `npm run resync -- --order <id> [--apply]`.
