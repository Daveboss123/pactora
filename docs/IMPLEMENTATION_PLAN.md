# Pactora — backend implementation plan

Source: [Blueprint](PRODUCT_BLUEPRINT.md), §§5–7 and 10–14. The separate [backend acceptance report](BACKEND_ACCEPTANCE_REPORT.md) is the gate record, not this plan.

| Order | Component / files | Dependencies and acceptance criteria |
| --- | --- | --- |
| 0 | `AGENTS.md`, `docs/PRODUCT_BLUEPRINT.md`, understanding, audit, architecture and decisions | Inventory workspace and installed tools; lock source, record conflicts; confirm current official Gno docs and network. |
| 1–2 | `contracts/gno/realm/` and local scripts/tests | Pin a compatible Gno build. Compile/lint; prove distinct signers can register, offer and accept; deny wrong roles, replay, stale sequence and revoked wallets; extend to amendments, partial receipts, disputes, resolutions and closure. |
| 3 | `apps/api/src/`, `apps/api/migrations/`, project manifests | Real PostgreSQL; apply numbered migrations; verified Better Auth sessions and recovery; distinguish tenant member, authorised representative and scoped invitee; test expiry/revocation and isolation. |
| 4a | Transaction adapter, intent store, polling/projection and history | Prepare exact, noncustodial calls; verify chain, signer, app operation, committed result and persisted realm receipt independently. Keep pending/unknown on outage; idempotent, ordered projection and reruns. |
| 4b | Domain (purchase, receiving, invoice comparison, discrepancies), evidence, notifications and API contract | Exact arithmetic, versioned private inputs, immutable digests and safe files. Integrate state changes and signed actions. Drive the entire two-wallet workflow against real PostgreSQL and local `gnodev`, including refresh and negative tests. |
| 5 | `docs/DEPLOYMENT.md` | Recheck Onyx before broadcast; use separately funded/authorised test wallets and a real namespace; independently query executed transactions and matching realm state. Endpoint availability is not deployment evidence. |
| 6 | `docs/BACKEND_ACCEPTANCE_REPORT.md` and API documentation | Report passes, failures and unrun cases; no frontend until all critical backend gates pass. |

High-risk checks: signing version compatibility; runtime RPC response fields and public RPC indexing; scope of invitation-based access; deterministic money/quantity math; transition concurrency and divergence between app projections and direct Gno calls; private object storage and SMTP configuration.

## Backend completion pass

1. Finalise expiring signing authorisations and wallet authority transitions in the realm, then align API, queue, polling, projection and test clients. Do not deploy a draft realm on Onyx.
2. Make comparison freshness identical in review, summary and closure. Maintain immutable invoice replacements, explicit contested receipt outcomes and controlled projection repair.
3. Complete scoped supplier/team, reconciliation export, workspace search/pending work and evidence-retry APIs. Document the release candidate contract and exercise both successful and rejected paths.
4. Deploy and run the synthetic acceptance workflow on Onyx with two dedicated faucet-funded wallets. Gate 6 remains open until public chain evidence and critical acceptance checks actually pass.

Hosted services, production operations/privacy and publication are tracked separately as [deferred until after the frontend](DEFERRED_AFTER_FRONTEND.md). They are not assumed complete or prerequisites for isolated Onyx testing with synthetic data.

## Completion record

All four completion steps are done. The realm moved to the `p2` nine-argument wire with deadlines, owner nomination/acceptance/recovery and contested receipts. The API now covers intent expiry/retirement, wallet unlink, invoice supersession, reconciliation freshness and export, auditors, work queue, relationships, search/sort, activity filters, diagnostics and previewed projection repair. `npm test` passed **6/6** against real PostgreSQL and `gnodev`; `gno fmt`, `gno lint` and three realm tests passed; OpenAPI has exact route parity across 59 application operations. Onyx evidence is recorded in [DEPLOYMENT](DEPLOYMENT.md) and [onyx-acceptance.json](onyx-acceptance.json). Gate 6 is cleared and the backend contract is frozen; frontend work is now authorised by the gates but has not started.
