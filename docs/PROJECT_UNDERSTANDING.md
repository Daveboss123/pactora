# Pactora — project understanding

Source: [Product & Engineering Blueprint](PRODUCT_BLUEPRINT.md), especially §§1–7, 10–14 and 20. Pactora is the independent Gnome Tavern hackathon entry, not an official Gno product.

## Problem and people

Independent retailers, distributors and wholesalers often place and fulfil orders using chat, calls, spreadsheets, purchase orders, invoices and delivery notes that are not kept in sync. The problem hypothesis is that one shared record can reduce the time spent figuring out which terms were accepted, what arrived and why an invoice needs correction. International use with a Nigeria-friendly starting point is the market hypothesis; a buyer subscription is not validated pricing.

Primary users are buyer purchasing staff and supplier operators. Organisation owners/admins manage members, invitations and signatories. Receivers record deliveries; finance staff reconcile invoices; auditors have read-only scoped access; platform support has no power to sign. Regular suppliers operate a full organisation; occasional suppliers join via a verified, transaction-scoped invitation and still sign critical actions with their own wallet.

## Shared workflow

1. Buyer verifies an account, creates or joins a business, chooses permissions and links a Gno wallet. The relevant owner authorises wallets in the realm. The buyer selects a supplier relationship or sends a scoped invitation. The supplier verifies an account, confirms its business profile and links or registers its own wallet.
2. Buyer drafts line items, quantities, units, prices, currency, delivery timing and terms. The API prepares a salted commitment; an authorised buyer wallet signs the offer. The supplier reviews the private order and signs to accept, decline or propose a change. Amendments are separate versions and require the other side's signed decision. An accepted version is never replaced by a unilateral edit.
3. Supplier can report expected shipment details off-chain. Buyer records delivered/accepted/damaged/rejected quantities and optionally private evidence, and signs each receipt commitment. Partial reports accumulate. Supplier can acknowledge or contest.
4. Buyer records an invoice and its optional private file. The backend compares the exact accepted order version, confirmed receipts and invoice with deterministic arithmetic. It reports expected and observed values with the source records. Either party can raise a permitted discrepancy, respond and propose an outcome. A counterparty signs to accept the resolution; partial resolutions need not close the case. Closure is an explicit, verified shared state, not a buyer checkbox.
5. Both businesses see the same verified state, private authorised documents and append-only history. The Gno realm, not a database update, enforces who may advance the shared lifecycle. Unlike a conventional procurement tool, each party can independently verify which authorised address committed or approved which version. It cannot prove what physically happened or that any evidence is truthful.

## Trust boundary and release scope

- Application identity: verified email, sessions and private tenant membership. Chain identity: the actual caller address and its role in the realm. An invite, email verification or UI permission is not a signature or legal identity verification. Organisations can have multiple members and signatories.
- Public Gno state: opaque organisation/order/record IDs, signatory addresses and permissions, version/sequence, minimal state and salted commitments. PostgreSQL/private storage: contact and business information, prices, quantities, invoice numbers, notes and photos/PDFs, canonical payloads/salts, invitations, notifications and chain projections.
- V1: registration, recovery, organisations and roles, regular and occasional suppliers, purchasing/amendments, partial receiving, invoice capture/three-way reconciliation, discrepancies and resolutions, evidence, activity and notifications, plus the workspace and a separately labelled demo **after the backend gate**. Prioritise one genuine complete vertical slice before deeper P1 features.
- Excluded: payments (including bank/card/stablecoin), escrow/custody/lending, supplier marketplace, accounting/tax/ERP, forecasting or warehouse management, autonomous buying/AI final decisions, complex enterprise approvals, legal/compliance or physical-delivery guarantees. Commercial identity verification, broader returns and mainnet are not part of this build.
- Later frontend: professional operational software, desktop and mobile with first-class phone receiving; study the visual references in §§8–9 without copying branding or creating any visual artefacts now.
