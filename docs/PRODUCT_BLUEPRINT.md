# Gnome Tavern — Product & Engineering Blueprint

**Document type:** Product requirements, technical architecture, delivery plan and visual direction  
**Version:** 1.0  
**Prepared:** 5 December 2026  
**Competition:** Gnome Tavern Hackathon, Gno.land / DoraHacks  
**Target network:** Current Gno.land testnet, verified as Onyx (`onyx-1`) on the preparation date  
**Product name:** Not yet selected. Do not invent or hard-code a brand name during implementation.

---

## 0. Purpose of this document

This document is the single product and engineering source of truth for the project. OpenCode must read it before making changes. It governs product scope, system architecture, Gno requirements, backend-first sequencing, user workflows, visual direction, security, testing, deployment and competition submission.

The project is **not** a hackathon-themed prototype, a generic AI agent, a marketplace, an inventory system, a payment processor or a conventional procurement SaaS with an ornamental blockchain integration.

The project is a real buyer–supplier purchasing collaboration and reconciliation application. Its defining function is to maintain a shared, independently verifiable lifecycle for commercial purchase agreements: what was offered, what was accepted, what changed, what was received, what differed and how the parties resolved it.

### Non-negotiable rules

1. Gno.land must be fundamental to the product. The Gno realm must enforce important shared transaction states, caller authorisation and permitted transitions. Do not reduce Gno to a document-hash registry or a decorative transaction button.
2. The competition implementation must be deployed and demonstrably usable on the currently required Gno testnet. Re-check the live network documentation immediately before deployment; do not assume a testnet name or endpoint stays current.
3. Build the backend and Gno contract system first. Do not build the frontend, landing page, visual design or UI components until the backend acceptance gate in Section 13 passes.
4. The first release does not process real-world payments. Payment-provider and bank integrations are future roadmap items. The competition build may use genuine testnet transactions to exercise Gno state transitions, but must never describe testnet GNOT as real money or a real customer payment.
5. This must be a complete working application for one tightly defined core workflow, not a collection of non-functional screens. All advertised primary actions must work.
6. No fake customers, fake adoption metrics, fake transaction confirmations, fake payment balances or fabricated blockchain activity. Seeded demonstration records must be clearly labelled and must be linked to genuine testnet transactions when presented as on-chain evidence.
7. Preserve privacy. Commercial documents, line-item prices, personal data and photographs must not be placed in publicly readable on-chain state. Put only the minimum information needed to enforce and verify the shared process on Gno.
8. The product must be distinct from the Gnome Tavern builds already identified, including group-expense applications, 2048/on-chain gaming and generic milestone escrow.
9. The finished product must have professional, consistent desktop and mobile experiences. It must not look or read like a hackathon prototype.
10. Work solo and use OpenCode as an implementation assistant, but do not let it silently change requirements, overwrite existing work, invent Gno APIs or claim a test passed when it did not run.

---

# 1. Product definition

## 1.1 Working product description

A shared purchasing operations platform for independent retailers, wholesalers and distributors. Buyers and suppliers use a common workspace to create and accept purchase agreements, record deliveries, reconcile invoices against agreed orders and received goods, raise discrepancies, exchange evidence and acknowledge resolutions.

Gno.land provides the authoritative, verifiable transaction lifecycle for shared commitments, acceptance, amendments, receiving acknowledgements, disputes and resolutions.

## 1.2 One-sentence value proposition

**One shared record for every purchase, connecting buyers and suppliers from order confirmation to final reconciliation.**

## 1.3 Problem statement

Many smaller businesses coordinate purchasing through disconnected combinations of WhatsApp, phone calls, spreadsheets, emailed purchase orders, delivery notes and invoices. The buyer and supplier can end up with different versions of what was agreed or what happened. When quantities, products, unit prices or invoice details do not match, staff must reconstruct the transaction from scattered messages and files. Disputes can take time to resolve and can lead to incorrect invoices, delayed corrections or damaged supplier relationships.

This is a problem hypothesis, not a claim that every small business has the same workflow. It must be validated with actual buyers and suppliers before the product is positioned as solving a universal problem.

## 1.4 Initial market and users

- **Initial market:** General retail and wholesale; designed for international use and suitable for a Nigeria-friendly starting market.
- **Primary buyer:** Independent retailer, small distributor or wholesale buyer who regularly purchases physical goods from suppliers.
- **Primary supplier:** Wholesaler, distributor or vendor supplying those goods.
- **Regular supplier experience:** Full organisation account, multiple buyers, team members, supplier workspace and transaction history.
- **Occasional supplier experience:** Lightweight invitation-based participation with only the information and actions required for a particular transaction. A lightweight account does not bypass required wallet authorisation.
- **Devices:** Responsive desktop and mobile web. Receiving goods on a phone is a first-class use case.
- **Business model:** Not decided. Initial hypothesis: buyer-side subscription; invited suppliers can participate without paying simply to respond to an order. Validate willingness to pay before finalising pricing.

## 1.5 Product boundaries

### In scope for the first complete release

- User registration, login and account recovery.
- Business/organisation creation and membership.
- Buyer and supplier roles.
- Wallet linking and authorised signatory management.
- Supplier invitations and supplier relationships.
- Purchase order drafting, submission, acceptance and amendment.
- Delivery records, including partial receipts.
- Invoice upload and structured invoice data entry.
- Purchase order / goods receipt / invoice reconciliation.
- Discrepancy creation, evidence attachment, response and resolution.
- Append-only activity history and on-chain transaction references.
- In-app notifications; email notifications where the delivery provider is configured.
- Dashboard, search, filters, settings and document access.
- Separate, clearly labelled `/demo` experience.
- Public GitHub repository, useful README, testnet deployment and demo video.

### Explicitly out of scope for the first release

- Real bank, card, mobile money or stablecoin payment processing.
- Escrow, lending, credit scoring or custody of customer funds.
- Full accounting, tax filing or general ledger functionality.
- Full inventory/warehouse management or stock forecasting.
- Public supplier discovery marketplace or advertising listings.
- Automated procurement recommendations or autonomous purchasing agents.
- Multi-country regulatory compliance claims.
- AI-based final decisions on whether a delivery or invoice is correct.
- Complex enterprise approval trees.

Future payment integrations may be explored after the core product is validated. The first release may record an invoice and its reconciliation outcome; it must not present an invoice as paid unless a verified, separately defined external payment record exists. Payment processing is not implemented in this release.

---

# 2. Product principles

1. **Customer problem first:** Every feature must serve a real buyer or supplier workflow.
2. **Shared, not one-sided:** Important actions must be visible to both counterparties with clear ownership and permissions.
3. **Gno as product infrastructure:** Gno must enforce the shared lifecycle, not merely store arbitrary hashes.
4. **Private by default:** Store confidential commercial information off-chain; anchor only minimum commitments and state.
5. **No blockchain jargon in routine UX:** A customer should understand “Supplier accepted” or “Delivery discrepancy” without knowing what a realm or RPC endpoint is.
6. **Explicit authorisation:** Important actions require the right organisation member and, where required, an actual wallet signature.
7. **Evidence, not claims:** The system preserves submitted evidence and acknowledgements. It does not claim to prove the physical truth of a delivery.
8. **Recoverable operations:** Handle failed transactions, slow networks, repeated requests and interrupted uploads without losing user work.
9. **Narrow completeness:** A fully working end-to-end purchasing workflow is more valuable than many incomplete modules.
10. **Honest demonstration:** Clearly separate live testnet activity from seeded sample data and future capabilities.

---

# 3. Core user roles and permissions

The application has two separate identity layers:

- **Application identity:** Email/account, session, profile, organisation membership and UI permissions. Managed off-chain.
- **Gno identity:** A Gno address that signs authorised on-chain state changes. It must be registered to an organisation and assigned permissions in the Gno realm.

An application login is not proof of Gno authorisation. A wallet address supplied by a browser request is not trusted until the actual transaction signer is validated by the Gno contract.

## 3.1 Roles

| Role | Scope | Main permissions |
|---|---|---|
| Organisation owner | Own organisation | Manage organisation, members, signatories, settings and invitations |
| Organisation admin | Own organisation | Manage members and day-to-day configuration, subject to owner restrictions |
| Buyer/purchasing manager | Buyer organisation | Create and submit purchase orders, manage supplier relationships, respond to supplier proposals |
| Receiver | Buyer organisation | Record deliveries, quantities, damage and receiving evidence |
| Finance/reconciliation member | Buyer organisation | Enter invoices, review matching results, raise/respond to discrepancy workflows |
| Supplier admin | Supplier organisation | Manage supplier profile, members and signatories |
| Supplier operator | Supplier organisation | Review orders, propose permitted changes, submit delivery responses and respond to discrepancies |
| Read-only auditor | Organisation or invited transaction scope | View authorised records and history; cannot mutate state |
| Platform support administrator | Platform operations | Support/account controls only; cannot impersonate a party or forge a Gno approval |

The exact role matrix must be implemented in both backend authorisation and Gno contract authorisation wherever the action changes authoritative on-chain state. The backend must not be the sole gate for a contract-critical permission.

## 3.2 Supplier participation modes

### Full supplier account

For suppliers who transact regularly:
- Create or join a supplier organisation.
- Maintain company information.
- Add team members.
- Register authorised wallet addresses.
- View all relevant buyer relationships.
- Manage purchase responses, fulfilment updates and discrepancies.
- Access transaction history and documents permitted to that organisation.

### Lightweight invited supplier

For occasional suppliers:
- Receive an invitation tied to a particular buyer and transaction scope.
- View only the relevant order and necessary context after account verification.
- Create a basic profile or join with a minimal account.
- Link a wallet before signing an acceptance, amendment or resolution that requires an on-chain authorisation.
- Convert to a full supplier organisation later without duplicating the transaction history.

Invitation tokens must be random, hashed in storage, expiring, single-use where appropriate and scoped to the intended action. An invitation email or link is not a signature and cannot itself approve an on-chain commitment.

---

# 4. Main user journeys

## 4.1 Buyer onboarding

1. User visits the product website.
2. Creates an account and verifies the email address.
3. Creates a business organisation.
4. Provides the business name, country, business type and preferred currency/timezone.
5. Selects an initial role (buyer, supplier or both).
6. Adds optional team members.
7. Links a Gno wallet and verifies control through a signed challenge/transaction flow supported by the selected wallet integration.
8. Owner registers the wallet as an authorised organisation signatory in the Gno realm.
9. Dashboard opens with a clear first action: create a purchase order or invite a supplier.

The product must allow users to explore ordinary non-authorising areas before wallet connection. Do not allow a user to complete a contract-critical action without the required wallet-authorised transaction.

## 4.2 Supplier onboarding

1. Buyer enters supplier contact details and sends an invitation.
2. Supplier opens a secure invitation link.
3. Supplier creates a full account or a lightweight transaction-scoped account.
4. Supplier verifies their email and confirms organisation identity details.
5. Supplier links a Gno wallet.
6. The appropriate supplier administrator registers/authorises the wallet in the supplier organisation's Gno permissions.
7. Supplier can view and respond to the relevant purchase order.

Do not imply that email verification establishes a company's legal identity. Business verification can be a later capability and must be described honestly.

## 4.3 Create and submit a purchase order

1. Buyer selects a supplier.
2. Buyer creates a draft purchase order.
3. Buyer adds line items, SKU/reference, description, quantity, unit of measure, agreed unit price, currency, expected date and delivery notes.
4. Buyer reviews totals and terms.
5. Buyer submits the order.
6. Backend validates the draft and creates a canonical private agreement representation.
7. Backend computes a privacy-preserving commitment using a documented canonicalisation/versioning method and a random salt/nonce. Never use a plain hash of low-entropy confidential data without protection against guessing.
8. Buyer reviews exactly what is being committed and signs the Gno transaction.
9. Gno validates that the buyer's actual caller is authorised, that the purchase ID is unused and that the initial state transition is permitted.
10. After confirmation, backend records the transaction hash, height, realm path, commitment version and current state.
11. Supplier is notified.

An unconfirmed or failed transaction must not be displayed as an accepted/registered order.

## 4.4 Supplier acceptance and amendments

1. Supplier opens the order and reviews the terms.
2. Supplier can accept, decline or propose an amendment.
3. A proposed amendment creates a new version; it does not overwrite the previously committed version.
4. The counterparty reviews the new version.
5. Required parties authorise the amendment on Gno.
6. The order becomes accepted only after the required on-chain state transition succeeds.
7. The activity history retains the prior versions and the authorisation history.

A supplier must not be able to alter the buyer's accepted terms unilaterally. The buyer must not be able to silently replace an accepted agreement either.

## 4.5 Delivery and partial receiving

1. Supplier can provide an expected shipment/delivery reference off-chain.
2. Buyer receiver opens the relevant order on desktop or mobile.
3. Receiver records each line's delivered quantity, accepted quantity, damaged/rejected quantity and notes.
4. Receiver may attach photos, delivery note or supporting evidence.
5. Backend validates units, quantities and permitted status.
6. Receiver commits the receiving report hash/reference to Gno through an authorised signature.
7. Supplier is notified and can acknowledge or contest the report, depending on workflow rules.
8. Multiple partial receiving reports may exist for one purchase order.

Delivery evidence remains private application data. Gno records the authorised commitment, actor and state transition; it does not certify that the physical goods match the report.

## 4.6 Invoice capture and reconciliation

1. User uploads an invoice or enters invoice data manually.
2. Backend stores the private file and validates the file type and size.
3. User enters or reviews invoice number, date, currency, line items, quantities, unit prices, taxes/fees and total.
4. System compares invoice lines to accepted purchase order terms and accepted receiving quantities.
5. System flags mismatches such as:
   - Invoice quantity greater than received quantity.
   - Unit price different from agreed price.
   - Unrecognised line item.
   - Invoice quantity greater than ordered quantity.
   - Currency mismatch.
   - Duplicate invoice number within the relevant supplier scope.
   - Invoice total not reconciling to its entered line calculations.
6. Every mismatch shows the expected value, recorded value and source record.
7. User reviews and confirms the reconciliation result.
8. The parties can resolve or dispute specific items.

Reconciliation is an operational comparison, not a guarantee of legal or accounting correctness. Tax rules differ by country. The MVP must not claim to provide tax advice or replace accounting software.

## 4.7 Discrepancy and resolution

1. Either party can raise a discrepancy within the permitted transaction scope.
2. Discrepancy identifies the affected order line/report/invoice line, type, narrative and private evidence references.
3. Gno records the discrepancy commitment and state transition.
4. The other party is notified and can respond.
5. Either party may propose an outcome, such as:
   - Replace missing/damaged goods.
   - Issue a credit note or invoice correction.
   - Accept a partial quantity.
   - Agree an alternative adjustment.
   - Close as no discrepancy after review.
6. The required counterparty acknowledges the proposed resolution.
7. Gno enforces the required approval transition.
8. Backend updates the operational view only after chain confirmation.
9. The record can be closed when required conditions are satisfied.

The first release does not transfer payment or escrow funds as part of this process.

## 4.8 Return and future amendment handling

Returns, replacement fulfilment and complex post-closure claims are candidates for a later version. The first release should support a simple replacement/credit resolution reference where required, but should not expand into a full returns-management system.

---

# 5. Business rules and state machines

Keep separate state dimensions rather than creating one enormous enum that mixes order, delivery and invoice status.

## 5.1 Agreement state

- `DRAFT`
- `PENDING_SUPPLIER`
- `AMENDMENT_PENDING`
- `ACCEPTED`
- `DECLINED`
- `CANCELLED`
- `COMPLETED`

Rules:
- A draft is not a shared commitment until the buyer submits the Gno transaction.
- Supplier acceptance must come from a registered authorised supplier wallet.
- An accepted agreement cannot be silently edited.
- Amendments create new versions and require the prescribed counterparty approvals.
- Cancellation after acceptance must follow an explicit mutually authorised or pre-defined rule; do not allow unilateral silent cancellation.

## 5.2 Fulfilment state

- `NOT_STARTED`
- `PARTIALLY_RECEIVED`
- `RECEIVED`

Multiple receiving reports may exist. The backend calculates operational totals from validated reports. Gno anchors the report commitments and authorised acknowledgement.

## 5.3 Reconciliation state

- `NOT_STARTED`
- `MATCHED`
- `MISMATCH_FOUND`
- `UNDER_REVIEW`
- `RESOLUTION_PENDING`
- `RESOLVED`

A reconciliation result must reference the exact purchase-order version and receipt/invoice versions used in the comparison.

## 5.4 Closure rules

A purchase cannot be marked fully closed merely because the buyer clicked a button. Closure requirements must be explicit. At minimum:
- Agreement is accepted or legitimately cancelled.
- All intended receiving reports are final or the parties explicitly close the remaining quantity.
- All open discrepancies are resolved or explicitly accepted as outstanding by the authorised parties.
- The final state transition is accepted by Gno.

---

# 6. Gno architecture — mandatory product core

## 6.1 Design principle

The Gno realm is the authoritative state-transition engine for the shared buyer–supplier transaction. PostgreSQL stores the private product workspace, documents, search projections and operational convenience data. PostgreSQL must never be treated as proof that a Gno approval happened.

The product should remain useful and understandable without asking the customer to understand Gno. But when a customer authorises a shared commitment, the underlying Gno action must be real.

## 6.2 MVP contract topology

For a solo build and the competition deadline, begin with **one focused application realm** that owns the authoritative organisation-wallet permissions and purchase-agreement lifecycle. Avoid deploying many tiny contracts or overengineering a multi-realm architecture before the first end-to-end workflow works.

Possible later separation:
- Organisation registry realm.
- Purchase agreement realm.
- Dispute/resolution realm.

Do not split these in the MVP unless a local technical spike proves that a single realm is unsafe or unmanageable. A single realm simplifies authorisation and cross-contract state coordination. Document the trade-offs.

## 6.3 On-chain data — minimum necessary

Candidate data to preserve on Gno:
- Opaque organisation identifiers (not legal names or personal details).
- Authorised Gno addresses and their organisation roles.
- Opaque purchase/order identifier.
- Buyer and supplier organisation references.
- Current agreement version number.
- Commitment hash for each authorised agreement version.
- Agreement state.
- Receipt commitment identifiers and state.
- Discrepancy identifiers and commitment hashes.
- Resolution commitment hashes and approval state.
- Monotonic sequence/version values.

Do not put on-chain:
- Email addresses, phone numbers or personal names.
- Full company records or identity documents.
- Product descriptions where commercially sensitive.
- Unit prices, totals, invoice numbers or tax details unless a verified use case requires public disclosure.
- Invoice PDFs, delivery photographs or other documents.
- Private notes or negotiations.

## 6.4 Commitment format

Define a versioned canonical commitment format shared by backend and tests. It should include:
- Schema version.
- Record type.
- Opaque record ID.
- Version number.
- Canonical payload digest.
- Random salt/nonce.

The canonicalisation algorithm must be deterministic and testable. The secret salt remains off-chain. Do not hash loosely serialised JSON whose key order, decimal formatting or Unicode representation can change between services. Store the canonicalisation version with the private record so a later verifier can reproduce the commitment.

A digest commitment proves that the submitted private record matches the committed bytes if the verifier has the record and salt. It does not prove that the document's real-world contents are true.

## 6.5 Contract entry points — functional specification, not final Gno signatures

OpenCode must inspect current Gno examples and security documentation before implementing exact signatures. These names describe business actions and are not a claim that matching functions already exist.

- Register organisation / establish initial owner.
- Add authorised organisation wallet.
- Change member permission or revoke a wallet.
- Create purchase commitment.
- Accept purchase commitment.
- Decline purchase commitment.
- Propose amendment.
- Accept amendment.
- Record receiving commitment.
- Acknowledge receiving commitment.
- Raise discrepancy commitment.
- Respond to discrepancy.
- Propose resolution.
- Accept resolution.
- Close purchase lifecycle.

Each entry point must:
1. Derive caller identity from the actual Gno crossing context using the current documented `cur` / previous-realm pattern. Never trust an `address` argument as proof of caller identity.
2. Confirm the caller is an authorised organisation member for the action.
3. Confirm the organisation is the correct buyer/supplier side for the transaction.
4. Validate current state and permitted transition.
5. Validate identifiers, versions and commitment formats.
6. Prevent duplicate/replay transitions using record ID, sequence and current state checks.
7. Avoid persisting ephemeral `realm` values or exposing mutable state pointers.
8. Fail atomically on invalid transitions.

Important: Gno's current security guidance has specific rules about caller identity, crossing functions, readonly values, interface handling and payment guards. Follow the current official guide and AI contract review checklist. Do not invent Solidity-style APIs or copy ordinary Go assumptions into `.gno` code.

## 6.6 Gno packages

Start with the realm's own state types and contract methods. A small pure `/p/` package may be used for reusable stateless validation or canonical domain constants only where the Gno package rules and security guide permit it.

Do not put mutable realm-owned data structures into a shared package casually. Gno's security documentation specifically warns about realm-owned types and cross-realm mutability. Keep the MVP simple and review any package abstraction before using it.

## 6.7 Wallet integration

- Prefer the officially documented GnoConnect-compatible wallet route; Adena is the current documented feature-complete browser wallet.
- Implement wallet connectivity behind an adapter so the rest of the application does not depend on wallet-specific details.
- Add the correct GnoConnect metadata for RPC, chain ID and transaction domain when the frontend is implemented.
- The browser creates the user transaction request; the user approves it in their wallet.
- Never collect, store or transmit a user's seed phrase or private key to the backend.
- The server must independently query/verify the transaction result before marking the workflow confirmed.
- Test wallet disconnection, wrong network, insufficient testnet funds, rejected signature, delayed transaction and duplicate submission.

For backend-first testing, use separate local development/test keys with `gnokey` or the supported Gno tooling. These keys must be isolated test fixtures, not customer keys, and never committed to Git.

## 6.8 On-chain event and read model

Gno RPC is request/response and does not provide a native event subscription. Implement a backend indexer/poller:
- Poll the official indexer/RPC using a durable cursor or height/transaction strategy supported by the current API.
- Persist seen transaction identifiers and heights.
- Make ingestion idempotent.
- Re-query authoritative realm state before projecting a critical status.
- Retry transient failures with backoff.
- Alert on indexer lag or failed reconciliation.
- Provide a manual reconciliation job.

Never infer final success solely from a wallet popup or an unverified frontend callback.

---

# 7. Backend architecture — build this first

## 7.1 Recommended implementation stack

Use a TypeScript backend that is straightforward for a solo developer to understand and maintain.

- Runtime: current supported Node.js LTS, pinned in project tooling.
- API: Fastify + TypeScript.
- Validation: Zod schemas at every external boundary.
- Database: PostgreSQL.
- ORM/query layer: Prisma or Drizzle; choose one after checking existing workspace dependencies and do not mix them.
- Authentication: established managed or maintained authentication library/provider with email verification and secure sessions. Select after inspecting the existing workspace. Do not write custom password cryptography.
- File storage: private object storage with short-lived signed upload/download URLs.
- Background processing: a simple queue/worker or scheduled job for indexing, reconciliation and notifications. Avoid unnecessary distributed infrastructure.
- Tests: Gno's `gno test`, local `gnodev`, API integration tests and end-to-end transaction tests.

If the repository already contains a suitable stack, inspect it and document whether to reuse it. Do not replace working dependencies just to match this suggested stack.

## 7.2 Service boundaries

1. **Auth service:** Accounts, sessions, verification and recovery.
2. **Organisation service:** Organisations, members, roles and invitations.
3. **Wallet service:** Wallet bindings, verification status and authorised address projection.
4. **Supplier relationship service:** Buyer–supplier links and invitations.
5. **Purchase service:** Drafts, order versions and submission preparation.
6. **Gno adapter:** Read calls, transaction construction support, transaction verification and realm state queries.
7. **Transaction indexer:** Poll chain/indexer, persist transaction observations and update read models.
8. **Receiving service:** Delivery reports, line quantities and evidence metadata.
9. **Invoice service:** Invoice data capture, validation and document references.
10. **Reconciliation service:** Compare order, receipt and invoice data with deterministic arithmetic.
11. **Dispute service:** Discrepancy records, responses, evidence and resolution proposals.
12. **Notification service:** In-app notifications and optional email.
13. **Audit service:** Append-only application events and on-chain references.

These can be modules in one Fastify application for the MVP. Do not turn them into microservices.

## 7.3 Data model

Use relational foreign keys and tenant-aware queries. Initial entities:

- `users`: id, email, display_name, status, created_at, updated_at.
- `sessions`: provider-managed or securely stored session references.
- `organizations`: id, legal_or_display_name, country_code, business_type, default_currency, timezone, status, created_by, created_at.
- `organization_members`: id, organization_id, user_id, role, status, invited_by, created_at.
- `wallet_bindings`: id, user_id, address, chain_id, verification_method, verified_at, status.
- `organization_signatories`: id, organization_id, wallet_binding_id/address, gno_role, status, registered_tx_hash, revoked_tx_hash.
- `supplier_relationships`: id, buyer_org_id, supplier_org_id, status, invitation_id, created_at.
- `supplier_invitations`: id, relationship scope, email, token_hash, expiry, used_at, status.
- `purchase_orders`: id, public_reference, buyer_org_id, supplier_org_id, agreement_status, fulfillment_status, reconciliation_status, currency, creator_id, current_version, current_commitment, created_at, updated_at.
- `purchase_order_versions`: id, purchase_order_id, version, private canonical payload reference, commitment hash, salt reference, proposed_by_org, accepted_by_org, created_at.
- `purchase_order_lines`: id, purchase_order_version_id, product_reference, description, unit_of_measure, quantity_scaled_integer, unit_price_minor, tax metadata where applicable.
- `deliveries`: id, purchase_order_id, reference, delivery_date, status, created_by, report_commitment, tx_hash.
- `delivery_lines`: id, delivery_id, purchase_order_line_id, delivered_qty, accepted_qty, damaged_qty, rejected_qty, notes.
- `invoices`: id, purchase_order_id, supplier_org_id, invoice_number, invoice_date, currency, subtotal_minor, tax_minor, total_minor, document_id, status.
- `invoice_lines`: id, invoice_id, purchase_order_line_id nullable, description, quantity, unit_price_minor, tax_minor, line_total_minor.
- `reconciliations`: id, purchase_order_id, order_version_id, invoice_id, result_status, result_snapshot, created_at, confirmed_by.
- `discrepancies`: id, purchase_order_id, affected_record_type/id, type, summary, status, raised_by_org, evidence references, commitment, tx_hash.
- `dispute_responses`: id, discrepancy_id, response, response_type, created_by, evidence refs, commitment, tx_hash.
- `resolutions`: id, discrepancy_id, outcome_type, proposed_by_org, accepted_by_org, private_details_ref, commitment, status, tx_hash.
- `documents`: id, owner_org_id, storage_key, original_filename, mime_type, size_bytes, sha256_digest, access_scope, uploaded_by, created_at.
- `onchain_transactions`: id, tx_hash, chain_id, realm_path, action_type, actor_address, expected_record_id, status, block_height, gas_used, error_code, observed_at.
- `activity_events`: id, organisation_id, actor_user_id, action, target_type, target_id, safe_metadata, onchain_tx_id, created_at. Append-only; corrections are new events, not edits to old events.
- `notifications`: id, user_id, type, title, body, target_url, read_at, created_at.
- `idempotency_keys`: key, actor, action, request_digest, result_reference, expires_at.

The final schema may be simplified after the core domain model is agreed. Avoid premature complexity. Use migrations; never modify production schema manually without a migration.

### Money and quantity precision

- Never use binary floating-point for prices or totals.
- Store money as integer minor units and a currency code (ISO 4217) where the currency permits the convention; handle currencies with different minor-unit rules through a currency metadata library/table.
- Store quantities as a scaled integer or a validated decimal representation with explicit precision and unit of measure.
- All reconciliation calculations must be deterministic and tested for rounding/precision.
- Never assume all products use pieces, cartons or kilograms. The unit is explicit per line.

## 7.4 API design

Version the API, for example `/api/v1`. Use consistent JSON response shapes, validation errors and pagination.

Suggested routes:

### Identity and organisation
- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/logout`
- `POST /auth/verify-email`
- `GET /me`
- `POST /organizations`
- `GET /organizations`
- `GET /organizations/:id`
- `PATCH /organizations/:id`
- `POST /organizations/:id/members/invitations`
- `PATCH /organizations/:id/members/:memberId`
- `POST /organizations/:id/wallet-bindings/challenge`
- `POST /organizations/:id/wallet-bindings/confirm`
- `POST /organizations/:id/signatories`

### Supplier relationships
- `POST /organizations/:id/suppliers/invitations`
- `POST /supplier-invitations/:token/accept`
- `GET /organizations/:id/suppliers`
- `GET /supplier-relationships/:id`

### Purchase orders
- `POST /purchase-orders`
- `GET /purchase-orders`
- `GET /purchase-orders/:id`
- `PATCH /purchase-orders/:id/draft`
- `POST /purchase-orders/:id/prepare-submission`
- `POST /purchase-orders/:id/confirm-submission`
- `POST /purchase-orders/:id/acceptance-intent`
- `POST /purchase-orders/:id/confirm-acceptance`
- `POST /purchase-orders/:id/amendments`
- `POST /purchase-orders/:id/amendments/:amendmentId/prepare`
- `POST /purchase-orders/:id/amendments/:amendmentId/confirm`

The API must not accept a client-supplied transaction hash as proof of success without querying and verifying it.

### Delivery and receiving
- `POST /purchase-orders/:id/deliveries`
- `GET /purchase-orders/:id/deliveries`
- `POST /deliveries/:id/receiving-report`
- `POST /deliveries/:id/prepare-commitment`
- `POST /deliveries/:id/confirm-commitment`

### Invoices and reconciliation
- `POST /purchase-orders/:id/invoices`
- `GET /invoices/:id`
- `POST /invoices/:id/lines`
- `POST /invoices/:id/reconcile`
- `GET /purchase-orders/:id/reconciliations`

### Disputes and resolutions
- `POST /purchase-orders/:id/discrepancies`
- `GET /discrepancies/:id`
- `POST /discrepancies/:id/responses`
- `POST /discrepancies/:id/resolution-proposals`
- `POST /discrepancies/:id/resolution-proposals/:proposalId/prepare`
- `POST /discrepancies/:id/resolution-proposals/:proposalId/confirm`

### Activity, documents and notifications
- `GET /organizations/:id/activity`
- `GET /purchase-orders/:id/activity`
- `POST /documents/upload-intents`
- `POST /documents/:id/complete-upload`
- `GET /documents/:id/download-url`
- `GET /notifications`
- `PATCH /notifications/:id/read`

Route names are proposed. Final routes should be REST-consistent and documented in OpenAPI. Do not implement a route until its role, validation, side effects and response contract are specified.

## 7.5 Transaction lifecycle and reliability

Use explicit transaction statuses:
- `PREPARED`: private payload and expected transition validated, but not signed.
- `AWAITING_SIGNATURE`: transaction request is ready for the wallet/user.
- `SUBMITTED`: a transaction was broadcast.
- `CONFIRMED`: authoritative chain state proves the intended transition occurred.
- `FAILED`: chain rejected the transaction or it failed validation.
- `UNKNOWN`: network timeout; outcome not yet known. Query chain before asking the user to resubmit.

Do not treat a timeout as a definite failure. Do not resubmit blindly. Use idempotency keys and re-query the target realm.

A wallet signature is not enough to mark the backend record final. Confirm the transaction and the resulting realm state.

## 7.6 Indexing and reconciliation worker

Because Gno RPC does not provide event subscriptions:
- Build a small worker that polls the supported indexer/RPC endpoints.
- Store a durable cursor (height/transaction identifier, according to verified API semantics).
- Make ingestion idempotent.
- Reconcile local projections against authoritative Gno realm state.
- Retry temporary errors with bounded exponential backoff.
- Surface indexing lag and failed events in admin diagnostics.
- Provide a manual re-sync command for a record.

Do not assume a GraphQL schema or endpoint field without inspecting the current indexer documentation and a live response. Keep the indexing adapter isolated so endpoint changes are localised.

## 7.7 Document uploads

- Use private buckets, never public-by-default storage.
- Validate extension, MIME type and file signature; do not trust browser MIME alone.
- Set size limits and document allowed formats.
- Use short-lived upload/download URLs.
- Enforce organisation and transaction scope on every download.
- Store a content digest, file metadata and access scope.
- Avoid embedding storage secrets in frontend code.
- Remove unnecessary metadata from photos where practical.
- Never expose a private document URL in a public Gno record.

## 7.8 Notifications

First release:
- In-app notifications for new order, acceptance, amendment, receipt, discrepancy, response, resolution and closure.
- Email notifications for important pending actions if the provider is configured.
- Link users directly to the relevant authorised record.
- Do not put confidential invoice or line-item information in notification email content.

---

# 8. Frontend product specification — only after backend gate

The frontend must be built only after the backend and Gno integration meet Section 13 acceptance criteria.

## 8.1 Main application navigation

Desktop sidebar:
- Overview
- Purchase orders
- Deliveries
- Reconciliation
- Discrepancies
- Suppliers
- Activity
- Documents
- Team and permissions
- Settings

The visible navigation should adapt to user role and organisation type. Do not show dead links or unfinished menu items.

## 8.2 Screen inventory

### Public website
- Home/marketing page.
- Product explanation.
- Buyer workflow.
- Supplier workflow.
- Trust and verification explanation.
- Pricing (only when validated; otherwise do not invent prices).
- FAQ.
- Sign in / create account.

### Authentication and onboarding
- Create account.
- Sign in.
- Verify email.
- Recover account.
- Create/join organisation.
- Select buyer/supplier/both.
- Wallet connection and explanation.
- Wallet/signatory setup.
- Invite team.

### Workspace
- Overview dashboard.
- Purchase-order list.
- Create purchase order.
- Purchase-order details with version history.
- Supplier invitation/relationship details.
- Supplier workspace.
- Delivery list.
- Mobile receiving form.
- Invoice upload and data-entry screen.
- Reconciliation comparison screen.
- Discrepancy details and conversation/evidence timeline.
- Resolution proposal and confirmation screen.
- Activity log and transaction detail drawer.
- Document library (scoped and permissioned).
- Member/role management.
- Wallet and connected-account settings.
- Organisation settings.
- Notification preferences.

### Demo experience
- `/demo` is separate from authenticated customer workspaces.
- Provide a guided sample transaction with buyer and supplier perspectives.
- Use demonstration labels on all sample data.
- Link every claimed on-chain action to an actual testnet transaction and realm state.
- Demo should work as a guided read-only tour without forcing judges to install a wallet.
- If a judge is allowed to perform a live action, use a deliberately prepared testnet flow and clear signing instructions. Never expose a private key or seed phrase.

## 8.3 Important interaction details

- Tables have search, filters, clear empty states and useful sorting.
- Status badges have consistent meanings and text labels; colour is not the only signal.
- Destructive actions require confirmation and explain consequences.
- Long forms support save-draft and validation near the relevant field.
- Transaction submission shows clear stages: awaiting signature, submitted, confirming, confirmed or failed.
- A user can safely leave and return to an order without losing persisted data.
- Evidence is previewable with file names and upload status.
- Mobile delivery entry has large touch targets and a focused, step-by-step workflow.
- Users can see which organisation they are acting on behalf of before signing.
- Before a wallet signature, show the action, target order, organisation, commitment/version and expected effect in plain language.

---

# 9. Visual direction and design system

## 9.1 Design objective

The application should feel like established, trusted business software: calm, precise, useful and operationally complete. It should not look like a crypto dashboard, a generic AI-generated SaaS template or a hackathon landing page.

Visual references discussed:
- **Shopify Admin / Polaris:** operational clarity, tables, order-management patterns, filtering, forms and consistent navigation.
- **Stripe Dashboard:** information hierarchy, transaction details, restrained colour, precise status and financial-data presentation.
- **Mercury:** calm business-oriented layout and trust-focused account experience.
- **PayPal Business:** familiar account activity and transaction clarity; use current live product screens for reference rather than copying outdated screenshots.
- **Ramp:** approvals, financial operations and actionable work queues.
- **Linear:** typography, spacing, consistent interaction patterns, compact navigation and polished transitions.
- **Roster Finance:** previously discussed as a reference for page hierarchy, transitions, section rhythm and product storytelling, not for copying its crypto-finance visual identity.
- **DitherCN:** optional open-source dithering effects for a limited marketing/brand detail. Do not use decorative dithering on dense operational screens.

Reference URLs:
- Shopify: https://www.shopify.com/
- Shopify Polaris: https://shopify.dev/docs/api/polaris
- Stripe: https://stripe.com/
- Stripe Dashboard: https://dashboard.stripe.com/
- Mercury: https://mercury.com/
- Ramp: https://ramp.com/
- Linear: https://linear.app/
- Linear design refresh article: https://linear.app/now/behind-the-latest-design-refresh
- PayPal Business: https://www.paypal.com/business
- Roster Finance: https://roster.finance/
- DitherCN website: https://dithercn.dev/
- DitherCN docs: https://dithercn.dev/docs
- DitherCN GitHub: https://github.com/opencoredev/dithercn
- Mobbin: https://mobbin.com/
- SaaSFrame: https://www.saasframe.io/
- Refero: https://refero.design/
- Godly: https://godly.website/

Do not copy another product's brand, logo, wording, proprietary graphics or exact layouts. Study patterns and create an original identity.

## 9.2 Proposed visual personality

- Professional, calm, structured and confident.
- Information-dense where useful, never cluttered.
- Neutral surfaces and clear typography.
- One primary action colour; semantic colours used only for status.
- Minimal, purposeful motion.
- Subtle borders and restrained shadows.
- No excessive gradients, glassmorphism, neon colours, crypto coin motifs or animated backgrounds throughout the app.

## 9.3 Initial design tokens

These are starting tokens, not a final brand identity. Adjust after the product's information architecture is known.

### Colour

- App background: `#F7F8FA`
- Primary surface: `#FFFFFF`
- Secondary surface: `#F2F4F7`
- Main text: `#101828`
- Secondary text: `#667085`
- Muted text: `#98A2B3`
- Border: `#E4E7EC`
- Primary action: `#3157D5` or an equally accessible restrained blue
- Success: `#16845B`
- Warning: `#B7791F`
- Danger: `#C43D3D`
- Informational: `#2563A6`

Use semantic design tokens rather than hardcoding colours into individual components. Confirm contrast ratios against WCAG 2.2 AA. Dark mode can be a later polish item if it threatens delivery quality.

### Typography

- Primary candidate: Geist Sans or Inter. Choose one and use it consistently.
- Monospace: Geist Mono or equivalent for IDs, transaction hashes and technical references only.
- Clear typographic scale: display, page title, section heading, card title, body, label and helper text.
- Avoid tiny grey text for important statuses or form guidance.

### Spacing and layout

- Use a consistent 4px base spacing scale.
- Desktop sidebar approximately 240–260px, collapsible.
- Content max width suitable for data-heavy screens; avoid overly wide paragraphs.
- Use clear page titles and predictable page actions.
- Tables align numeric data consistently.
- Cards should group related information, not wrap every element in a card.
- Use modest radii (8–12px) and restrained shadows.

### Components

Build an original component system using shadcn/ui, Radix primitives and Tailwind CSS where suitable. Required components include:
- Sidebar and mobile navigation.
- Top bar and organisation switcher.
- Buttons and menus.
- Data table, pagination and filter controls.
- Forms, date selectors and quantity/price inputs.
- Status badge.
- Dialog, confirmation modal and drawer.
- Tabs and timeline.
- File uploader and evidence preview.
- Toast/notification.
- Skeleton/loading states.
- Empty/error states.
- Wallet connection and transaction state panel.

Do not build a full visual component library before confirming the actual workflows. Implement reusable components around real requirements.

## 9.4 Motion and micro-interactions

- Use subtle transitions for menu opening, drawers, tabs and status updates.
- Keep motion short and functional; no unnecessary page choreography.
- Respect `prefers-reduced-motion`.
- Do not animate data values as if they were financial gains.
- Use no animation to conceal a slow or failed transaction.

DitherCN may be considered for a subtle brand graphic on the public landing page or a limited empty-state illustration. If used, verify the current GitHub licence and implementation constraints. It must not compromise readability, mobile performance or accessibility.

## 9.5 Responsive behaviour

Desktop:
- Persistent sidebar.
- Full data tables and multi-column details where helpful.
- Persistent contextual actions.

Tablet:
- Collapsible sidebar.
- Tables may scroll horizontally only where unavoidable.
- Forms become single-column.

Mobile:
- Drawer or compact navigation.
- Single-column workflows.
- Large input controls.
- Receiving workflow optimised for one-handed use.
- Important actions sticky only when it does not obscure content.
- Evidence upload via camera/file picker.
- No hover-only interactions.

## 9.6 Copywriting rules

Customer-facing language must be ordinary business language.

Use:
- “Waiting for supplier”
- “Order accepted”
- “Partially received”
- “Invoice mismatch”
- “Supplier response needed”
- “Resolution accepted”
- “View transaction record”

Avoid:
- “Gno magic”
- “AI magic happening”
- “Hackathon mode activated”
- “Revolutionary blockchain intelligence”
- Unexplained Gno/realm/RPC terminology in ordinary customer workflows.

Explain on-chain verification only when it helps the user understand an approval or shared record. Do not claim that blockchain makes a physical delivery truthful.

---

# 10. Security, privacy and trust requirements

This is a business product. Security is part of product quality, not a final polish item.

## 10.1 Gno contract security

- Read and follow the current official Gno Security Guide for Realm Authors and Gno Contract Review Guide for AI Agents.
- Derive caller identity from the actual crossing context using the current documented Gno semantics. Never accept a caller address as an ordinary argument and trust it as identity.
- Enforce organisation membership and role on-chain for contract-critical actions.
- Use explicit crossing functions and current `realm` rules correctly.
- Do not persist ephemeral `realm` values.
- Do not expose mutable pointers to realm-owned state.
- Validate state before every transition.
- Defend against replay, duplicate submissions and cross-organisation access.
- Check whether an operation requires direct user calls and apply the correct current user-call guard where relevant.
- Do not use unreviewed community contracts as security-critical dependencies.
- Keep the contract small enough to reason about.

## 10.2 Backend security

- Use a maintained authentication solution and secure session handling.
- Enforce organisation tenant isolation on every query and mutation.
- Validate every input with strict schemas.
- Use parameterised database access through the chosen ORM/query library.
- Rate-limit authentication, invitations, uploads and sensitive mutations.
- Protect against IDOR by checking organisation/transaction scope on every object access.
- Use secure, short-lived file URLs.
- Configure CORS, CSRF protections where cookie-based sessions require them, security headers and a restrictive Content Security Policy.
- Keep secrets in server-side environment variables or a secret manager.
- Never log passwords, auth tokens, wallet secrets, private document content or seed phrases.
- Audit high-risk actions.
- Do not let support staff impersonate buyer/supplier signatures.

## 10.3 Wallet security

- Never request or store seed phrases.
- Never ask the user to paste a private key into the app.
- Never sign customer transactions on the user's behalf.
- Show the organisation, purchase ID, action and version before the user signs.
- Verify the expected chain ID and realm path.
- Handle wallet disconnects and wrong-network responses.
- Do not trust client-only wallet address state; verify the signed transaction on-chain.

## 10.4 Privacy and data retention

- Minimise personal data.
- Keep sensitive documents off-chain.
- Use a privacy-protective commitment design and protect low-entropy values from dictionary guessing.
- Restrict document access by organisation and transaction role.
- Define account deletion and retention behaviour. On-chain records cannot be silently erased; explain this in privacy policy and user-facing terms.
- Do not store private documents in public repositories or demo seed files.

## 10.5 Limitations and legal positioning

- The application is not a bank, escrow agent, accountant, tax adviser or legal dispute authority.
- It preserves submitted evidence and authorised decisions; it does not independently certify physical goods.
- The first release does not process payments.
- The first release does not verify legal identity unless a separate verification provider and process are actually integrated.
- Obtain appropriate legal and privacy review before commercial launch in any jurisdiction.

---

# 11. Testing strategy and acceptance criteria

## 11.1 Gno unit tests

Use the Gno toolchain, not ordinary Go tests as a substitute for `.gno` tests.
- `gno fmt ./...`
- `gno lint ./...`
- `gno test ./...`
- Relevant filetests/golden tests.

Use `gnodev` to run a local chain and inspect realm behaviour. Official documentation describes local `gno test` and `gnodev` workflows.

Required contract tests:
- Buyer creates a valid order.
- Unauthorised address cannot create an order for another organisation.
- Correct supplier can accept.
- Wrong supplier cannot accept.
- Duplicate acceptance fails safely.
- Accepted terms cannot be silently overwritten.
- Amendment must follow the correct version and authorisation sequence.
- Partial receiving works and does not falsely mark the entire order received.
- Discrepancy requires a valid transaction state.
- Resolution requires the defined approvals.
- Closed record cannot be mutated through an invalid transition.
- Revoked signatory cannot act.
- A user cannot submit an address parameter to impersonate another wallet.
- Large or malformed inputs are rejected safely.
- Repeated/replayed calls do not corrupt state.

## 11.2 Backend tests

- Unit tests for every domain rule.
- API validation tests.
- Organisation isolation tests.
- Role-permission matrix tests.
- Invitation expiry/reuse tests.
- Duplicate transaction/idempotency tests.
- Reconciliation arithmetic and currency precision tests.
- Document access and signed URL expiry tests.
- Indexer restart/retry/duplicate-ingestion tests.
- Database migration tests.
- Notification failure/retry tests.

## 11.3 End-to-end acceptance scenario

The following scenario must pass with two different test organisations and two different authorised Gno wallets:

1. Create buyer organisation.
2. Create supplier organisation.
3. Register buyer and supplier signatory addresses on Gno.
4. Buyer creates a draft order with at least two line items.
5. Buyer submits a real Gno commitment transaction.
6. Supplier reads the order and accepts with a separate signed Gno transaction.
7. Buyer records a partial delivery.
8. Buyer submits a receiving commitment on Gno.
9. Supplier can see the receiving record and respond.
10. Buyer records a supplier invoice.
11. Backend reconciles invoice vs accepted order vs received quantities using exact arithmetic.
12. At least one mismatch is identified with source values shown.
13. Buyer raises a discrepancy and anchors the commitment on Gno.
14. Supplier responds.
15. Supplier proposes or accepts a resolution according to the workflow.
16. Required buyer/supplier approvals are recorded on Gno.
17. Backend verifies final realm state and displays the resolution.
18. Refresh/re-login does not lose the records.
19. Transaction history contains real transaction references and the explorer can resolve them.
20. A party without permission is unable to perform the same action.

## 11.4 Definition of done

A feature is not done because OpenCode generated the files. It is done only when:
- Acceptance criteria are written.
- Implementation exists.
- Relevant tests run and pass.
- Errors are handled.
- Permissions are checked.
- Data persists.
- Documentation is updated.
- No placeholder or fake action remains.
- Any test not run is explicitly listed as not run.

---

# 12. Repository and project organisation

OpenCode must inspect the existing workspace before creating or modifying anything. Do not overwrite, delete or rename existing user files without an explicit reason and approval.

Suggested repository layout (adapt to an existing repository rather than forcing this exact tree):

```text
project-root/
├── AGENTS.md
├── README.md
├── .env.example
├── docs/
│   ├── PRODUCT_BLUEPRINT.md
│   ├── PRODUCT_REQUIREMENTS.md
│   ├── ARCHITECTURE.md
│   ├── GNO_CONTRACT_SPEC.md
│   ├── DATA_MODEL.md
│   ├── API_CONTRACT.md
│   ├── SECURITY.md
│   ├── TEST_PLAN.md
│   ├── DEPLOYMENT.md
│   ├── DESIGN_SYSTEM.md
│   └── DECISIONS.md
├── contracts/
│   └── gno/
│       ├── gnomod.toml
│       ├── realm/
│       │   ├── *.gno
│       │   └── *_test.gno
│       └── packages/       # only if justified
├── apps/
│   ├── api/                # Phase 1 backend
│   ├── worker/             # indexer/notifications if separated
│   └── web/                # create only after backend gate passes
├── packages/
│   ├── shared-types/
│   ├── validation/
│   └── gno-adapter/
├── infra/
│   ├── docker-compose.yml
│   └── deployment/         # environment templates, no secrets
├── scripts/
│   ├── local-gno.sh
│   ├── deploy-testnet.sh
│   └── verify-testnet.sh
└── tests/
    ├── integration/
    └── e2e/
```

Do not create `apps/web` or visual components in Phase 1 unless needed for a minimal, non-user-facing integration harness. If a browser harness is necessary to verify wallet integration later, it must not become a premature frontend build.

## 12.1 Environment separation

Maintain separate configuration for:
- Local development (`gnodev` / local PostgreSQL).
- Shared testnet (Onyx at the time of writing).
- Future production/mainnet (not part of competition deployment).

Use environment variables for chain ID, RPC, indexer URL, realm path, database URL, auth provider, object storage, mail provider and application origin.

Never commit `.env`, secret credentials, mnemonics, private keys, production documents or personal data. `.env.example` contains only placeholder values.

---

# 13. Backend-first delivery gates

The following gates are mandatory. Do not skip a gate because the calendar is tight. Reduce feature scope instead.

## Gate 0 — Workspace audit and specification lock

OpenCode must:
- Inspect the existing repository and current files.
- Identify existing package managers, tooling, scripts, branches and uncommitted changes.
- Read this blueprint and current Gno docs.
- Produce an audit report before changing files.
- List unknowns and high-risk assumptions.
- Propose a minimal file plan.
- Preserve existing work.

**Pass condition:** User has a clear report of what exists and what will be changed. No destructive changes have been made.

## Gate 1 — Gno technical spike

- Install/verify current Gno toolchain.
- Create a minimal realm locally.
- Implement an organisation signer registry and one simple purchase commitment transition.
- Write `_test.gno` tests for authorised and unauthorised callers.
- Run format, lint and tests.
- Run `gnodev` and exercise the realm.
- Verify exact caller identity and permission patterns from current security docs.

**Pass condition:** Two separate local keys can exercise the buyer/supplier flow, and unauthorised actions fail.

## Gate 2 — Gno domain contract

- Implement organisation authorisation.
- Implement purchase create/accept/amend transitions.
- Implement receiving/discrepancy/resolution transitions in the smallest viable sequence.
- Implement state queries suitable for backend projections.
- Add all contract tests.
- Review with the official AI contract review checklist and security guide.

**Pass condition:** All core state transitions pass local tests. No frontend work has begun.

## Gate 3 — Backend foundation

- Configure PostgreSQL and migrations.
- Implement auth integration.
- Implement organisation/member/role model.
- Implement supplier invitation flows.
- Implement wallet binding records.
- Implement domain services and API validation.
- Add tenant-isolation and role tests.

**Pass condition:** API tests demonstrate distinct buyer and supplier organisations, members, permissions and scoped access.

## Gate 4 — Gno/backend integration

- Implement Gno adapter.
- Implement transaction preparation/verification lifecycle.
- Implement indexer/poller and idempotent ingestion.
- Implement purchase/order API integration.
- Implement receiving/discrepancy/resolution API integration.
- Implement document commitment and evidence references.
- Run two-organisation, two-wallet local integration tests.

**Pass condition:** Complete end-to-end backend workflow succeeds against local Gno. Backend never trusts unverified frontend transaction status.

## Gate 5 — Onyx testnet deployment

- Re-check current official network list and competition requirement.
- Confirm chain ID, RPC, indexer and faucet for the live testnet.
- Fund separate test wallets through the official faucet.
- Deploy the package/realm using the official `gnokey` or supported deployment flow.
- Record actual realm path, package path, chain ID and transaction hashes.
- Execute buyer/supplier testnet transactions.
- Confirm the realm state using official RPC/indexer/explorer tools.
- Save evidence in `docs/DEPLOYMENT.md`.

**Pass condition:** A second person can independently inspect the deployed realm and verify genuine testnet state transitions. Do not claim success if only a local chain was tested.

## Gate 6 — Backend acceptance and API freeze

Run the complete acceptance scenario in Section 11.3.
Freeze the API contracts, role matrix, domain states and Gno transaction interface. Record any known limitations.

**Pass condition:** All critical backend tests pass. No unresolved critical security or data-integrity issue. Only after this gate can frontend implementation begin.

## Gate 7 — Design system and frontend

- Create design tokens and core components.
- Build authentication/onboarding.
- Build buyer and supplier workspaces.
- Connect real APIs and wallet adapter.
- Build order, receiving, reconciliation and dispute workflows.
- Build mobile receiving experience.
- Implement loading, empty, validation, error and transaction states.
- Build the `/demo` experience separately.

**Pass condition:** UI actions operate against the actual backend and Gno testnet; no primary workflow is mocked.

## Gate 8 — Full product quality assurance

- Run desktop and mobile tests.
- Test keyboard navigation and accessibility.
- Test tenant isolation and permissions.
- Test invalid and duplicate transactions.
- Test wallet rejection, disconnect, low balance and wrong network.
- Test indexer lag and backend restart.
- Test file upload/download authorisation.
- Verify all transaction explorer links.
- Remove dead buttons, placeholder text and sample data from normal customer workspaces.

**Pass condition:** Core workflows are complete and no critical defect is open.

## Gate 9 — Competition submission

- Public repository is clean and understandable.
- README explains problem, solution, Gno architecture and actual deployment.
- Demo link works.
- Demo video shows genuine functionality.
- Official hackathon eligibility and submission requirements are rechecked.
- DoraHacks submission includes all required links and any required team/member details.
- Demo data and testnet activity are clearly labelled.

**Pass condition:** Submission can be independently evaluated without verbal explanation from the developer.

---

# 14. Time and scope discipline for the competition

The competition deadline is close. A solo developer should not attempt to build every feature in this document at full enterprise depth before submission.

The competition release must be a **complete vertical slice**: one real buyer, one real supplier, one purchase, at least one delivery, one invoice comparison, one discrepancy and a completed resolution, all backed by real Gno state transitions.

Prioritise in this order:

### P0 — Must work for submission
- Two organisations and authorised wallets.
- Buyer purchase creation and Gno commitment.
- Supplier acceptance.
- Versioned amendment or an explicitly documented decision to keep amendments minimal.
- Delivery/partial receipt record.
- Invoice data entry and deterministic reconciliation.
- Discrepancy and supplier response.
- Mutually acknowledged resolution.
- Persistent backend records and on-chain transaction references.
- Desktop/mobile-usable interface for core workflows.
- Separate demo page.
- Public README, testnet realm and demo video.

### P1 — Add if P0 is stable
- Multiple suppliers per buyer.
- Multiple partial deliveries.
- Full member invitations and granular role editing.
- Rich activity filtering.
- Email notifications.
- Exportable reconciliation report.
- Advanced invoice line matching.

### P2 — Future product roadmap
- Payment-provider/bank integrations.
- Accounting/ERP integrations.
- Supplier performance analytics.
- Reusable order templates.
- Multi-warehouse operations.
- Bulk imports and purchase forecasts.
- OCR/AI assistance for invoice extraction, with human confirmation.
- Mainnet rollout and commercial security review.

Do not compromise P0 to partially implement P1/P2.

---

# 15. OpenCode operating instructions

The following instructions should be placed in the repository's `AGENTS.md` and used as the primary OpenCode project context.

## 15.1 How OpenCode must behave

1. Read `docs/PRODUCT_BLUEPRINT.md` before making changes.
2. Inspect the workspace before creating or editing files.
3. Never overwrite or delete user work without explaining the conflict and receiving approval.
4. Do not start frontend or visual implementation until Gate 6 is explicitly passed.
5. Work in small, auditable tasks with a written plan before implementation.
6. For every task, list files to be created/changed and why.
7. Use current official Gno documentation and current repository examples. Do not invent Gno functions, packages, APIs, wallet methods or RPC fields.
8. Keep Gno code idiomatic and compatible with the current Gno toolchain; `.gno` files are not ordinary Go files.
9. Run relevant format, lint and tests after changes. Report exact commands and outcomes.
10. Do not claim a test passed if it was not run.
11. Keep secrets, keys and seed phrases out of source control and logs.
12. Do not make the backend trust client-supplied role, organisation ID, wallet address or transaction status without verifying authority.
13. Do not store sensitive business documents or personally identifying information on-chain.
14. Keep an updated `docs/DECISIONS.md` for important architecture choices and deviations.
15. Update documentation alongside code.
16. Stop at the defined gate and report results before moving to the next phase.

## 15.2 First instruction to OpenCode

```text
Read the entire Gnome Tavern Product Blueprint in docs/PRODUCT_BLUEPRINT.md.

Do not implement the product yet.

First perform a read-only audit of the existing workspace:
- inspect all existing directories and important files;
- identify the current stack, package manager, tooling, branches and uncommitted changes;
- identify existing Gno work and test commands;
- identify any conflicts between the current workspace and the blueprint;
- identify the current Gno toolchain and verify it against official Gno documentation;
- identify all requirements that need technical confirmation before implementation.

Do not overwrite, delete, rename or regenerate existing files.
Do not create any frontend, landing page, UI component or visual assets.

Return:
1. Workspace audit.
2. Existing work that must be preserved.
3. Technical unknowns.
4. Proposed backend-first implementation plan.
5. Files you would create or modify in Gate 1, with reasons.
6. Commands and tests needed to prove the first Gno technical spike.

Wait for approval before making changes.
```

## 15.3 Task-prompt structure for future OpenCode work

Every implementation task should contain:
- **Goal:** one bounded outcome.
- **Source of truth:** sections of this blueprint.
- **Prerequisites:** gates already passed.
- **Files allowed to change:** explicit scope.
- **Required behaviour:** exact business rules.
- **Security requirements:** permissions and trust boundaries.
- **Tests required:** exact test cases and commands.
- **Acceptance criteria:** observable pass/fail outcomes.
- **Report:** changed files, commands run, tests passed/failed/not run, known risks and next gate.

---

# 16. Required project documentation

Before submission, maintain:

- `README.md`: product overview, problem, user value, setup, architecture, test instructions, deployment and demo links.
- `docs/PRODUCT_REQUIREMENTS.md`: features, personas, user stories and acceptance criteria.
- `docs/ARCHITECTURE.md`: system boundaries, components and data flows.
- `docs/GNO_CONTRACT_SPEC.md`: on-chain types, entry points, permissions, state transitions and commitment format.
- `docs/DATA_MODEL.md`: entity relationships and privacy classifications.
- `docs/API_CONTRACT.md`: routes, schemas and error responses.
- `docs/SECURITY.md`: threat model, trust boundaries and security controls.
- `docs/TEST_PLAN.md`: contract, backend, integration and end-to-end tests.
- `docs/DEPLOYMENT.md`: current network configuration, package/realm path, transaction references and verification steps.
- `docs/DESIGN_SYSTEM.md`: colour, typography, spacing, components and interaction rules.
- `docs/DECISIONS.md`: decisions, date, rationale and alternatives considered.

Never publish private keys, mnemonics, confidential invoices, customer information or secrets in documentation.

---

# 17. Competition readiness checklist

Before submitting, verify the live DoraHacks rules and fill in every required field. The official event page is the final authority for competition-specific requirements.

- [ ] Project meets the event's eligibility rules.
- [ ] Project is named and branded independently; it is not presented as an official Gno product.
- [ ] Actual Gno realm/package is implemented.
- [ ] Contract code is publicly available if required by the event.
- [ ] Tests are included and relevant tests pass.
- [ ] Deployment is on the currently required Gno testnet.
- [ ] The current chain ID and endpoints have been rechecked.
- [ ] At least one complete buyer/supplier workflow is executed on testnet.
- [ ] Real transaction references are supplied.
- [ ] Public GitHub repository works and contains setup instructions.
- [ ] README clearly identifies Gno functionality.
- [ ] Demo URL works without requiring a wallet for the read-only tour.
- [ ] Demo video shows actual product behaviour.
- [ ] Demo records are clearly labelled.
- [ ] No simulated transaction is presented as a real testnet transaction.
- [ ] No commercial payment functionality is claimed unless actually integrated.
- [ ] Team details and any required verification are complete.
- [ ] Final DoraHacks submission is saved before the deadline.

---

# 18. Risks and decisions that must remain visible

| Risk | Why it matters | Mitigation |
|---|---|---|
| Weak differentiation vs procurement SaaS | Buyers may already have adequate software | Validate the shared cross-company trust gap before UI build |
| Wallet friction | Suppliers may resist wallet setup | Lightweight account and guided signing only for critical actions |
| Contract bugs | Incorrect Gno state can undermine transaction trust | Small realm, local tests, security review and two-wallet E2E tests |
| Public data exposure | Commercial terms may be sensitive | Commitments only; private data remains off-chain |
| Indexer lag | App can display stale state | Polling, durable cursor, idempotency and on-demand state query |
| Transaction timeout | User may resubmit an action | `UNKNOWN` state and chain reconciliation before retry |
| Storage/gas cost | Excessive on-chain records cost GNOT | Store minimal state and estimate deposits/gas before deploy |
| Solo scope | Too many features can remain unfinished | P0 vertical slice; defer P1/P2 |
| Testnet upgrades | Network identifiers/behaviour can change | Re-check official network docs and keep configuration externalised |
| Unsupported real-world claims | Blockchain does not prove physical delivery truth | Describe records as participant-submitted evidence and acknowledgement |
| Legal/commercial complexity | Procurement disputes and cross-border trade differ | Avoid legal guarantees; pilot in one market and obtain review before launch |

---

# 19. Official technical references

Use these as the primary technical sources. Re-check them before each major implementation/deployment step because Gno tooling, network names and wallet support can evolve.

1. [Gno builder getting started](https://docs.gno.land/builders/getting-started/)
2. [Gno RPC clients](https://docs.gno.land/builders/rpc-clients/)
3. [GnoConnect standard](https://docs.gno.land/resources/gnoconnect/)
4. [External wallets](https://docs.gno.land/users/third-party-wallets/)
5. [Gno networks](https://docs.gno.land/resources/gnoland-networks/)
6. [Gno testing](https://docs.gno.land/resources/gno-testing/)
7. [Gno security guide for realm authors](https://docs.gno.land/resources/gno-security-guide/)
8. [Gno contract review guide for AI agents](https://docs.gno.land/resources/gno-ai-contract-review/)
9. [Gno package model](https://docs.gno.land/resources/gno-packages/)
10. [Gno storage deposits](https://docs.gno.land/resources/storage-deposit/)
11. [Gno gas fees](https://docs.gno.land/resources/gas-fees/)
12. [Gno users and teams](https://docs.gno.land/resources/users-and-teams/)
13. [Gno GitHub repository](https://github.com/gnolang/gno)
14. [Gno getting-started repository](https://github.com/gnolang/getting-started)
15. [Official Gno Discord](https://discord.gg/gnoland)
16. [Gnome Tavern DoraHacks page](https://dorahacks.io/hackathon/gnome-tavern/detail)

---

# 20. Final definition of success

The project is successful when a buyer and supplier can use the application as a real operational tool, not merely watch a prepared demo.

A buyer can create a purchase agreement. A supplier can review and accept it. The buyer can record a delivery. An invoice can be compared with the order and accepted goods. A discrepancy can be raised and answered. Both parties can authorise a resolution. The application preserves the private documents and business workflow off-chain while Gno enforces and preserves the important shared state transitions and commitments.

The user interface is professional, responsive, understandable and complete. The backend is tested and reliable. The Gno implementation is real, deployed and independently verifiable on the required testnet. The public repository explains how to run and inspect it. The demo shows genuine capabilities without misrepresenting sample data.

**The product must be useful without the hackathon. The hackathon is the first public proof of the product, not the reason the product exists.**
