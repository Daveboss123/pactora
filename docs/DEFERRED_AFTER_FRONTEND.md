# Pactora — explicitly not completed; after the frontend

The project owner deferred the following work (section 3 of the backend gap review) until after the frontend. No production customer data or real commercial operations should be introduced before the applicable checks are finished. Gates 5 and 6 are recorded as passed in the [acceptance report](BACKEND_ACCEPTANCE_REPORT.md); none of the items below is complete.

- [ ] Hosted SMTP: live inbox verification, password recovery, optional invitation delivery and transaction notifications; monitor bounces and failures without logging credentials or private content.
- [ ] Hosted private object storage: verify access policies, encryption, digest integrity, signed-link behaviour and real storage failure handling.
- [ ] Production PostgreSQL and object backups; rehearse restore, projection recovery and replay against the hosted deployment.
- [ ] Production credential separation, least privilege, secret rotation, HTTPS ingress, redacted logs, shared rate limits and operational alerts.
- [ ] Privacy and retention: account-deletion workflow, bilateral record retention policy, private-data deletion/backup expiry, disclosure of non-erasable on-chain records, and legal/security review.
- [ ] File safety for external/customer evidence: threat review, quarantine/scanning and photo metadata stripping policy.
- [ ] Release operations: repeatable CI and automated hosted deployment checks, verified live links, approved public repository publication and submission handoff.

Local implementation/tests of a provider adapter, an email outbox, upload access, auditor/diagnostics endpoints or a projection repair do not complete the corresponding hosted checklist item. The Onyx realm is a synthetic competition acceptance deployment, not a production service.
