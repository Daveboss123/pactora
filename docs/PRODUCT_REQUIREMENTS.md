# Pactora — version-one requirements index

The unmodified [Product & Engineering Blueprint](PRODUCT_BLUEPRINT.md) defines all acceptance requirements. This index is not a separate specification. See [project understanding](PROJECT_UNDERSTANDING.md) for personas and complete workflow, and [decisions](DECISIONS.md) for the project name and documented implementation choices.

| Capability | Acceptance | Blueprint |
| --- | --- | --- |
| Verified workspace and permissions | Two separate verified organisations can act only within their roles; invited suppliers cannot access other orders or authorise without a verified signer. | §§3, 4.1–4.2, 6.5–6.7 |
| Binding shared purchase | Buyer commits a version; supplier independently accepts or declines. No party can silently replace pricing, quantities or other accepted terms. | §§4.3–4.4, 5, 6 |
| Receiving and invoice checking | Include partial receipts and private evidence; round exact arithmetic consistently; point each reconciliation issue to the records used. | §§4.5–4.6, 7.3, 7.7 |
| Resolution and closure | Either party can raise a permitted discrepancy, discuss and propose a result; distinct counterparty approval is required. Closure is impossible with open cases and unacknowledged receipts. | §§4.7, 5.4, 6.5 |
| Reliable shared history | Verified chain transaction references and immutable version evidence survive repeat calls and reload. Private material never appears in public chain state. | §§6.3–6.4, 6.8, 7.5–7.6, 10–11 |
| Later workspace and submission | Desktop/mobile, labelled demo and independently verifiable testnet evidence. No UI work before backend acceptance. | §§8–9, 12–14, 17 |

The release does not process payments, act as an escrow or accounting system, certify physical deliveries, verify businesses legally, provide a marketplace or forecast inventory. See blueprint §1.5 for the full exclusion list.
