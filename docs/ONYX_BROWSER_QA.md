# Gate 7: Onyx browser QA

This is the test with the **installed Adena extension**, not the local simulated wallet provider or the earlier command-line Onyx acceptance. Use invented purchase data and two separate funded Onyx **test** wallets. Never share a seed phrase, private key, verification link or SMTP credential.

**Other testers:** anyone using the QA machine can register with a separate email address they can verify. Use another browser profile so the existing session stays signed in. A new account does not grant access to your organisation or orders; those require an invitation or existing permission. The current `localhost` site and its verification links are not accessible from other devices. Remote QA needs a shared HTTPS deployment with a matching `APP_ORIGIN`; this walkthrough does not expose the local server.

## Sign in and prepare two workspaces

1. Open [Pactora](http://localhost:5173/sign-in) on the same machine as the QA stack. Sign in with your verified account; you do not need to register or verify it again. New accounts need a fresh link from the configured sender. Open it on the same machine because it points to `localhost`. If there is no SMTP provider in your environment, check the private `DEV_MAIL_DIR` instead (verification messages are written there, not delivered to an inbox).
2. Use separate browser profiles, **different verified Pactora emails** and distinct Adena wallets for buyer and supplier. The same email in two profiles is still one Pactora account and will show the same memberships and linked wallets. In Adena select Onyx (`onyx-1`, `https://rpc.onyx.testnets.gno.land:443`) and fund the dedicated test addresses through the [official Gno faucet](https://faucet.gno.land), using the Onyx network.
3. On the buyer account, create a **Buying organisation** if you do not have one. In **Settings → Chain record → Network health**, check that the indexer has a recent block and little or no lag. If the last poll failed and the activity is stale, stop before signing and report what you see.
4. On the buyer account, open **Settings → Signing setup**. Check the organisation name. If the buyer wallet is not linked, go to **Signing wallets → Connect Adena → Review wallet link**. Confirm the wallet and network in the review, click **Open Adena to sign**, approve in the extension and wait for **Confirmed on the network**. Go back to **Signing setup**, choose the same wallet if more than one is linked, and click **Review registration**. Settings must show **Registered** only after confirmation.
5. Create a buyer draft with two lines: `CARTON-14` (unit `each`, 5 at 2.60) and `TAPE-01` (unit `each`, 2 at 4.00). Choose a due date in the future. Save, then use **Edit draft** once. The supplier must not see any terms yet.
6. Sign up and verify a different supplier test address. From the buyer’s draft, use **Supplier access → Invite supplier**. Copy the one-time link and open it in the supplier profile. Claim as a new supplier organisation (one-order access is fine). Link the supplier wallet and register from Settings as in step 4. The supplier cannot read the draft before the buyer shares it.

## Run one order through closure

If you prepared registration with the wrong wallet, open the existing request from **Signing setup** and, if still unsigned, retire it. Wait for Pactora to show **Expired** before choosing another wallet. Retirement does not remove confirmed owner or signatory roles. You do not need to unlink a different workspace’s wallet to finish registration, even if the same Pactora account is signed in across two browser profiles.

For every wallet action, sign **once**, check the organisation, action, wallet, network, realm and expected change, and wait for **Confirmed on the network** before moving on. `SUBMITTED` and `UNKNOWN` are not success. Return to the original signing request or use **Check status** if a confirmation is delayed; never re-broadcast just to clear a wait.

Sharing, acceptance, amendments and closure are in **Order actions** near the top. Under **Order sections**, open **Order terms**, **Deliveries**, **Invoices and checks** or **Issues and resolutions** when the walkthrough takes you there. Expand a section's **See previous…** control only when you want its older versions or checks.

| Side | Action and expected result |
|---|---|
| Buyer | **Review share order**. Upon confirmation the supplier can see the offered terms. |
| Supplier | **Review accept order**. Upon confirmation both sides can see the accepted terms. |
| Buyer, then supplier | Propose an amendment changing the due date, then accept it. Version 1 stays current until the supplier’s confirmation; **Order terms → See previous terms** must retain it afterward. |
| Buyer | **Record delivery** `DN-1` for 3 cartons and 2 tape units, all accepted, 0 damaged/rejected. Attach a small synthetic image (in this workspace, `.local/qa-evidence.png`). The order is **Partially received**. |
| Supplier | **Review acknowledgement** on `DN-1`. Check that an optional shipment notice does not change the received quantities. |
| Buyer | **Record invoice** `INV-1` using the [field-by-field guide below](#invoice-inv-1-what-to-enter). Click **Run invoice check** and open **View comparison**. It must show the intentional carton price mismatch. |
| Buyer, supplier, buyer, supplier | On the order, **Raise an issue** for `INV-1`, respond from the supplier profile, propose a resolution (such as invoice correction), then accept from the other profile. Wait for confirmation of each action. |
| Buyer | **Record correction** at 2.60 per carton, with carton line total 7.80, subtotal/total 15.80, and a correction reason. Find the original under **See previous invoice versions**. Run the corrected invoice check, then **Mark reviewed**. Reviewed does not mean approved for payment. |
| Buyer, then supplier, then buyer | Record and acknowledge delivery `DN-2` for the remaining 2 cartons (all accepted). Leave the tape fields blank. On the buyer side, run and review a fresh check with both receipts; the earlier check is under **See previous checks**, even if it was reviewed. |
| Buyer, then supplier | Resolve all issues, confirm every acknowledgement and review the latest invoice check before closing. In **Order actions**, click **Propose closure**, choose **Everything ordered was received** under **Remaining quantities**, enter an explanation and click **Review closure for signing**. After confirmation, the supplier uses **Review accept closure**. Both sides should see **Completed** only after the second confirmation. |

### Invoice INV-1: what to enter

On the buyer’s order, open **Invoices and checks → Record invoice**. Enter `INV-1` as **Invoice reference**, choose today’s date for this QA invoice, and select **USD**. Fill the first line, then click **Add invoice line** for the second.

| Field | Invoice line 1 | Invoice line 2 |
|---|---|---|
| Invoice SKU | Type `CARTON-14` | Type `TAPE-01` |
| Order SKU | Select `CARTON-14` | Select `TAPE-01` |
| Unit | `each` | `each` |
| Billed quantity | `3` | `2` |
| Unit price | `3.00` | `4.00` |
| Line tax | `0` | `0` |
| Stated line total | `9.00` | `8.00` |

Enter **Stated subtotal** `17.00`, **Stated tax** `0`, **Fees** `0` and **Stated total** `17.00`. The invoice document is optional. Click **Save invoice → Run invoice check → View comparison**. The carton price should show **expected $2.60, recorded $3.00**. Don’t correct it yet; the next step uses this mismatch to raise an issue.

On a real invoice, copy the supplier’s item codes, quantities and prices as printed. **Order SKU** tells Pactora what to compare against; it does not replace **Invoice SKU**. If both codes already match, **Match by invoice SKU** is enough.

## Check the updated screens

- **Notifications:** Use a second verified Pactora account with active membership on one side of the order. A new confirmed action by the other account should generate a notice. Open it, mark remaining notices read and reload; use the unread-only filter to verify that read state persists. If both browser profiles use the same account and you sign every action yourself, zero notices for that order is expected. Inviting a member does not generate notices for past actions.
- **Order reference:** Search by the short reference shown in Purchase orders. Open the order and expand **Full order reference** at the bottom to see and copy the original identifier; the shorter display does not change the record.
- **Draft edit:** Using a separate private draft, open Edit draft in two tabs. Save the first, then try to save the second. The newer revision must stay intact; reload explicitly to edit the latest saved version.
- **Activity and documents:** Filter to **Order created** or **Delivery recorded**. Open **Details** and copy a confirmed hash; note its block height. Preview and download a document you can access. A different account with no order access must not be able to open the order or retrieve the file.
- **Supplier search:** Use a partial name, a different business type and a query with no matches. Clear the search to restore the directory.
- **Keyboard and mobile:** At approximately 390 px and 1440 px, check for clipping, keyboard focus inside dialogs, Escape to close, and focus returning to the opener.

Report the buyer/supplier step, exact message and whether the UI reached **Confirmed**. Include a transaction hash and block height for signed steps. If there was a failure, note the time and how long you waited. Redact emails, invitation/verification tokens and any private business details from screenshots. The [Gate 5 evidence](DEPLOYMENT.md#gate-5-deployed-onyx-acceptance) is separate; do not report it as browser evidence.
